"""Read-only Motor D public-catalog check before publishing real batches.

A complete public feed can prove an existing URL/ID or exact semantic match.
It cannot by itself prove that a listing has been published by this run.
"""
import hashlib
import json
import unicodedata
import re
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

from motor_d_express import canonical_url, normalize, instagram_reference_only

FEED = "https://api-v2.appdeploy.ai/app/trabajo-cerca-laboratorio-3ojgro/api/listings"
URL_FIELDS = ("url", "sourceUrl", "originalPosterUrl", "applyUrl", "applicationUrl")


def source_identity(raw):
    """Unify Chiletrabajos URL slugs and /trabajo/<id> aliases."""
    clean = canonical_url(raw)
    if not clean or instagram_reference_only(clean):
        return None
    parsed = urlsplit(clean)
    host = (parsed.hostname or "").removeprefix("www.")
    if host == "chiletrabajos.cl":
        path = re.search(r"^/trabajo/([^/]+)/?$", parsed.path)
    elif host == "portal.chiletrabajos.cl":
        path = re.search(r"^/empresa/[^/]+/trabajo/([^/]+)/?$", parsed.path)
    else:
        path = None
    if path:
        number = re.search(r"(?:^|-)([0-9]{5,12})$", path.group(1))
        if number:
            return "chiletrabajos:" + number.group(1)
    return clean


# Exact contract of deployed municipal-role-worker.ts, not a general bypass
# for duplicate source URLs. The public projection may omit private metadata.
MULCHEN_ROLE_DETAIL = "https://www.munimulchen.cl/oferta-laboral-personal-para-temporada-de-embalaje-de-arandanos/"
MULCHEN_ROLE_ORIGIN = canonical_url(MULCHEN_ROLE_DETAIL)
MULCHEN_ROLE_SUFFIX = " · embalaje de arándanos"

def municipal_role_identity(row):
    """Validate deterministic public role identity independently of URL overlap."""
    if not isinstance(row, dict) or row.get("kind") not in (None,"job_offer"):
        return None
    title = row.get("title")
    if (canonical_url(row.get("url")) != MULCHEN_ROLE_ORIGIN
            or not isinstance(title,str) or not title.endswith(MULCHEN_ROLE_SUFFIX)
            or row.get("workCommunes") != ["Los Ángeles"]
            or row.get("company") != "Empresa agrícola no identificada (OMIL Mulchén)"):
        return None
    role = title[:-len(MULCHEN_ROLE_SUFFIX)]
    if not role.strip():
        return None
    digest = hashlib.sha256((MULCHEN_ROLE_DETAIL+"\n"+unicodedata.normalize("NFC",role).lower()).encode("utf-8")).hexdigest()
    if row.get("id") != "omil-role-"+digest[:40]:
        return None
    if row.get("sourceProducer") not in (None,"omil_mulchen_roles_v1"):
        return None
    if row.get("municipalRoleKey") not in (None,digest):
        return None
    if row.get("municipalRoleVerified") is False:
        return None
    return digest


def _fetch_page(cursor):
    query = {"fresh": "1"}
    if cursor:
        query["cursor"] = cursor
    url = FEED + "?" + urlencode(query)
    with urlopen(Request(url, headers={"Accept": "application/json",
                                       "User-Agent": "TrabajoCercaAudit/1.0"}), timeout=12) as response:
        if response.headers.get_content_type() != "application/json":
            raise ValueError("feed_not_json")
        return json.loads(response.read(1_200_000).decode("utf-8"))


def read_full_feed(page_reader=None, max_pages=30):
    """Fetch all pages or fail closed without claiming an offer is absent."""
    page_reader = page_reader or _fetch_page
    items = []
    cursors = set()
    cursor = None
    try:
        for _ in range(max_pages):
            page = page_reader(cursor)
            if (not isinstance(page, dict) or
                    page.get("feedRebuilding") is True or page.get("degraded") is True or
                    not isinstance(page.get("items"), list)):
                return [], False, "feed_rebuilding_or_invalid"
            items.extend(row for row in page["items"] if isinstance(row, dict))
            next_cursor = page.get("nextCursor")
            if not next_cursor:
                total = page.get("totalJobOffers")
                if isinstance(total, int) and len(items) < total:
                    return [], False, "feed_incomplete"
                return items, True, None
            if (not isinstance(next_cursor, str) or len(next_cursor) > 1500
                    or next_cursor in cursors):
                return [], False, "feed_cursor_loop_or_invalid"
            cursors.add(next_cursor)
            cursor = next_cursor
        return [], False, "feed_page_limit"
    except (ValueError, TypeError, OSError, TimeoutError) as exc:
        return [], False, type(exc).__name__
    except Exception as exc:
        # Network-level errors must be recorded and never interpreted as zero jobs.
        return [], False, type(exc).__name__


