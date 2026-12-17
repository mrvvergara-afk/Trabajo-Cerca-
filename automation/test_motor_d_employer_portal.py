"""Regression: SERFONAC's public employer page must yield source-date evidence.

All HTML fixtures model visible official page fields. No network or publication.
"""
import unittest
from datetime import date,datetime
from unittest.mock import Mock, patch
from bs4 import BeautifulSoup
from zoneinfo import ZoneInfo

import motor_d_territorial_daily as engine
from motor_d_employer_portal import employer_sitemap_links, read_employer_vacancy
from motor_d_express import classify,job_source_identity

URL="https://portal.chiletrabajos.cl/empresa/serfonac/trabajo/mecanico-a-soldador-a-de-maquinaria-nacimiento-3923358"
MAIN="https://www.chiletrabajos.cl/trabajo/mecanico-a-soldador-a-de-maquinaria-nacimiento-3923358"
TITLE="Mecánico/a Soldador/a de Maquinaria – Nacimiento"
INDEX="https://portal.chiletrabajos.cl/empresa/serfonac/ofertas"
TODAY=date(2026,11,11)

def page(company="Serfonac",posted="2026-11-05",relative="hace 6 dias",
         body=None,expiry="2027-01-19",title=TITLE,button=True):
    body=body if body is not None else (
        "Empresa del rubro forestal busca incorporar un/a Mecánico/a Soldador/a "
        "de Maquinaria para realizar labores en taller y terreno, "
        "con base en Nacimiento, Región del Biobío. "
        "Lugar de trabajo: Nacimiento, Región del Biobío. "
        "Requisitos: mecánica, hidráulica y experiencia en mantención."
    )
    return BeautifulSoup(
        '<html><head><title>'+title+' - Los Ángeles</title></head><body>'+
        '<h2>'+company+'</h2><div>'+posted+' Los Ángeles '+relative+' Full-time</div>'+
        '<h4>Descripción</h4><article>'+body+'</article>'+
        '<div>Fecha expiración '+expiry+'</div>'+
        ('<a href="/postular">Postular</a>' if button else '<p>Sin enlace de postulación</p>')+
        '</body></html>',"html.parser")


