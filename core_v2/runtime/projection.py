"""Project local journal receipts into the historical metrics partition only."""

import hashlib, json, re, math, sys
from ..store import Store
from ..metrics import COUNTERS, GAUGES, ENGINES


def project(s, historical=True):
    n = 0
    with s.tx():
        s.sql(
            "create table if not exists metric_offsets(name text primary key, pos integer not null)"
        )
        s.sql("insert or ignore into metric_offsets values('facts',0)")
        for pos, raw, receipt in s.sql(
            "select rowid,event,receipt from tc_v2_events where rowid>(select pos from metric_offsets where name='facts') and kind='measurement' order by rowid limit 500"
        ):
            e = json.loads(raw)
            r = json.loads(receipt)
            m = e["payload"]
            key = m["key"]
            if (
                not re.fullmatch("[0-9a-f]{64}", key)
                or e["kind"] != "measurement"
                or e["revision"] != 1
                or r["revision"] != 1
                or r["fingerprint"] != hashlib.sha256(raw.encode()).hexdigest()
            ):
                raise ValueError("journal integrity")
            stream = hashlib.sha256(json.dumps(key).encode()).hexdigest()
            if e["stream"] != stream or r["stream"] != stream or r["id"] != stream:
                raise ValueError("journal identity")
            engine = m["engine"]
            if engine not in (
                *ENGINES,
                "audience",
                "commercial",
                "house",
                "notifications",
            ):
                raise ValueError("engine")
            metric = m["metric"]
            if metric.startswith("last_"):
                metric = engine + "_" + metric
            if metric not in COUNTERS | GAUGES:
                raise ValueError("metric")
            at = m["at"]
            if (
                at != e["at"]
                or not math.isfinite(at)
                or at > s.now()
                or type(m["value"]) != int
                or m["value"] < 0
            ):
                raise ValueError("value")
            row = (key, at, engine, metric, m["value"], r["fingerprint"])
            old = s.sql("select * from facts where key=?", (key,)).fetchone()
            if old and tuple(old) != row:
                raise ValueError("conflicting fact")
            n += s.sql("insert or ignore into facts values(?,?,?,?,?,?)", row).rowcount
            s.sql("insert or ignore into inputs values(?,?)", (key,int(historical)))
            s.sql("update metric_offsets set pos=? where name='facts'", (pos,))
    return n


if __name__ == "__main__":
    print(project(Store(sys.argv[1])))
