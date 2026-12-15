"""Bounded public reads. Only operator-registered HTTPS origins and their own links."""

import json, re, hashlib, ipaddress, socket, time, html
from datetime import datetime, date
from urllib.parse import urlsplit, urljoin, parse_qs
from urllib.robotparser import RobotFileParser
from pathlib import Path
import requests
from bs4 import BeautifulSoup
from .store import (
    ZONE,
    COMMUNES,
    normalize,
    canonical_url,
    job_source_identity,
    digest,
    identity,
)
from .inputs import postings, scan
from .indap_discovery import indap_job_link
from .shadow import extract, drain

UA = "TrabajoCercaCore/2.0"


def public(url):
    if not canonical_url(url):
        raise ValueError("https")
    host = urlsplit(url).hostname
    if not all(
        ipaddress.ip_address(p[4][0]).is_global for p in socket.getaddrinfo(host, 443)
    ):
        raise ValueError("private")
    return host


class Reader:
    def __init__(self):
        self.rules = {}
        self.seen = {}
        self.last = {}
        self.paused = set()

    def request(self, u):
        host = public(u)
        time.sleep(max(0, self.last.get(host, 0) - time.monotonic()))
        self.last[host] = time.monotonic() + 2
        with requests.get(
            u,
            headers={"User-Agent": UA},
            timeout=(4, 10),
            stream=True,
            allow_redirects=False,
        ) as r:
            if r.status_code in (401, 403, 429):
                self.paused.add(host)
            if r.status_code != 200:
                return r.status_code, b""
            data = bytearray()
            for block in r.iter_content(65536):
                data.extend(block)
                if len(data) > (24000000 if data.startswith(b"%PDF") else 8000000):
                    return 413, b""
            return 200, bytes(data)

    def fetch(self, url):
        h = public(url)
        if url in self.seen:
            return self.seen[url]
        if h in self.paused:
            return 403, b""
        if h not in self.rules:
            code, data = self.request("https://" + h + "/robots.txt")
            if code not in (200, 404, 410) or b"<html" in data.lower():
                self.paused.add(h)
                return 403, b""
            policy = RobotFileParser()
            policy.parse(data.decode(errors="replace").splitlines())
            self.rules[h] = policy
        policy = self.rules[h]
        if not policy.can_fetch(UA, url):
            return 403, b""
        delay = policy.crawl_delay(UA) or 0
        if delay > 30:
            return 429, b""
        if delay:
            time.sleep(delay)
        self.seen[url] = self.request(url)
        return self.seen[url]


def chile_date(raw, day):
    if not raw:
        return None
    if len(raw) == 10:
        return raw
    dt = datetime.fromisoformat(raw)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=ZONE)
    dt = dt.astimezone(ZONE)
    return dt.date().isoformat() if day else dt.isoformat()


def municipal(url, body):
    parsed = urlsplit(url)
    if parsed.hostname == "www.muninegrete.cl" and parsed.path.startswith(
        "/concurso-publico-"
    ):
        soup = BeautifulSoup(body, "html.parser")
        article = soup.select_one("article")
        published = soup.select_one('meta[property="article:published_time"]')
        if not article or not published:
            return
        text = " ".join(article.stripped_strings)
        role = re.search(r"proveer el cargo de ([^,]{4,86}),", text, re.I)
        span = re.search(
            r"plazo de postulacion desde el (\d+) de noviembre hasta el (\d+) de diciembre de (20\d{2}) a las (\d+) (\d+) horas",
            normalize(text),
        )
        if role and span and "municipalidad de negrete" in normalize(text):
            y = int(span[3])
            end = datetime(
                y, 12, int(span[2]), int(span[4]), int(span[5]), tzinfo=ZONE
            ).isoformat()
            yield dict(
                url=url,
                unit=digest(normalize(role[1])),
                title=role[1],
                town="Negrete",
                employer="Municipalidad de Negrete",
                opening=str(date(y, 11, int(span[1]))),
                deadline=end,
                employer_deadline=end,
                published=chile_date(published.get("content"), True),
                application=False,
                hold="verify municipal bases",
                origin_hash=hashlib.sha256(body).hexdigest(),
                evidence=digest(text),
            )
        return
    if parsed.hostname not in {
        "www.munimulchen.cl",
        "municipalidadrenaico.cl",
        "municipalidadcollipulli.cl",
        "www.munilossauces.cl",
        "muniercilla.cl",
        "munipuren.cl",
        "mtraiguen.cl",
        "victoriachile.cl",
        "www.muninegrete.cl",
        "www.nacimiento.cl",
        "www.angol.cl",
        "munilumaco.cl",
    } or not re.search(
        "oferta-laboral-|vacantes?-|convocatoria-|llamado-a-concurso-", parsed.path
    ):
        return
    soup = BeautifulSoup(body, "html.parser")
    section = soup.select_one(".entry-content,article, .parte-blanca.imagenes-mision")
    if not section:
        return
    text = " ".join(section.stripped_strings)
    if not re.search(
        r"\b(?:cupos?|vacantes?|contratar|postulantes?)\b", normalize(text)
    ):
        return
    titles = []
    for tag in section.select("h2,h3,li,p,strong"):
        label = " ".join(tag.stripped_strings).strip(" .:")
        match = re.fullmatch(
            r"(?:\(?\d{1,3} cupos?\)?\s+(.{4,80})|(.{4,80}?)\s*\(\d{1,3} cupos?\))",
            label,
            re.I,
        )
        if match:
            title = match[1] or match[2]
            if normalize(title).startswith(("jornada ", "turno ", "horario ")):
                continue
            title = title.split(":")[0].strip()
            if title not in titles:
                titles.append(title)
    if not titles or len(titles) > 20:
        return
    for title in titles:
        yield dict(
            url=url,
            title=title,
            unit=digest(normalize(title)),
            town=None,
            employer=None,
            application=False,
            hold="municipal worksite and validity review",
            evidence=digest(text),
            origin_hash=hashlib.sha256(body).hexdigest(),
        )


