#!/usr/bin/env bash
# Dedicated Linux host with Docker Compose v2. Explicit commands, shadow only.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
dir=${TC_CONFIG:-/etc/trabajo-cerca}
export TC_KEYS_FILE="$dir/keys.json" TC_READS=off
export TC_IMAGE=${TC_IMAGE:-tc-core:pilot3}
dc(){ docker compose -p tc-shadow -f deploy/compose.yaml "$@"; }
prepare(){
 install -d -m 700 "$dir"
 if [[ ! -e $TC_KEYS_FILE ]]; then python3 deploy/keys.py "$TC_KEYS_FILE"; fi
 chmod 0400 "$TC_KEYS_FILE"
 if docker info --format "{{json .SecurityOptions}}" | grep -q rootless; then
  chmod 0700 "$dir"; chmod 0444 "$TC_KEYS_FILE"
 else chown 10001:10001 "$TC_KEYS_FILE"; fi
 dc config -q
}
check(){
 for i in {1..40}; do
  if curl -fsS --max-time 4 "http://127.0.0.1:${TC_PORT:-18080}/health" >/dev/null;then return;fi
  sleep 2
 done
 return 1
}
case "${1:-}" in
 init) prepare ;;
 offline)
 [[ $TC_IMAGE == tc-core:pilot3 ]]
 echo '32127da4e3b3e1ea54f311f3a7624cecc404ced4c299c9bd9fd81cdb8455938e  tc-core-pilot3.tar.gz' | sha256sum -c -
 if ! docker image inspect "$TC_IMAGE" >/dev/null 2>&1; then docker image load -i tc-core-pilot3.tar.gz; fi
 [[ $(docker image inspect "$TC_IMAGE" --format '{{.Id}}') == sha256:54cf8dca31bcb48b64aac2d89decb84385e401da2841a14cdf4382de8dccd5f4 ]]
 exec bash deploy/pilot.sh start ;;
 build) docker build --no-cache -t "$TC_IMAGE" -f deploy/Dockerfile . ;;
 install|start)
 prepare
 if [[ $1 == install ]];then deploy/pilot.sh build;fi
 dc up -d --no-build
 check ;;
 check) check ;;
 backup)
 dc exec -T core python -c 'from pathlib import Path
from core_v2.backup import copy
import time
p=Path("/backup/core-"+str(time.time_ns())+".db")
h=copy("/data/core.db",p)
p.with_suffix(".sha256").write_text(h+"\n")
print(p.name,h)' ;;
 stop) dc stop ;;
 restore)
 [[ -z $(dc ps -q core) && $2 =~ ^core-[0-9]+\.db$ && $3 =~ ^[0-9a-f]{64}$ ]]
 dc run --rm --no-deps core python -c 'import sys,os
from pathlib import Path
from core_v2.backup import copy
root=Path("/data")
if any(root.glob("core.db*")):raise SystemExit("new state volume required")
print(copy(Path("/backup")/sys.argv[1],root/"core.db",sys.argv[2]))' "$2" "$3" ;;
 tls)
 host=${2:?DNS name}
 [[ $host =~ ^[a-z0-9.-]+$ ]]
 openssl x509 -in "$dir/fullchain.pem" -checkhost "$host" -checkend 604800 -noout
 openssl x509 -in "$dir/fullchain.pem" -checkhost "$host" -noout | grep -q 'does match'
 chmod 0600 "$dir/privkey.pem"
 sed -e "s|TC_HOST|$host|g;s|TC_DIR|$dir|g;s|TC_PORT|${TC_PORT:-18080}|g" deploy/gateway.conf > "$dir/gateway.conf"
 if [[ ${TC_RENDER_ONLY:-0} != 1 ]];then
  install -m 600 "$dir/gateway.conf" /etc/nginx/conf.d/tc-shadow.conf
  nginx -t && systemctl reload nginx
 fi ;;
 report)
 dc exec -T core python -c 'from core_v2.store import Store
from core_v2.metrics import snapshot,ENGINES
import json
s=Store("/data/core.db",readonly=True)
assert s.sql("select mode from authority").fetchone()[0]=="shadow"
r=snapshot(s,"7d")
m=r["metrics"]
start=s.now()-604800
print(json.dumps(dict(at=r["generated"],profile="shadow",window="7d",runs={e:dict(s.sql("select state,count(*) from inbox where engine=? and updated>=? group by state",(e,start))) for e in ENGINES},measurements={k:m[k] for k in ("unique","useful","registered","coverage","oldest","pending","duplicates","extraction","ready","documents_read","conversion","latency","cpu_pct","memory_bytes","network_bytes","storage_pct","backup_age_hours","resource_alarm","service_restarts","monthly_estimate_usd")},samples=dict(s.sql("select cast(value as integer), count(*) from facts where metric=? and at>=? group by value",("service_up",start))),prepared=s.sql("select count(*) from delivery").fetchone()[0],dispatches=s.sql("select count(*) from events where state=?",("sent",)).fetchone()[0])))' ;;
 export)
 # Receive an authorized export from stdin, never a Git path. Immutable by checksum.
 dc exec -T core python -c 'import sys,json,os,hashlib,tempfile,re
from pathlib import Path
data=sys.stdin.buffer.read(16777217)
if len(data)>16777216:raise ValueError("size")
x=json.loads(data)
seq=x["seq"]
if type(seq)!=int or seq<1 or not isinstance(x["records"],list) or not re.fullmatch("[a-z0-9_]{1,80}",x["source"]):raise ValueError("shape")
if x["source"]=="authorized_audience" and (len(x["records"])!=1 or set(x["records"][0])-{"users","navigation"}):raise ValueError("aggregates only")
root=Path("/data/metrics")
p=root/(x["source"]+"-"+str(seq)+".json")
with tempfile.NamedTemporaryFile(dir=root) as f:
 f.write(data);f.flush();os.fsync(f.fileno())
 try:os.link(f.name,p)
 except FileExistsError:
  if p.read_bytes()!=data:raise ValueError("conflicting export")
print("staged",hashlib.sha256(data).hexdigest())' ;;
 watch)
 check || { logger -p daemon.err 'TC service offline';exit 1; }
 dc exec -T core python -c 'from core_v2.store import Store
import time,sys
s=Store("/data/core.db",readonly=True)
r=s.sql("select at,value from facts where metric=? order by at desc limit 1",("resource_alarm",)).fetchone()
if not r or time.time()-r[0]>180 or r[1]:sys.exit("TC alarm or stale telemetry")' ;;
 timer)
 command -v systemctl >/dev/null
 [[ "$PWD" =~ ^/[a-zA-Z0-9_./-]+$ && "$dir" == /etc/trabajo-cerca ]]
 sed "s|TC_ROOT|$PWD|g" deploy/watch.service >/etc/systemd/system/tc-watch.service
 install -m 644 deploy/watch.timer /etc/systemd/system/tc-watch.timer
 systemctl daemon-reload
 systemctl enable --now tc-watch.timer ;;
 *) echo "init offline build install start check backup stop restore tls watch timer report export";exit 2;;
esac
