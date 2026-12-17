import unittest
from datetime import datetime,timedelta,timezone
from go_autonomy_observation import window,strict_feed,autonomous_run_status,recheck_historical_missing,REVISION

NOW=datetime(2026,12,17,18,tzinfo=timezone.utc)
def sample(i,errors=None,event="schedule",attempt=1):
    return {"revision":REVISION,"run_id":str(i),"event":event,"attempt":attempt,
            "observed_at":(NOW+timedelta(hours=i*3)).isoformat(),"errors":errors or [],
            "local_verified_ids":["old"] if i==0 else ["old","new"],
            "d_exact_visible":{"old":"b1"} if i==0 else {"old":"b1","new":"b2"},
            "d_batch_ids":["b1"] if i==0 else ["b1","b2"],"a_pending":10 if i==0 else 9}

class AutonomyTests(unittest.TestCase):
    def test_72_hours_requires_actual_new_public_id_and_queue(self):
        rows=[sample(i) for i in range(25)]
        self.assertEqual(window(rows[:-1],rows[-1])["status"],"AUTONOMY_EVIDENCE_READY_FOR_HUMAN_REVIEW")
        rows[-1]["a_pending"]=99
        self.assertEqual(window(rows[:-1],rows[-1])["status"],"OBSERVING")

    def test_cannot_certify_first_or_short_observation(self):
        self.assertEqual(window([],sample(0))["continuous_clean_hours"],0)
        self.assertFalse(window([],sample(0))["manual_go_granted"])

    def test_gap_or_failure_resets_streak(self):
        rows=[sample(i) for i in range(25) if i!=12]
        self.assertEqual(window(rows[:-1],rows[-1])["status"],"OBSERVING")
        rows=[sample(i,["BLOCKED"] if i==12 else []) for i in range(25)]
        self.assertEqual(window(rows[:-1],rows[-1])["status"],"OBSERVING")

    def test_manual_rerun_cannot_fill_a_missing_sample(self):
        rows=[sample(i,attempt=2 if i==12 else 1) for i in range(25)]
        self.assertEqual(window(rows[:-1],rows[-1])["status"],"OBSERVING")

    def test_existing_batch_not_new_publication_proof(self):
        rows=[sample(i) for i in range(25)]
        for row in rows:row["d_exact_visible"]={"old":"b1","new":"b1"}
        self.assertEqual(window(rows[:-1],rows[-1])["status"],"OBSERVING")

    def test_scheduled_failure_not_hidden_by_manual_success(self):
        runs=[{"id":1,"event":"schedule","head_branch":"main","run_attempt":1,"status":"completed","conclusion":"failure","updated_at":NOW.isoformat()},
              {"id":2,"event":"workflow_dispatch","head_branch":"main","run_attempt":1,"status":"completed","conclusion":"success","updated_at":NOW.isoformat()}]
        self.assertFalse(autonomous_run_status(runs,NOW,4)["fresh_success"])

    def test_scheduled_failure_between_samples_is_not_hidden(self):
        rows=[sample(i) for i in range(25)]
        rows[-1]["scheduled"]={"a":{"failed_runs":[{"id":99,"at":(NOW+timedelta(hours=23)).isoformat()}]}}
        self.assertEqual(window(rows[:-1],rows[-1])["status"],"OBSERVING")

    def test_historical_source_recheck_deduplicates_and_requires_explicit_closure(self):
        from unittest.mock import Mock
        missing=[{"id_fuente":"1","url_original":"https://www.chiletrabajos.cl/trabajo/job-123456"},
                 {"id_fuente":"2","url_original":"https://www.chiletrabajos.cl/trabajo/job-123456"},
                 {"id_fuente":"3","url_original":"https://www.chiletrabajos.cl/trabajo/job-123457"}]
        reader=Mock(side_effect=lambda url,day:"closed" if url.endswith("123456") else "unverified")
        out=recheck_historical_missing(missing,NOW,reader)
        self.assertEqual(reader.call_count,2)
        self.assertEqual([x["closure_confirmed"] for x in out],[True,True,False])

    def test_feed_missing_or_duplicate_id_cannot_pass(self):
        for page in ({"totalJobOffers":2,"items":[{"id":"a"}]},
                     {"totalJobOffers":2,"items":[{"id":"a"},{"id":"a"}]},
                     {"totalJobOffers":1,"items":[{"id":"a"}],"provisional":True}):
            with self.assertRaises(ValueError):strict_feed(lambda _:page)

class HistoricalAdjudicationTests(unittest.TestCase):
    def test_exact_nonlocal_and_conflicting_local_body(self):
        from go_historical_adjudication import outside_evidence
        item={"id_fuente":"d_62e23c5d9bc15004ccf2","url_original":"https://www.chiletrabajos.cl/trabajo/ayudante-obra-civil-3937247"}
        raw="<h1>Ayudante Obra Civil</h1><p>Ubicación Santiago</p><h3>Descripción oferta de trabajo</h3><p>Ubicación: La Victoria, comuna de La Granja, Santiago. Buscamos ayudante para la construcción y reposición de infraestructura.</p><h3>Beneficios</h3>"
        self.assertTrue(outside_evidence(item,[],lambda _:raw))
        self.assertFalse(outside_evidence(item,[],lambda _:raw.replace("Buscamos","Faena en Angol. Buscamos")))
        self.assertFalse(outside_evidence(item,[],lambda _:None))
        self.assertFalse(outside_evidence({**item,"id_fuente":"unknown"},[],lambda _:raw))
        self.assertFalse(outside_evidence(item,[{"url":item["url_original"]}],lambda _:raw))

    def test_territorial_resolution_requires_exact_live_row_and_original(self):
        from go_historical_adjudication import territory_evidence
        item={"id_fuente":"d_1a99f7fd5b8b9d116634","url_original":"https://www.chiletrabajos.cl/trabajo/analista-de-vibraciones-mininco-planta-plywood-3934867","catalog_id":"free-dfa1f8d173984ff01036feb5981907a7062d1c20","expected_work_communes":["Purén"],"catalog_work_communes":["Collipulli"]}
        row={"id":item["catalog_id"],"url":item["url_original"],"verified":True,"active":True,"workCommunes":["Collipulli"]}
        raw="<h1>Analista de Vibraciones - Mininco, Planta Plywood</h1><h3>Descripción oferta de trabajo</h3><p>Condiciones del cargo: Contrato indefinido. Ubicación: Mininco, Planta Plywood.</p><h3>Beneficios</h3>"
        self.assertTrue(territory_evidence(item,[row],lambda _:raw))
        self.assertFalse(territory_evidence(item,[{**row,"workCommunes":["Purén"]}],lambda _:raw))
        self.assertFalse(territory_evidence(item,[row],lambda _:None))
        self.assertFalse(territory_evidence({**item,"catalog_id":"other"},[row],lambda _:raw))

    def test_conflicting_chanaral_never_exempted(self):
        from go_historical_adjudication import outside_evidence
        self.assertFalse(outside_evidence({"id_fuente":"d_65e87d47bbed462ca924","url_original":"https://www.chiletrabajos.cl/trabajo/prevencionista-de-riesgos-aif-chanaral-3933712"},[],lambda _:"Angol"))

if __name__=="__main__":unittest.main()