def locality(value):
    key = normalize(value)
    return {
        "mininco": "Collipulli",
        "tijeral": "Renaico",
        "huelehueico": "Renaico",
        "capitan pastene": "Lumaco",
        "coihue": "Negrete",
        "coigue": "Negrete",
    }.get(key) or next(
        (t for t in COMMUNES | {"Temuco", "Los Ángeles"} if normalize(t) == key), None
    )


def cards(soup, url):
    tag = soup.select_one("script[data-nuxt-data],script#__NUXT_DATA__")
    if not tag:
        return
    try:
        data = json.loads(tag.string or "")
    except ValueError:
        return
    if not isinstance(data, list):
        return
    seen = set()
    for r in data:
        if not isinstance(r, dict) or "nombreCargo" not in r:
            continue

        def field(name):
            i = r.get(name)
            if type(i) == int and 0 <= i < len(data) and type(data[i]) in (int, str):
                return str(data[i])
            return ""

        unit = field("idOferta")
        town = locality(field("ubicacion").split(",")[0])
        if not town or not unit.isdigit() or unit in seen:
            continue
        seen.add(unit)
        yield dict(
            url=url,
            unit="trabajando:" + unit,
            verified_reference="trabajando:" + unit,
            town=town,
            title=field("nombreCargo"),
            employer=field("nombreEmpresa"),
            published=field("fechaPublicacion").split(" ")[0],
            application=False,
            evidence=digest([unit, field("ubicacion"), field("nombreCargo")]),
            hold="detail required",
        )


def prlac_amendment(url, text):
    if urlsplit(url).hostname != "victoriachile.cl" or not re.search(
        r"DA-modifica-fechas-concurso-bases-PRLAC\.pdf$", url, re.I
    ):
        return
    m = re.search(
        r"etapa de postulacion la recepcion de antecedentes sera en (.{2,120}?) desde (\d+) de noviembre al (\d+) de noviembre de (20\d{2}) desde las (\d+) (\d+) hasta las (\d+) (\d+) horas",
        normalize(text),
    )
    if not m:
        return
    try:
        a, b = [
            datetime(int(m[4]), 11, int(m[i]), int(m[j]), int(m[j + 1]), tzinfo=ZONE)
            for i, j in [(2, 5), (3, 7)]
        ]
    except ValueError:
        return
    if a <= b:
        return dict(
            url=url,
            opens=a.isoformat(),
            deadline=b.isoformat(),
            method=m[1],
            evidence=digest(text),
        )


