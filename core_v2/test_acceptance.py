from . import test_core
from .test_core import ack, page, item
from .metrics import snapshot, observe
from .backup import copy
from .store import Store
import unittest


class Acceptance(unittest.TestCase):
    setUp = test_core.Lab.setUp
    prepare = test_core.Lab.prepare

    def test_25_backup(self):
        k = self.prepare()
        backup = self.path.with_suffix(".copy")
        restore = self.path.with_suffix(".restored")
        proof = copy(self.path, backup)
        with self.assertRaises(ValueError):
            copy(backup, restore, "bad")
        with self.assertRaises(FileExistsError):
            copy(backup, self.path, proof)
        copy(backup, restore, proof)
        replica = Store(restore)
        self.addCleanup(replica.db.close)
        self.assertEqual(dict(replica.job(k)), dict(self.s.job(k)))
        self.assertEqual(
            list(replica.sql("select * from events")),
            list(self.s.sql("select * from events")),
        )

    def test_26_cohort_catalog(self):
        def report():
            return snapshot(self.s)

        def metric(key):
            return report()["metrics"][key]["value"]

        self.assertIsNone(metric("visible"))
        k = self.prepare()
        self.s.add(item(), "D", "source")
        self.assertEqual(metric("duplicates"), 0)  # exact replay is idempotent
        self.s.add(item(), "A", "second")
        self.assertEqual(metric("unique"), 1)
        self.assertEqual(metric("duplicates"), 1)
        self.assertEqual(metric("received"), 0)
        self.s.send(self.s.claim(), ack)
        self.assertEqual(metric("received"), 1)
        self.assertEqual(metric("visible"), 0)
        self.t += 10
        self.s.reconcile([page([k], self.t)])
        self.assertEqual(metric("visible"), 1)
        self.assertEqual(metric("conversion"), 1)
        self.assertEqual(metric("latency"), 10)
        self.assertEqual(report()["details"][0]["events"][-1]["state"], "visible")
        self.assertEqual(
            self.s.sql("select link from notices").fetchone()[0], "/?listing=job" + k
        )
        self.t += 5
        self.s.reconcile([page([], self.t, "second")])
        self.assertEqual(metric("visible"), 0)
        self.assertEqual(report()["status"], "CRITICAL")
        self.assertEqual(metric("discrepancy"), 1)
        self.t += 86401
        self.assertIsNone(metric("unique"))
        self.assertEqual(snapshot(self.s, "48h")["metrics"]["unique"]["value"], 1)

    def test_26_no_double_count(self):
        for i, status in enumerate(["blocked", "useful", "unattempted"]):
            for town in ["Angol", "Purén"]:
                self.s.sql(
                    "insert into scans values(?,?,?,?,?,?)",
                    ("run", "A", str(i), town, self.t, status),
                )
        for _ in range(2):
            observe(self.s, "r", self.t, "A", "clicks", 6, "audit")
        with self.assertRaises(ValueError):
            observe(self.s, "r", self.t, "A", "clicks", 7, "audit")
        m = snapshot(self.s)["metrics"]
        self.assertEqual(m["coverage"]["value"], 1 / 3)
        self.assertEqual(m["clicks"]["value"], 6)
        self.assertIsNone(m["campaigns"]["value"])
        self.assertIsNone(m["availability"]["value"])

    def test_review_conflicts(self):
        k = self.prepare(published=None)
        self.s.refresh(k, item())
        self.s.process(self.s.claim())
        self.assertEqual(self.s.job(k)["state"], "ready")
        self.assertEqual(snapshot(self.s)["metrics"]["autonomy"]["value"], 0)
        other = self.prepare(url="https://other.org/job")
        self.assertEqual(self.s.job(other)["state"], "evidence")

    def test_private_api(self):
        import json
        from .service import service
        import time
        self.t = time.time()  # Private API reads a rolling 24h window on the host clock.

        self.prepare()
        key = "k" * 32
        serve = service(self.path, key)
        env = {"REQUEST_METHOD": "GET", "PATH_INFO": "/api/admin/core-v2/metrics"}
        codes = []

        def call():
            return json.loads(serve(env, lambda code, h: codes.append(code))[0])

        self.assertEqual(call(), {})
        env["HTTP_AUTHORIZATION"] = "Bearer " + key
        self.assertEqual(call()["metrics"]["unique"]["value"], 1)
        self.assertEqual(codes, ["403 Forbidden", "200 OK"])

    def test_authorized_inputs(self):
        from .inputs import scan, summary, postings, cycle
        from datetime import datetime, timezone
        import json

        ts = datetime.fromtimestamp(self.t, timezone.utc).isoformat()
        summary(
            self.s,
            dict(
                updatedAt=ts,
                growth=dict(
                    activeCampaigns=2, advertiserLeadsPartial=True, advertiserLeads=8
                ),
            ),
        )
        m = snapshot(self.s)["metrics"]
        self.assertEqual(m["campaigns"]["value"], 2)
        self.assertIsNone(m["requests"]["value"])
        scan(
            self.s,
            "run",
            "C",
            self.t,
            {"a": ["Angol"], "b": ["Angol"], "c": ["Angol"]},
            {
                "a": dict(http=200, useful=True, evidence="verified"),
                "b": dict(http=403, useful=True),
            },
        )
        self.assertEqual(snapshot(self.s)["metrics"]["coverage"]["value"], 1 / 3)
        doc = {
            "@type": "JobPosting",
            "identifier": {"value": 123},
            "jobLocation": {"address": {"addressLocality": "Angol"}},
            "title": "Analista",
            "hiringOrganization": {"name": "Empresa"},
            "datePosted": "2026-12-10",
            "directApply": True,
        }
        raw = '<script type="application/ld+json">' + json.dumps(doc) + "</script>"
        (job,) = postings(raw, "https://example.org/123")
        key = self.s.add(job, "A", "a")
        self.assertTrue(cycle(self.s, ack, lambda: [page([key], self.t)]))
        self.assertEqual(snapshot(self.s)["metrics"]["conversion"]["value"], 1)

    def test_replay_cannot_requeue_a_known_delivery(self):
        k = self.s.add(item(), "D", "scan", True)
        self.s.add(item(batch="b", prior_delivery=True), "D", "history", True)
        self.s.process(self.s.claim())
        self.assertEqual(self.s.job(k)["state"], "evidence")
        self.assertIsNone(self.s.claim())
        self.assertIsNone(snapshot(self.s, "all", True)["metrics"]["visible"]["value"])

    def test_native_alias_and_ambiguous_portal(self):
        x = "https://www.chiletrabajos.cl/trabajo/test-3925963"
        y = "https://www.chiletrabajos.cl/trabajo/3925963"
        first = self.s.add(item(url=x, unit="chiletrabajos:3925963"), "D", "a")
        self.assertEqual(first, self.s.add(item(url=y, unit=None), "A", "b"))

    def test_quarantine_and_progress(self):
        k = self.prepare()

        def offline(*args):
            raise ConnectionError()

        for _ in range(5):
            self.s.send(self.s.claim(), offline)
            self.t += 4000
        self.assertIsNone(self.s.claim())
        self.assertEqual(self.s.job(k)["state"], "quarantine")
        self.assertEqual(snapshot(self.s)["status"], "CRITICAL")
        self.assertEqual(self.s.job(self.prepare(2))["state"], "ready")

    def test_duplicate_visible_identity_and_catalog_outage(self):
        from .inputs import cycle

        k = self.prepare()
        self.s.send(self.s.claim(), ack)
        p = page([k], self.t)
        p["items"].append(dict(p["items"][0], id="another"))
        p["totalItems"] = 2
        self.s.reconcile([p])
        self.assertEqual(snapshot(self.s)["details"][0]["check"]["result"], "duplicate")
        self.assertEqual(snapshot(self.s)["metrics"]["visible"]["value"], 0)
        self.t += 1
        self.assertTrue(cycle(self.s, ack, lambda: [page([k], self.t, "next")]))

        def outage():
            raise TimeoutError()

        self.assertFalse(cycle(self.s, ack, outage))
        self.assertEqual(snapshot(self.s)["status"], "CRITICAL")
        self.assertEqual(self.s.job(k)["state"], "visible")