class EmployerPortalEvidenceTests(unittest.TestCase):
    def extract(self,html=None,label=TITLE,url=URL):
        return read_employer_vacancy(html or page(),url,label,engine.explicit_work_commune,as_of=TODAY)

    def test_reads_absolute_employer_date_worksite_deadline_and_apply_link(self):
        r=self.extract()
        self.assertEqual(r["employer"],"Serfonac")
        self.assertEqual(r["date_source"],"2026-11-05")
        self.assertEqual(r["date_source_method"],"explicit_employer_card")
        self.assertEqual(r["work_commune"],"Nacimiento")
        self.assertEqual(r["deadline"],"2027-01-19")
        self.assertEqual(r["title"],TITLE)
        self.assertTrue(r["application_evidence"])
        self.assertFalse(r["source_closed"])
        self.assertIsNone(r["recruitment_commune"])

    def test_calendar_date_overrides_misleading_relative_repost_label(self):
        r=self.extract(page(posted="2026-10-08",relative="hace 3 dias"))
        self.assertEqual(r["date_source"],"2026-10-08")
        self.assertNotEqual(r["date_source"],"2026-11-08")

    def test_no_absolute_original_date_looks_pending_not_auto_published(self):
        r=self.extract(page(posted="hace 6 dias",relative="Full-time"))
        self.assertIsNone(r["date_source"])
        self.assertEqual(r["date_source_method"],"unverified")

    def test_recruitment_city_and_residence_cannot_prove_work_commune(self):
        r=self.extract(page(body="Residencia ideal: Nacimiento. Disponible para viajar a Lumaco. Se busca conductor."))
        self.assertIsNone(r["work_commune"])
        self.assertEqual(r["employer"],"Serfonac")

    def test_on_site_internship_acts_as_explicit_worksite(self):
        r=self.extract(page(body="Requisitos: Disponibilidad para realizar práctica presencial en Nacimiento, Región del Biobío."))
        self.assertEqual(r["work_commune"],"Nacimiento")

    def test_mismatched_employer_header_is_unverified(self):
        r=self.extract(page(company="Otra Empresa"))
        self.assertIsNone(r["employer"])
        self.assertIsNone(r["date_source"])

    def test_future_date_invalid_and_no_expiry_substitution(self):
        r=self.extract(page(posted="2028-02-12",expiry="2027-01-19"))
        self.assertIsNone(r["date_source"])
        r=self.extract(page(posted="hace 6 dias",expiry="2027-01-19"))
        self.assertIsNone(r["date_source"])

    def test_closed_individual_offer_is_marked_closed(self):
        r=self.extract(page(expiry="2026-11-10"))
        self.assertTrue(r["source_closed"])

    def test_unsupported_company_index_is_not_individual_vacancy(self):
        self.assertIsNone(self.extract(url=INDEX))
        self.assertIsNone(self.extract(url="https://portal.chiletrabajos.cl/empresa/serfonac/trabajo/otra"))
        self.assertIsNone(self.extract(url="https://evil.example/empresa/serfonac/trabajo/mecanico-nacimiento-3923358"))

    def test_identical_chiletrabajos_job_id_dedupes_both_domains(self):
        self.assertEqual(job_source_identity(URL),"chiletrabajos:3923358")
        self.assertEqual(job_source_identity(MAIN),"chiletrabajos:3923358")
        self.assertIsNone(job_source_identity(INDEX))

    def test_branded_sitemap_opens_original_detail_and_ignores_foreign_links(self):
        sitemap = "https://portal.chiletrabajos.cl/empresa/serfonac/rss.xml"
        paths = [URL, URL, URL+"?ref=x", MAIN, INDEX,
                 URL.replace("/serfonac/", "/brayben/")]
        xml = BeautifulSoup(
            "<urlset>"+"".join("<url><loc>"+url+"</loc></url>" for url in paths)+"</urlset>",
            "html.parser",
        )
        self.assertEqual(employer_sitemap_links(xml, sitemap), [(URL, "", "not_indicated")])
        self.assertIsNone(employer_sitemap_links(xml, INDEX))
        http = Mock(status_code=200, headers={"Content-Type": "application/xml"})
        http.iter_content.return_value = [str(xml).encode()]
        with patch.object(engine.requests, "get", return_value=http):
            status, decoded, issue = engine.request_page(sitemap)
            self.assertEqual((status, issue), (200, None))
            self.assertEqual(employer_sitemap_links(decoded, sitemap), [(URL, "", "not_indicated")])
            self.assertEqual(engine.request_page(INDEX), (200, None, "non_html"))
        listing = page()
        def response(url):
            if url == sitemap:
                return 200, xml, None
            self.assertEqual(url, URL)
            return 200, listing, None
        at = datetime(2026, 11, 11, 18, 0, tzinfo=ZoneInfo("America/Santiago"))
        with patch.object(engine, "NOW", at), patch.object(engine, "request_page", side_effect=response):
            row = engine.inspect(("Nacimiento", "SERFONAC · mapa de avisos", sitemap))
        self.assertEqual(row["links_found"], 1)
        self.assertEqual(row["candidates"][0]["work_commune"], "Nacimiento")
        self.assertEqual(row["candidates"][0]["date_source"], "2026-11-05")

    def test_full_scan_to_recovery_classification_uses_official_evidence(self):
        idx=BeautifulSoup('<html><a href="'+URL+'">'+TITLE+'</a></html>',"html.parser")
        listing=page()
        def response(u):
            if u==INDEX:return 200,idx,None
            if u==URL:return 200,listing,None
            raise AssertionError(u)
        at=datetime(2026,11,11,18,0,tzinfo=ZoneInfo("America/Santiago"))
        with patch.object(engine,"NOW",at),patch.object(engine,"request_page",side_effect=response):
            row=engine.inspect(("Angol","SERFONAC · ofertas del empleador",INDEX))
        self.assertEqual(row["status"],"scanned_with_candidates")
        self.assertEqual(len(row["candidates"]),1)
        job=row["candidates"][0]
        self.assertEqual(job["date_source"],"2026-11-05")
        self.assertEqual(job["work_commune"],"Nacimiento")
        self.assertEqual(job["employer"],"Serfonac")
        self.assertTrue(job["application_evidence"])
        self.assertEqual(job["deadline"],"2027-01-19")
        self.assertEqual(job["source_date_method"],"explicit_employer_card")
        state,reason,offer=classify(job,today=TODAY)
        self.assertEqual(state,"RECUPERACION")
        self.assertEqual(offer["comunas"],["Nacimiento"])
        self.assertEqual(offer["fecha_publicacion"],"2026-11-05")
        self.assertEqual(offer["empresa"],"Serfonac")

    def test_no_worksite_or_date_not_published_even_with_job_title(self):
        idx=BeautifulSoup('<html><a href="'+URL+'">'+TITLE+'</a></html>',"html.parser")
        listing=page(posted="hace 6 dias",body="Empresa busca personal. Residencia en Los Ángeles.")
        with patch.object(engine,"NOW",datetime(2026,11,11,18,0,tzinfo=ZoneInfo("America/Santiago"))),\
             patch.object(engine,"request_page",side_effect=lambda u:(200,idx if u==INDEX else listing,None)):
            job=engine.inspect(("Angol","SERFONAC",INDEX))["candidates"][0]
        state,reason,offer=classify(job,today=TODAY)
        self.assertNotIn(state,{"EXPRESS","RECUPERACION"})
        self.assertIsNone(offer)


