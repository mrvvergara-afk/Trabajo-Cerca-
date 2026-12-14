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
