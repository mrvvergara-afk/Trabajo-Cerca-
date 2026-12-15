"""Replay signed-off URL cohorts from public captures into a NEW isolated volume."""

import hashlib, json, sys, time
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import urlsplit
from .closing import catalogue, previous, matches, source_key, record
from .daemon import initialize
from .readers import read_jobs, assess, admit, drain, COMMUNES, technical_expiry
from .isolated import destination
from .metrics import snapshot
from .store import digest, identity


def capture(cache, url):
    p = Path(cache) / hashlib.sha256(url.encode()).hexdigest()
    m = p.with_suffix(".json")
    if not m.exists():
        return
    meta = json.loads(m.read_text())
    if meta["url"] != url:
        raise ValueError("url")
    b = p.read_bytes() if meta["status"] == 200 else b""
    if (
        b
        and meta.get("sha256", hashlib.sha256(b).hexdigest())
        != hashlib.sha256(b).hexdigest()
    ):
        raise ValueError("sha256")
    return meta, list(read_jobs(url, b, meta["at"])) if b else []


def process(manifest, mirror, archive, out):
    out = Path(out)
    out.mkdir(exist_ok=False)
    cat = catalogue(mirror)
    batches = list(previous(archive))
    groups = defaultdict(Counter)
    for group, urls in manifest["groups"].items():
        for url in urls:
            groups[url][group] += 1
    s = initialize(
        out / "core.db",
        "isolated",
        [],
        json.loads(Path("deploy/holds.json").read_text()),
    )
    checks = []
    pool = {}
    active = {}
    held = []
    for u, group in groups.items():
        key = digest(source_key(u))
        row = dict(
            identity=key,
            groups=group,
            source_sha256=hashlib.sha256(u.encode()).hexdigest(),
        )
        checks.append(row)
        captures = [c for path in manifest["captures"] if (c := capture(path, u))]
        if not captures:
            row["reason"] = "missing"
            continue
        captures.sort(key=lambda c: c[0]["at"])
        meta, rows = captures[-1]
        row.update(http=meta["status"], checked=meta["at"], roles=len(rows))
        if len(rows) != 1:
            row["reason"] = (
                "no unique original"
                if meta["status"] == 200
                else "HTTP " + str(meta["status"])
            )
            continue
        x = rows[0]
        if len(captures) > 1 and len(captures[-2][1]) == 1 and x.get("confidence"):
            assess(x, captures[-2][1][0])
        row.update(
            {
                k: x.get(k)
                for k in (
                    "origin_hash",
                    "town",
                    "application_state",
                    "confidence",
                    "previous_hash",
                    "previous_checked",
                    "valid_until",
                    "published",
                    "portal_expiry",
                    "employer_deadline",
                )
            }
        )
        row.update(
            portal_60=technical_expiry(dict(x, deadline=x.get("portal_expiry"))),
            portal_active=(x.get("valid_until") or 0) > time.time(),
            sha256=x.get("origin_hash"),
        )
        row.update(catalog=list(matches(x, cat)), batches=list(matches(x, batches)))
        if row["portal_active"]:
            active[key] = x
        if x.get("hold"):
            row["reason"] = x["hold"]
        elif x.get("town") not in COMMUNES:
            row["reason"] = "outside principal area"
        elif not (x.get("valid_until") or 0) > time.time():
            row["reason"] = "recheck due"
        elif row["catalog"] or row["batches"]:
            row["reason"] = "receipt or duplicate review"
        elif urlsplit(u).hostname not in (
            "portal.chiletrabajos.cl",
            "www.chiletrabajos.cl",
            "cl.computrabajo.com",
            "cl.indeed.com",
        ):
            row["reason"] = "adapter review"
        elif not x.get("previous_checked"):
            row["reason"] = "second check for export"
        elif key in pool:
            row["reason"] = "duplicate identity"
        else:
            pool[key] = (x, row)
        if row.get("reason"):
            held.append((x, row))
    refs = [
        dict(
            id=k,
            company=x["employer"],
            title=x["title"],
            workCommunes=[x["town"]],
            url=x["url"],
        )
        for k, x in active.items()
    ]
    approved = {}
    for key, (x, row) in pool.items():
        row["within"] = list(matches(x, [a for a in refs if a["id"] != key]))
        if x.get("body_hash"):
            for other, y in active.items():
                if (
                    other != key
                    and x["body_hash"] == y.get("body_hash")
                    and x["town"] == y["town"]
                    and x["employer"] == y["employer"]
                ):
                    row["within"].append(
                        dict(reason="same description", reference=digest(other))
                    )
        if row["within"]:
            row["reason"] = "semantic review"
            held.append((x, row))
            continue
        k = admit(s, x, "C", urlsplit(x["url"]).hostname)
        drain(s)
        row["reason"] = s.job(k)["state"]
        if row["reason"] == "ready":
            approved[k] = x
    for x, row in held:
        if identity(x) not in approved:
            s.add(dict(x, hold=row["reason"]), "C", urlsplit(x["url"]).hostname)
    drain(s)
    if set(approved) != {
        r[0] for r in s.sql("select id from jobs where state='ready'")
    }:
        raise ValueError("unexpected release")
    for r in checks:
        r.setdefault("portal_60", False)
        r.setdefault("portal_active", False)
        r.setdefault("catalog", [])
        r["candidate_for_final_check"] = r["reason"] == "ready"
    shortlist = [dict(x, sha256=x["origin_hash"]) for x in approved.values()]
    if all(r.get("checked") for r in checks):
        record(s, dict(checks=checks, shortlist=shortlist))

    def metrics():
        return {
            k: v["value"]
            for k, v in snapshot(s, "all")["metrics"].items()
            if k
            in (
                "unique",
                "portal_valid",
                "review_shortlist",
                "technical_expiry",
                "ready",
                "received",
                "visible",
                "enabled_apply",
                "current_evidence",
                "ready_sources",
                "discrepancy",
                "today",
                "yesterday",
            )
        }

    before = metrics()
    with destination(out / "catalog.db") as client:
        client.publish(s, limit=len(pool) + 1)
        if not client.reconcile(s):
            raise ValueError("unreconciled catalogue")
        client.publish(s, limit=len(pool) + 1)
    after = metrics()
    confirmed = {k: x for k, x in approved.items() if s.job(k)["state"] == "visible"}
    if len(confirmed) != len(approved):
        raise ValueError("visibility")
    report = dict(
        scope="isolated",
        release=False,
        catalog_generated=mirror["generated_at"],
        catalog_sha256=mirror["fingerprint"],
        catalog_rows=len(cat),
        batch_rows=len(batches),
        before=before,
        after=after,
        checks=checks,
    )
    for filename, data in [
        ("checks", report),
        (
            "batch",
            dict(
                scope="isolated",
                release=False,
                checks=checks,
                shortlist=shortlist,
                offers=[dict(x, core_id=k) for k, x in confirmed.items()],
            ),
        ),
    ]:
        (out / (filename + ".json")).write_text(
            json.dumps(data, ensure_ascii=False, indent=2) + "\n"
        )
    print(before, after)
    for g in manifest["groups"]:
        print(g, Counter(r["reason"] for r in checks for _ in range(r["groups"][g])))
    print(Counter(x["town"] for x in confirmed.values()))