class DuocReviewOnlyTests(unittest.TestCase):
    INDEX = "https://empleos.duoc.cl/search"
    JOB = "https://empleos.duoc.cl/job/Nacimiento-Docente-Diseno/1338577662/"
    OTHER = "https://empleos.duoc.cl/job/Santiago-Docente-Diseno/1338577663/"

    def page(self, body):
        from bs4 import BeautifulSoup
        return BeautifulSoup(body,"html.parser")

    def detail(self):
        return self.page("""<h1>Docente - Diseño de Mallas - Campus Nacimiento</h1>
            <p>ID de solicitud de puesto: 804</p><p>Fecha de Publicación: 26 nov 2026</p>
            <p>Sede: Sede Nacimiento</p><p>Comuna: Nacimiento</p>
            <p>Descripción del puesto: Duoc UC requiere contratar docente.</p>
            <a href="/talentcommunity/apply/1338577662/?locale=es_ES">Postular ahora »</a>""")

    def test_same_host_local_details_only_and_dedup(self):
        from motor_d_employer_portal import duoc_review_links
        index=self.page(f'<a href="{self.JOB}">local</a><a href="{self.OTHER}">other</a>'
            '<a href="https://example.com/job/Nacimiento-Falso/1338577664/">fake</a>'
            '<a href="/job/Nacimiento-Otro-slug/1338577662/">same ID</a>')
        self.assertEqual(duoc_review_links(index,[self.JOB]),[self.JOB])

    def test_real_shape_date_and_commune_but_never_publish_apply_link_only(self):
        from motor_d_employer_portal import read_duoc_review
        from motor_d_express import classify
        from datetime import date
        result=read_duoc_review(self.detail(),self.JOB,date(2026,12,17))
        self.assertEqual(result["date_source"],"2026-11-26")
        self.assertEqual(result["work_commune"],"Nacimiento")
        self.assertTrue(result["application_link_present"])
        self.assertFalse(result["application_evidence"])
        state,_,offer=classify({**result,"url":self.JOB,"http":200},date(2026,12,17))
        self.assertEqual(state,"SEGUNDA_PASADA")
        self.assertIsNone(offer)

    def test_slug_never_proves_workplace(self):
        from motor_d_employer_portal import read_duoc_review
        from datetime import date
        result=read_duoc_review(self.page("<h1>Docente Nacimiento</h1><p>Comuna: Santiago</p>"),
            self.JOB,date(2026,12,17))
        self.assertIsNone(result["work_commune"])
        self.assertIsNone(result["date_source"])

    def test_index_always_partial_and_individual_rechecked(self):
        from unittest.mock import patch
        import motor_d_territorial_daily as engine
        from datetime import datetime
        from zoneinfo import ZoneInfo
        index=self.page(f'<a href="{self.JOB}">Docente Nacimiento</a>')
        with patch.object(engine,"NOW",datetime(2026,12,17,12,tzinfo=ZoneInfo("America/Santiago"))), \
             patch.object(engine,"recent_duoc_leads",return_value=[]), \
             patch.object(engine,"request_page",side_effect=lambda url:(200,index if url==self.INDEX else self.detail(),None)):
            result=engine.inspect(("Nacimiento","Duoc UC",self.INDEX))
        self.assertEqual(result["status"],"scanned_partial_index")
        self.assertEqual(result["details_opened"],1)
        self.assertFalse(result["candidates"][0]["application_evidence"])

    def test_blocked_index_does_not_turn_into_covered_source(self):
        from unittest.mock import patch
        import motor_d_territorial_daily as engine
        with patch.object(engine,"recent_duoc_leads",return_value=[self.JOB]), \
             patch.object(engine,"request_page",side_effect=lambda url:(403,None,None) if url==self.INDEX else (200,self.detail(),None)):
            result=engine.inspect(("Nacimiento","Duoc UC",self.INDEX))
        self.assertEqual(result["status"],"http_restricted")
        self.assertEqual(result["links_found"],1)
        self.assertFalse(result["candidates"][0]["application_evidence"])

    def test_recent_leads_are_unapproved_and_bounded_to_actual_day(self):
        import json
        import tempfile
        from pathlib import Path
        from datetime import date
        from motor_d_employer_portal import recent_duoc_leads
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            row={"url":self.JOB,"status":"recheck_original","publication_eligible":False,"commune":"Nacimiento"}
            (root/"20261217.json").write_text(json.dumps({"schema_version":1,"date":"2026-12-17","pending":[row,{**row,"publication_eligible":True}]}))
            (root/"20261215.json").write_text(json.dumps({"schema_version":1,"date":"2026-12-15","pending":[{**row,"url":"https://empleos.duoc.cl/job/Nacimiento-Old/1338577664/"}]}))
            self.assertEqual(recent_duoc_leads(root,date(2026,12,17)),[self.JOB])



if __name__=="__main__":
    unittest.main()
