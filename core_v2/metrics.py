"""One read transaction for all panels. Cohorts use first admission, not the scan date."""

import json
import math
from collections import Counter, defaultdict
from datetime import datetime
from statistics import mean
from .store import ZONE, FINAL, COMMUNES, digest

WINDOWS = {"24h": 86400, "48h": 172800, "7d": 604800, "30d": 2592000, "all": None}
ENGINES = ("A", "B", "C", "D", "CHATGPT", "GEMINI")
GAUGES = {"campaigns", "requests", "users", "active_subscribers"}
BRIDGE_FIELDS = {
    "B": "visited ready reviews queueLength read_errors",
    "C": "visited identified queued submitted rejected read_errors",
    "D": "received inserted duplicates newCount indexedBatches producerSourcesChecked producerSourcesAccessible",
    "CHATGPT": "received inserted duplicates newCount indexedBatches producerSourcesChecked producerSourcesAccessible",
    "GEMINI": "received queued inserted duplicates newCount indexedBatches producerSourcesChecked producerSourcesAccessible",
}
GAUGES.update(
    e + "_last_" + f
    for e, fields in BRIDGE_FIELDS.items()
    for f in (fields + " report_error").split()
)
GAUGES.update({"GEMINI_last_auth_blocked", "CHATGPT_last_no_new_batch"})
GAUGES.update(
    "cpu_pct memory_bytes memory_peak_bytes network_bytes storage_pct backup_age_hours service_restarts monthly_estimate_usd service_up resource_alarm".split()
)
COUNTERS = {
    "form_started",
    "registration_completed",
    "profile_published",
    "employer_added",
    "advertiser_captured",
    "trial_activated",
    "paid_conversion",
    "reviewed",
    "run_errors",
    "stage_processed",
    "batch_receipts",
    "receipt_items",
    "notification_failures",
    "matched_user_occurrences",
    "clicks",
    "impressions",
    "navigation",
    "notifications",
    "cost_usd",
    "uptime_seconds",
    "observed_seconds",
}


def observe(s, event_id, at, engine, metric, value, proof):
    if (
        not event_id
        or not proof
        or metric not in GAUGES | COUNTERS
        or not math.isfinite(value)
        or value < 0
        or at > s.now()
    ):
        raise ValueError("invalid measurement")
    with s.tx():
        row = (
            digest([engine, event_id, metric]),
            at,
            engine,
            metric,
            value,
            digest(proof),
        )
        old = s.sql("select * from facts where key=?", (row[0],)).fetchone()
        if old and tuple(old) != row:
            raise ValueError("measurement conflict")
        s.sql("insert or ignore into facts values(?,?,?,?,?,?)", row)


def ratio(a, b):
    return a / b if a is not None and b else None