def check_ready_offers(offers, public_rows, feed_complete):
    """Only source identity or exact cargo+company+worksite count as duplicates."""
    if not feed_complete:
        return {str(x.get("id_fuente")): "catalog_unavailable" for x in offers}
    indexed_urls = set()
    grouped_origins = set()
    jobs = []
    for row in public_rows:
        if row.get("kind") not in (None,"job_offer") or row.get("active") is False:
            continue
        role_key = municipal_role_identity(row)
        if role_key:
            grouped_origins.add(MULCHEN_ROLE_ORIGIN)
        for key in URL_FIELDS:
            if isinstance(row.get(key), str):
                identity = source_identity(row[key])
                if identity and not (role_key and identity == MULCHEN_ROLE_ORIGIN):
                    indexed_urls.add(identity)
        if row.get("kind") not in (None, "job_offer"):
            continue
        sites = set()
        # Only execution locations can prove a semantic duplicate.
        # "recruitmentCommunes" is an OMIL/recruiter location, not where the
        # person will work (e.g. recruiter in Los Ángeles, job in Nacimiento).
        values = row.get("workCommunes")
        if isinstance(values, list):
            sites.update(normalize(x) for x in values if isinstance(x, str))
        jobs.append((normalize(row.get("title")),
                     normalize(row.get("company")), sites))
    outcomes = {}
    for offer in offers:
        key = str(offer.get("id_fuente"))
        identifier = source_identity(offer.get("url_original"))
        if instagram_reference_only(offer.get("url_original")):
            status = "source_reference_requires_offer_evidence"
        elif identifier in grouped_origins:
            # A shared municipal notice is not a single offer. No automated
            # consolidated re-import while individually keyed roles exist.
            status = "source_contains_multiple_roles_review_required"
        elif identifier and identifier in indexed_urls:
            status = "already_published_source_identity"
        else:
            sites = {normalize(x) for x in offer.get("comunas", [])}
            title, company = normalize(offer.get("cargo")), normalize(offer.get("empresa"))
            status = ("already_published_semantic" if
                      any(title == t and company == c and sites.intersection(s)
                          for t, c, s in jobs)
                      else "not_found_in_complete_feed")
        outcomes[key] = status
    return outcomes


def find_territory_mismatches(offers, public_rows):
    """Read-only check: source identity is not proof of correct worksite."""
    indexed={}
    for row in public_rows:
        if not isinstance(row,dict) or row.get("kind") not in (None,"job_offer"):
            continue
        locations=row.get("workCommunes")
        if not isinstance(locations,list):
            continue
        for field in URL_FIELDS:
            raw=row.get(field)
            if not isinstance(raw,str):
                continue
            identifier=source_identity(raw)
            if identifier:
                indexed.setdefault(identifier,[]).append(row)
    problems=[]
    seen=set()
    for offer in offers:
        if not isinstance(offer,dict):
            continue
        identifier=source_identity(offer.get("url_original"))
        if not identifier or identifier in seen:
            continue
        seen.add(identifier)
        expected={normalize(x) for x in offer.get("comunas",[]) if isinstance(x,str)}
        for row in indexed.get(identifier,[]):
            actual={normalize(x) for x in row.get("workCommunes",[]) if isinstance(x,str)}
            if expected and expected!=actual:
                problems.append({
                    "id_fuente":offer.get("id_fuente"),
                    "url_original":offer.get("url_original"),
                    "catalog_id":row.get("id"),
                    "expected_work_communes":list(offer.get("comunas",[])),
                    "catalog_work_communes":row.get("workCommunes",[]),
                    "status":"catalog_territory_mismatch",
                })
    return problems
