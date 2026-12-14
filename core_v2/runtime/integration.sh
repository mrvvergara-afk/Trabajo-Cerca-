#!/usr/bin/env bash
# Offline, isolated test inputs. No private snapshot or SDK implementation required.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
work=$(mktemp -d)
bin="${NODE_PATH:?}/.bin"
# Exercise only synthetic inputs in a private replica, including empty prior indexes.
mkdir -p "$work/repo/automation" "$work/repo/appdeploy_staging_ui/src"
cp -R core_v2 "$work/repo/"
cp appdeploy_staging_ui/src/core-v2-metrics.tsx "$work/repo/appdeploy_staging_ui/src/"
cp automation/motor_d_express.py "$work/repo/automation/"
cd "$work/repo"
for name in chatgpt_ready motor_d_ready;do
 mkdir "automation/$name"
 printf '%s' '{"batches":[]}' > "automation/$name/index.json"
done
node core_v2/runtime/probe.local.cjs "$work"
"$bin/esbuild" core_v2/runtime/port.test.ts --platform=node --bundle --outfile="$work/test.cjs"
env -u SHADOW_PARITY -u TEST_JOURNAL node --test "$work/test.cjs"
python -m unittest core_v2.test_runtime.Catalog core_v2.test_runtime.Cursor core_v2.test_readers
mkdir -p "$work/box/metrics" "$work/box/jobs"
python - "$work/box" <<'PY'
import json,sys
from pathlib import Path
root=Path(sys.argv[1])
date="2025-01-01T00:00:00Z"
samples={
 'free_public_source_runs':dict(summary=dict(checkedAt=date,noticesChecked=2)),
 'bc_stage_execution_receipts_v1':dict(engine='B',finishedAt=date,status='completed',processed=2),
 'motor_b_latest':dict(at=date,visited=2),
 'motor_c_local_latest':dict(at=date,identified=2),
 'motor_d_bridge_status':dict(at=date,state='bridge_error'),
 'chatgpt_bridge_latest':dict(at=date,state='no_unprocessed_chatgpt_batches'),
 'gemini_github_pull_status':dict(at=date,state='github_http_error',httpStatus=401),
 'notification_dispatch_log':dict(checkedAt=date,sent=2,failed=0),
 'growth_commercial_events':dict(event="click",createdAt=date),
 'growth_house_events':dict(event="impression",createdAt=date),
 'growth_campaigns':dict(status='active',startAt=date,endAt="2025-01-02T00:00:00Z"),
 'growth_advertiser_leads':dict(status='new'),
 'notification_preferences':dict(active=True,userId='NEVER_STORE_THIS'),
 'motor_d_import_receipts':dict(at=date,results=[{}]),
 'chatgpt_import_receipts':dict(at=date,results=[{}]),
 'authorized_audience':dict(users=5,navigation=7)}
for source,r in samples.items():
 if source!='authorized_audience':r['id']='isolated'
 (root/'metrics'/(source+'.json')).write_text(json.dumps(dict(source=source,seq=1,at=1735689601,records=[r],completeStock=True)))
(root/'jobs'/'test.json').write_text(json.dumps(dict(at=date,engine="A",items=[dict(url="https://example.org/one",title_hint="Aviso")])))
PY
bash core_v2/runtime/run.sh "$work/box" --once
bash core_v2/runtime/run.sh "$work/box" --once
python - "$work/box/shadow.db" <<'PY'
import sys
from core_v2.store import Store
from core_v2.metrics import snapshot
s=Store(sys.argv[1],readonly=True)
m=snapshot(s,"all",True)["metrics"]
assert s.sql("select count(*) from metric_files").fetchone()[0]==16
assert s.sql("select count(*) from observations").fetchone()[0]==1
assert not s.sql("select 1 from notices").fetchone()
assert not s.sql("select 1 from tc_v2_events where event like '%NEVER_STORE_THIS%'").fetchone()
for k,v in dict(users=5,navigation=7,stage_processed=2,notifications=2,impressions=1,clicks=1,campaigns=1,requests=1,active_subscribers=1,batch_receipts=2,reviewed=2,D_last_report_error=1,GEMINI_last_auth_blocked=1,CHATGPT_last_no_new_batch=1,visible=None).items():
 assert m[k]['value']==v,(k,m[k]['value'])
assert snapshot(s,"all",False)["metrics"]["users"]["value"] is None
print("16 isolated inputs, restart & historical isolation OK")
PY
bash core_v2/accept_ui.sh "$work/box/shadow.db"
