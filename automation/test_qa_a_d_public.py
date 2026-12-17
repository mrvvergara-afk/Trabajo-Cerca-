import unittest
from qa_a_d_public import A_CLOSED_SOURCE, assert_historical_closure, original_chiletrabajos_status

class HistoricalClosureTests(unittest.TestCase):
    def test_expired_source_not_required_in_public_catalog(self):
        assert_historical_closure(A_CLOSED_SOURCE,[])

    def test_closed_identity_reappearance_requires_fresh_verification(self):
        with self.assertRaisesRegex(AssertionError,"reverify original"):
            assert_historical_closure(A_CLOSED_SOURCE,[{"id":"old"}])

    def test_unrelated_identity_not_reclassified(self):
        assert_historical_closure("https://example.cl/trabajo/123",[{"id":"other"}])

    def test_live_source_recheck_requires_explicit_closure(self):
        from datetime import date
        url="https://www.chiletrabajos.cl/trabajo/enfierradores-nacimiento-3926105"
        day=date(2026,12,17)
        self.assertEqual(original_chiletrabajos_status(url,day,lambda _: "<p>Este anuncio ha expirado o ha sido desactivado por el empleador.</p>"),"closed")
        self.assertEqual(original_chiletrabajos_status(url,day,lambda _: "<p>Expira 2026-12-16</p>"),"expired")
        self.assertEqual(original_chiletrabajos_status(url,day,lambda _: "<p>Buscado Empresa</p><p>Expira 2027-01-18</p><a>Postular</a>"),"open")
        self.assertEqual(original_chiletrabajos_status(url,day,lambda _: "<p>Inicia sesión</p>"),"unverified")

    def test_inaccessible_source_is_not_closed(self):
        from datetime import date
        def fail(_):raise TimeoutError()
        self.assertEqual(original_chiletrabajos_status("https://www.chiletrabajos.cl/trabajo/enfierradores-nacimiento-3926105",date(2026,12,17),fail),"unverified")

if __name__=="__main__":
    unittest.main()
