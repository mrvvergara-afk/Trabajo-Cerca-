"""Replay original bytes through the normal scheduler. Local destination only."""

import json, hashlib, sys, time
from pathlib import Path
from collections import Counter
from .daemon import initialize, crawl
from .store import canonical_url
from .isolated import destination
from .metrics import snapshot
from urllib.parse import urlsplit


def run(root, folders, extend=False):
    if extend:
        if root.is_symlink() or not all(
            (root / n).is_file() and not (root / n).is_symlink()
            for n in ("proof.json", "core.db", "catalog.db")
        ):
            raise ValueError("isolated field run required")
    else:
        root.mkdir(mode=0o700, exist_ok=False)
    files = {}
    exact = {}
    for folder in folders:
        for path in sorted(Path(folder).glob("*.json")):
            meta = json.loads(path.read_text())
            u = meta["url"]
            if path.stem != hashlib.sha256(u.encode()).hexdigest():
                raise ValueError("cache key")
            exact.setdefault(u, (path.with_suffix(""), meta))
            files.setdefault(canonical_url(u), (path.with_suffix(""), meta))
    seen = json.loads((root / "proof.json").read_text()) if extend else {}

    class Cache:
        def fetch(self, url):
            p, m = exact.get(url, files[canonical_url(url)])
            if (
                m["url"] != url
                and urlsplit(m["url"]).hostname != urlsplit(url).hostname
            ):
                raise ValueError("different host")
            b = p.read_bytes() if m["status"] == 200 else b""
            if m.get("sha256") and m["sha256"] != hashlib.sha256(b).hexdigest():
                raise ValueError("cache integrity")
            seen[url] = hashlib.sha256(b).hexdigest() if b else str(m["status"])
            return (m["status"] if type(m["status"]) == int else 0), b

    entries = [
        x
        for x in json.load(open("deploy/sources.json"))
        if x["url"] in exact
        and "links" in x
        and "/ofertas-de-trabajo/" not in x["url"]
        and not ("chiletrabajos.cl/trabajo/" in x["url"])
    ]
    if not entries:
        raise ValueError("No registered originals")
    db = initialize(
        root / "core.db", "isolated", entries, json.load(open("deploy/holds.json"))
    )
    if extend:
        with db.tx():
            for url in set(exact) - set(seen):
                db.sql(
                    "update sources set due=0 where url=? and due<1e30 and json_extract(entry,'$.registered') is null",
                    (canonical_url(url),),
                )
    for _ in range(4):
        due = [
            r[0] for r in db.sql("select url from sources where due<=?", (db.now(),))
        ]
        available = set(due) & files.keys()
        if not available:
            break
        with db.tx():
            for u in set(due) - available:
                db.sql("update sources set due=? where url=?", (db.now() + 3600, u))
        crawl(db, Cache(), len(available))
    counts = Counter()
    for j in db.sql("select * from jobs"):
        x = json.loads(j["item"])
        counts[(urlsplit(x["url"]).hostname, j["state"])] += 1
        if j["state"] == "ready":
            print(
                "READY",
                j["town"],
                x["published"],
                x["title"],
                x["employer"],
                x["url"],
                x["origin_hash"],
            )
    print("READ", len(entries), len(seen), "RESULTS", counts)
    print(
        "ISSUES",
        [
            tuple(r)
            for r in db.sql(
                "select json_extract(result,'$.error'),count(*) from runs where json_extract(result,'$.error') is not null group by 1"
            )
        ],
    )
    (root / "proof.json").write_text(json.dumps(seen))
    with destination(root / "catalog.db") as client:
        # v99 accepts the primary territory only. Keep complementary rows for review.
        with db.tx():
            for j in db.sql("select id,item from jobs where state='ready'").fetchall():
                if json.loads(j["item"]).get("area") == "complementary":
                    db._move(
                        j["id"], "quarantine", "outside v99 primary contract", j["id"]
                    )
        n = db.sql("select count(*) from jobs where state='ready'").fetchone()[0]
        prior = db.sql("select count(*) from jobs where state='visible'").fetchone()[0]
        client.publish(db, limit=n)
        assert (
            db.sql("select count(*) from jobs where state='received'").fetchone()[0]
            == n
        )
        assert client.reconcile(db)
        client.publish(db, limit=n)
        assert (
            db.sql("select count(*) from jobs where state='visible'").fetchone()[0]
            == prior + n
        )
        print("RECONCILE", n, "PREVIOUS", prior)
    rows = []
    for j in db.sql("select id,item from jobs where state='visible'"):
        x = json.loads(j["item"])
        rows.append(
            dict(
                id_fuente=j["id"],
                cargo=x["title"],
                empresa=x["employer"],
                comunas=[x["town"]],
                ubicacion_trabajo=x["town"],
                url_original=x["url"],
                fecha_publicacion=x["published"],
                fecha_cierre=x["deadline"][:10],
                justificacion="Core V2",
            )
        )
    (root / "parser-input.json").write_text(json.dumps(rows))
    report = snapshot(db, "all")
    print(
        {
            k: report["metrics"][k]["value"]
            for k in (
                "unique",
                "ready",
                "received",
                "visible",
                "conversion",
                "today",
                "yesterday",
                "blocked",
                "pending",
            )
        }
    )
    print(
        "VISIBLE",
        [
            tuple(r)
            for r in db.sql(
                "select town,count(*) from jobs where state='visible' group by town"
            )
        ],
    )


def capture(folder, host, limit):
    """Only registered listings and their own public detail links, no external redirects."""
    from .readers import Reader
    import tempfile
    from .readers import visit

    if not 1 <= limit <= 100:
        raise ValueError("limit")
    entries = [
        x
        for x in json.load(open("deploy/sources.json"))
        if urlsplit(x["url"]).hostname == host
        and x.get("links")
        and "/ofertas-de-trabajo/" not in x["url"]
    ]
    if not entries:
        raise ValueError("registered host required")
    folder.mkdir(mode=0o700, exist_ok=False)

    class Record(Reader):
        def fetch(self, u):
            status, b = super().fetch(u)
            file = folder / hashlib.sha256(u.encode()).hexdigest()
            if status == 200:
                file.write_bytes(b)
            file.with_suffix(".json").write_text(
                json.dumps(
                    dict(
                        url=u,
                        status=status,
                        at=time.time(),
                        sha256=hashlib.sha256(b).hexdigest(),
                    )
                )
            )
            self.seen.clear()
            return status, b

    reader = Record()
    with tempfile.TemporaryDirectory() as tmp:
        s = initialize(Path(tmp) / "core.db", "isolated", entries, [])
        for x in entries:
            if host in reader.paused:
                break
            try:
                visit(s, x, reader)
            except (OSError, ValueError) as err:
                print(x["id"], type(err).__name__)
        for row in s.sql(
            "select entry from sources where json_extract(entry,'$.registered') is null order by rowid limit ?",
            (limit,),
        ):
            if host in reader.paused:
                break
            x = json.loads(row[0])
            try:
                reader.fetch(x["url"])
            except (OSError, ValueError) as err:
                print(x["id"], type(err).__name__)


if __name__ == "__main__":
    if sys.argv[1] == "capture":
        capture(Path(sys.argv[2]), sys.argv[3], int(sys.argv[4]))
    elif sys.argv[1] == "extend":
        run(Path(sys.argv[2]), sys.argv[3:], True)
    else:
        run(Path(sys.argv[1]), sys.argv[2:])