def snapshot(s, window="24h", history=False):
    duration = WINDOWS[window]
    now = s.now()
    start = now - duration if duration else 0
    seed_ids = set()
    with s.db:
        s.sql("BEGIN")
        jobs = {
            r["id"]: dict(r)
            for r in s.sql(
                "select * from jobs where historical=? and found between ? and ?",
                (history, start, now),
            )
        }

        def cohort(query, order=""):
            return s.sql(
                query
                + " where id in (select id from jobs where historical=? and found between ? and ?) "
                + order,
                (history, start, now),
            )

        events = defaultdict(list)
        for r in cohort("select id,state,reason,manual,at from events", "order by seq"):
            if r["id"] in jobs:
                events[r["id"]].append(dict(r))
        checks = {
            r["id"]: dict(r) for r in cohort("select * from checks", "order by rowid")
        }
        deliveries = {r["id"]: dict(r) for r in cohort("select * from delivery")}
        observations = list(cohort("select id,engine,source,key from observations"))
        scans = list(
            s.sql(
                "select * from scans where at between ? and ? and (run in (select key from inputs where historical=1))=?",
                (start, now, history),
            )
        )
        facts = list(
            s.sql(
                "select * from facts where at between ? and ? and (key in (select key from inputs where historical=1))=? order by at",
                (start, now, history),
            )
        )
        if (
            not history
            and s.sql("select 1 from sqlite_master where name='authority'").fetchone()
        ):
            for r in s.sql("select entry from sources where due<1e30"):
                x = json.loads(r[0])
                if x.get("registered"):
                    seed_ids.add(x["id"])
                for town in x["towns"] or [""]:
                    scans.append(
                        dict(
                            run="registry",
                            engine=x["engine"],
                            source=x["id"],
                            town=town,
                            at=None,
                            status="unattempted",
                        )
                    )
        shadow = bool(
            s.sql("select 1 from sqlite_master where name='authority'").fetchone()
            and s.sql("select 1 from authority where mode='shadow'").fetchone()
        )
        last_catalog = s.sql(
            "select state from events where state in ('catalog_error','catalog_ok') order by seq desc limit 1"
        ).fetchone()
        critical = s.sql(
            "select count(*) from jobs where state in ('quarantine','failed')"
        ).fetchone()[0]
        issues = s.sql(
            """select count(*) from checks c join jobs j using(id)
                where state in ('visible','received') and result!='confirmed'
                and c.rowid=(select max(rowid) from checks where id=c.id)"""
        ).fetchone()[0]
    if last_catalog and last_catalog[0] == "catalog_error":
        critical += 1
    groups = defaultdict(Counter)
    details = []
    totals = Counter()
    ages = []
    latency = []
    reasons = Counter()
    for k, j in jobs.items():
        ev = events[k]
        marks = {e["state"]: e["at"] for e in ev}
        c = checks.get(k, {})
        state = j["state"]
        approved = "approved" in marks
        received = "received" in marks
        visible = bool(
            c.get("result") == "confirmed"
            and state == "visible"
            and received
            and deliveries.get(k, {}).get("receipt")
            and (not j["expires"] or j["expires"] > now)
        )
        pending = state not in FINAL | {"visible"}
        processed = approved or state in FINAL
        if pending:
            ages.append(now - j["found"])
        if visible:
            latency.append(marks["visible"] - j["found"])
        original = json.loads(j["item"])
        try:
            day_age = (
                datetime.fromtimestamp(now, ZONE).date()
                - datetime.fromisoformat(original["published"]).date()
            ).days
        except (KeyError, TypeError, ValueError):
            day_age = None
        stamp = original.get("published_at")
        age = now - stamp if type(stamp) in (int, float) and 0 <= stamp <= now else None
        flags = dict(
            assessed=int(bool(original.get("application_state"))),
            enabled_apply=int(original.get("application_state") == "enabled"),
            current_evidence=int(bool((original.get("valid_until") or 0) > now)),
            recheck_due=int(
                original.get("hold") == "recheck required"
                or bool(
                    original.get("valid_until")
                    and original["valid_until"] <= now
                    and pending
                )
            ),
            technical_hold=int(
                bool(str(original.get("hold", "")).startswith("technical expiry"))
            ),
            timed=int(age is not None),
            recent24=int(age is not None and age <= 86400),
            recent48=int(age is not None and age <= 172800),
            dated=int(day_age is not None and day_age >= 0),
            today=int(day_age == 0),
            yesterday=int(day_age == 1),
            documents_read=int("document_read" in marks),
            ocr_pending=int(state == "ocr" and "document_read" not in marks),
            evidence_pending=int(state == "evidence"),
            sufficient=int("sufficient" in marks),
            unique=1,
            eligible=int(approved),
            sent=int("sent" in marks),
            received=int(received),
            visible=int(visible),
            pending=int(pending),
            processed=int(processed),
            autonomous=int(processed and not any(e["manual"] for e in ev)),
            expired_before=int(state == "expired" and "visible" not in marks),
            discrepancy=int(
                c.get("result", "confirmed") != "confirmed" and state not in FINAL
            ),
            duplicates=sum(e["state"] == "duplicate_observation" for e in ev),
            territory_error=int(c.get("result") == "territory"),
            ready=int(state == "ready"),
            rejected=int(state == "rejected"),
            expired=int(state == "expired"),
        )
        totals.update(flags)
        day = datetime.fromtimestamp(j["found"], ZONE).date().isoformat()
        for group in (
            "engine/" + j["engine"],
            "source/" + str(j["source"]),
            "town/" + str(j["town"] or "Sin acreditar"),
            "day/" + day,
        ):
            groups[group].update(flags)
        reasons[ev[-1]["reason"]] += 1
        details.append(
            dict(
                id=k,
                state=state,
                engine=j["engine"],
                source=j["source"],
                town=j["town"],
                age=now - j["found"] if pending else None,
                events=ev,
                check=c,
                receipt=bool(deliveries.get(k, {}).get("receipt")),
                publicId=deliveries.get(k, {}).get("public_id"),
                visible=visible,
            )
        )
    if history:
        mirrored = Counter(r["metric"] for r in facts)
        issues += mirrored["mirror_territory"] + mirrored["mirror_ambiguous"]
    for o in observations:
        if o["id"] in jobs:
            groups["engine/" + o["engine"]]["observations"] += 1
    sets = defaultdict(lambda: defaultdict(set))
    for r in scans:
        for g in [
            "all",
            "engine/" + r["engine"],
            "town/" + r["town"],
            "source/" + r["source"],
        ]:
            sets[g]["registered"].add(r["source"])
            if r["status"] != "unattempted":
                sets[g]["attempted"].add(r["source"])
            sets[g][r["status"]].add(r["source"])
    for g, by in sets.items():
        target = totals if g == "all" else groups[g]
        for key in [
            "registered",
            "attempted",
            "useful",
            "blocked",
            "failed",
            "unproven",
        ]:
            target[key] = len(by[key])
        target["coverage"] = ratio(target["useful"], target["registered"])
        target["reader_yield"] = ratio(target["useful"], target["attempted"])
        target["unvisited"] = len(by["registered"] - by["attempted"])
    measures = {}

    watermark = max((e["at"] for ev in events.values() for e in ev), default=None)

    def put(name, value, formula, den=None, source="jobs + events", at=None):
        measures[name] = dict(
            value=value,
            formula=formula,
            denominator=den,
            source=source,
            updated=(
                at if at is not None else (watermark if value is not None else None)
            ),
        )

    for key in (
        "unique",
        "sufficient",
        "documents_read",
        "ocr_pending",
        "evidence_pending",
        "eligible",
        "ready",
        "sent",
        "received",
        "visible",
        "pending",
        "processed",
        "expired_before",
        "expired",
        "rejected",
        "duplicates",
        "discrepancy",
        "territory_error",
    ):
        put(
            key,
            totals[key] if jobs else None,
            "conteo de cohorte · " + key,
            source="jobs + events + delivery + checks",
        )
    for name, formula in {
        "enabled_apply": "control habilitado en última ficha",
        "current_evidence": "evidencia positiva aún dentro de su plazo",
        "recheck_due": "pendientes de nueva lectura o prueba caducada",
        "technical_hold": "retención exclusiva por plazo técnico heredado",
    }.items():
        put(
            name,
            totals[name] if totals["assessed"] or totals[name] else None,
            formula,
            totals["assessed"] or None,
        )
    put(
        "ready_sources",
        (
            len({j["source"] for j in jobs.values() if j["state"] == "ready"})
            if jobs
            else None
        ),
        "fuentes distintas con al menos una oferta en cola lista",
    )
    if history or shadow:
        # Historical queue admission is not a new public-delivery experiment.
        for name in ("visible", "received", "sent", "discrepancy", "territory_error"):
            measures[name]["value"] = None
            for counters in groups.values():
                counters.pop(name, None)
    scanned = {r["source"] for r in scans if r["status"] != "unattempted"}
    put(
        "seeds_pending",
        len(seed_ids - scanned) if seed_ids else None,
        "registradas activas sin intento en ventana",
        len(seed_ids) or None,
        "sources + scans",
        now,
    )
    put(
        "reader_yield",
        totals.get("reader_yield"),
        "fuentes útiles / intentadas",
        totals.get("attempted"),
        "scans",
        now,
    )
    for name, hours_exact in (("recent24", 24), ("recent48", 48)):
        put(
            name,
            totals[name] if totals["timed"] else None,
            f"origen con zona en últimas {hours_exact} h de la cohorte",
            totals["timed"] or None,
            "jobs.item.published_at",
            now,
        )
    cuts = [f for f in facts if f["metric"] == "reviewed_sources"]
    cut = cuts[-1] if cuts else None
    values = {
        f["metric"]: f["value"] for f in facts if cut and f["proof"] == cut["proof"]
    }
    for name, label in {
        "portal_valid": "fichas con postulación y vigencia verificadas al corte",
        "review_shortlist": "fichas sin coincidencia en el espejo y lotes, pendientes de catálogo actual",
        "technical_expiry": "plazo técnico uniforme",
        "catalog_review": "coincidencias exactas o posibles en el espejo",
    }.items():
        put(
            name,
            values.get(name),
            label,
            values.get("reviewed_sources"),
            "facts · revisión aislada",
            cut["at"] if cut else None,
        )
    put(
        "absent_live",
        values.get("absent_live") if cut and now - cut["at"] <= 900 else None,
        "preselección vigente sin coincidencias en catálogo actualizado",
        values.get("review_shortlist"),
        "facts · contraste actualizado",
        cut["at"] if cut and "absent_live" in values else None,
    )
    admitted = [
        d
        for d in details
        if d["state"] == "ready"
        and any(
            e["state"] == "catalog_cleared"
            and cut
            and e["reason"] == cut["proof"]
            and now - e["at"] <= 900
            for e in d["events"]
        )
    ]
    put(
        "import_ready",
        len(admitted) if measures["absent_live"]["value"] is not None else None,
        "listas con control previo de catálogo y recibos",
        measures["absent_live"]["value"],
        "jobs + events + catálogo",
    )
    for key in ("today", "yesterday"):
        put(
            key,
            totals[key] if totals["dated"] else None,
            "fecha original Chile en cohorte · " + key,
            totals["dated"] or None,
            "jobs.item.published",
        )
    for key in (
        "registered",
        "attempted",
        "useful",
        "blocked",
        "failed",
        "unproven",
        "coverage",
    ):
        put(
            key,
            totals.get(key) if key == "registered" or totals["attempted"] else None,
            (
                "leídas / registradas"
                if key == "coverage"
                else "fuentes distintas · " + key
            ),
            totals.get("registered") if key == "coverage" else None,
            "scans",
            max((r["at"] for r in scans if r["at"] is not None), default=None),
        )
    for name, a, b in [
        ("conversion", "visible", "eligible"),
        ("extraction", "sufficient", "unique"),
        ("autonomy", "autonomous", "processed"),
    ]:
        put(
            name,
            ratio(totals[a], totals[b]),
            a + " / " + b,
            totals[b] if jobs else None,
        )
    hours = (
        duration or now - min((j["found"] for j in jobs.values()), default=now)
    ) / 3600
    put(
        "productivity",
        ratio(totals["processed"], hours) if jobs else None,
        "procesadas / horas de ventana",
        hours,
    )
    put(
        "latency",
        mean(latency) if latency else None,
        "media segundos admisión a visibilidad",
        len(latency),
    )
    put("oldest", max(ages, default=None), "máximo segundos de espera", len(ages))
    for m in sorted(GAUGES | COUNTERS):
        f = [r for r in facts if r["metric"] == m]
        v = (
            (f[-1]["value"] if m in GAUGES else sum(r["value"] for r in f))
            if f
            else None
        )
        put(
            m,
            v,
            "última medición" if m in GAUGES else "suma de eventos únicos",
            None,
            "facts",
            f[-1]["at"] if f else None,
        )
    critical += sum(
        1
        for k, v in measures.items()
        if (
            k in {"notification_failures", "run_errors", "resource_alarm"}
            or k.endswith(("_last_report_error", "_last_read_errors"))
        )
        and v["value"]
    )
    for name, a, b in [
        ("availability", "uptime_seconds", "observed_seconds"),
        ("cost_per_visible", "cost_usd", "visible"),
        ("cost_per_process", "cost_usd", "processed"),
    ]:
        den = measures[b]["value"]
        put(
            name, ratio(measures[a]["value"], den), a + " / " + b, den, "facts + events"
        )
    if (
        measures["availability"]["value"] is not None
        and measures["availability"]["value"] > 1
    ):
        measures["availability"]["value"] = None
        critical += 1
    # Compare the same D cohort rather than unrelated historical batches.
    for k, j in jobs.items():
        legacy = json.loads(j["item"]).get("legacy")
        if legacy:
            groups["paired/D"]["legacy_" + legacy] += 1
            groups["paired/D"]["v2_" + j["state"]] += 1
    if shadow:
        measures["conversion"]["value"] = None
        measures["conversion"]["formula"] += " · sombra sin publicación"
        for row in details:
            row["visible"] = None
    if history:
        for key in (
            "conversion",
            "productivity",
            "autonomy",
            "expired_before",
            "latency",
            "oldest",
        ):
            measures[key]["value"] = None
            measures[key]["formula"] += " · requiere observación operativa"
        for row in details:
            row["age"] = None
        for counters in groups.values():
            counters.pop("expired_before", None)
            counters.pop("autonomous", None)
    for r in facts:
        if r["metric"] in GAUGES | COUNTERS:
            for group in (
                "engine/" + r["engine"],
                "day/" + datetime.fromtimestamp(r["at"], ZONE).date().isoformat(),
            ):
                if r["metric"] in GAUGES:
                    groups[group][r["metric"]] = r["value"]
                else:
                    groups[group][r["metric"]] += r["value"]
        if r["metric"].startswith(("legacy_", "mirror_")):
            groups["comparison/" + r["engine"]][r["metric"]] += r["value"]
    for d in details:
        groups["comparison/" + d["engine"]]["v2_" + d["state"]] += 1
    for e in ENGINES:
        groups["engine/" + e]
    for town in COMMUNES:
        groups["town/" + town]
    return dict(
        schema=2,
        window=window,
        history=history,
        generated=now,
        method="v2.4",
        status="CRITICAL" if critical or issues else "UNVERIFIED",
        critical=critical + issues,
        metrics=measures,
        groups=groups,
        reasons=reasons,
        details=details,
        scans=[dict(r) for r in scans],
        facts=[dict(r) for r in facts],
    )
