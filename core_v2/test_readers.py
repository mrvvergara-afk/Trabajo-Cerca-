import io
import unittest
from reportlab.pdfgen.canvas import Canvas
from PIL import Image, ImageDraw, ImageFont
from .shadow import extract


class Readers(unittest.TestCase):
    def test_12_13_14(self):
        for code in [401, 403]:
            self.assertEqual(extract(code, b"vacante")[0], "restricted")
        self.assertEqual(extract(200, b"<body></body>")[0], "empty")
        self.assertEqual(extract(200, b"<h1>Empleo</h1>")[0], "useful")
        self.assertEqual(extract(200, b"Empleo", "social")[0], "restricted")
        self.assertEqual(extract(200, b"Empleo", "social", True)[0], "useful")

    def test_15_pdf(self):
        buf = io.BytesIO()
        pdf = Canvas(buf)
        pdf.drawString(50, 600, "Vacante de recepcionista en Angol")
        pdf.save()
        state, text = extract(200, buf.getvalue(), "pdf")
        self.assertEqual(state, "useful")
        self.assertIn("Angol", text)

    def test_16_poster(self):
        im = Image.new("RGB", (900, 160), "white")
        ImageDraw.Draw(im).text(
            (25, 35),
            "VACANTE EN ANGOL",
            font=ImageFont.truetype("DejaVuSans.ttf", 62),
            fill="black",
        )
        buf = io.BytesIO()
        im.save(buf, "PNG")
        self.assertEqual(extract(200, buf.getvalue(), "image")[0], "useful")
        self.assertEqual(extract(200, b"corrupt", "image")[0], "ocr")

    def test_scan_only_pdf(self):
        from reportlab.lib.utils import ImageReader

        im = Image.new("RGB", (900, 160), "white")
        ImageDraw.Draw(im).text(
            (25, 35),
            "VACANTE EN ANGOL",
            font=ImageFont.truetype("DejaVuSans.ttf", 62),
            fill="black",
        )
        buf = io.BytesIO()
        pdf = Canvas(buf, pagesize=(900, 160))
        pdf.drawImage(ImageReader(im), 0, 0, 900, 160)
        pdf.save()
        state, text = extract(200, buf.getvalue(), "pdf")
        self.assertEqual(state, "useful")
        self.assertIn("ANGOL", text)

    def test_document_permission_and_review(self):
        import tempfile, hashlib
        from pathlib import Path
        from .runtime.shadow_worker import document, Store, drain

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            s = Store(root / "shadow.db")
            url = "https://example.org/test.pdf"
            job = s.add(dict(url=url, ocr=True), "B", "original", True)
            drain(s)
            pdfbuf = io.BytesIO()
            pdf = Canvas(pdfbuf)
            pdf.drawString(50, 600, "Vacante de recepcionista en Angol")
            pdf.save()
            body = pdfbuf.getvalue()
            key = hashlib.sha256(body).hexdigest()
            folder = root / "documents"
            folder.mkdir()
            (folder / key).write_bytes(body)
            row = dict(
                url=url, document_sha256=key, authorized=True, kind="pdf", status=200
            )
            for change in [dict(status=403), dict(authorized=False)]:
                with self.assertRaises(ValueError):
                    document(s, {**row, **change}, folder)
            self.assertFalse(document(s, row, folder))
            self.assertFalse(document(s, row, folder))
            self.assertIn("Angol", (root / "review" / (key + ".txt")).read_text())
            self.assertEqual(s.job(job)["state"], "ocr")
            self.assertEqual(
                s.sql("select count(*) from document_reviews").fetchone()[0], 1
            )
