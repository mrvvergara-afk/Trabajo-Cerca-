"""One public original through the coordinator and a separate loopback catalogue."""

import sys, json
from pathlib import Path
from .daemon import initialize, crawl
from .isolated import destination
from .metrics import snapshot
from .readers import Reader
from .backup import copy
from .store import Store


def run(root, url, town, reader=None):
    entry = dict(id="public-detail", url=url, towns=[town], engine="C")
    db = root / "core.db"
    s = initialize(
        db, "isolated", [entry], json.loads(Path("deploy/holds.json").read_text())
    )
    reader = reader or Reader()
    crawl(s, reader)
    s.sql("update sources set due=0")
    crawl(s, reader)
    rows = s.sql("select * from jobs").fetchall()
    if len(rows) != 1 or rows[0]["town"] != town or rows[0]["state"] != "ready":
        raise ValueError("no unique eligible vacancy")
    with destination(root / "catalog.db") as client:
        client.publish(s)
        assert s.job(rows[0]["id"])["state"] == "received"
        assert client.reconcile(s)
        client.publish(s)
    assert s.job(rows[0]["id"])["state"] == "visible"
    report = snapshot(s, "all")
    checksum = copy(db, root / "backup.db")
    copy(root / "backup.db", root / "restore.db", checksum)
    restored = Store(root / "restore.db", readonly=True)
    assert restored.job(rows[0]["id"])["state"] == "visible"
    assert restored.sql("select count(*) from delivery").fetchone()[0] == 1
    x = json.loads(rows[0]["item"])
    print(
        json.dumps(
            dict(
                scope="loopback only",
                area=x.get("area", "primary"),
                date=x["published"],
                town=x["town"],
                origin=x["origin_hash"],
                metrics={
                    k: report["metrics"][k]["value"]
                    for k in ("unique", "received", "visible", "conversion", "latency")
                },
            )
        )
    )


if __name__ == "__main__":
    root = Path(sys.argv[1])
    root.mkdir(mode=0o700, exist_ok=False)
    run(root, sys.argv[2], sys.argv[3])
