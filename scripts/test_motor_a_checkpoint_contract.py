import unittest
from pathlib import Path

class RadarCheckpointContractTests(unittest.TestCase):
    def test_operational_writer_uses_current_main_not_delayed_event_sha(self):
        workflow=(Path(__file__).resolve().parents[1]/".github/workflows/radar.yml").read_text()
        scan=workflow.split("\n  scan:\n",1)[1]
        self.assertIn("github.ref == 'refs/heads/main'",scan.split("permissions:",1)[0])
        self.assertIn("ref: refs/heads/main",scan.split("python scripts/radar.py",1)[0])
        self.assertIn("fetch-depth: 0",scan.split("python scripts/radar.py",1)[0])
        self.assertIn("git rebase --abort",scan)
        self.assertNotIn("git push --force",scan)
        self.assertIn("MOTOR_A_HANDOFF_REBASE_CONFLICT",scan)
        self.assertIn("if: success() && github.ref == 'refs/heads/main'",scan)
        self.assertIn("github.event.pull_request.number || 'main'",workflow)

if __name__=="__main__":unittest.main()