def municipal_roles(url, text):
    """Keep application windows separate from interviews and decree dates."""
    p = urlsplit(url)
    if p.hostname == "municipalidadrenaico.cl":
        window = re.search(
            r"recepci.n de los .{1,80}?entre el d.a (\d{2}/\d{2}/\d{4}) al\s+(\d{2}/\d{2}/\d{4}).{0,100}?(?:hasta las |a )(\d{2}:\d{2})",
            " ".join(text.split()),
            re.I,
        )
        roles = re.findall(r"^\s*1\.\d+\.-\s*([^:\n]{5,90}):", text, re.M)
        if not window or not roles:
            return
        start = datetime.strptime(window[1], "%d/%m/%Y").date()
        end = datetime.strptime(window[2] + " " + window[3], "%d/%m/%Y %H:%M").replace(
            tzinfo=ZONE
        )
        if start > end.date():
            return
        for role in dict.fromkeys(roles):
            yield dict(
                url=url,
                title=role,
                town="Renaico",
                employer="Municipalidad de Renaico",
                unit=digest(normalize(role)),
                opening=str(start),
                deadline=end.isoformat(),
                application=False,
                hold="verify municipal bases",
                evidence=digest(text),
            )
    if p.hostname == "victoriachile.cl" and (
        "PRLAC" in p.path.upper() or "BASES-GESTOR-COMUNITARIO" in p.path.upper()
    ):
        t = normalize(text)
        if "MODIFICA" in p.path.upper():
            return
        match = re.search(
            r"desde (?:el dia )?(\d+) de noviembre al (\d+) de noviembre de (\d{4})", t
        )
        if not match:
            return
        start = date(int(match[3]), 11, int(match[1]))
        end = date(int(match[3]), 11, int(match[2]))
        if start > end:
            return
        for tag, roles in [
            (
                "PROFESIONALES-SSEE",
                ("kinesiologo", "terapeuta ocupacional", "psicologo"),
            ),
            ("ENCARGADO-RED", ("encargado de red",)),
            ("BASES-GESTOR-COMUNITARIO", ("gestor comunitario",)),
        ]:
            if tag not in p.path.upper():
                continue
            for role in roles:
                if role in t:
                    yield dict(
                        url=url,
                        title=role,
                        town="Victoria",
                        employer="Municipalidad de Victoria",
                        unit=digest(role),
                        opening=str(start),
                        base_deadline=str(end),
                        application=False,
                        hold="verify PRLAC amendments",
                        evidence=digest(text),
                    )


def next_page(url, page):
    """Only follow the next numeric page explicitly advertised by the listing."""
    p = urlsplit(url)
    if p.hostname != "cl.computrabajo.com" or not p.path.startswith("/empleos-"):
        return
    n = int(parse_qs(p.query).get("p", ["1"])[0])
    if not 1 <= n < 10:
        return
    target = p._replace(query="p=" + str(n + 1), fragment="").geturl()
    for a in page.select("[data-path], a[href]"):
        if urljoin(url, a.get("data-path") or a.get("href", "")) == target:
            return target


def indeed(page):
    seen = set()
    for link in page.select("a[data-jk]"):
        key = link["data-jk"]
        li = link.find_parent("li")
        if not li or not re.fullmatch("[a-f0-9]{16}", key) or key in seen:
            continue
        loc = li.select_one('[data-testid="text-location"]')
        company = li.select_one('[data-testid="company-name"]')
        town = locality(loc.get_text(strip=True).split(",")[0]) if loc else None
        if not town:
            continue
        seen.add(key)
        yield dict(
            url="https://cl.indeed.com/viewjob?jk=" + key,
            unit=key,
            title=link.get_text(" ", strip=True),
            town=town,
            employer=company.get_text(" ", strip=True) if company else None,
            application=False,
            evidence=digest(list(li.stripped_strings)),
            hold="Indeed: original required",
        )


def technical_expiry(x):
    if urlsplit(x.get("url", "")).hostname != "cl.computrabajo.com":
        return False
    try:
        return (
            date.fromisoformat(x["deadline"][:10])
            - date.fromisoformat(x["published"][:10])
        ).days == 60
    except (TypeError, KeyError, ValueError):
        return False


def enabled(a):
    return not any(
        t.has_attr("disabled")
        or t.has_attr("hidden")
        or t.get("aria-disabled") == "true"
        or t.get("aria-hidden") == "true"
        or "disabled" in t.get("class", [])
        or re.search(r"display:\s*none|visibility:\s*hidden", t.get("style", ""), re.I)
        for t in [a, *a.parents]
        if hasattr(t, "get")
    )


