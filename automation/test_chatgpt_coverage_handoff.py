import unittest

from automation.audit_chatgpt_coverage import COMMUNES
from automation.chatgpt_coverage_handoff import report_handoff


class HandoffTests(unittest.TestCase):
    inventory = {"count": 1, "target_communes": sorted(COMMUNES),
                 "sources": [{"key": "registered", "url": "https://example.invalid/a", "scan_wave": 5}],
                 "discovery_targets": [{"key": "discovery"}]}
    day = "2026-12-03"

    def row(self, **changes):
        return {**{"source_id": "registered", "url": "https://example.invalid/a", "scan_wave": 5,
                   "status": "failed", "checked_at": "2026-12-04T00:30:00Z"}, **changes}

    def report(self, sources, discovery=()):
        return report_handoff(self.inventory, {"schema_version": 1, "date": self.day,
                                               "sources": sources, "discovery": list(discovery)},
                              self.day, staging_ref="source-blob")

    def test_timezones_and_attempts_do_not_imply_reads_or_publications(self):
        got = self.report([self.row()])
        self.assertEqual(got["audit"]["effective_reads"], 0)
        self.assertEqual(got["audit"]["attempted"], 1)
        self.assertEqual(got["audit"]["publication_confirmed"], 0)
        self.assertEqual(got["staging_ref"], "source-blob")

    def test_unknown_discovery_and_wrong_source_row_do_not_gain_coverage(self):
        got = self.report([self.row(url="https://example.invalid/wrong"),
                           self.row(checked_at="2026-12-04T03:05:00Z"),
                           self.row(scan_wave=4), None],
                          [self.row(source_id="untracked")])
        self.assertEqual(got["audit"]["recorded_sources"], 0)
        self.assertEqual(got["audit"]["discovery_recorded_unique"], 0)
        self.assertEqual({r["reason"] for r in got["excluded_staging_rows"]},
                         {"inventory_url_mismatch", "invalid_chile_attempt_timestamp",
                          "inventory_wave_mismatch", "unregistered_inventory_key"})

    def test_retries_compared_as_instants_not_locale_strings(self):
        got = self.report([self.row(checked_at="2026-12-03T21:30:00-03:00"),
                           self.row(checked_at="2026-12-04T01:00:00Z", status="checked_found")])
        self.assertEqual(got["audit"]["attempted"], 1)
        self.assertEqual(got["audit"]["effective_reads"], 1)

    def test_emit_both_audit_formats_without_inventing_new_timestamp(self):
        got=self.report([self.row(checked_at="2026-12-04T01:00:00Z", status="checked_found"),
                         self.row(checked_at="2026-12-04T01:15:00Z", status="failed")])
        env=got["validated_coverage"]
        self.assertEqual(env["run_at"],"2026-12-04T01:15:00.000000+00:00")
        self.assertEqual(env["source_results"][1]["attempted_at"],env["sources"][1]["checked_at"])
        self.assertFalse(env["coverage_complete"])
        self.assertEqual(env["publication_confirmed"],0)
        empty=self.report([self.row(status="not_attempted")])["validated_coverage"]
        self.assertIsNone(empty["run_at"])

    def test_candidate_or_publication_payload_is_refused(self):
        with self.assertRaisesRegex(ValueError, "staging_not_coverage_only"):
            report_handoff(self.inventory, {"schema_version": 1, "date": self.day,
                                            "sources": [], "publication_confirmed": 3},
                           self.day, staging_ref="blob-a")


if __name__ == "__main__":
    unittest.main()
