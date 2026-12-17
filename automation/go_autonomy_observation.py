"""Read-only GO autonomy observation. Never authorize a release or write AppDeploy."""
import argparse
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone, timedelta
import hashlib
import json
import os
from pathlib import Path
from zoneinfo import ZoneInfo
from qa_a_d_public import fetch, original_chiletrabajos_status
from motor_d_catalog_probe import source_identity, municipal_role_identity, MULCHEN_ROLE_ORIGIN
from qa_motor_d_manifest_public import load_batches
from go_historical_adjudication import outside_evidence,territory_evidence

ROOT=Path(__file__).resolve().parent
TOWNS={"Angol","Collipulli","Ercilla","Lumaco","Los Sauces","Purén","Renaico","Traiguén","Victoria","Mulchén","Negrete","Nacimiento"}
TZ=ZoneInfo("America/Santiago")
REVISION="autonomy-20261217-v2"
WORKFLOWS={"a":"radar.yml","d":"motor-d-territorial-daily.yml","radar":"trabajo-cerca-radar-diario.yml"}
LIMITS={"a":4,"d":15,"radar":15}


def stamp(value):
    try:
        x=datetime.fromisoformat(value.replace("Z","+00:00"))
        return x if x.tzinfo else None
    except (AttributeError,TypeError,ValueError):
        return None


def fresh(value,now,hours):
    x=stamp(value)
    return bool(x and timedelta(0)<=now-x<=timedelta(hours=hours))


def load(path):
    return json.loads(Path(path).read_text(encoding="utf8"))


def strict_feed(reader=fetch):
    from urllib.parse import urlencode
    rows=[]; ids=set(); cursors=set(); cursor=None; expected=None
    for _ in range(40):
        q={"fresh":"1"}
        if cursor:q["cursor"]=cursor
        p=reader("/api/listings?"+urlencode(q))
        if not isinstance(p,dict) or any(p.get(k) is True for k in ("degraded","provisional","feedRebuilding")):
            raise ValueError("feed_degraded")
        total=p.get("totalJobOffers")
        if type(total) is not int or total<1 or (expected is not None and total!=expected):
            raise ValueError("feed_total_changed_or_missing")
        expected=total
        if not isinstance(p.get("items"),list):raise ValueError("feed_items_missing")
        for row in p["items"]:
            if not isinstance(row,dict) or not isinstance(row.get("id"),str) or not row["id"] or row["id"] in ids:
                raise ValueError("feed_id_invalid_or_duplicate")
            ids.add(row["id"]);rows.append(row)
        cursor=p.get("nextCursor")
        if not cursor:
            if p.get("hasMore") is True or len(rows)<expected:raise ValueError("feed_incomplete")
            return rows
        if not isinstance(cursor,str) or len(cursor)>1500 or cursor in cursors:raise ValueError("feed_cursor_invalid")
        cursors.add(cursor)
    raise ValueError("feed_page_limit")


def local_job(row):
    return row.get("kind") in (None,"job_offer") and row.get("active") is not False and row.get("verified") is True and bool(TOWNS.intersection(row.get("workCommunes") or []))


def duplicate_sources(rows):
    grouped=defaultdict(list)
    for row in rows:
        if row.get("kind") not in (None,"job_offer") or row.get("active") is False:continue
        ident=source_identity(row.get("url"))
        if ident:grouped[ident].append(row)
    bad=[]
    for ident,group in grouped.items():
        if len(group)<2:continue
        roles=[municipal_role_identity(row) for row in group]
        if ident==MULCHEN_ROLE_ORIGIN and all(roles) and len(set(roles))==len(roles):continue
        bad.append(ident)
    return sorted(bad)


