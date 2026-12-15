import unittest
from unittest.mock import patch
from .readers import municipal_roles, technical_expiry, next_page, BeautifulSoup
from .closing import matches, source_key
from .transfer import produce_review, openai_extract


class Closure(unittest.TestCase):
    def test_technical(self):
        u = "https://cl.computrabajo.com/ofertas-de-trabajo/ejemplo-" + "A" * 32
        self.assertTrue(
            technical_expiry(dict(url=u, deadline="2027-01-13", published="2026-11-14"))
        )
        self.assertEqual(source_key(u), source_key(u.replace("ejemplo", "cambio")))

    def test_next(self):
        u = "https://cl.computrabajo.com/empleos-en-angol"
        page = BeautifulSoup(
            '<span data-path="?p=2"></span><a href="https://other.org/?p=3"></a>',
            "html.parser",
        )
        self.assertEqual(next_page(u, page), u + "?p=2")
        self.assertIsNone(next_page(u + "?p=2", page))

    def test_semantic(self):
        x = dict(
            title="Cargo de Prueba",
            employer="Ejemplo",
            town="Renaico",
            url="https://example.org/prueba",
        )
        other = dict(
            title=x["title"],
            company="EJEMPLO",
            workCommunes=["Tijeral"],
            url="https://example.org/otro",
            id="1",
        )
        (m,) = matches(x, [other])
        self.assertEqual(m["reason"], "exact")
        self.assertFalse(m["territory_review"])

    def test_disabled(self):
        with patch.dict("os.environ", {}, clear=True):
            with self.assertRaises(PermissionError):
                openai_extract("prueba")
        with self.assertRaises(ValueError):
            produce_review(dict(public_excerpt="prueba"), lambda _: None)

    def test_roles_no_window(self):
        self.assertFalse(
            list(
                municipal_roles("https://municipalidadrenaico.cl/", "1.1.- SALVAVIDAS:")
            )
        )
