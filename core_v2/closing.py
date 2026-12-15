"""Fail closed on incomplete catalogues and ambiguous source/territory matches."""

import hashlib, json, re
from datetime import datetime
from pathlib import Path
from difflib import SequenceMatcher
from urllib.parse import urlsplit
from .store import normalize, canonical_url, job_source_identity, digest
from .readers import locality, read_jobs, technical_expiry, assess


def source_key(url):
    p = urlsplit(url)
    if p.hostname == "cl.computrabajo.com":
        m = re.search(r"-([0-9A-Fa-f]{32})$", p.path.rstrip("/"))
        if m:
            return "computrabajo:" + m[1].lower()
    return job_source_identity(url) or canonical_url(url)


def catalogue(mirror):
    rows = mirror["items"]
    if not (
        mirror.get("complete") is True
        and mirror["jobIdentityCount"] == len(rows) > 0
        and len({r["id"] for r in rows}) == len(rows)
        and mirror["pagesChecked"] >= 1
        and mirror["totalItemsReported"] == len(rows) + mirror["nonJobItemsExcluded"]
        and hashlib.sha256(
            json.dumps(rows, ensure_ascii=False, sort_keys=True).encode()
        ).hexdigest()
        == mirror["fingerprint"]
    ):
        raise ValueError("incomplete catalogue")
    if not datetime.fromisoformat(mirror["generated_at"]).tzinfo:
        raise ValueError("timestamp")
    return rows


def previous(root):
    for folder in ("motor_d_ready", "chatgpt_ready"):
        base = Path(root) / folder
        for batch in json.loads((base / "index.json").read_text())["batches"]:
            p = (base / batch["file"]).resolve()
            if not p.is_relative_to(base.resolve()):
                raise ValueError("path")
            content = json.loads(p.read_text())
            if (
                content["batch_id"] != batch["batch_id"]
                or len(content["offers"]) != batch["count"]
            ):
                raise ValueError("batch")
            for x in content["offers"]:
                yield dict(
                    id=batch["batch_id"],
                    url=x["url_original"],
                    title=x["cargo"],
                    company=x["empresa"],
                    workCommunes=x["comunas"],
                )


def matches(x, rows):
    title = normalize(x.get("title"))
    company = normalize(x.get("employer"))
    town = x.get("town")
    key = source_key(x["url"])
    for row in rows:
        name = normalize(row["title"])
        other = normalize(row["company"])
        same = town in {locality(t) for t in row["workCommunes"]} and bool(town)
        why = None
        if key and key == source_key(row["url"]):
            why = "identity"
        elif company and title and title == name and company == other:
            why = "exact"
        elif company and other and title and name and same:

            def words(v):
                return set(v.split()) - {
                    "en",
                    "de",
                    "el",
                    "la",
                    "y",
                    "a",
                    "para",
                    "del",
                    "spa",
                    "ltda",
                }

            c, d = words(company), words(other)
            a, b = words(title), words(name)
            if (
                c
                and d
                and (
                    c <= d
                    or d <= c
                    or SequenceMatcher(None, company, other).ratio() >= 0.87
                )
                and a
                and b
                and (
                    len(a & b) / min(len(a), len(b)) >= 0.67
                    or SequenceMatcher(None, title, name).ratio() >= 0.75
                )
            ):
                why = "possible"
        if why:
            yield dict(
                reason=why, territory_review=not same, reference=digest(row["id"])
            )


def review(x, body, at, catalog, batches, prior=None):
    original = list(read_jobs(x["url"], body, at)) if body else []
    confirmed = False
    flags = []
    if len(original) != 1:
        flags.append("original_missing_or_ambiguous")
    else:
        fresh = assess(original[0], prior)
        if any(
            normalize(x.get(k)) != normalize(fresh.get(k))
            for k in ("employer", "town", "title", "published")
        ):
            flags.append("changed")
        if fresh.get("hold"):
            flags.append(fresh["hold"])
        if not fresh.get("application"):
            flags.append("application_missing")
        if not fresh.get("valid_until") or fresh["valid_until"] <= at:
            flags.append("recheck_required")
        if x.get("deadline") and fresh.get("portal_expiry") != x["deadline"]:
            flags.append("window_changed")
        confirmed = not flags
    a = list(matches(x, catalog))
    b = list(matches(x, batches))
    return dict(
        identity=digest(source_key(x["url"])),
        checked=at,
        sha256=hashlib.sha256(body).hexdigest() if body else None,
        portal_60=technical_expiry(x),
        portal_active=confirmed,
        observation=fresh if confirmed else None,
        holds=flags,
        catalog=a,
        batches=b,
        candidate_for_final_check=confirmed and not a and not b,
    )


