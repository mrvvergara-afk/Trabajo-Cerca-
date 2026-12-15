import unittest
from .indap_discovery import PREFIX, indap_job_link

BASE = "https://www.indap.gob.cl" + PREFIX


class DiscoveryTest(unittest.TestCase):
    def test_real_titles_without_territory_in_slug(self):
        for slug, title in (
            ("concurso-para-tecnicoa-agricola-del", "Concurso para Técnico(a) Agrícola del Programa de Desarrollo Territorial Indígena (PDTI) en la comuna de Ercilla"),
            ("concurso-para-profesional-del-area", "Concurso para Profesional del Área Agropecuaria (Jefe Técnico PDTI) en la comuna de Ercilla"),
            ("profesional-pdti-para-la-comuna-de", "Profesional PDTI para la comuna de Collipulli"),
        ):
            with self.subTest(slug=slug):
                self.assertTrue(indap_job_link(BASE + "?page=1", BASE + "/" + slug, title))

    def test_reject_funding_and_unrelated_links(self):
        for url, title in (
            (BASE + "/fomento", "Concurso de inversiones PRODESAL Ercilla"),
            (BASE + "/otra", "Concurso técnico PDTI Temuco"),
            (BASE, "Concurso técnico PDTI Ercilla"),
            ("https://example.org" + PREFIX + "/cargo", "Concurso técnico PDTI Ercilla"),
            (BASE + "/cargo/bases.pdf", "Concurso técnico PDTI Ercilla"),
        ):
            self.assertFalse(indap_job_link(BASE, url, title))


if __name__ == "__main__":
    unittest.main()