def assess(x, prior=None):
    """Observation TTL never substitutes for an employer deadline."""
    from .store import deadline

    at = x["checked"]
    x.update(
        application_state=(
            "closed"
            if x.get("hold") == "closed"
            else "enabled" if x.get("application") else "unknown"
        ),
        confidence="insufficient",
        employer_deadline=x.get("employer_deadline"),
        valid_until=None,
    )
    if x.get("hold") and x["hold"] != "recheck required":
        return x
    if not all(
        x.get(k)
        for k in (
            "unit",
            "title",
            "town",
            "employer",
            "published",
            "origin_hash",
            "evidence",
            "application",
        )
    ):
        x["hold"] = "incomplete original"
        return x
    try:
        age = (
            datetime.fromtimestamp(at, ZONE).date()
            - date.fromisoformat(x["published"][:10])
        ).days
        if age < 0 or (x.get("published_at") or 0) > at:
            raise ValueError()
        end = deadline(x.get("deadline"))
        portal = deadline(x.get("portal_expiry"))
    except (ValueError, TypeError):
        x["hold"] = "invalid date"
        return x
    if (end and end <= at) or (portal and portal <= at):
        x["hold"] = "elapsed window review"
        return x
    if (
        prior
        and prior.get("application_state") == "enabled"
        and prior.get("origin_hash")
        and 300 <= at - prior.get("checked", 0) <= 86400
    ):
        if any(
            normalize(prior.get(k) or "") != normalize(x.get(k) or "")
            for k in ("url", "unit", "town", "title", "employer", "published")
        ):
            x["hold"] = "changed identity"
            return x
        if prior.get("hold") in (None, "recheck required"):
            x.update(
                previous_checked=prior["checked"], previous_hash=prior["origin_hash"]
            )
    if not x.get("previous_checked") and not end and age > 1:
        x["hold"] = "recheck required"
        return x
    x.pop("hold", None)
    x.update(
        confidence="corroborated" if x.get("previous_checked") else "observed",
        valid_until=min(t for t in (end, portal, at + 3600) if t),
    )
    return x


