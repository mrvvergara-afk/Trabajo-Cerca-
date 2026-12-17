"""Exact historical adjudications, live original recheck, no production writes."""
import html
import re
import unicodedata
from urllib.parse import urlsplit
from urllib.request import Request,urlopen
from motor_d_catalog_probe import source_identity

# Scoped to identities actually audited on 2026-12-17. Never a general
# exemption for missing jobs. A changed or unreachable original stays blocked.
OUTSIDE={
 "d_4de1ef999c10ba4947aa":("3935812","lider prevencion de riesgo y sistema integrado de gestion","santiago",None),
 "d_62e23c5d9bc15004ccf2":("3937247","ayudante obra civil","santiago","la victoria, comuna de la granja, santiago"),
 "d_24aa2b93041da064e5d2":("3937254","analista tecnico","santiago","la victoria, comuna de la granja, santiago"),
 "d_bf620420ab7734288092":("3471836","supervisor obra civil","santiago","la victoria, comuna de la granja, santiago"),
 "d_8e915cbc2a6d186e18de":("3925525","subjefe de tienda victoria","concepcion","mallplaza trebol"),
}
TERRITORY={
 "d_bef43ecfd4d8417f1770":("3924497","free-c9a7209710e4ccc2807b3b51e8909ad00bcbb490",{"Purén"},{"Purén","Los Sauces","Traiguén"},"prevencionista de riesgos","puren, los sauces y traiguen"),
 "d_1a99f7fd5b8b9d116634":("3934867","free-dfa1f8d173984ff01036feb5981907a7062d1c20",{"Purén"},{"Collipulli"},"analista de vibraciones","ubicacion: mininco, planta plywood"),
 "d_5cc1e31b3ff3d83ea28b":("3935615","chatgpt_d_5cc1e31b3ff3d83ea28b",{"Purén"},{"Collipulli"},"prevencionista","faena ubicada en mininco"),
}
LOCAL=r"\b(?:angol|collipulli|ercilla|lumaco|los sauces|puren|renaico|traiguen|victoria|mininco|mulchen|negrete|nacimiento|coihue|coigue|capitan pastene|huelehueico|tijeral)\b"

def norm(s):
    return " ".join("".join(c for c in unicodedata.normalize("NFD",s.casefold()) if not unicodedata.combining(c)).split())

def read_original(url):
    try:
        u=urlsplit(url)
        if u.scheme!="https" or u.netloc!="www.chiletrabajos.cl" or not re.fullmatch(r"/trabajo/[a-z0-9-]+-\d{5,12}",u.path):return None
        req=Request(url,headers={"User-Agent":"TrabajoCerca-AutonomyReadOnly/1.0","Accept":"text/html"})
        with urlopen(req,timeout=12) as res:
            final=urlsplit(res.geturl())
            if res.status!=200 or final.scheme!="https" or final.netloc!=u.netloc or final.path.rstrip("/") not in (u.path,"/trabajo/"+u.path.rsplit("-",1)[-1]):return None
            raw=res.read(1_000_001)
            if len(raw)>1_000_000:return None
            return raw.decode("utf8","replace")
    except (OSError,ValueError,TypeError):return None

def scope(raw):
    if not raw:return None
    raw=re.sub(r"<(script|style|nav|footer)\b[^>]*>[\s\S]*?</\1>"," ",raw,flags=re.I)
    h=re.search(r"<h1\b[^>]*>([\s\S]*?)</h1>",raw,re.I)
    if not h:return None
    def plain(s):return norm(html.unescape(re.sub(r"<[^>]+>"," ",s)))
    title=plain(h[1])
    text=plain(raw[h.start():])
    parts=re.split(r"descripci[oó]n oferta de trabajo",text,maxsplit=1)
    if len(parts)!=2:return None
    header=parts[0]
    body=re.split(r"\b(?:beneficios|comparte por redes sociales|estadisticas del anuncio)\b",parts[1],maxsplit=1)[0]
    if len(body)<40:return None
    return title,header,body

def outside_evidence(item,rows,reader=read_original):
    rule=OUTSIDE.get(item.get("id_fuente"))
    url=item.get("url_original")
    if not rule or source_identity(url)!="chiletrabajos:"+rule[0]:return False
    if any(source_identity(x.get("url"))=="chiletrabajos:"+rule[0] for x in rows):return False
    parsed=scope(reader(url))
    if not parsed:return False
    title,header,body=parsed
    if rule[1] not in title or not re.search(r"\bubicacion\s+"+re.escape(rule[2])+r"\b",header):return False
    # Do not accept a contradictory local worksite; remove only the exact
    # known nonlocal expression, not every occurrence of Victoria.
    remaining=body
    if rule[3]:
        if rule[3] not in body:return False
        remaining=body.replace(rule[3]," ")
        if rule[0]=="3925525":remaining=re.sub(r"victoria\s*[´’' ]?s secret"," ",remaining)
    return not re.search(LOCAL,remaining)

def territory_evidence(item,rows,reader=read_original):
    rule=TERRITORY.get(item.get("id_fuente"));url=item.get("url_original")
    if not rule or source_identity(url)!="chiletrabajos:"+rule[0] or item.get("catalog_id")!=rule[1]:return False
    if set(item.get("expected_work_communes") or [])!=rule[2] or set(item.get("catalog_work_communes") or [])!=rule[3]:return False
    matches=[r for r in rows if r.get("id")==rule[1] and source_identity(r.get("url"))=="chiletrabajos:"+rule[0]]
    if len(matches)!=1 or matches[0].get("active") is False or matches[0].get("verified") is not True or set(matches[0].get("workCommunes") or [])!=rule[3]:return False
    parsed=scope(reader(url))
    return bool(parsed and rule[4] in parsed[0] and rule[5] in parsed[2])
