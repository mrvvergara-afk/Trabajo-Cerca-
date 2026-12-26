import datetime as dt
import unittest
from pathlib import Path

from automation.chatgpt_recovery_queue import (
    empty, merge, from_coverage, from_alerts, worklist, individual,
    persist, reconcile_queue, CheckpointConflict,
)
from automation.test_chatgpt_recovery import NOW, EMPTY_INDEX, catalog, proposed, current_row

BNE = "https://www.bne.gob.cl/ofertas/1609574"
CT = "https://www.chiletrabajos.cl/trabajo/3950844"
INDEED = "https://cl.indeed.com/viewjob?jk=99226efd36581d23&tracking=private"


def obs(url=BNE, **changes):
    return {"url": url, "observed_at": NOW.isoformat(), "channel": "coverage",
            "source": "bne", "outcome": "discovered_only", **changes}


class QueueTests(unittest.TestCase):
    def test_same_id_distinct_tracking_idempotent(self):
        q = merge(empty(), [obs(), obs(BNE + "?utm_source=x&token=secret")], NOW)
        self.assertEqual(len(q["events"]), 1)
        self.assertNotIn("secret", str(q))

    def test_alert_never_renews_or_marks_verified(self):
        q = merge(empty(), from_alerts({"version": 1, "urls": [INDEED]}, NOW), NOW)
        later = NOW + dt.timedelta(days=1)
        self.assertEqual(q, merge(q, from_alerts({"version": 1, "urls": [INDEED]}, later), later))
        self.assertEqual(q["events"][0]["outcome"], "discovered_only")
        self.assertNotIn("private", str(q))
        with self.assertRaises(ValueError):
            merge(q, [obs(channel="authorized_alert", outcome="verified_candidate")], NOW)

    def test_reject_indexes_aggregator_private_hosts(self):
        for u in ("https://bne.gob.cl/ofertas", "https://www.opcionempleo.cl/trabajo-x",
                  "https://cl.indeed.com/viewjob?jk=abc", "https://evil.indeed.com/viewjob?jk=99226efd36581d23"):
            with self.subTest(u=u), self.assertRaises(ValueError):
                individual(u)

    def test_coverage_alternatives_survive_blocked_index(self):
        c = {"schema_version": 1, "sources": [{"source_id": "bne", "status": "blocked",
             "checked_at": NOW.isoformat(), "evidence_url": "https://bne.gob.cl/ofertas",
             "alternatives": [{"url": CT}]}], "discovery": []}
        q = merge(empty(), from_coverage(c, NOW), NOW)
        self.assertEqual(worklist(q, NOW)["unique_candidates"], 1)

    def test_rediscovery_does_not_reset_backoff(self):
        q = merge(empty(), [obs(), obs(channel="public_reader", outcome="blocked")], NOW)
        later = NOW + dt.timedelta(hours=1)
        q = merge(q, [obs(observed_at=later.isoformat())], later)
        self.assertEqual(worklist(q, later)["due"], 0)
        self.assertEqual(worklist(q, NOW + dt.timedelta(hours=25))["due"], 1)

    def test_stale_mirror_cannot_erase_discovery(self):
        q = merge(empty(), [obs()], NOW)
        c = catalog([current_row()])
        c["generated_at"] = "2026-12-19T10:00:00Z"
        with self.assertRaises(ValueError):
            reconcile_queue(q, [proposed()], c, EMPTY_INDEX, Path("."), NOW)
        self.assertEqual(worklist(q, NOW)["unique_candidates"], 1)

    def test_real_gate_flags_duplicate_or_territory_not_published(self):
        q = merge(empty(), [obs()], NOW)
        q, report = reconcile_queue(q, [proposed()], catalog([current_row()]),
            EMPTY_INDEX, Path("."), NOW)
        self.assertEqual(report["publication_confirmed"], 0)
        self.assertEqual(report["decisions"][0]["status"], "territorial_review")
        self.assertEqual(q["events"][-1]["outcome"], "possible_duplicate")

    def test_cas_conflict_preserves_concurrent_observations(self):
        state = [empty(), "a"]
        calls = []
        def read():
            return state[0], state[1]
        def write(sha, data):
            calls.append(sha)
            if len(calls) == 1:
                state[:] = [merge(state[0], [obs(CT)], NOW), "b"]
                raise CheckpointConflict()
            state[:] = [data, "c"]
            return "c"
        result, sha = persist(read, write, [obs()], NOW)
        self.assertEqual(sha, "c")
        self.assertEqual(worklist(result, NOW)["unique_candidates"], 2)
        self.assertEqual(calls, ["a", "b"])

    def test_invalid_fields_and_future_timestamps(self):
        for row in (obs(email="private"), obs(observed_at=(NOW + dt.timedelta(hours=1)).isoformat())):
            with self.assertRaises(ValueError):
                merge(empty(), [row], NOW)


if __name__ == "__main__":
    unittest.main()