def read_jobs(url, body, now):
    host = urlsplit(url).hostname or ""
    soup = BeautifulSoup(body, "html.parser")
    native = job_source_identity(url)
    roles = (
        list(
            postings(
                str(soup), url, COMMUNES | {"Los Ángeles", "Temuco"}, descriptions=True
            )
        )
        if b"JobPosting" in body
        else []
    )
    if not roles and native and host == "portal.chiletrabajos.cl":
        title = soup.select_one("h1")
        company = soup.select_one("h2.h4")
        calendar = soup.select_one("span i.fa-calendar")
        desc = soup.select_one("p.lead")
        if title and company and calendar and desc:
            day = calendar.parent.get_text(strip=True)
            text = desc.get_text(" ", strip=True)
            roles = [
                dict(
                    url=url,
                    title=title.get_text(strip=True),
                    employer=company.get_text(strip=True),
                    town=None,
                    unit=native,
                    published=day,
                    description=text,
                    evidence=digest([text, day]),
                    hold="employer portal: verify worksite and deadline",
                )
            ]
    if not roles and host == "cl.indeed.com":
        roles = list(indeed(soup)) if urlsplit(url).path != "/viewjob" else []
    if not roles and host.endswith(".trabajando.cl"):
        roles = list(cards(soup, url))
    if host == "cl.computrabajo.com" and "/ofertas-de-trabajo/" in url:
        header = soup.select_one("h1 + p")
        uid = urlsplit(url).path.split("-")[-1]
        if header and re.fullmatch("[A-F0-9]{32}", uid):
            company, sep, place = " ".join(header.stripped_strings).rpartition(" - ")
            town = locality(place.split(",")[0]) if sep else None
            if not roles and town:
                roles = [
                    dict(
                        url=url,
                        unit=uid,
                        title=soup.h1.get_text(strip=True),
                        town=town,
                        employer=company,
                        evidence=digest([uid, header.text]),
                        hold="publication date required",
                    )
                ]
            for x in roles:
                x["unit"] = uid
                if town and x.get("town") not in (None, town):
                    x["hold"] = "territory conflict"
                elif town:
                    x["town"] = town
                if normalize(company).startswith("importante empresa"):
                    x["hold"] = "employer unverified"
                x["application"] = any(
                    urlsplit(a["data-href-offer-apply"]).hostname
                    == "candidato.cl.computrabajo.com"
                    and urlsplit(a["data-href-offer-apply"]).scheme == "https"
                    and enabled(a)
                    and (
                        normalize(a.text) in ("postularme", "postular")
                        or not x.get("published")
                    )
                    and parse_qs(urlsplit(a["data-href-offer-apply"]).query).get("oi")
                    == [uid]
                    for a in soup.select("a[data-href-offer-apply]")
                )
    if not roles and host == "jobs.arauco.com" and "/Chile/job/" in url:

        def prop(k):
            a = soup.select_one('[itemprop="' + k + '"]')
            return (a.get("content") or a.get_text(" ", strip=True)) if a else ""

        try:
            pub = (
                datetime.strptime(prop("datePosted"), "%a %b %d %H:%M:%S UTC %Y")
                .date()
                .isoformat()
            )
        except ValueError:
            pub = None
        if prop("title"):
            roles = [
                dict(
                    url=url,
                    title=prop("title"),
                    unit=urlsplit(url).path.strip("/").split("/")[-1],
                    town=locality(prop("addressLocality")),
                    employer=prop("hiringOrganization"),
                    published=pub,
                    evidence=digest(prop("description")),
                    application=False,
                    hold="verify closing date",
                )
            ]
    if host == "www.bne.gob.cl" and not roles:
        for card in soup.select("article.bne-job-card"):
            link = card.select_one("a[href]")
            labels = card.select(".bne-job-card__meta-row")
            if len(labels) < 2:
                continue
            town = locality(labels[-1].get_text(strip=True).split("·")[0].strip())
            if (
                not link
                or not town
                or not re.fullmatch(r"https://www.bne.gob.cl/ofertas/\d+", link["href"])
            ):
                continue
            roles.append(
                dict(
                    url=link["href"],
                    unit=link["href"].split("/")[-1],
                    title=link.get("aria-label"),
                    employer=labels[0].get_text(strip=True),
                    town=town,
                    evidence=digest(str(card)),
                    hold="BNE original required",
                )
            )
    if not roles:
        yield from municipal(url, body)
    for x in roles:
        for field in ("published", "deadline"):
            if not isinstance(x.get(field), str):
                x[field] = None
        if host == "cl.indeed.com" and urlsplit(url).path == "/viewjob":
            key = parse_qs(urlsplit(url).query).get("jk", [""])[0]
            canonical = soup.select_one('link[rel="canonical"]')
            if (
                len(roles) != 1
                or not re.fullmatch("[a-f0-9]{16}", key)
                or not canonical
                or canonical.get("href", "").replace("http://", "https://", 1) != url
            ):
                x["hold"] = "Indeed identity conflict"
            else:
                x["unit"] = key
                x["application"] = any(
                    enabled(a)
                    and normalize(a.text).startswith(("postular", "solicitar"))
                    for a in soup.select(
                        'button[data-testid="viewjob-apply"],a[data-testid="viewjob-indeed-apply"][href]'
                    )
                )
        if native:
            if len(roles) != 1:
                continue
            if x.get("unit") not in (native, None):
                continue
            x["unit"] = native
            try:
                x["published"] = chile_date(x.get("published"), True)
            except (ValueError, OverflowError):
                x["published"] = None
            try:
                x["deadline"] = chile_date(x.get("deadline"), False)
            except (ValueError, OverflowError):
                x["deadline"] = None
            target = "/trabajo/postular/" + native.split(":")[1]
            x["application"] = any(
                urljoin(url, a["href"]) == "https://www.chiletrabajos.cl" + target
                and enabled(a)
                and normalize(a.text) == "postular"
                for a in soup.select("a[href]")
            )
        x["origin_hash"] = hashlib.sha256(body).hexdigest()
        x["checked"] = int(now)
        if x["town"] in {"Los Ángeles", "Temuco"}:
            x["area"] = "complementary"
        for field in ("title", "employer"):
            if not isinstance(x.get(field), str):
                x[field] = ""
            x[field] = html.unescape(x[field]).strip()
        title = " " + normalize(x["title"]) + " "
        description = normalize(
            BeautifulSoup(
                str(x.pop("description", None) or ""), "html.parser"
            ).get_text(" ", strip=True)
        )
        # Only a labelled employer application deadline, never an interview date.
        explicit = re.findall(
            r"\b(?:cierre de postulaciones|postular hasta|plazo de postulacion hasta) (?:el )?(\d{1,2}) (\d{1,2}) (20\d{2})\b",
            description,
        )
        if len(set(explicit)) == 1:
            d, m, y = map(int, explicit[0])
            try:
                x["employer_deadline"] = date(y, m, d).isoformat()
            except ValueError:
                x["hold"] = "invalid closing date"
        elif explicit:
            x["hold"] = "conflicting deadlines"
        if (
            host == "portal.chiletrabajos.cl"
            and native
            and url.startswith(
                "https://portal.chiletrabajos.cl/empresa/serfonac/trabajo/"
            )
            and normalize(x["employer"]) == "serfonac"
        ):
            target = url.replace("/trabajo/", "/trabajo/postular/")
            x["application"] = any(
                enabled(a)
                and normalize(a.text) == "postular"
                and a.get("onclick") == "location.href='" + target + "';"
                for a in soup.select("button.postular")
            )
            if re.search(
                r"\b(?:con base en|practica presencial en|lugar) nacimiento\b",
                description,
            ):
                x["town"] = "Nacimiento"
                x["worksite_method"] = "employer_explicit_base"
                if x.get("hold") == "employer portal: verify worksite and deadline":
                    x.pop("hold")
        if host == "cl.computrabajo.com":
            content = soup.select_one("p.mbB")
            if content and len(normalize(content.text)) >= 150:
                x["body_hash"] = digest(normalize(content.text))
                description = description + " " + normalize(content.text)
        # A residence requirement is not a worksite. Route jobs may span several communes.
        if re.search(r"\bresidencia (?:comprobable )?en\b", title):
            x["hold"] = "residence is not a worksite"
        for segment in re.findall(
            r"\b(?:desempenarse en la zona de|ruta por|cobertura en las comunas de|zona de trabajo) (.{1,90})",
            description,
        ):
            if (
                len(
                    {
                        t
                        for t in COMMUNES
                        if re.search(r"\b" + normalize(t) + r"\b", segment)
                    }
                )
                > 1
            ):
                x["hold"] = "multiple worksites"
        # An explicit worksite in the employer text and title outweighs a portal search area.
        places = COMMUNES | {"Los Ángeles", "Temuco"}
        exact = [
            t
            for t in COMMUNES
            if " " + normalize(t) + " " in title
            and re.search(
                r"\bequipo de trabajo en (?:el sector de )?" + normalize(t) + r"\b",
                description,
            )
        ]
        if (
            native
            and len(exact) == 1
            and not any(
                " " + normalize(t) + " " in " " + description + " "
                for t in places - {exact[0]}
            )
        ):
            x["portal_town"] = x["town"]
            x["town"] = exact[0]
            x["worksite_method"] = "title_and_explicit_worksite"
            x.pop("area", None)
        if any(
            " " + normalize(t) + " " in title and t != x.get("town")
            for t in COMMUNES | {"Los Ángeles", "Temuco"}
        ):
            x["hold"] = "territory conflict"
        if re.search(
            r"\b(?:online|on line|remoto|teletrabajo)\b", title + " " + description
        ):
            x["hold"] = "remote worksite review"
        for place in COMMUNES | {"Temuco", "Los Ángeles", "Perquenco"}:
            if x["town"] != place and re.search(
                r"\b(?:comuna de|ciudad de|desempenarse en|trabajar en|desarrollarse en) "
                + normalize(place)
                + r"\b",
                description,
            ):
                x["hold"] = "territory conflict"
        if re.search(r"\b(?:quillon|bulnes|cabrero|canete|nueva imperial)\b", title):
            x["hold"] = "multiple worksites"
        if " perquenco " in title:
            x["hold"] = "territory conflict"
        if not normalize(x["employer"]) or normalize(x["employer"]) in {
            "confidencial",
            "empresa confidencial",
            "empresa",
            "reservado",
            "no informa",
            "empresa de energias renovables",
            "distribuidora consumo masivo",
            "planta productiva",
            "n a",
            "s n",
        }:
            x["hold"] = "employer unverified"
        if host in {"bebee.com", "cl.jooble.org"}:
            x["hold"] = x.get("hold") or "confirm employer original"
        if x.get("deadline"):
            x["portal_expiry"] = x["deadline"]
            if technical_expiry(x) or host == "cl.indeed.com":
                x.pop("deadline")
        if x.get("employer_deadline"):
            x["deadline"] = x["employer_deadline"]
        if re.search(
            "oferta (?:ya )?(?:finalizada|cerrada|expirada)|ya no acepta postulaciones|esta oferta (?:ha caducado|ya no esta disponible)|este empleo ha caducado",
            soup.get_text(" ", strip=True),
            re.I,
        ):
            x["hold"] = "closed"
        yield assess(x)


