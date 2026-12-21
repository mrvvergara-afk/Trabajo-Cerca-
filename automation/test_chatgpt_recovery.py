import copy
import datetime as dt
import hashlib
import json
import tempfile
import unittest
from pathlib import Path

from automation.chatgpt_recovery import (
    atomic_json, canonical_portal_id, empty, make_plan, merge_checkpoint, mirror_rows, review,
    history_rows, day_for, persist_checkpoint, CheckpointConflict, schema_matches,
    portal_search_plan, require_individual, matching, identity,
)
from automation.test_chatgpt_extraction_contract import offer

NOW = dt.datetime(2026, 12, 20, 15, 30, tzinfo=dt.timezone.utc)
DAY = day_for(NOW)
ROOT = Path("automation")
INV = json.loads((ROOT / "chatgpt_source_inventory_v1.json").read_text())
SOURCE = next(r for r in INV["sources"] if r["scan_wave"] == 2)


def checkpoint_row(source=SOURCE, **changes):
    return {"source_id": source["key"], "scan_wave": source["scan_wave"], "status": "failed",
            "checked_at": "2026-12-20T15:20:00+00:00", "reason": "reader failed",
            "evidence_url": source["url"], **changes}


def catalog(rows):
    return {"schema_version": 1, "producer": "trabajo_cerca_public_feed", "complete": True,
            "generated_at": "2026-12-20T14:00:00Z", "pagesChecked": 1,
            "jobIdentityCount": len(rows), "totalItemsReported": len(rows), "nonJobItemsExcluded": 0,
            "fingerprint": hashlib.sha256(json.dumps(rows, ensure_ascii=False, sort_keys=True).encode()).hexdigest(),
            "items": rows}


def current_row(**changes):
    return {"id": "existing", "title": "Inspector Comercial Victoria Ercilla", "company": "PeopleGo",
            "workCommunes": ["Victoria"], "url": "https://chiletrabajos.cl/trabajo/inspector-comercial-victoria-ercilla-3934905",
            **changes}


def proposed(**changes):
    row = offer(id_fuente="cg_"+"b"*20, cargo="Inspector Comercial Victoria Ercilla", empresa="People Go",
                comunas=["Victoria", "Ercilla"], ubicacion_trabajo="Faena en Victoria y Ercilla",
                url_original="https://www.chiletrabajos.cl/trabajo/3934905",
                enlace_postulacion="https://www.chiletrabajos.cl/trabajo/3934905",
                fecha_publicacion="2026-12-12", fecha_descubrimiento="2026-12-20", fecha_cierre="2027-01-01")
    return {"offer": row, "verified_at": "2026-12-20T15:00:00Z", "original_read": True,
            "application_open": True, "evidence_url": row["url_original"],
            "evidence_excerpt": "Trabajo en Victoria y Ercilla; postulación abierta.", **changes}


EMPTY_INDEX = {"schema_version": 1, "producer": "chatgpt_territorial", "batches": [],
               "seen_offer_ids": [], "seen_url_hashes": []}