def autonomous_run_status(runs,now,limit):
    # Manual dispatch, manual reruns and PRs do not prove cadence.
    scheduled=[r for r in runs if r.get("event")=="schedule" and r.get("head_branch")=="main" and r.get("run_attempt")==1 and r.get("status")=="completed"]
    scheduled.sort(key=lambda r:stamp(r.get("updated_at")) or datetime.min.replace(tzinfo=timezone.utc),reverse=True)
    last=scheduled[0] if scheduled else {}
    return {"run_id":last.get("id"),"completed_at":last.get("updated_at"),"conclusion":last.get("conclusion"),
            "fresh_success":last.get("conclusion")=="success" and fresh(last.get("updated_at"),now,limit),
            "failed_runs":[{"id":r["id"],"at":r.get("updated_at")} for r in scheduled if r.get("conclusion") not in ("success","skipped") and fresh(r.get("updated_at"),now,72)]}


def exact_d_visible(rows,batches):
    by_id={x["id"]:x for x in rows if local_job(x)}
    result={}
    for batch in batches:
        if batch.get("quarantined"):continue
        for offer in batch["offers"]:
            for ident in (offer["id_fuente"],"chatgpt_"+offer["id_fuente"]):
                r=by_id.get(ident)
                if r and source_identity(r.get("url"))==source_identity(offer.get("url_original")) and set(r.get("workCommunes") or [])==set(offer.get("comunas") or []):
                    result[ident]=batch["batch_id"]
    return result


def recheck_historical_missing(missing,now,reader=original_chiletrabajos_status):
    # Only exact original Chiletrabajos identities; no login, no bypass.
    # Deduplicate repeated historical batch IDs, preserve each original
    # pending record, and never mistake an inaccessible page for a closure.
    urls=list(dict.fromkeys(x.get("url_original") for x in missing if isinstance(x.get("url_original"),str)))
    with ThreadPoolExecutor(max_workers=2) as pool:
        results=dict(zip(urls[:24],pool.map(lambda url:reader(url,now.astimezone(TZ).date()),urls[:24])))
    return [{"id_fuente":x.get("id_fuente"),"url":x.get("url_original"),
             "source_status":results.get(x.get("url_original"),"unverified"),
             "closure_confirmed":results.get(x.get("url_original")) in ("closed","expired")} for x in missing]