def admit(s, x, engine, source):
    x = dict(x)
    k = identity(x)
    if s.sql("select 1 from previous where id=?", (k,)).fetchone():
        x.update(hold="prior receipt required", prior_delivery=True)
    if x.get("prior_delivery"):
        x["hold"] = "prior receipt required"
    if not x.get("origin_hash"):
        x["hold"] = "original required"
    if x.get("published"):
        try:
            age = (
                datetime.fromtimestamp(s.now(), ZONE).date()
                - datetime.fromisoformat(x["published"]).date()
            ).days
            x["priority"] = 3 if age <= 1 else 2 if age == 2 else 1
        except (ValueError, TypeError):
            x["hold"] = "invalid date"
    old = s.job(k)
    if old and x.get("confidence"):
        prior = json.loads(old["item"])
        if prior.get("checked", 0) > x["checked"]:
            return k
        assess(x, prior)
    if old and old["state"] == "ready" and x.get("origin_hash"):
        prev = json.loads(old["item"])
        if technical_expiry(prev):
            prev["portal_expiry"] = prev.pop("deadline")
        if x.get("hold") or any(
            prev.get(key) != x.get(key)
            for key in (
                "town",
                "portal_expiry",
                "deadline",
                "employer",
                "published",
                "title",
                "application",
            )
        ):
            with s.tx():
                if s.job(k)["state"] == "ready":
                    s._move(k, "quarantine", "source changed before dispatch", x)
        elif x.get("valid_until") and x["checked"] > prev.get("checked", 0):
            with s.tx():
                from .store import deadline

                if s.sql(
                    "update jobs set item=?,expires=? where id=? and state='ready' and item=?",
                    (json.dumps(x), deadline(x.get("deadline")), k, old["item"]),
                ).rowcount:
                    s._event(k, "rechecked", "same original", x)
            return k
    if (
        old
        and not x.get("valid_until")
        and x.get("hold") != "recheck required"
        and x.get("origin_hash")
        and json.loads(old["item"]).get("origin_hash") == x["origin_hash"]
        and old["engine"] == engine
    ):
        return k
    if (
        old
        and old["state"] in ("evidence", "ocr", "restricted")
        and (not x.get("hold") or x.get("hold") == "recheck required")
        and x.get("evidence")
        and all(
            x.get(f)
            for f in ("application", "unit", "town", "title", "employer", "published")
        )
    ):
        prior = json.loads(old["item"])
        if (
            x.get("hold") == "recheck required"
            and prior.get("application_state") == "enabled"
            and prior.get("hold") in (None, "recheck required")
            and 0 <= x["checked"] - prior.get("checked", 0) < 86400
        ):
            return k
        if not prior.get("prior_delivery") and all(
            not prior.get(f) or normalize(prior[f]) == normalize(x[f])
            for f in ("title", "town", "employer")
        ):
            try:
                s.refresh(k, x)
            except ValueError:
                x["hold"] = "evidence conflict"
    return s.add(x, engine, source)


