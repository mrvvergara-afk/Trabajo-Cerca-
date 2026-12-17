import unittest
from qa_a_d_public import A_CLOSED_SOURCE, assert_historical_closure

class HistoricalClosureTests(unittest.TestCase):
    def test_expired_source_not_required_in_public_catalog(self):
        assert_historical_closure(A_CLOSED_SOURCE,[])

    def test_closed_identity_reappearance_requires_fresh_verification(self):
        with self.assertRaisesRegex(AssertionError,"reverify original"):
            assert_historical_closure(A_CLOSED_SOURCE,[{"id":"old"}])

    def test_unrelated_identity_not_reclassified(self):
        assert_historical_closure("https://example.cl/trabajo/123",[{"id":"other"}])

if __name__=="__main__":
    unittest.main()
