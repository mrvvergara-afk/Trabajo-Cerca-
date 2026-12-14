#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
root=${1:?absolute private working directory}
[[ "$root" == /* && ! -L "$root" ]] || exit 2
for folder in "$root"/{jobs,metrics,documents,review,shadow.db,worker.lock,.core-shadow}; do [[ ! -L "$folder" ]] || exit 2;done
mkdir -p "$root"/{jobs,metrics,documents}
exec 9>"$root/worker.lock"
flock -n 9 || exit 3
db="$root/shadow.db"
if [[ ! -f "$root/.core-shadow" && -e "$db" ]]; then echo "Unrecognized database" >&2; exit 4; fi
touch "$root/.core-shadow"
bin="$(mktemp -d)/inbox.cjs"
"${NODE_PATH:?}/.bin/esbuild" core_v2/runtime/inbox.ts --bundle --platform=node --outfile="$bin"
while true; do
 result=0
 python -m core_v2.runtime.shadow_worker "$db" "$root/jobs" --once || result=$?
 if [[ "$result" != 0 && "$result" != 2 ]];then exit "$result";fi
 node "$bin" "$db" "$root/metrics" || result=$?
 python - "$db" <<'PY'
import sys
from core_v2.runtime.projection import project,Store
s=Store(sys.argv[1])
for _ in range(20):
    if project(s)<500:break
PY
 if [[ "${2:-}" == --once ]];then exit "$result";fi
 sleep 60
done
