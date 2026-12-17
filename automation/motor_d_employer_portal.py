"""Strict extraction for public company-specific Chiletrabajos vacancy pages.

Do not confuse the recruiter city with the actual worksite or a relative
"posted N days ago" label with the original posting date.
"""
from __future__ import annotations

from datetime import date
import re
import unicodedata
from urllib.parse import urlsplit

_PATH = re.compile(r"^/empresa/([a-z0-9-]{2,75})/trabajo/([a-z0-9-]{4,200}-\d{5,12})/?$",re.I)
_DATE = re.compile(r"\b(20\d{2}-\d{2}-\d{2})\b")


def _norm(value):
    text=unicodedata.normalize("NFD",str(value or "").casefold())
    text="".join(ch for ch in text if unicodedata.category(ch)!="Mn")
    return re.sub(r"[^a-z0-9]+"," ",text).strip()


def _valid(raw,as_of,allow_future=False):
    if not isinstance(raw,str) or not _DATE.fullmatch(raw):
        return None
    try:
        value=date.fromisoformat(raw)
    except ValueError:
        return None
    if value.year<2020 or (not allow_future and value>as_of):
        return None
    return value.isoformat()


def employer_sitemap_account(url):
    index = urlsplit(url)
    account = re.fullmatch(r"/empresa/([a-z0-9-]{2,75})/rss\.xml", index.path)
    if (index.scheme == "https" and index.netloc == "portal.chiletrabajos.cl"
        and not index.query and not index.fragment and account):
        return account.group(1)
    return None


def employer_sitemap_links(soup, url):
    """Discover same-company details; the sitemap proves no job fields."""
    account = employer_sitemap_account(url)
    if not account or not soup.find("urlset"):
        return None
    found = {}
    for node in soup.select("urlset > url > loc")[:3000]:
        try:
            target = urlsplit(node.get_text(strip=True))
        except ValueError:
            continue
        if target.scheme != "https" or target.netloc != "portal.chiletrabajos.cl" or target.query or target.fragment:
            continue
        detail = _PATH.fullmatch(target.path)
        if detail and detail.group(1) == account:
            found.setdefault(target.geturl(), (target.geturl(), "", "not_indicated"))
    return list(found.values())


def read_employer_vacancy(soup,url,label,worksite_parser,as_of=None):
    """Read an individual verified HTML job page; None means unsupported URL.

    A malformed or contradictory employer/date retains the vacancy in review:
    never turn a relative date into a calendar posting date.
    """
    as_of=as_of or date.today()
    parsed=urlsplit(url)
    if parsed.scheme!="https" or parsed.hostname!="portal.chiletrabajos.cl":
        return None
    path=_PATH.fullmatch(parsed.path)
    if not path or parsed.query or parsed.fragment:
        return None
    slug=path.group(1)
    heading=soup.find(["h2","h3"])
    company=heading.get_text(" ",strip=True)[:140] if heading else ""
    company_normal=_norm(company)
    slug_normal=_norm(slug)
    # A page with a missing/mismatched employer header is NOT evidence that
    # a specific company published this particular position.
    reliable_company=(company if slug_normal and
        (company_normal==slug_normal or company_normal.startswith(slug_normal+" ")) else None)

    page=soup.get_text(" ",strip=True)
    # The official page prints "Serfonac 2026-11-05 Los Ángeles hace 6 dias".
    # The first date immediately AFTER the employer header is original;
    # dates in job descriptions and expiry dates are never alternatives.
    date_source=None
    if reliable_company:
        marker=re.search(r"(?<!\w)"+re.escape(company)+r"\s+(20\d{2}-\d{2}-\d{2})\b",page[:1800],re.I)
        if marker:
            date_source=_valid(marker.group(1),as_of)
    expired=None
    expiry=re.search(r"\bFecha\s+expiraci[oó]n\s*[:\-]?\s*(20\d{2}-\d{2}-\d{2})\b",page,re.I)
    if expiry:
        expired=_valid(expiry.group(1),as_of,allow_future=True)
    title=label.strip()[:180] if isinstance(label,str) else ""
    path_terms={w for w in _norm(path.group(2).rsplit("-",1)[0]).split() if len(w)>3}
    title_terms=set(_norm(title).split())
    if not title or len(title)<7 or len(title_terms & path_terms)<min(2,len(path_terms)):
        title=""
    # The H1/H2 normally contains only the employer, not the vacancy title.
    # A non-identifiable title must not be replaced by the employer name.
    if not title:
        paper=soup.title.get_text(" ",strip=True) if soup.title else ""
        title=paper.rsplit(" - ",1)[0][:180] if " - " in paper else paper[:180]
        title_terms=set(_norm(title).split())
        if len(title)<7 or len(title_terms & path_terms)<min(2,len(path_terms)):
            title=""
    work=worksite_parser(page)  # Only explicit worksite cues in the vacancy.
    application=any(
        re.fullmatch(r"(?:postular|postularme|postúlate)",link.get_text(" ",strip=True),re.I)
        for link in soup.select("a[href]")
    )
    return {
        "employer":reliable_company,
        "title":title or None,
        "date_source":date_source,
        "date_source_method":"explicit_employer_card" if date_source else "unverified",
        "work_commune":work,
        "application_evidence":application,
        "deadline":expired,
        "source_closed":bool(expired and date.fromisoformat(expired)<as_of),
        "recruitment_commune":None,  # Los Ángeles / Temuco are NOT automatic jobsites.
    }

