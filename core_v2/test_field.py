import unittest
from . import test_core
from .readers import admit, locality, read_jobs, drain
from .inputs import scan
from .metrics import snapshot


class Functional(unittest.TestCase):
    setUp = test_core.Lab.setUp

    def test_evidence_change_before_delivery(self):
        self.s.sql("CREATE TABLE previous(id text primary key)")
        offer = test_core.item(origin_hash="a")
        k = admit(self.s, offer, "C", "test")
        drain(self.s)
        self.assertEqual(self.s.job(k)["state"], "ready")
        admit(self.s, dict(offer, origin_hash="b", hold="closed"), "C", "test")
        self.assertEqual(self.s.job(k)["state"], "quarantine")
        self.assertIsNone(self.s.claim(("ready",)))

    def test_specific_coverage(self):
        scan(
            self.s,
            "field",
            "A",
            self.s.now(),
            {"s": ["Angol", "Negrete"]},
            {"s": dict(http=200, evidence="a", useful=True, matched=["Negrete"])},
        )
        report = snapshot(self.s, "all")
        self.assertEqual(report["groups"]["town/Negrete"]["useful"], 1)
        self.assertEqual(report["groups"]["town/Angol"]["useful"], 0)
        self.assertIsNone(report["metrics"]["today"]["value"])

    def test_localities(self):
        for alias, town in [
            ("Huelehueico", "Renaico"),
            ("Tijeral", "Renaico"),
            ("Capitán Pastene", "Lumaco"),
            ("Coigüe", "Negrete"),
            ("Mininco", "Collipulli"),
        ]:
            self.assertEqual(locality(alias), town)
        self.assertIsNone(locality("Forestal Mininco"))

    def test_application_binding(self):
        uid = "A" * 32
        url = "https://cl.computrabajo.com/ofertas-de-trabajo/ficha-" + uid
        for key in [uid, uid + "1"]:
            body = (
                '<h1>Prueba</h1><p>Organización - Angol, Araucanía</p><a data-href-offer-apply="https://candidato.cl.computrabajo.com/match/?oi='
                + key
                + '"></a>'
            ).encode()
            (row,) = read_jobs(url, body, self.s.now())
            self.assertEqual(row["application"], key == uid)
            self.assertTrue(row["hold"])
            self.assertIsNone(row["published"])

    def test_no_employer_deadline_recheck_and_expired_proof(self):
        from .readers import assess

        self.s.sql("CREATE TABLE previous(id text primary key)")

        def check():
            return assess(
                test_core.item(
                    employer="Ejemplo",
                    checked=int(self.t),
                    origin_hash="a" * 64,
                    portal_expiry="2027-01-30",
                )
            )

        x = check()
        self.assertEqual(x["hold"], "recheck required")
        k = admit(self.s, x, "C", "url")
        drain(self.s)
        self.assertEqual(self.s.job(k)["state"], "evidence")
        self.t += 301
        admit(self.s, check(), "C", "url")
        drain(self.s)
        self.assertEqual(self.s.job(k)["state"], "ready")
        self.assertIsNone(self.s.job(k)["expires"])
        self.t += 3601
        self.s.send(
            self.s.claim(("ready",)), lambda *_: self.fail("expired observation")
        )
        self.assertEqual(self.s.job(k)["state"], "evidence")
        admit(self.s, check(), "C", "url")
        drain(self.s)
        self.assertEqual(self.s.job(k)["state"], "ready")
        self.assertEqual(self.s.sql("select count(*) from delivery").fetchone()[0], 1)

    def test_disabled_and_conflict(self):
        from .readers import enabled, BeautifulSoup, assess

        soup = BeautifulSoup(
            "<div hidden><button>Postular</button></div>", "html.parser"
        )
        self.assertFalse(enabled(soup.button))
        prior = assess(test_core.item(checked=self.t, origin_hash="a"))
        self.assertEqual(
            assess(
                test_core.item(town="Victoria", checked=self.t + 400, origin_hash="b"),
                prior,
            )["hold"],
            "changed identity",
        )
        self.assertIsNone(
            assess(test_core.item(checked=self.t, origin_hash="a", application=False))[
                "valid_until"
            ]
        )

    def test_interview_is_not_extension(self):
        from .readers import prlac_amendment

        text = "Etapa de Postulación La recepción de antecedentes será en Oficina de Partes desde 23 de noviembre al 30 de noviembre de 2026 desde las 09:00 hasta las 14:00 horas"
        u = "https://victoriachile.cl/DA-Modifica-fechas-concurso-bases-PRLAC.pdf"
        self.assertIsNone(
            prlac_amendment(u.replace("fechas", "fechas-de-entrevista"), text)
        )
        self.assertEqual(
            prlac_amendment(u, text)["deadline"], "2026-11-30T14:00:00-03:00"
        )
