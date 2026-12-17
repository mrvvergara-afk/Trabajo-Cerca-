"""Read-only production smoke test for Trabajo Cerca A/D.
No offers are inserted and no admin endpoints are called.
"""
import json
from datetime import datetime,timezone
from zoneinfo import ZoneInfo
import sys
import urllib.parse
import urllib.request

BASE="https://api-v2.appdeploy.ai/app/trabajo-cerca-laboratorio-3ojgro"
KNOWN_D={
 "https://www.chiletrabajos.cl/trabajo/se-buscan-enfierradores-nacimiento-3926105",
 "https://www.chiletrabajos.cl/trabajo/psicologo-a-22-horas-3926911",
 "https://www.chiletrabajos.cl/trabajo/m1-moldajero-obra-gruesa-hospital-de-nacimiento-contrato-a-trato-3887988"
}
# Explicit source expiry date, not an invented rolling age filter.
# On the expiry day status can change at any hour; flag for manual review,
# but do not assert that the posting must remain public permanently.
D_SOURCE_EXPIRIES={
 "https://www.chiletrabajos.cl/trabajo/m1-moldajero-obra-gruesa-hospital-de-nacimiento-contrato-a-trato-3887988":"2026-11-16"
}
def fetch(path):
    with urllib.request.urlopen(urllib.request.Request(BASE+path,headers={
        "Accept":"application/json","User-Agent":"TrabajoCerca-A-D-ReadOnlyQA/1.0"}),timeout=18) as r:
        return json.load(r)

A_CLOSED_SOURCE = "https://www.chiletrabajos.cl/trabajo/bodeguero-a-plan-navidad-preunic-angol-3925963"

def assert_historical_closure(url,matches):
    """A closure receipt must never become a permanent visibility requirement.

    If the exact previously closed identity reappears, request a fresh source
    verification rather than silently approving it or deleting anything.
    """
    if url==A_CLOSED_SOURCE and matches:
        raise AssertionError("Previously closed Preunic identity reappeared; reverify original before accepting")



def original_chiletrabajos_status(url, today, reader=None):
    """Recheck a known original before treating an absent historical row as a regression."""
    import re
    import html
    parsed=urllib.parse.urlsplit(url)
    if parsed.scheme!="https" or parsed.netloc!="www.chiletrabajos.cl" or not re.fullmatch(r"/trabajo/[a-z0-9-]+-\d{5,12}",parsed.path):
        return "unverified"
    try:
        if reader is None:
            request=urllib.request.Request(url,headers={"User-Agent":"TrabajoCerca-A-D-ReadOnlyQA/1.0","Accept":"text/html"})
            with urllib.request.urlopen(request,timeout=12) as response:
                if response.status!=200 or urllib.parse.urlsplit(response.geturl()).netloc!=parsed.netloc:
                    return "unverified"
                final=urllib.parse.urlsplit(response.geturl()).path
                identity=parsed.path.rsplit("-",1)[-1]
                if not (final.rstrip("/")==parsed.path or final.rstrip("/")=="/trabajo/"+identity):
                    return "unverified"
                raw=response.read(1_000_000).decode("utf-8","replace")
        else:
            raw=reader(url)
        text=re.sub(r"\s+"," ",html.unescape(re.sub(r"<[^>]+>"," ",raw)))
        if re.search(r"este anuncio ha expirado o ha sido desactivado por el empleador",text,re.I):
            return "closed"
        expiry=re.search(r"\bExpira\s+(20\d{2}-\d{2}-\d{2})\b",text,re.I)
        if expiry:
            try:
                if datetime.fromisoformat(expiry.group(1)).date()<today:return "expired"
            except ValueError:
                return "unverified"
            if re.search(r"\bPostular\b",text,re.I) and re.search(r"\bBuscado\b",text,re.I):
                return "open"
        return "unverified"
    except (OSError, ValueError, TypeError):
        return "unverified"