def evaluate(field, mirror, archive, cache, prior_cache=None):
    cat = catalogue(mirror)
    batches = list(previous(archive))
    offers = field["isolated"]
    if not offers or len({r["url"] for r in offers}) != len(offers):
        raise ValueError("duplicate cohort")
    aligned = [
        dict(
            id=str(i),
            company=r["employer"],
            title=r["title"],
            workCommunes=[r["town"]],
            url=r["url"],
        )
        for i, r in enumerate(offers)
    ]
    checks = []
    shortlist = []
    for i, x in enumerate(offers):
        path = Path(cache) / hashlib.sha256(x["url"].encode()).hexdigest()
        meta = json.loads(path.with_suffix(".json").read_text())
        if meta["url"] != x["url"]:
            raise ValueError("URL mismatch")
        body = path.read_bytes() if meta["status"] == 200 else b""
        if meta.get("sha256") and meta["sha256"] != hashlib.sha256(body).hexdigest():
            raise ValueError("body mismatch")
        prior = None
        if prior_cache:
            from .recheck import capture

            earlier = capture(prior_cache, x["url"])
            if earlier and len(earlier[1]) == 1:
                prior = earlier[1][0]
        result = review(x, body, meta["at"], cat, batches, prior)
        result.update(
            index=i,
            http=meta["status"],
            within=list(matches(x, aligned[:i] + aligned[i + 1 :])),
        )
        if result["within"]:
            result["candidate_for_final_check"] = False
        if result["candidate_for_final_check"]:
            shortlist.append(
                dict(
                    result["observation"],
                    sha256=result["sha256"],
                    checked=result["checked"],
                )
            )
        checks.append(result)
    return dict(
        scope="isolated",
        catalog_generated=mirror["generated_at"],
        catalog_sha256=mirror["fingerprint"],
        catalog_rows=len(cat),
        batch_rows=len(batches),
        checks=checks,
        shortlist=shortlist,
        release=False,
        required="live identity and receipt recheck before import",
    )


def fresh_comparison(report, current, now):
    """Accept a second capture from the owner-controlled public sync only."""
    from automation.sync_catalog_identities import SOURCE

    rows = catalogue(current)
    at = datetime.fromisoformat(current["generated_at"]).timestamp()
    if (
        current.get("source") != SOURCE
        or current.get("producer") != "trabajo_cerca_public_feed"
        or not 0 <= now - at <= 900
        or at < max(x["checked"] for x in report["checks"])
    ):
        raise ValueError("contemporary catalogue required")
    checks = report["checks"]
    eligible = []
    for x in report["shortlist"]:
        if (
            not 0 <= now - x["checked"] <= 3600
            or not x.get("valid_until")
            or x["valid_until"] <= now
        ):
            continue
        if list(matches(x, rows)):
            continue
        if not any(
            r["candidate_for_final_check"]
            and r["sha256"] == x["sha256"]
            and r["identity"] == digest(source_key(x["url"]))
            for r in checks
        ):
            raise ValueError("unknown candidate")
        eligible.append(x)
    return dict(
        checked=at,
        sha256=current["fingerprint"],
        absent_live=len(eligible),
        candidates=eligible,
    )