def renew(batch, folder, reader=None):
    """Read only the preselected public originals. No delivery or catalogue access."""
    from .readers import Reader

    if (
        batch.get("scope") != "isolated"
        or batch.get("release") is not False
        or not 1 <= len(batch["offers"]) <= 500
    ):
        raise ValueError("isolated shortlist required")
    reader = reader or Reader()
    folder = Path(folder)
    folder.mkdir(mode=0o700, exist_ok=False)
    urls = []
    for x in batch["offers"]:
        u = x["url"]
        host = urlsplit(u).hostname
        if (
            host
            not in {
                "www.chiletrabajos.cl",
                "portal.chiletrabajos.cl",
                "cl.computrabajo.com",
                "cl.indeed.com",
            }
            or identity(x) != x["core_id"]
            or u in urls
        ):
            raise ValueError("unknown original")
        urls.append(u)
        path = folder / hashlib.sha256(u.encode()).hexdigest()
        if host in reader.paused:
            continue
        try:
            code, body = reader.fetch(u)
        except (OSError, ValueError):
            code, body = 0, b""
        reader.seen.clear()
        if b"Verificando su navegador" in body:
            reader.paused.add(host)
            code, body = "challenge", b""
        if code == 200:
            path.write_bytes(body)
        path.with_suffix(".json").write_text(
            json.dumps(
                dict(
                    url=u,
                    status=code,
                    at=time.time(),
                    sha256=hashlib.sha256(body).hexdigest() if body else None,
                )
            )
        )
    print(
        len(urls), "selected", len(list(folder.glob("*.json"))), "checked or attempted"
    )


if __name__ == "__main__" and sys.argv[1:2] == ["--renew"]:
    renew(json.loads(Path(sys.argv[2]).read_text()), sys.argv[3])
elif __name__ == "__main__":
    process(*[json.loads(Path(x).read_text()) for x in sys.argv[1:3]], *sys.argv[3:])
