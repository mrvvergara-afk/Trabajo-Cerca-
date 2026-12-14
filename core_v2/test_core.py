import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from .store import Store, deadline, midnight


def item(n=1, **fields):
    return dict(
        dict(
            url="https://example.org/ad",
            title="Cargo",
            employer="Empresa",
            unit=str(n),
            town="Angol",
            application=True,
            evidence="original",
            published="2026-12-01",
        ),
        **fields
    )


def ack(k, x):
    return dict(id=k, receipt="ack" + k, public_id="job" + k)


def page(keys, t, version="one"):
    return dict(
        snapshot=version,
        captured=t,
        complete=True,
        totalItems=len(keys),
        items=[
            dict(
                id="job" + k,
                kind="job_offer",
                identity=k,
                workCommunes=["Angol"],
                verified=True,
                active=True,
                review=False,
            )
            for k in keys
        ],
    )


class Lab(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "lab.db"
        self.t = midnight("2026-12-13").timestamp() + 43200
        self.s = Store(self.path, lambda: self.t)
        self.addCleanup(self.s.db.close)

    def prepare(self, n=1, **kw):
        k = self.s.add(item(n, **kw), "D", "source")
        self.s.process(self.s.claim(("extract",)))
        return k

    def test_01_02_identity(self):
        a = self.prepare(1, verified_reference="company/123")
        b = self.prepare(2, verified_reference="company/123")
        self.assertNotEqual(a, b)
        self.assertEqual(
            a,
            self.s.add(
                item(1, url="https://other.org/b", verified_reference="company/123"),
                "A",
                "other",
            ),
        )
        self.assertEqual(self.s.sql("select count(*) from jobs").fetchone()[0], 2)

    def test_03_05_24_race_restart(self):
        self.s.add(item(), "A", "one")

        def worker(_):
            s = Store(self.path, lambda: self.t)
            try:
                return s.claim()
            finally:
                s.db.close()

        with ThreadPoolExecutor(2) as pool:
            taken = list(filter(None, pool.map(worker, range(2))))
        self.assertEqual(len(taken), 1)
        self.t += 61
        fresh = self.s.claim()
        with self.assertRaises(ValueError):
            self.s.process(taken[0])
        self.s.process(fresh)
        self.assertEqual(self.s.job(fresh["id"])["state"], "ready")

    def test_04_rollback(self):
        k = self.s.add(item(), "A", "one")
        self.s.sql(
            "create trigger stop before insert on delivery begin select raise(abort,'stop'); end"
        )
        import sqlite3

        with self.assertRaises(sqlite3.IntegrityError):
            self.s.process(self.s.claim())
        self.assertEqual(self.s.job(k)["state"], "extract")
        self.assertFalse(
            self.s.sql("select * from events where state='approved'").fetchall()
        )

    def test_06_07_10_11_21_22_23(self):
        bad = self.prepare(0)
        self.s.send(self.s.claim(), lambda *_: {})
        self.assertEqual(self.s.job(bad)["state"], "quarantine")
        keys = []
        for i in range(1, 16):
            k = self.prepare(i)
            self.s.send(self.s.claim(), ack)
            keys.append(k)
        self.assertEqual(self.s.job(keys[-1])["state"], "received")
        p = page(keys, self.t)
        for row in p["items"][:12]:
            row["workCommunes"] = ["Purén"]
        self.assertFalse(self.s.reconcile([{**p, "nextCursor": "more"}]))
        self.assertTrue(
            self.s.reconcile(
                [
                    {**p, "items": p["items"][:8], "nextCursor": "more"},
                    {**p, "items": p["items"][8:], "cursor": "more"},
                ]
            )
        )
        self.assertEqual(self.s.job(keys[12])["state"], "visible")
        self.s.add(item(100), "D", "new scan")
        self.assertEqual(
            self.s.sql(
                "select count(*) from checks where result='territory'"
            ).fetchone()[0],
            12,
        )
        self.assertFalse(self.s.reconcile([page(keys, self.t - 1, "stale")]))
        self.assertFalse(self.s.reconcile([p]))
        self.assertEqual(self.s.sql("select count(*) from notices").fetchone()[0], 3)

    def test_08_09_expiry(self):
        k = self.prepare(deadline="2026-12-13")
        r = self.s.claim(ttl=90000)
        self.assertEqual(r["state"], "ready")
        self.t = deadline("2026-12-13")
        self.s.send(r, lambda *_: self.fail())
        self.assertEqual(self.s.job(k)["state"], "expired")
        self.assertEqual(midnight("2026-07-01").utcoffset().total_seconds(), -14400)

    def test_17_18_incomplete(self):
        for i, x in enumerate([dict(employer=""), dict(published=None)]):
            self.assertEqual(self.s.job(self.prepare(i, **x))["state"], "evidence")

    def test_19_20_23_replay(self):
        x = item(batch="b")
        k = self.s.add(x, "D", "source", True)
        self.s.process(self.s.claim())
        calls = {}

        def importer(key, x):
            if key not in calls:
                calls[key] = ack(key, x)
                raise TimeoutError()
            return calls[key]

        importer.isolated = True
        self.s.send(self.s.claim(), importer)
        self.assertIsNone(self.s.claim())
        self.t += 31
        self.s.send(self.s.claim(), importer)
        with self.assertRaises(ValueError):
            self.s.add(x, "D", "source")
        self.assertEqual(k, self.s.add(x, "D", "source", True))
        self.assertTrue(self.s.reconcile([page([k], self.t)]))
        self.assertEqual(self.s.job(k)["state"], "visible")
        self.assertFalse(self.s.sql("select * from notices").fetchall())
        self.assertEqual(len(calls), 1)