def record(s, report):
    """Record one immutable review cut only on the isolated replica."""
    if s.sql("select mode from authority").fetchone()[0] != "isolated":
        raise ValueError("isolation required")
    rows = report["checks"]
    at = max(x["checked"] for x in rows)
    if at > s.now():
        raise ValueError("future")
    proof = digest(report)
    values = dict(
        reviewed_sources=len(rows),
        portal_valid=sum(r["portal_active"] for r in rows),
        review_shortlist=len(report["shortlist"]),
        technical_expiry=sum(r["portal_60"] for r in rows),
        catalog_review=sum(bool(r["catalog"]) for r in rows),
    )
    if report.get("fresh"):
        values["absent_live"] = report["fresh"]["absent_live"]
        at = report["fresh"]["checked"]
    with s.tx():
        if report.get("fresh") and 0 <= s.now() - at <= 900:
            from .store import identity

            for row in report["fresh"]["candidates"]:
                if not row.get("unit") or (row.get("valid_until") or 0) <= s.now():
                    continue
                k = identity(row)
                current = s.job(k)
                if not current or current["state"] != "ready":
                    continue
                if json.loads(current["item"]).get("origin_hash") != row["sha256"]:
                    continue
                if s.sql("select 1 from previous where id=?", (k,)).fetchone():
                    continue
                if s.sql(
                    "select 1 from delivery where id=? and (receipt is not null or public_id is not null)",
                    (k,),
                ).fetchone():
                    continue
                if not s.sql(
                    "select 1 from events where id=? and state='catalog_cleared' and reason=?",
                    (k, proof),
                ).fetchone():
                    s._event(k, "catalog_cleared", proof, row["sha256"])
        for name, value in values.items():
            s.sql(
                "insert or ignore into facts values(?,?,?,?,?,?)",
                (digest([proof, name]), at, "C", name, value, proof),
            )


if __name__ == "__main__":
    import sys
    from .store import Store

    field, mirror, archive, cache, out = sys.argv[1:6]
    report = evaluate(
        json.loads(Path(field).read_text()),
        json.loads(Path(mirror).read_text()),
        archive,
        cache,
    )
    if len(sys.argv) == 8:
        import time

        report["fresh"] = fresh_comparison(
            report, json.loads(Path(sys.argv[7]).read_text()), time.time()
        )
    with Path(out).open("x") as stream:
        json.dump(report, stream, ensure_ascii=False, indent=2)
    if len(sys.argv) >= 7:
        record(Store(sys.argv[6]), report)


def pending_assessments(store, cache, mirror, archive):
    """Re-evaluate a fixed isolated evidence cohort without releasing holds."""
    if store.sql("select mode from authority").fetchone()[0] != "isolated":
        raise ValueError("isolated cohort required")
    rows = catalogue(mirror)
    batches = list(previous(archive))
    from .store import identity, deadline

    for job in store.sql(
        "select id,item from jobs where historical=0 and state='evidence' order by id"
    ):
        original = json.loads(job["item"])
        path = Path(cache) / hashlib.sha256(original["url"].encode()).hexdigest()
        meta = path.with_suffix(".json")
        fresh = None
        proof = None
        if meta.exists():
            m = json.loads(meta.read_text())
            if m["url"] != original["url"]:
                raise ValueError("cache mismatch")
            if m["status"] == 200 and path.exists():
                data = path.read_bytes()
                proof = hashlib.sha256(data).hexdigest()
                if m.get("sha256") and proof != m["sha256"]:
                    raise ValueError("cache integrity")
                if not data.startswith((b"%PDF", b"\x89PNG", b"\xff\xd8")):
                    hits = [
                        r
                        for r in read_jobs(original["url"], data, m["at"])
                        if identity(r) == job["id"]
                    ]
                    if len(hits) == 1:
                        fresh = hits[0]
        x = fresh or original
        current = list(matches(x, rows))
        history = list(matches(x, batches))
        try:
            end = deadline(x.get("deadline"))
        except ValueError:
            end = None
        if (
            original.get("prior_delivery")
            or original.get("hold") == "prior receipt required"
        ):
            reason = "prior_receipt"
        elif end and end <= store.now():
            reason = "expired"
        elif current or history:
            reason = "possible_duplicate"
        elif not fresh:
            reason = "no_fresh_match"
        elif any(
            original.get(f) and normalize(original[f]) != normalize(x.get(f))
            for f in ("published", "employer", "town", "title")
        ):
            reason = "changed"
        elif x.get("hold"):
            reason = x["hold"]
        elif not end or not all(
            x.get(k) for k in ("title", "employer", "town", "published", "application")
        ):
            reason = "incomplete"
        else:
            reason = "manual_clearance_required"
        yield dict(
            id=job["id"],
            source=hashlib.sha256(x["url"].encode()).hexdigest(),
            proof=proof,
            matched=bool(fresh),
            cause=reason,
            catalog_matches=len(current),
            batch_matches=len(history),
        )
