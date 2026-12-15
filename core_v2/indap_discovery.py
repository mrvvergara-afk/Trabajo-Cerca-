"""Discover INDAP technical staff calls even when the slug omits the commune."""
import re
import unicodedata
from urllib.parse import urlsplit

PREFIX = "/concursos/concursos-de-equipos-tecnicos-prodesal-y-pdti"
TOWNS = (
    "angol", "collipulli", "ercilla", "lumaco", "los sauces", "puren",
    "renaico", "traiguen", "victoria", "mulchen", "negrete", "nacimiento",
    "mininco", "capitan pastene", "huelehueico", "tijeral", "coihue", "coigue",
)


def _normalize(value):
    return " ".join(re.sub(r"[^a-z0-9]+", " ", "".join(
        c for c in unicodedata.normalize("NFKD", value.lower())
        if not unicodedata.combining(c)
    )).split())


def indap_job_link(listing_url, detail_url, label):
    """Return True for a territorial recruitment lead, never proof of vigency."""
    listing, detail = urlsplit(listing_url), urlsplit(detail_url)
    if (listing.scheme != "https" or detail.scheme != "https"
            or listing.hostname != "www.indap.gob.cl"
            or detail.hostname != listing.hostname
            or listing.path.rstrip("/") != PREFIX
            or not re.fullmatch(re.escape(PREFIX) + r"/[^/]+/?", detail.path)):
        return False
    title = _normalize(label)
    if not re.search(r"\b(?:profesional|tecnico|tecnica|extensionista|asesor|asesora|cargo|vacante)\b", title):
        return False
    return any(re.search(r"\b" + re.escape(town) + r"\b", title) for town in TOWNS)