def assess(now,a,bc,ac,heartbeat,report,report_hash,public,rows,runs,batches,run_id,event,attempt):
    errors=[]; gaps=[]
    def require(ok,name):
        if not ok:errors.append(name)
    require(a.get("initialized") is True and fresh(a.get("checkedAt"),now,100/60),"A_LIVE_STALE")
    require(bc.get("initialized") is True and fresh(bc.get("lastRunAt"),now,4),"BC_STALE")
    require(bc.get("historicalQueuesReopened") is False,"BC_HISTORICAL_QUEUE_REOPENED_OR_UNKNOWN")
    require((bc.get("htmlLastBatch") or {}).get("storageFailures")==0,"BC_STORAGE_FAILURE_OR_UNKNOWN")
    require(fresh(ac.get("checked_at"),now,4),"A_INDEPENDENT_COVERAGE_STALE")
    require(set(ac.get("municipalities_attempted") or [])==TOWNS and set(ac.get("municipalities_readable") or [])==TOWNS,"A_12_MUNICIPALITIES_NOT_READ")
    require(type(ac.get("job_details_checked")) is int and ac["job_details_checked"]>0,"A_NO_JOB_DETAILS")
    require(fresh(heartbeat.get("scan_completed_at"),now,15) and heartbeat.get("source_report_sha256")==report_hash and heartbeat.get("scan_completed_at")==report.get("date"),"D_SCAN_STALE_OR_UNBOUND")
    require(set(report.get("communes_visited") or [])==TOWNS and report.get("missing_communes")==[],"D_MISSING_COMMUNES")
    inventory=report.get("source_inventory") or {}
    require(inventory.get("all_automatic_sources_attempted") is True and report.get("sources_total",0)>=184,"D_SOURCE_ROSTER_INCOMPLETE")
    per=report.get("commune_status") or {}
    require(all(type((per.get(t) or {}).get("sources_accessible")) is int and per[t]["sources_accessible"]>0 for t in TOWNS),"D_TERRITORY_WITHOUT_READABLE_SOURCE")
    fetched=heartbeat.get("motor_a_handoff_fetched"); read=heartbeat.get("motor_a_handoff_http_200")
    require(type(fetched) is int and type(read) is int and (fetched==0 or read>0),"D_HANDOFF_UNREADABLE_OR_UNKNOWN")
    require(public.get("feed_complete") is True and fresh(public.get("checked_at"),now,4),"RECONCILIATION_STALE_OR_INCOMPLETE")
    require(len(rows)>=100,"LIVE_CATALOG_TOO_SMALL")
    duplicates=duplicate_sources(rows)
    require(not duplicates,"PUBLIC_DUPLICATE_ORIGIN")
    # Historical missing and territory conflicts are not automatically declared
    # resolved merely because the current feed or a workflow is healthy.
    missing=public.get("unresolved_active_batches") or []
    historical=recheck_historical_missing(missing,now)
    for item,result in zip(missing,historical):
        result["outside_scope_confirmed"]=not result["closure_confirmed"] and outside_evidence(item,rows)
        result["resolved_for_go"]=result["closure_confirmed"] or result["outside_scope_confirmed"]
    require(all(x["resolved_for_go"] for x in historical),"HISTORICAL_PUBLICATION_REVIEW_PENDING")
    mismatches=public.get("territory_mismatches") or []
    territory=[{**x,"original_supports_public_location":territory_evidence(x,rows)} for x in mismatches]
    require(public.get("territory_mismatches_count")==len(territory) and all(x["original_supports_public_location"] for x in territory),"TERRITORY_RECONCILIATION_PENDING")
    for k in WORKFLOWS:
        require(runs[k]["fresh_success"],"SCHEDULE_"+k.upper()+"_STALE_OR_FAILED")
    if not heartbeat.get("full_usable_coverage"):gaps.append("D_PARTIAL_EXTERNAL_COVERAGE")
    if not ac.get("coverage_complete"):gaps.append("A_PARTIAL_EXTERNAL_COVERAGE")
    verified_local={row["id"] for row in rows if local_job(row)}
    a_pending=a.get("pending")
    require(type(a_pending) is int and a_pending>=0,"A_PENDING_COUNT_UNKNOWN")
    return {"revision":REVISION,"run_id":str(run_id),"event":event,"attempt":attempt,"observed_at":now.isoformat(),
            "errors":errors,"coverage_gaps":gaps,"catalog_count":len(rows),"local_verified_ids":sorted(verified_local),
            "d_exact_visible":exact_d_visible(rows,batches),"d_batch_ids":sorted(b["batch_id"] for b in batches),"duplicate_origins":duplicates,
            "scheduled":runs,"a_pending":a_pending,"a_rechecks":(a.get("summary") or {}).get("reverificationBacklog"),
            "bc_pdf_pending":(bc.get("lastBatch") or {}).get("remainingPdf"),
            "d_sources":report.get("sources_total"),"d_accessible":report.get("sources_accessible"),
            "d_blocked":report.get("sources_blocked"),"d_pending_coverage":inventory.get("unresolved_total"),
            "historical_pending":sum(not x["resolved_for_go"] for x in historical),"historical_original_recheck":historical,
            "territory_mismatches":sum(not x["original_supports_public_location"] for x in territory),"territory_original_recheck":territory,
            "publication_changes_by_observer":0}


