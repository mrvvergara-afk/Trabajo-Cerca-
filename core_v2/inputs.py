"""Ingestion boundary for registered readers and authorized aggregate exports."""

import json
from datetime import datetime
from .metrics import observe, ENGINES
from .store import digest, canonical_url, COMMUNES, normalize, job_source_identity, ZONE


def summary(s, payload):
    """Import aggregate /api/ops/summary values only. Never retain the payload."""
    ts = datetime.fromisoformat(payload["updatedAt"])
    if ts.tzinfo is None:
        raise ValueError("missing offset")
    growth = payload["growth"]
    for field, name in [
        ("activeCampaigns", "campaigns"),
        ("advertiserLeads", "requests"),
    ]:
        value = growth.get(field)
        if type(value) is int and not growth.get(field + "Partial", False):
            observe(
                s,
                payload["updatedAt"],
                ts.timestamp(),
                "commercial",
                name,
                value,
                [field, value, ts.isoformat()],
            )


def scan(s, run, engine, at, registry, results):
    """Record every registered source including unattempted entries."""
    if engine not in ENGINES or not run or at > s.now() or set(results) - set(registry):
        raise ValueError("invalid run")
    with s.tx():
        for source, towns in registry.items():
            outcome = results.get(source)
            status = "unattempted"
            if outcome:
                http = outcome["http"]
                if http in (401, 403, 429) or outcome.get("restricted"):
                    status = "blocked"
                elif http != 200:
                    status = "failed"
                elif outcome.get("evidence") and outcome.get("useful") is True:
                    status = "useful"
                else:
                    status = "unproven"
            for town in set(towns) or {""}:
                local = status
                if (
                    status == "useful"
                    and "matched" in outcome
                    and town
                    and town not in outcome["matched"]
                ):
                    local = "unproven"
                row = (run, engine, source, town, at, local)
                previous = s.sql(
                    "select * from scans where run=? and engine=? and source=? and town=?",
                    row[:4],
                ).fetchone()
                if previous and tuple(previous) != row:
                    raise ValueError("scan conflict")
                s.sql("insert or ignore into scans values(?,?,?,?,?,?)", row)
            s.sql(
                "insert or ignore into facts values(?,?,?,?,?,?)",
                (
                    digest([run, engine, source]),
                    at,
                    engine,
                    "scan_" + status,
                    1,
                    digest(outcome),
                ),
            )


def postings(html, url, towns=COMMUNES, descriptions=False):
    """Individual structured vacancies. Never infer a worksite from a publisher name."""
    import re

    if not canonical_url(url):
        raise ValueError("invalid original")
    for raw in re.findall(
        r"""<script\b[^>]*type\s*=\s*["']application/ld\+json["'][^>]*>(.*?)</script>""",
        html,
        re.I | re.S,
    ):
        try:
            stack = [json.loads(raw)]
        except ValueError:
            continue
        while stack:
            row = stack.pop()
            if isinstance(row, list):
                stack.extend(row)
                continue
            if not isinstance(row, dict):
                continue
            stack.append(row.get("@graph"))
            types = row.get("@type")
            if types != "JobPosting" and not (
                isinstance(types, list) and "JobPosting" in types
            ):
                continue
            org = row.get("hiringOrganization")
            loc = row.get("jobLocation")
            if isinstance(loc, list):
                if len(loc) != 1:
                    continue
                loc = loc[0]
            address = loc.get("address") if isinstance(loc, dict) else None
            town = address.get("addressLocality") if isinstance(address, dict) else None
            if not isinstance(town, str):
                town = None
            if isinstance(town, str):
                town = {
                    "mininco": "Collipulli",
                    "tijeral": "Renaico",
                    "huelehueico": "Renaico",
                    "capitan pastene": "Lumaco",
                    "coihue": "Negrete",
                    "coigue": "Negrete",
                }.get(normalize(town), town)
                town = next((t for t in towns if normalize(t) == normalize(town)), None)
            if isinstance(address, dict) and address.get(
                "addressCountry", "CL"
            ) not in ("CL", "Chile"):
                town = None
            pub = row.get("datePosted")
            published_at = None
            if isinstance(pub, str) and "T" in pub:
                try:
                    dt = datetime.fromisoformat(pub)
                    if dt.tzinfo and "T" in pub:
                        published_at = dt.timestamp()
                    pub = (
                        dt.astimezone(ZONE).date().isoformat()
                        if dt.tzinfo
                        else (
                            dt.date().isoformat()
                            if url.startswith("https://cl.jooble.org/jdp/")
                            else None
                        )
                    )
                except ValueError:
                    pub = None
            identifier = row.get("identifier")
            if isinstance(identifier, dict):
                identifier = identifier.get("value")
            native = job_source_identity(url)
            if native and str(identifier) == native.split(":")[-1]:
                identifier = native
            if type(identifier) not in (str, int):
                identifier = None
            yield dict(
                url=url,
                unit=str(identifier) if identifier else None,
                town=town if town in towns else None,
                title=row.get("title"),
                employer=org.get("name") if isinstance(org, dict) else None,
                published=pub,
                **({"published_at": published_at} if published_at is not None else {}),
                deadline=row.get("validThrough"),
                application=row.get("directApply") is True,
                evidence=digest(row),
                **({"description": row.get("description")} if descriptions else {}),
            )


def cycle(s, importer, read_pages, limit=100):
    """Caller supplies an idempotent destination and an independent snapshot reader."""
    from .shadow import drain

    s.expire()
    drain(s)
    for _ in range(limit):
        r = s.claim(("ready", "sent"))
        if not r:
            break
        s.send(r, importer)
    try:
        valid = s.reconcile(read_pages())
        with s.tx():
            s._event(
                None, "catalog_ok" if valid else "catalog_error", "snapshot", s.now()
            )
        return valid
    except (TimeoutError, ConnectionError) as e:
        with s.tx():
            s._event(None, "catalog_error", type(e).__name__, s.now())
        return False