def main():
    status=fetch("/api/ops/free-public-sources")
    print("A_SOURCE_STATUS",json.dumps({
        "initialized":status.get("initialized"),"publishedConfirmed":status.get("publishedConfirmed"),
        "pending":status.get("pending"),"checkedAt":status.get("checkedAt"),
        "verifiedLastRun":(status.get("summary") or {}).get("verified")
    },ensure_ascii=False))
    print("A_PENDING_DETAIL",json.dumps({
        "html_pending":status.get("pending"),
        "documents":len(((status.get("documentWork") or {}).get("items") or [])),
        "rechecks":(status.get("summary") or {}).get("reverificationBacklog"),
        "checked_at":status.get("checkedAt")
    },ensure_ascii=False))
    bc=fetch("/api/ops/fast-bc")
    print("MOTOR_B_C_LIVE",json.dumps(bc,ensure_ascii=False))
    assert bc.get("historicalQueuesReopened") is False,"Legacy B/C queues were reopened"
    assert isinstance(bc.get("decisions"),dict),"B/C diagnostics missing"
    print("MOTOR_C_HTML",json.dumps(bc.get("htmlLastBatch"),ensure_ascii=False))
    now=datetime.now(timezone.utc)
    def age_minutes(stamp):
        return (now-datetime.fromisoformat(stamp.replace("Z","+00:00"))).total_seconds()/60
    print("MOTOR_HEALTH",json.dumps({
      "a_age_minutes":round(age_minutes(status["checkedAt"]),1) if status.get("checkedAt") else None,
      "bc_age_minutes":round(age_minutes(bc["lastRunAt"]),1) if bc.get("lastRunAt") else None
    }))
    assert status.get("checkedAt") and age_minutes(status["checkedAt"])<100,"A scan stopped or stale"
    # B/C process residual evidence queues; they do not run every 45 minutes.
    # Preserve a meaningful four-hour freshness alert, not a false A/D failure at 64 min.
    assert bc.get("lastRunAt") and age_minutes(bc["lastRunAt"])<240,"B/C evidence pipeline stopped for over four hours"
    from collections import Counter
    import re
    docs=(status.get("documentWork") or {}).get("items") or []
    print("A_DOCUMENT_SOURCE_BREAKDOWN",json.dumps({
        "total":len(docs),
        "types":dict(Counter(str(item.get("url","")).split("?")[0].rsplit(".",1)[-1].lower() for item in docs)),
        "older_upload_year_month":dict(Counter(m.group(1) for item in docs if (m:=re.search(r"/(20\\d{2}/(?:0[1-9]|1[0-2]))/",str(item.get("url","")))))),
        "kinds":dict(Counter(str(item.get("kind")) for item in docs))
    },ensure_ascii=False))
    print("A_NONPDF_SAMPLE",json.dumps([
      {"url":row.get("url"),"source":row.get("source")}
      for row in docs if not re.search(r"\\.pdf(?:\\?|$)",str(row.get("url","")),re.I)
    ][:12],ensure_ascii=False))
    print("A_DOCUMENT_ACTIVE_9",json.dumps([{"url":row.get("url"),"source":row.get("source")} for row in docs][:15],ensure_ascii=False))
    assert status.get("initialized") is True,"A not initialized"
    cursor=None
    items=[]
    visited=set()
    ids=set()
    expected_total=None
    for i in range(80):
        params={"fresh":"1"}
        if cursor:params["cursor"]=cursor
        feed=fetch("/api/listings?"+urllib.parse.urlencode(params))
        assert isinstance(feed.get("items"),list),"Public feed unavailable"
        assert not any(feed.get(k) is True for k in ("feedRebuilding","degraded","provisional")),"Public feed provisional or degraded"
        total=feed.get("totalJobOffers")
        assert type(total) is int and total>=0,"Public feed total missing"
        if expected_total is None:expected_total=total
        assert total==expected_total,"Public feed changed during pagination"
        for item in feed["items"]:
            assert isinstance(item,dict) and isinstance(item.get("id"),str) and item["id"],"Public identity missing"
            assert item["id"] not in ids,"Duplicate public ID during pagination"
            ids.add(item["id"]);items.append(item)
        nxt=feed.get("nextCursor")
        if not nxt:
            assert feed.get("hasMore") is not True and len(items)>=expected_total,"Public feed incomplete"
            break
        assert isinstance(nxt,str) and len(nxt)<=1500,"Invalid public cursor"
        assert nxt not in visited,"Feed cursor loop"
        visited.add(nxt);cursor=nxt
    else:
        raise AssertionError("Feed pagination incomplete")
    urls={str(item.get("url","")).rstrip("/") for item in items}
    from collections import Counter
    counts=Counter(str(row.get("url","")).rstrip("/") for row in items if row.get("url"))
    duplicate_urls={url:num for url,num in counts.items() if num>1}
    angol=[item for item in items if any("angol" in str(item.get(k,"")).lower() for k in ("workLocation","workCommunes","commune","title"))]
    markers=["asistente de aseo pt 20 hr","administrativo/a de tesorería","click and collect","apoyo piso navidad"]
    evidence={needle:[{"title":row.get("title"),"url":row.get("url")} for row in angol if needle in str(row.get("title","")).lower()][:3] for needle in markers}
    print("INDEED_ANGOL_PUBLIC_CROSSCHECK",json.dumps({
      "public_angol_count":len(angol),"job_titles_mentioned_by_indeed":evidence,
      "matched_indications":sum(bool(x) for x in evidence.values())
    },ensure_ascii=False))
    print("PUBLIC_DUPLICATES",json.dumps({"exact_duplicate_urls":len(duplicate_urls),
        "sample":list(duplicate_urls.items())[:8]},ensure_ascii=False))
    a_url="https://www.chiletrabajos.cl/trabajo/bodeguero-a-plan-navidad-preunic-angol-3925963"
    a_match=[item for item in items if str(item.get("url","")).rstrip("/")==a_url]
    print("A_KNOWN_VERIFIED",json.dumps({"url":a_url,"public_visible":bool(a_match),
        "match": [{k:row.get(k) for k in ("title","company","source","verified","review","active")} for row in a_match[:2]]},
        ensure_ascii=False))
    # A historical verified receipt is not an assertion of current vigency.
    # Original individual page 3925963 explicitly says expired/deactivated
    # (independent source observation on 2026-12-17). Never force republish.
    assert_historical_closure(a_url,a_match)
    print("A_HISTORICAL_CLOSURE",json.dumps({"url":a_url,
        "observed_on":"2026-12-17","status":"source_expired_or_deactivated",
        "public_visible":bool(a_match),"required_visible":False}))
    today_local=datetime.now(ZoneInfo("America/Santiago")).date()
    due_or_expired={
        url for url,date in D_SOURCE_EXPIRIES.items()
        if datetime.fromisoformat(date).date()<=today_local
    }
    required=KNOWN_D-due_or_expired
    missing=sorted(required-urls)
    # The absent historical identity is only exempted with explicit closure
    # from a new original page read; a blocked or unknown source stays red.
    missing_original_status={url:original_chiletrabajos_status(url,today_local) for url in missing}
    print("D_MISSING_ORIGINAL_RECHECK",json.dumps(missing_original_status,ensure_ascii=False))
    missing=[url for url in missing if missing_original_status[url] not in ("closed","expired")]
    print("PUBLIC_FEED",json.dumps({"items":len(items),
        "known_D_found":len(KNOWN_D & urls),
        "missing_still_expected_D":missing,
        "expired_or_due_today_not_required":sorted(due_or_expired),
        "note":"Expired-on-date adverts need source-status audit; never force-retain indefinitely"},
        ensure_ascii=False))
    assert len(items)>=100,"Public catalog unexpectedly small"
    assert not missing,"Previously confirmed still-expected Motor D offers disappeared"
    print("QA_A_D_PUBLIC_SUCCESS: public catalog stable and known D offers visible; A scanning active")
if __name__=="__main__":
    try:main()
    except Exception as exc:
        print("QA_A_D_PUBLIC_FAILURE:",type(exc).__name__,str(exc))
        sys.exit(1)