def host_is_aggregate(url):
    return urlsplit(url).hostname in {
        "jobs.arauco.com",
        "www.bne.gob.cl",
        "www.indap.gob.cl",
    }


def visit(s, entry, reader):
    url = entry["url"]
    engine = entry["engine"]
    name = entry["id"]
    status, body = reader.fetch(url)
    result = dict(http=status, useful=False, bytes=len(body), candidates=0)
    if status != 200:
        return result
    if b"Verificando su navegador" in body:
        if hasattr(reader, "paused"):
            reader.paused.add(urlsplit(url).hostname)
        result["restricted"] = True
        return result
    result["evidence"] = hashlib.sha256(body).hexdigest()
    if body.startswith((b"%PDF", b"\x89PNG", b"\xff\xd8")):
        from .runtime.shadow_worker import save_text

        s.sql(
            "create table if not exists document_reviews(digest text,source text,status text,text_hash text,primary key(digest,source))"
        )
        token = result["evidence"]
        source = digest(canonical_url(url))
        previous = s.sql(
            "select status from document_reviews where digest=? and source=?",
            (token, source),
        ).fetchone()
        if previous and previous[0] == "useful":
            result.update(document="unchanged", useful=True, matched=[])
            return result
        state, text = extract(200, body, "pdf" if body.startswith(b"%PDF") else "image")
        filename = s.sql("pragma database_list").fetchone()[2]
        if filename:
            save_text(Path(filename).parent, token, text)
        result.update(
            useful=state == "useful", document=state, candidates=1, matched=[]
        )
        item = dict(
            url=url,
            ocr=state != "useful",
            hold="document fields required" if state == "useful" else None,
            evidence=token,
            text_hash=digest(text),
        )
        if state == "useful" and urlsplit(url).hostname == "municipalidadcollipulli.cl":
            role = re.search(
                r"PARA PROVEER EL CARGO DE\s+(.{6,180}?)(?:\.|\n\s*LA ALCALDIA)",
                text[:1600],
                re.S | re.I,
            )
            if role and "municipalidad de collipulli" in normalize(text[:1800]):
                item.update(
                    unit=digest(canonical_url(url)),
                    title=" ".join(role[1].split()),
                    town="Collipulli",
                    employer="Municipalidad de Collipulli",
                    hold="OCR check publication and deadline",
                )
        amendment = prlac_amendment(url, text)
        if amendment:
            item.update(amendment, hold="amendment only: reconcile with original roles")
            result["amendment"] = amendment["deadline"]
        roles = list(municipal_roles(url, text)) if state == "useful" else []
        for role in roles:
            role["origin_hash"] = token
            admit(s, role, engine, name)
        if roles:
            result.update(
                candidates=len(roles), matched=sorted({r["town"] for r in roles})
            )
        key = s.add(item, engine, name)
        if state == "useful" and s.job(key)["state"] == "ocr":
            s.refresh(key, item)
        with s.tx():
            if not previous or previous[0] != state:
                s.sql(
                    "insert or replace into document_reviews values(?,?,?,?)",
                    (token, source, state, digest(text)),
                )
                s._event(key, "document_read", state, [token, digest(text)])
        return result
    matched = set()
    for x in read_jobs(url, body, s.now()):
        if x.get("town"):
            matched.add(x["town"])
        key = admit(s, x, engine, name)
        if x.get("confidence") and x.get("hold") in (None, "recheck required"):
            result["recheck"] = (
                900 if not json.loads(s.job(key)["item"]).get("valid_until") else 3000
            )
        if (
            urlsplit(url).hostname == "cl.indeed.com"
            and x["url"] != url
            and x["url"].startswith("https://cl.indeed.com/viewjob?jk=")
        ):
            s.sql(
                "insert or ignore into sources values(?,?,?,0)",
                (
                    canonical_url(x["url"]),
                    json.dumps(
                        dict(
                            id=digest(x["url"]),
                            engine=engine,
                            towns=[x["town"]],
                            url=x["url"],
                        )
                    ),
                    s.now(),
                ),
            )
        result["candidates"] += 1
    if entry.get("links"):
        links = set()
        page = BeautifulSoup(body, "html.parser")
        nxt = next_page(url, page)
        if nxt:
            child = dict(
                id=digest(nxt),
                engine=engine,
                towns=entry["towns"],
                url=nxt,
                links=entry["links"],
                pagination=True,
            )
            s.sql(
                "insert or ignore into sources values(?,?,?,0)",
                (canonical_url(nxt), json.dumps(child), s.now()),
            )
            result["next_page"] = digest(nxt)
        council = entry["engine"] == "A" or entry.get("municipal")
        for a in page.select(
            "a[href],article img[src],.entry-content img[src]" if council else "a[href]"
        ):
            u = urljoin(url, a.get("href") or a.get("src") or "").split("#")[0]
            path = urlsplit(u).path
            doc = re.search(r"(?i)\.(pdf|png|jpe?g)$", path)
            if urlsplit(url).path == "/talentfinder/empleos":
                article = a.find_parent("article")
                parts = article.select("p") if article else []
                if (
                    len(parts) < 2
                    or locality(parts[1].get_text(" ", strip=True).split(",")[0])
                    not in COMMUNES
                ):
                    continue
            if job_source_identity(u):
                u = u.split("?")[0]
            special = council and (
                doc
                or re.search(
                    "omil|concurso|vacante|oferta laboral|postulacion",
                    normalize(a.get_text(" ", strip=True) + " " + path),
                )
            )
            if (
                not canonical_url(u)
                or urlsplit(u).hostname != urlsplit(url).hostname
                or not (
                    special
                    or re.fullmatch(entry["links"], path)
                    or indap_job_link(url, u, a.get_text(" ", strip=True))
                )
            ):
                continue
            child = dict(
                id=digest(u),
                engine="B" if doc else "C",
                towns=entry["towns"],
                url=u,
            )
            if council and not doc and entry.get("depth", 0) < 2:
                child.update(
                    municipal=True,
                    depth=entry.get("depth", 0) + 1,
                    links=entry["links"],
                )
            if host_is_aggregate(url) and not doc and not council:
                child["towns"] = []
            if canonical_url(u) == canonical_url(url):
                continue
            links.add(canonical_url(u))
            s.sql(
                "insert or ignore into sources values(?,?,?,0)",
                (canonical_url(u), json.dumps(child), s.now()),
            )
            if len(links) >= 100:
                break
        result["links"] = len(links)
    result["matched"] = sorted(matched)
    result["useful"] = bool(result["candidates"])
    return result