class RecoveryTests(unittest.TestCase):
    def test_six_portal_fallbacks_are_domain_scoped_and_bounded(self):
        keys = {"bne", "laborum-Angol", "indeed-Angol", "computrabajo-Angol",
                "linkedin-Angol", "opcionempleo-Angol"}
        rows = [s for s in INV["sources"] if s["key"] in keys]
        self.assertEqual(len(rows), 6)
        for row in rows:
            p = portal_search_plan(row, "sources")
            self.assertTrue(p["index_evidence_only"])
            self.assertTrue(p["prefer_employer_ats_if_portal_limited"])
            self.assertTrue(p["require_original_and_current_application"])
            self.assertTrue(1 <= len(p["fallback_queries"]) <= 4)
            self.assertTrue(all(q.startswith("site:") for q in p["fallback_queries"]))
            if p["provider"] == "bne":
                self.assertTrue(all(f'"{c}"' in " ".join(p["fallback_queries"]) for c in INV["target_communes"]))
            else:
                self.assertIn('"Angol"', p["fallback_query"])
            self.assertEqual(p["aggregator_discovery_only"], p["provider"] == "opcionempleo")

    def test_nacimiento_search_disambiguates_birth_word(self):
        row = next(s for s in INV["sources"] if s["key"] == "laborum-Nacimiento")
        p = portal_search_plan(row, "sources")
        self.assertIn('"Nacimiento"', p["fallback_query"])
        self.assertIn('"Biobío"', p["fallback_query"])

    def test_portal_ids_survive_tracking_and_slug_changes(self):
        pairs = [
            ("https://bne.gob.cl/ofertas/1609574", "https://www.bne.gob.cl/ofertas/1609574?utm_source=x", "bne:1609574"),
            ("https://laborum.cl/empleos/operador-1118456156.html", "https://www.laborum.cl/empleos/operador-planta-1118456156.html?utm_source=x", "laborum:1118456156"),
            ("https://cl.computrabajo.com/ofertas-de-trabajo/oferta-de-trabajo-de-cajero-3C05BF8570D6297461373E686DCF3405", "https://cl.computrabajo.com/ofertas-de-trabajo/oferta-de-trabajo-de-cajero-nuevo-3c05bf8570d6297461373e686dcf3405", "computrabajo:3c05bf8570d6297461373e686dcf3405"),
            ("https://cl.indeed.com/viewjob?jk=99226efd36581d23", "https://www.indeed.com/viewjob?utm_source=x&jk=99226efd36581d23", "indeed:99226efd36581d23"),
            ("https://cl.linkedin.com/jobs/view/puesto-4460504467", "https://www.linkedin.com/jobs/view/4460504467/", "linkedin:4460504467"),
            ("https://sodexochile.pandape.computrabajo.com/Detail/14477258", "https://sodexochile.pandape.computrabajo.com/detail/14477258?utm_source=x", "pandape:sodexochile.pandape.computrabajo.com:14477258"),
        ]
        for a, b, expected in pairs:
            with self.subTest(expected=expected):
                self.assertEqual(canonical_portal_id(a), expected)
                self.assertEqual(canonical_portal_id(b), expected)
                require_individual(a)
                require_individual(b)

    def test_generic_portal_and_aggregator_urls_cannot_be_original(self):
        for url in ["https://bne.gob.cl/ofertas", "https://laborum.cl/empleos-busqueda-angol.html",
                    "https://cl.computrabajo.com/empleos-en-biobio-en-nacimiento",
                    "https://cl.indeed.com/jobs?jk=99226efd36581d23",
                    "https://cl.indeed.com/viewjob?jk=abc&jk=def", "https://linkedin.com/jobs/search/",
                    "https://opcionempleo.cl/trabajo-sotraser", "https://opcionempleo.cl/job/1234",
                    "https://sodexochile.pandape.computrabajo.com/Jobs"]:
            with self.subTest(url=url), self.assertRaises(ValueError):
                require_individual(url)

    def test_same_title_confidential_cross_portal_is_review_not_duplicate_publication(self):
        listed = current_row(title="Promotor/a de Retail – Angol – Turnos rotativos", company="Importante empresa",
                             workCommunes=["Angol"], url="https://chiletrabajos.cl/trabajo/promotor-3951339")
        offer_row = {**proposed()["offer"], "cargo": listed["title"], "empresa": "Confidencial",
                     "comunas": ["Angol"], "ubicacion_trabajo": "Angol, Araucanía",
                     "url_original": "https://bne.gob.cl/ofertas/1609776", "hash_url_sha256": "other"}
        result = matching(offer_row, [identity(listed)])
        self.assertEqual(result["status"], "possible_duplicate_review")
        self.assertEqual(result["existing_id"], listed["id"])
        self.assertIsNone(matching({**offer_row, "comunas": ["Victoria"]}, [identity(listed)]))

    def test_index_only_evidence_cannot_be_promoted_even_with_true_flags(self):
        item = proposed(evidence_kind="indexed_search")
        result = review([item], catalog([current_row()]), EMPTY_INDEX, ROOT, NOW, stage=True)
        self.assertEqual(result["validated"], 0)
        self.assertIn("discovery_only", result["decisions"][0]["reason"])
        self.assertNotIn("staged", result)

    def test_alternate_original_tracks_discovery_without_using_index_as_application(self):
        item = proposed(discovered_via=["https://www.bne.gob.cl/ofertas/1609574", "https://opcionempleo.cl/trabajo-sotraser"])
        item["offer"].update(cargo="Acompañante terapéutico familiar", empresa="Fundación Mi Casa",
                             comunas=["Victoria"], ubicacion_trabajo="Proyecto en Victoria",
                             url_original="https://chiletrabajos.cl/trabajo/3950844",
                             enlace_postulacion="https://chiletrabajos.cl/trabajo/3950844")
        item["evidence_url"] = item["offer"]["url_original"]
        result = review([item], catalog([current_row()]), EMPTY_INDEX, ROOT, NOW)
        self.assertEqual(result["validated"], 1)
        self.assertEqual(result["publication_confirmed"], 0)
        self.assertEqual(result["decisions"][0]["discovered_via"], ["https://bne.gob.cl/ofertas/1609574", "https://opcionempleo.cl/trabajo-sotraser"])

    def test_plan_current_deterministic_and_bounded(self):
        plan = make_plan(INV, empty(DAY), NOW, 4)
        self.assertEqual(plan["wave"], 2)
        self.assertEqual(len(plan["current"]), 29)
        self.assertEqual(len(plan["recovery"]), 4)
        self.assertEqual(plan["remaining_recovery"], 54)
        self.assertTrue(all(x["scan_wave"] < 2 for x in plan["recovery"]))
        self.assertEqual(plan, make_plan(INV, empty(DAY), NOW, 4))

    def test_blocked_goes_alternative_not_direct(self):
        prev = next(r for r in INV["sources"] if r["scan_wave"] == 1)
        data = empty(DAY)
        data["sources"] = [checkpoint_row(prev, status="blocked")]
        # All other prior work recorded as attempted and successful.
        for s in INV["sources"]:
            if s["scan_wave"] < 2 and s["key"] != prev["key"]:
                data["sources"].append(checkpoint_row(s, status="checked_empty"))
        for i, target in enumerate(INV["discovery_targets"]):
            if i % 6 < 2:
                data["discovery"].append({"source_id":target["key"], "scan_wave":i%6,
                    "status":"checked_empty","checked_at":"2026-12-20T15:20:00Z"})
        recover = make_plan(INV, data, NOW)["recovery"]
        self.assertEqual(len(recover), 1)
        self.assertIsNone(recover[0]["direct_url"])
        self.assertTrue(recover[0]["direct_blocked_do_not_retry"])

    def test_merge_preserves_prior_and_is_idempotent(self):
        old = empty(DAY)
        prior = next(r for r in INV["sources"] if r["scan_wave"] == 0)
        old["sources"].append(checkpoint_row(prior))
        old["publication_confirmed"] = 2
        delta = empty(DAY)
        delta["sources"] = [checkpoint_row()]
        out = merge_checkpoint(INV, old, delta, NOW)
        self.assertEqual(out["sources"], old["sources"] + delta["sources"])
        self.assertEqual(out["publication_confirmed"], 2)
        self.assertEqual(out, merge_checkpoint(INV, out, delta, NOW))
        self.assertEqual(len(old["sources"]), 1)

    def test_merge_rejects_wrong_wave_and_false_empty(self):
        for row in (checkpoint_row(scan_wave=4), checkpoint_row(status="checked_empty"),
                    checkpoint_row(checked_at="2026-12-19T15:00:00Z"),
                    checkpoint_row(checked_at="2026-12-20T15:00:00")):
            delta = empty(DAY)
            delta["sources"] = [row]
            with self.assertRaises(ValueError):
                merge_checkpoint(INV, empty(DAY), delta, NOW)

    def test_discovery_assignment_checked(self):
        target = INV["discovery_targets"][2]
        delta = empty(DAY)
        delta["discovery"] = [checkpoint_row(source_id=target["key"], scan_wave=2)]
        self.assertEqual(len(merge_checkpoint(INV, empty(DAY), delta, NOW)["discovery"]), 1)
        delta["discovery"][0]["scan_wave"] = 1
        with self.assertRaises(ValueError):
            merge_checkpoint(INV, empty(DAY), delta, NOW)

    def test_remote_sha_conflict_reloads_and_preserves_concurrent_cycle(self):
        state = {"data": None, "sha": None}
        delta = empty(DAY)
        delta["sources"] = [checkpoint_row()]
        other = next(r for r in INV["sources"] if r["scan_wave"] == 0)
        calls = []
        def read():
            return state["data"], state["sha"]
        def write(data, sha):
            calls.append(sha)
            if len(calls) == 1:
                state.update(data={**empty(DAY), "sources": [checkpoint_row(other)]}, sha="concurrent")
                raise CheckpointConflict()
            self.assertEqual(sha, state["sha"])
            state.update(data=data, sha="new")
            return "new"
        result = persist_checkpoint(INV, delta, NOW, read, write)
        self.assertEqual(calls, [None, "concurrent"])
        self.assertEqual(result["status"], "verified")
        self.assertEqual(len(result["coverage"]["sources"]), 2)
        self.assertEqual(persist_checkpoint(INV, delta, NOW, read, write)["status"], "unchanged")

    def test_same_wave_resumes_fallback_without_reopening_direct(self):
        data = empty(DAY)
        data["sources"] = [checkpoint_row(status="blocked")]
        row = next(x for x in make_plan(INV, data, NOW)["current"] if x["source_id"] == SOURCE["key"])
        self.assertTrue(row["resume_fallback_only"])
        self.assertIsNone(row["direct_url"])
        data["sources"].append(checkpoint_row(status="blocked", fallback_attempted=True, alternatives=[]))
        self.assertNotIn(SOURCE["key"], [x["source_id"] for x in make_plan(INV, data, NOW)["current"]])

    def test_post_write_stale_read_is_retried_without_duplicate_write(self):
        delta = empty(DAY)
        delta["sources"] = [checkpoint_row()]
        base = empty(DAY)
        state = {"writes":0, "reads":0, "data":base}
        def read():
            state["reads"] += 1
            if state["reads"] <= 2:
                return base, "old"
            return state["data"], "new"
        def write(data, sha):
            self.assertEqual(sha, "old")
            state["data"] = data
            state["writes"] += 1
            return "new"
        result = persist_checkpoint(INV, delta, NOW, read, write)
        self.assertEqual(result["status"], "verified")
        self.assertEqual(state["writes"], 1)

    def test_post_write_concurrent_append_is_preserved(self):
        delta = empty(DAY)
        delta["sources"] = [checkpoint_row()]
        base = empty(DAY)
        state = {"data":base, "sha":"old"}
        other = next(r for r in INV["sources"] if r["scan_wave"] == 0)
        def read():
            return state["data"], state["sha"]
        def write(data, sha):
            state.update(data={**data, "sources":data["sources"]+[checkpoint_row(other)]},sha="later")
            return "written"
        out = persist_checkpoint(INV, delta, NOW, read, write)
        self.assertEqual(out["status"], "verified_concurrent")
        self.assertEqual(len(out["coverage"]["sources"]), 2)

    def test_remote_conflict_budget_fails_closed(self):
        delta = empty(DAY)
        delta["sources"] = [checkpoint_row()]
        def conflict(*_):
            raise CheckpointConflict()
        with self.assertRaises(CheckpointConflict):
            persist_checkpoint(INV, delta, NOW, lambda: (None, None), conflict, attempts=2)

    def test_generic_index_is_not_an_original(self):
        item = proposed()
        item["offer"]["url_original"] = item["evidence_url"] = "https://bne.gob.cl/buscar-empleo"
        result = review([item], catalog([current_row()]), EMPTY_INDEX, ROOT, NOW, stage=True)
        self.assertEqual(result["validated"], 0)
        self.assertNotIn("staged", result)

    def test_schema_vocabulary_and_crosscheck(self):
        schema = json.loads((ROOT / "chatgpt_extraction_schema.json").read_text())
        base = proposed()["offer"]
        cases = [base, {**base, "date_unknown": True}, {**base, "fecha_cierre":"2026-02-30"},
                 {**base, "modalidad":"otro"}, {**base, "fecha_publicacion":None},
                 {**base, "fecha_publicacion":None,"vigencia_fuente":"postulacion_abierta_verificada",
                  "fecha_verificacion":"2026-12-20"}]
        expected = [True, False, False, False, False, True]
        self.assertEqual([schema_matches(x, schema) for x in cases], expected)
        try:
            from jsonschema import Draft202012Validator, FormatChecker
        except ImportError:
            return  # Existing repository-wide QA has no third-party schema library.
        validator = Draft202012Validator(schema, format_checker=FormatChecker())
        self.assertEqual([validator.is_valid(x) for x in cases], expected)

    def test_atomic_local_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "checkpoint.json"
            atomic_json(path, {"version": 1})
            atomic_json(path, {"version": 2})
            self.assertEqual(json.loads(path.read_text()), {"version": 2})
            self.assertEqual(list(path.parent.iterdir()), [path])

    def test_catalog_gate(self):
        c = catalog([current_row()])
        self.assertEqual(len(mirror_rows(c, NOW)), 1)
        for patch in ({"complete":False}, {"fingerprint":"bad"}, {"jobIdentityCount":2},
                      {"generated_at":"2026-12-20T11:00:00Z"}, {"generated_at":"2026-12-20T16:00:00Z"}):
            with self.assertRaises(ValueError):
                mirror_rows({**c, **patch}, NOW)

    def test_real_portal_aliases(self):
        self.assertEqual(canonical_portal_id("https://www.bne.gob.cl/ofertas/1609235?utm_source=a"),
                         canonical_portal_id("https://bne.gob.cl/ofertas/1609235"))
        self.assertEqual(canonical_portal_id("https://cl.linkedin.com/jobs/view/operador-123456789"),
                         canonical_portal_id("https://www.linkedin.com/jobs/view/123456789"))
        self.assertNotEqual(canonical_portal_id("https://cl.indeed.com/viewjob?jk=abc"),
                            canonical_portal_id("https://cl.indeed.com/viewjob?jk=def"))

    def test_peoplego_no_duplicate_or_publication(self):
        output = review([proposed()], catalog([current_row()]), EMPTY_INDEX, ROOT, NOW, stage=True)
        self.assertEqual(output["decisions"][0]["status"], "territorial_review")
        self.assertEqual(output["decisions"][0]["missing_communes"], ["Ercilla"])
        self.assertNotIn("staged", output)
        self.assertEqual(output["publication_confirmed"], 0)

    def test_semantic_alias_and_different_url(self):
        c = catalog([current_row(url="https://trabajando.cl/trabajo/6151762-inspector-comercial",
                                  workCommunes=["Victoria","Ercilla"])])
        self.assertEqual(review([proposed()], c, EMPTY_INDEX, ROOT, NOW)["decisions"][0]["match"],
                         "semantic_overlap")

    def test_unverified_never_staged(self):
        for patch in ({"original_read":False}, {"application_open":False},
                      {"evidence_url":"https://chiletrabajos.cl/encuentra-un-empleo"},
                      {"verified_at":"2026-12-16T15:00:00Z"}):
            r = review([proposed(**patch)], catalog([current_row()]), EMPTY_INDEX, ROOT, NOW, stage=True)
            self.assertEqual(r["validated"], 0)
            self.assertNotIn("staged", r)

    def test_new_multicommunal_stage_in_memory(self):
        item = proposed()
        item["offer"]["cargo"] = "Operador distinto"
        item["offer"]["url_original"] = "https://bne.gob.cl/ofertas/123"
        item["offer"]["enlace_postulacion"] = item["offer"]["url_original"]
        item["evidence_url"] = item["offer"]["url_original"]
        output = review([item], catalog([current_row()]), EMPTY_INDEX, ROOT, NOW, stage=True)
        self.assertEqual(output["validated"], 1)
        self.assertEqual(output["staged"]["batch"]["offers"][0]["comunas"], ["Victoria", "Ercilla"])
        self.assertEqual(output["publication_confirmed"], 0)
        self.assertEqual(EMPTY_INDEX["seen_offer_ids"], [])

    def test_history_requires_index_and_files(self):
        root = ROOT / "chatgpt_ready"
        index = json.loads((root / "index.json").read_text())
        self.assertEqual(len(history_rows(index, root)), len(index["seen_offer_ids"]))
        broken = copy.deepcopy(index)
        broken["seen_offer_ids"] = []
        with self.assertRaises(ValueError):
            history_rows(broken, root)


if __name__ == "__main__":
    unittest.main()
