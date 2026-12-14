"""Integration check using existing A and D exports in an isolated temporary directory."""

from pathlib import Path
from tempfile import TemporaryDirectory
import json
from ..shadow import read
from .shadow_worker import Store, poll


def check():
    d = read("automation/motor_d_discovery/territorial_daily.json")
    a = read("automation/motor_a_review/pending.json")
    with TemporaryDirectory() as folder:
        root = Path(folder)
        db = root / "test.db"
        for engine, items in [("D", d["candidates"]), ("A", a["items"])]:
            (root / (engine + ".json")).write_text(
                json.dumps(dict(engine=engine, items=items, at=d["date"]))
            )
        s = Store(db)
        print(poll(s, root))
        print(
            [tuple(r) for r in s.sql("select state,count(*) from jobs group by state")]
        )
        total = s.sql("select count(*) from observations").fetchone()[0]
        print("observations", total)
        assert total > 0
        assert not s.sql(
            "select 1 from jobs where state='ready' and json_extract(item,'$.prior_delivery')=1"
        ).fetchone()
        assert poll(Store(db), root)["files"] == 0
        assert not s.sql("select 1 from notices").fetchone()
        assert not s.sql(
            "select 1 from jobs where historical=0 or state in ('sent','visible')"
        ).fetchone()
        assert s.sql("pragma integrity_check").fetchone()[0] == "ok"


if __name__ == "__main__":
    check()
