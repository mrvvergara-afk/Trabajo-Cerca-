import json, unittest, tempfile
from pathlib import Path
from .runtime.shadow_worker import poll
from .store import Store, deadline
from .inputs import postings


class Worker(unittest.TestCase):
    def test_resume(self):
        with tempfile.TemporaryDirectory() as tmp:
            box = Path(tmp)
            s = Store(box / "shadow.db")
            url = "https://www.chiletrabajos.cl/trabajo/cargo-123456"

            def send(name, engine, *items):
                (box / name).write_text(
                    json.dumps(
                        dict(engine=engine, at="2025-03-03T00:00:00Z", items=items)
                    )
                )
                return poll(s, box)

            self.assertEqual(
                send("1.json", "C", {}, dict(url=url, label="Cargo"))["errors"], 1
            )
            self.assertEqual(s.sql("select state from jobs").fetchone()[0], "evidence")
            role = {
                "@type": ["Thing", "JobPosting"],
                "identifier": {"value": "123456"},
                "title": "Cargo",
                "hiringOrganization": {"name": "Empresa"},
                "directApply": True,
                "datePosted": "2025-03-01T12:00:00-03:00",
                "jobLocation": [{"address": {"addressLocality": "pureN"}}],
            }
            html = (
                '<script type = "application/ld+json">' + json.dumps(role) + "</script>"
            )
            self.assertEqual(list(postings(html, url))[0]["town"], "Purén")
            self.assertEqual(
                send("2.json", "HTML", dict(url=url, status=200, html=html))["errors"],
                0,
            )
            self.assertEqual(s.sql("select state from jobs").fetchone()[0], "ready")
            self.assertEqual(poll(Store(box / "shadow.db"), box)["files"], 0)
            self.assertEqual(s.sql("select count(*) from notices").fetchone()[0], 0)

            later = url.replace("123456", "123457")
            self.assertEqual(
                send(
                    "3.json",
                    "HTML",
                    dict(
                        url=later,
                        status=200,
                        html=html.replace("123456", "123457").replace(
                            "Empresa", "Otra Empresa"
                        ),
                    ),
                )["deferred"],
                1,
            )
            send("4.json", "B", dict(url=later, title="Cargo", status="ocr"))
            self.assertEqual(poll(s, box)["deferred"], 0)
            self.assertEqual(
                s.sql("select count(*) from jobs where state='ready'").fetchone()[0], 2
            )

    def test_offset(self):
        self.assertEqual(
            deadline("2026-01-01T12:00:00-03:00"), deadline("2026-01-01T15:00:00Z")
        )
        with self.assertRaises(ValueError):
            deadline("2026-01-01T12:00:00")


class Catalog(unittest.TestCase):
    def test_visibility(self):
        from .runtime.catalog import pages
        from .test_core import item, ack

        with tempfile.TemporaryDirectory() as tmp:
            s = Store(Path(tmp) / "shadow.db", clock=lambda: 1800000000)
            url = "https://www.chiletrabajos.cl/trabajo/oferta-123456"
            box = Path(tmp)
            role = {
                "@type": "JobPosting",
                "identifier": "123456",
                "title": "Cargo",
                "hiringOrganization": {"name": "Empresa"},
                "jobLocation": {"address": {"addressLocality": "Angol"}},
                "datePosted": "2026-12-01",
                "directApply": True,
            }
            html = (
                '<script type="application/ld+json">' + json.dumps(role) + "</script>"
            )
            for i, (engine, row) in enumerate(
                [
                    ("A", dict(url=url, title_hint="Cargo")),
                    ("HTML", dict(url=url, html=html, status=200)),
                ]
            ):
                (box / f"{i}.json").write_text(
                    json.dumps(
                        dict(engine=engine, at="2026-12-05T00:00:00Z", items=[row])
                    )
                )
            self.assertEqual(poll(s, box)["errors"], 0)
            k = s.sql("select id from jobs where state='ready'").fetchone()[0]

            def importer(k, x):
                return ack(k, x)

            importer.isolated = True
            s.send(s.claim(), importer)
            pid = "job" + k
            r = dict(
                id=pid,
                kind="job_offer",
                url=url,
                workCommunes=["Angol"],
                title="Cargo",
                company="Empresa",
                verified=True,
                active=True,
                review=False,
            )
            p = dict(cursor=None, items=[r], hasMore=False, totalItems=1)
            c = dict(
                manifestId="v99",
                manifestAfter="v99",
                captured=s.now(),
                pageCount=1,
                itemCount=1,
                pages=[p],
                details={pid: dict(item=r)},
            )
            for change in [
                dict(details={pid: dict(item=dict(r, active=False))}),
                dict(manifestAfter="other"),
                dict(pages=[dict(p, degraded=True)]),
                dict(pages=[dict(p, hasMore=True)]),
            ]:
                with self.assertRaises(ValueError):
                    pages(s, {**c, **change})
            self.assertEqual(s.job(k)["state"], "received")
            self.assertTrue(s.reconcile(pages(s, c)))
            self.assertEqual(s.job(k)["state"], "visible")
            self.assertFalse(s.sql("select 1 from notices").fetchone())


class Receipts(unittest.TestCase):
    def test_exact_blobs(self):
        from .runtime.catalog import receipt_map
        import hashlib

        for engine, folder, field in [
            ("D", "motor_d_ready", "sha"),
            ("CHATGPT", "chatgpt_ready", "batchSha"),
        ]:
            root = Path("automation") / folder
            files = json.loads((root / "index.json").read_text())["batches"]
            self.assertTrue(files)
            for entry in files:
                raw = (root / entry["file"]).read_bytes()
                b = json.loads(raw)
                sha = hashlib.sha1(
                    b"blob " + str(len(raw)).encode() + b"\0" + raw
                ).hexdigest()
                receipt = dict(
                    id=b["batch_id"],
                    batchId=b["batch_id"],
                    results=[
                        dict(id=x["id_fuente"], status="already_imported_id")
                        for x in b["offers"]
                    ],
                )
                receipt[field] = sha
                result = receipt_map(engine, raw, receipt)
                self.assertTrue(all(not r["public_id"] for r in result.values()))
                with self.assertRaises(ValueError):
                    receipt_map(engine, raw + b" ", receipt)
                with self.assertRaises(ValueError):
                    receipt_map(engine, raw, dict(receipt, results=[]))


class Cursor(unittest.TestCase):
    def test_completed_files_are_not_reread(self):
        from unittest.mock import patch

        with tempfile.TemporaryDirectory() as tmp:
            box = Path(tmp)
            s = Store(box / "shadow.db")
            p = box / "one.json"
            p.write_text(
                json.dumps(dict(at="2025-01-01T00:00:00Z", engine="A", items=[]))
            )
            self.assertEqual(poll(s, box)["files"], 1)
            with patch(
                "hashlib.file_digest", side_effect=AssertionError("already processed")
            ):
                self.assertEqual(poll(Store(box / "shadow.db"), box)["files"], 0)
            p.write_text("broken")
            self.assertEqual(poll(s, box)["errors"], 1)

    def test_checkpoint_rollback(self):
        from .runtime.projection import project

        with tempfile.TemporaryDirectory() as tmp:
            s = Store(Path(tmp) / "ledger.db")
            s.sql("create table tc_v2_events(kind text,event text,receipt text)")
            s.sql("insert into tc_v2_events values('measurement','{}','{}')")
            with self.assertRaises(KeyError):
                project(s)
            self.assertFalse(s.sql("select 1 from facts").fetchone())
            self.assertFalse(
                s.sql(
                    "select 1 from sqlite_master where name='metric_offsets'"
                ).fetchone()
            )