def window(history,current):
    # Only this workflow's first scheduled/push observations can count.
    # One failed observation, missing interval or manual rerun cannot be hidden
    # by later samples. The continuous qualifying window restarts after it.
    reports=[x for x in history+[current] if x.get("revision")==REVISION and x.get("attempt")==1 and x.get("event") in ("push","schedule") and stamp(x.get("observed_at"))]
    unique={x["run_id"]:x for x in reports}
    ordered=sorted(unique.values(),key=lambda x:stamp(x["observed_at"]))
    streak=[]
    for x in ordered:
        if x.get("errors"):
            streak=[];continue
        if streak and (stamp(x["observed_at"])-stamp(streak[-1]["observed_at"])>timedelta(hours=4.5) or x["event"]=="push"):
            streak=[]
        streak.append(x)
    hours=(stamp(streak[-1]["observed_at"])-stamp(streak[0]["observed_at"])).total_seconds()/3600 if len(streak)>1 else 0
    newly_visible=set()
    if streak:
        before=set(streak[0].get("local_verified_ids",[]))
        initial_batches=set(streak[0].get("d_batch_ids",[]))
        for x in streak[1:]:
            for ident,batch in x.get("d_exact_visible",{}).items():
                if ident not in before and batch not in initial_batches:newly_visible.add(ident)
    reduced=bool(streak and type(streak[0].get("a_pending")) is int and type(streak[-1].get("a_pending")) is int and streak[-1]["a_pending"]<=streak[0]["a_pending"])
    failures_in_window=[]
    if streak:
        start=stamp(streak[0]["observed_at"])
        failures_in_window=sorted({str(f["id"]) for x in streak for s in x.get("scheduled",{}).values() for f in s.get("failed_runs",[]) if stamp(f.get("at")) and stamp(f["at"])>=start})
    qualified=bool(streak and streak[-1]["run_id"]==current["run_id"] and hours>=72 and len(streak)>=17 and newly_visible and reduced and not failures_in_window)
    return {"status":"AUTONOMY_EVIDENCE_READY_FOR_HUMAN_REVIEW" if qualified else "BLOCKED" if current.get("errors") else "OBSERVING",
            "continuous_clean_hours":round(hours,2),"eligible_samples":len(streak),"new_exact_d_public_ids":sorted(newly_visible),
            "a_queue_not_grown":reduced,"scheduled_failures_in_window":failures_in_window,"manual_go_granted":False,"backup_certified":False}


def main():
    p=argparse.ArgumentParser();p.add_argument("--history",type=Path,required=True);p.add_argument("--runs",type=Path,required=True);p.add_argument("--output",type=Path,required=True);args=p.parse_args()
    now=datetime.now(timezone.utc);run_id=os.environ["GITHUB_RUN_ID"];event=os.environ["GITHUB_EVENT_NAME"];attempt=int(os.environ["GITHUB_RUN_ATTEMPT"])
    try:
        raw=(ROOT/"motor_d_discovery/territorial_daily.json").read_bytes()
        a=fetch("/api/ops/free-public-sources");bc=fetch("/api/ops/fast-bc")
        rows=strict_feed()
        inputs=load(args.runs)
        run_status={k:autonomous_run_status(inputs[k],now,LIMITS[k]) for k in WORKFLOWS}
        current=assess(now,a,bc,load(ROOT/"motor_a_review/source_coverage.json"),load(ROOT/"motor_d_discovery/producer_heartbeat.json"),json.loads(raw),hashlib.sha256(raw).hexdigest(),
                       load(ROOT/"motor_d_ready/publication_confirmation.json"),rows,run_status,load_batches(),run_id,event,attempt)
    except Exception as exc:
        current={"revision":REVISION,"run_id":run_id,"event":event,"attempt":attempt,"observed_at":now.isoformat(),
                 "errors":["OBSERVATION_UNAVAILABLE:"+type(exc).__name__],"publication_changes_by_observer":0}
    history=[]
    for path in args.history.glob("*/observation.json"):
        try:
            x=load(path)
            if str(x.get("run_id"))==path.parent.name:history.append(x)
        except (ValueError,OSError):pass
    result=window(history,current)
    current["window"]=result
    args.output.parent.mkdir(parents=True,exist_ok=True)
    args.output.write_text(json.dumps(current,ensure_ascii=False,indent=2)+"\n",encoding="utf8")
    print("GO_AUTONOMY "+json.dumps({k:v for k,v in current.items() if k not in ("local_verified_ids","d_exact_visible")},ensure_ascii=False))
    return 1 if current.get("errors") else 0


if __name__=="__main__":raise SystemExit(main())
