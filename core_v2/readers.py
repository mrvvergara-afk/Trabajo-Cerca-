"""Bounded public reads. Only operator-registered HTTPS origins and their own links."""

import json, re, hashlib, ipaddress, socket, time, html
from datetime import datetime
from urllib.parse import urlsplit, urljoin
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
                if len(data) > 8000000:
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
    if parsed.hostname != "www.munimulchen.cl" or not parsed.path.startswith(
        "/oferta-laboral-"
    ):
        return
    soup = BeautifulSoup(body, "html.parser")
    section = soup.select_one("article, .parte-blanca.imagenes-mision")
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


def read_jobs(url, body, now):
    if b"JobPosting" not in body:
        yield from municipal(url, body)
        return
    soup = BeautifulSoup(body, "html.parser")
    raw = str(soup)
    native = job_source_identity(url)
    roles = list(
        postings(raw, url, COMMUNES | {"Los Ángeles", "Temuco"}, descriptions=True)
    )
    for x in roles:
        if native:
            if len(roles) != 1:
                continue
            if x.get("unit") not in (native, None):
                continue
            x["unit"] = native
            x["published"] = chile_date(x.get("published"), True)
            x["deadline"] = chile_date(x.get("deadline"), False)
            target = "/trabajo/postular/" + native.split(":")[1]
            x["application"] = any(
                urljoin(url, a["href"]) == "https://www.chiletrabajos.cl" + target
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
        if not x.get("deadline"):
            x["hold"] = "validity unproven"
        if re.search(
            "oferta (?:ya )?(?:finalizada|cerrada|expirada)|ya no acepta postulaciones",
            soup.get_text(" ", strip=True),
            re.I,
        ):
            x["hold"] = "closed"
        yield x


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
    if (
        old
        and x.get("origin_hash")
        and json.loads(old["item"]).get("origin_hash") == x["origin_hash"]
        and old["engine"] == engine
    ):
        return k
    if (
        old
        and old["state"] in ("evidence", "ocr", "restricted")
        and not x.get("hold")
        and x.get("evidence")
        and all(
            x.get(f)
            for f in ("application", "unit", "town", "title", "employer", "published")
        )
    ):
        prior = json.loads(old["item"])
        if not prior.get("prior_delivery") and all(
            not prior.get(f) or normalize(prior[f]) == normalize(x[f])
            for f in ("title", "town", "employer")
        ):
            s.refresh(k, x)
    return s.add(x, engine, source)


def visit(s, entry, reader):
    url = entry["url"]
    engine = entry["engine"]
    name = entry["id"]
    status, body = reader.fetch(url)
    result = dict(http=status, useful=False, bytes=len(body), candidates=0)
    if status != 200:
        return result
    result["evidence"] = hashlib.sha256(body).hexdigest()
    if body.startswith((b"%PDF", b"\x89PNG", b"\xff\xd8")):
        state, text = extract(200, body, "pdf" if body.startswith(b"%PDF") else "image")
        result.update(useful=state == "useful", document=state, candidates=1)
        key = s.add(
            dict(
                url=url, ocr=True, evidence=result["evidence"], text_hash=digest(text)
            ),
            engine,
            name,
        )
        with s.tx():
            if not s.sql(
                "select 1 from events where id=? and state='document_read'", (key,)
            ).fetchone():
                s._event(
                    key, "document_read", state, [result["evidence"], digest(text)]
                )
        return result
    for x in read_jobs(url, body, s.now()):
        admit(s, x, engine, name)
        result["candidates"] += 1
    if entry.get("links"):
        links = set()
        for a in BeautifulSoup(body, "html.parser").select("a[href]"):
            u = urljoin(url, a["href"]).split("#")[0]
            if (
                not canonical_url(u)
                or urlsplit(u).hostname != urlsplit(url).hostname
                or not re.fullmatch(entry["links"], urlsplit(u).path)
            ):
                continue
            child = dict(
                id=digest(u),
                engine="B" if u.lower().endswith((".pdf", ".png", ".jpg")) else "C",
                towns=entry["towns"],
                url=u,
            )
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
    result["useful"] = bool(result["candidates"])
    return result