# First-party Duoc UC recruitment portal. The public national index uses
# progressive loading: an initial HTML page cannot certify territorial coverage.
DUOC_INDEX = "https://empleos.duoc.cl/search"
_DUOC_JOB = re.compile(r"^/job/Nacimiento-[^/]+/(\d{7,12})/?$", re.I)
_MONTHS = {"ene":1,"feb":2,"mar":3,"abr":4,"may":5,"jun":6,
           "jul":7,"ago":8,"sep":9,"oct":10,"nov":11,"dic":12}


def duoc_job_url(raw):
    from urllib.parse import urljoin
    try:
        target = urlsplit(urljoin(DUOC_INDEX, raw))
        match = _DUOC_JOB.fullmatch(target.path)
        if (target.scheme != "https" or target.netloc != "empleos.duoc.cl"
                or target.query or target.fragment or not match):
            return None
        return target.geturl(), match.group(1)
    except (TypeError, ValueError):
        return None


def duoc_review_links(soup, recent_leads=()):
    # A geographic slug is only a discovery clue; the detail must prove the
    # actual campus. Deduplicate by requisition URL ID, not by title.
    found = {}
    for raw in [*(a.get("href", "") for a in soup.select("a[href]")[:3000]),
                *recent_leads]:
        parsed = duoc_job_url(raw)
        if parsed:
            url, identity = parsed
            found.setdefault(identity, url)
    return list(found.values())[:12]


def recent_duoc_leads(directory, today):
    """Reuse only recent independently recorded, unapproved public leads."""
    import json
    from datetime import timedelta
    result = []
    for day in (today, today - timedelta(days=1)):
        path = directory / (day.strftime("%Y%m%d") + ".json")
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if (not isinstance(data, dict) or data.get("schema_version") != 1
                or data.get("date") != day.isoformat()):
            continue
        pending = data.get("pending", [])
        if not isinstance(pending, list):
            continue
        for row in pending[:100]:
            if (isinstance(row, dict) and row.get("status") == "recheck_original"
                    and row.get("publication_eligible") is False
                    and row.get("commune", row.get("commune_hint")) == "Nacimiento"
                    and duoc_job_url(row.get("url"))):
                result.append(row["url"])
    return result[:12]


def read_duoc_review(soup, url, today):
    """Read an original job detail, but never approve a login/apply link alone."""
    from urllib.parse import urljoin
    parsed = duoc_job_url(url)
    if not parsed:
        return None
    _, identity = parsed
    text = soup.get_text(" ", strip=True)
    heading = soup.find("h1")
    title = heading.get_text(" ", strip=True)[:180] if heading else ""
    # Restrict the field search to the header, not locations mentioned in
    # the job description. Unknown fields are not inferred from the URL.
    split = re.split(r"Descripci[oó]n del puesto\s*:", text, maxsplit=1, flags=re.I)
    header = split[0]
    request_id = re.search(r"ID de solicitud de puesto\s*:\s*(\d+)\b", header, re.I)
    site = re.search(r"Sede\s*:\s*(?:Sede|Campus)\s+Nacimiento\b", header, re.I)
    town = re.search(r"Comuna\s*:\s*Nacimiento\s*$", header, re.I)
    original = re.search(r"Fecha de Publicaci[oó]n\s*:\s*(\d{1,2})\s+([a-z]{3})\.?\s+(20\d{2})\b", header, re.I)
    date_source = None
    if original and original.group(2).lower() in _MONTHS:
        try:
            day = date(int(original.group(3)), _MONTHS[original.group(2).lower()],
                       int(original.group(1)))
            if day <= today:
                date_source = day.isoformat()
        except ValueError:
            pass
    application_link = False
    for anchor in soup.select("a[href]")[:3000]:
        try:
            target = urlsplit(urljoin(url, anchor["href"]))
            if (target.scheme == "https" and target.netloc == "empleos.duoc.cl"
                    and target.path.rstrip("/") == "/talentcommunity/apply/" + identity
                    and re.search(r"\bpostular ahora\b", anchor.get_text(" ", strip=True), re.I)):
                application_link = True
        except ValueError:
            continue
    valid = bool(title and request_id and site and town and len(split) == 2)
    closed = bool(re.search(r"\b(?:esta oferta (?:ha expirado|est[aá] cerrada|ya no est[aá] disponible)|"
                            r"este puesto ya no est[aá] disponible)\b", text, re.I))
    return {
        "title":title or None,
        "employer":"Duoc UC" if valid else None,
        "work_commune":"Nacimiento" if valid else None,
        "explicit_worksite_commune":"Nacimiento" if valid else None,
        "source_commune_not_confirmed":not valid,
        "date_source":date_source if valid else None,
        "deadline":None,
        "source_date_method":"explicit_duoc_publication_header" if valid and date_source else None,
        "evidence":"closed" if closed else ("individual_page_with_job_terms" if valid else "inconclusive_page"),
        "application_link_present":application_link,
        # Public apply links observed redirecting to the portal homepage.
        # Do not follow account/login flows and do not infer active posting.
        "application_evidence":False,
        "express_ready":False,
        "review_reason":"duoc_application_vigency_unconfirmed",
        "source_evidence_method":"duoc_individual_review_only",
    }
