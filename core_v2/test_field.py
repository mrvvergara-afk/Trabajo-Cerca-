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
