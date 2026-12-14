import io, json, tempfile, unittest
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from .daemon import api, initialize, process, ENGINES, receive, crawl
from .bridge import Client
from .store import Store
from .metrics import snapshot
from .backup import copy


class Service(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.db = Path(d.name) / "s.db"
        self.s = initialize(self.db, "shadow", [], [])
        self.addCleanup(self.s.db.close)
        self.keys = {e: e * 32 for e in ENGINES}
        self.app = api(self.db, "x" * 32, self.keys)

    def request(self, engine, token, items):
        b = json.dumps(dict(run="r", items=items)).encode()
        status = []
        response = self.app(
            dict(
                REQUEST_METHOD="POST",
                PATH_INFO="/v2/input/" + engine,
                HTTP_AUTHORIZATION="Bearer " + token,
                CONTENT_LENGTH=str(len(b)),
                **{"wsgi.input": io.BytesIO(b)}
            ),
            lambda a, h: status.append(a),
        )
        return int(status[0][:3]), json.loads(response[0])

    def test_six_roles(self):
        for e in ENGINES:
            item = [
                {
                    {"CHATGPT": "url_original", "GEMINI": "url_directa"}.get(
                        e, "url"
                    ): "https://example.org/"
                    + e
                }
            ]
            self.assertEqual(self.request(e, "x" * 32, item)[0], 403)
            self.assertEqual(self.request(e, self.keys[e], item)[1]["state"], "queued")
            process(self.s)
            self.assertEqual(
                self.request(e, self.keys[e], item)[1]["state"], "processed"
            )
            self.assertEqual(self.request(e, self.keys[e], [{}])[0], 400)
        self.assertEqual(self.s.sql("select count(*) from runs").fetchone()[0], 6)
        self.assertEqual(self.s.sql("select count(*) from jobs").fetchone()[0], 6)
        self.assertFalse(self.s.sql("select * from delivery").fetchone())

    def test_storage(self):
        with self.assertRaises(ValueError):
            initialize(self.db, "isolated", [], [])
        with self.assertRaises(ValueError):
            Client("https://example.org", "x" * 32)

        def write(i):
            s = Store(self.db)
            try:
                receive(s, "B", str(i % 40), [{}])
            finally:
                s.db.close()

        with ThreadPoolExecutor(8) as pool:
            list(pool.map(write, range(160)))
        process(self.s)
        backup = self.db.with_suffix(".bak")
        h = copy(self.db, backup)
        restored = self.db.with_suffix(".restore")
        copy(backup, restored, h)
        s = Store(restored)
        process(s)
        self.assertEqual(
            s.sql("select count(*) from inbox where state='review'").fetchone()[0], 40
        )
        s.db.close()

    def test_registry(self):
        config = [
            dict(url="https://example.org/" + i, id=i, towns=["Angol"], engine="A")
            for i in "ab"
        ]
        s = initialize(self.db, "shadow", config, [])

        class Blocked:
            def fetch(self, url):
                return 403, b""

        crawl(s, Blocked(), 1)
        m = snapshot(s, "all")["metrics"]
        self.assertEqual(
            [m[k]["value"] for k in ["registered", "attempted", "blocked", "useful"]],
            [2, 1, 1, 0],
        )
        s.db.close()

    def test_contradictions(self):
        from .readers import read_jobs

        for text, reason in [
            ("Curso a desarrollarse en la comuna de Lumaco", "territory conflict"),
            ("Modalidad on-line", "remote worksite review"),
        ]:
            posting = {
                "@type": "JobPosting",
                "title": "Instructor",
                "hiringOrganization": {"name": "Centro de formación"},
                "jobLocation": {"address": {"addressLocality": "Angol"}},
                "description": text,
                "validThrough": "2027-01-01",
            }
            body = (
                '<script type="application/ld+json">'
                + json.dumps(posting)
                + "</script>"
            ).encode()
            (x,) = read_jobs("https://example.org/role", body, self.s.now())
            self.assertEqual(x["hold"], reason)

    def test_omil_no_assumed_worksite(self):
        from .readers import municipal

        raw = b"<article><h3>03 CUPOS OPERARIOS DE MANTENCION</h3><li>Jornada 7x7 (3 cupos)</li><p>Personal de otra comuna</p></article>"
        (x,) = municipal("https://www.munimulchen.cl/oferta-laboral-mantencion/", raw)
        self.assertIsNone(x["town"])
        self.assertFalse(x["application"])
        self.assertTrue(x["hold"])
