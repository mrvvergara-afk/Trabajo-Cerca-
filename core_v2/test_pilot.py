import hashlib, io, json, tempfile, unittest, time
from pathlib import Path
from .daemon import initialize, process, receive
from .readers import read_jobs
from .pilot import upload, sample
from .metrics import snapshot


class Pilot(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.root = Path(d.name)
        self.s = initialize(self.root / "core.db", "shadow", [], [])
        self.addCleanup(self.s.db.close)

    def test_document_digest(self):
        raw = b"%PDF-fixture"
        key = hashlib.sha256(raw).hexdigest()
        for _ in range(2):
            self.assertEqual(
                upload(self.root, key, io.BytesIO(raw), len(raw))["sha256"], key
            )
        with self.assertRaises(ValueError):
            upload(self.root, key, io.BytesIO(b"no"), 2)

    def test_separate_workers(self):
        for e in "BC":
            receive(self.s, e, "1", [dict(url="https://example.org/" + e)])
        process(self.s, False)
        self.assertEqual(
            self.s.sql("select engine from inbox where state='queued'").fetchone()[0],
            "B",
        )
        process(self.s, True)
        self.assertEqual(
            self.s.sql("select count(*) from inbox where state='processed'").fetchone()[
                0
            ],
            2,
        )

    def test_telemetry(self):
        values = sample(self.s, self.root, self.root, False)
        for window in ("24h", "48h", "7d", "30d", "all"):
            report = snapshot(self.s, window)
            self.assertEqual(report["status"], "CRITICAL")
            self.assertEqual(
                report["metrics"]["storage_pct"]["value"], values["storage_pct"]
            )
            self.assertIsNone(report["metrics"]["backup_age_hours"]["value"])
            self.assertIsNone(report["metrics"]["visible"]["value"])

    def test_explicit_worksite(self):
        for description, expected in [
            ("Integrarse al equipo de trabajo en Victoria", "Victoria"),
            ("Con disponibilidad para viajar", "Temuco"),
        ]:
            job = {
                "@type": "JobPosting",
                "title": "Analista Victoria",
                "description": description,
                "jobLocation": {"address": {"addressLocality": "Temuco"}},
                "datePosted": "2026-12-10",
                "validThrough": "2027-01-01",
                "hiringOrganization": {"name": "Ejemplo"},
            }
            raw = (
                '<script type="application/ld+json">' + json.dumps(job) + "</script>"
            ).encode()
            (row,) = read_jobs(
                "https://www.chiletrabajos.cl/trabajo/test-1234567", raw, time.time()
            )
            self.assertEqual(row["town"], expected)
            if expected == "Temuco":
                self.assertEqual(row["hold"], "territory conflict")
