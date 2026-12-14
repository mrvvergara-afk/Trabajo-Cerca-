#!/usr/bin/env bash
set -euo pipefail
work=$(mktemp -d)
bin="${NODE_PATH:?}/.bin"
python core_v2/runtime/overlay.py "$1" "$work/app"
python - "$work" "$NODE_PATH" "$1" <<'PY'
from pathlib import Path
import json,sys
work,node,root=map(Path,sys.argv[1:])
(work/'tsconfig.json').write_text(json.dumps(dict(compilerOptions=dict(strict=True,noEmit=True,moduleResolution='bundler',module='esnext',target='es2022',types=['node'],typeRoots=[str(node.resolve()/'@types')],paths={'@appdeploy/sdk':[str(root.resolve()/'sdk.d.ts')]}),include=[str(Path('core_v2/runtime').resolve()/'*.ts')])))
PY
"$bin/tsc" -p "$work/tsconfig.json"
"$bin/esbuild" core_v2/runtime/port.test.ts --bundle --platform=node --outfile="$work/test.cjs"
cp core_v2/runtime/port.ts "$work/"
sed 's/"DISABLED"/"tcv2-isolated-localtest"/' core_v2/runtime/probe.ts > "$work/probe.ts"
"$bin/esbuild" "$work/probe.ts" --bundle --platform=node --outfile="$work/probe.cjs"
node core_v2/runtime/probe.local.cjs "$work/probe.cjs"
if [[ -n "${2:-}" ]]; then
  python -m core_v2.shadow "$work/parity.db" --gemini "$2" > "$work/parity.txt"
  export SHADOW_PARITY="$work/parity.db"
fi
TEST_JOURNAL="$work/journal.db" node --test "$work/test.cjs"
python - "$work/journal.db" <<'PYTHON'
import sys
from core_v2.runtime.projection import project, Store
from core_v2.metrics import snapshot
from core_v2.shadow import drain
s=Store(sys.argv[1])
assert project(s)==6 and project(s)==0
s.add(dict(url="https://example.org/job",title="test"),"C","test",True)
drain(s)
m=snapshot(s,"all",True)["metrics"]
for k,v in dict(clicks=1,notifications=2,active_subscribers=1,stage_processed=4).items():
    assert m[k]["value"]==v
    assert snapshot(s,"all",False)["metrics"][k]["value"] is None
PYTHON
bash core_v2/accept_ui.sh "$work/journal.db"
python -m core_v2.runtime.replay
cd "$work/app"
"$bin/esbuild" backend/index.ts --packages=external --platform=node --bundle --outfile="$work/backend.js"
"$bin/esbuild" src/main.tsx --packages=external --platform=browser --jsx=automatic --bundle --outfile="$work/ui.js"
grep -q '/api/admin/core-v2/metrics' "$work/backend.js"
grep -q 'loadNative' "$work/ui.js"
"$bin/esbuild" backend/municipal-role-parser.ts backend/engine-metrics-contract.ts --bundle --platform=node --outdir="$work/contracts"
cd "$work/contracts"
node <<'JS'
const assert=require('node:assert/strict')
const {parseMulchenRoles}=require('./municipal-role-parser')
const {adaptEngine,usefulFromAudits}=require('./engine-metrics-contract')
const page='personal para temporada de embalaje de arándanos. Empresa del rubro agrícola de la comuna de Los Ángeles requiere contratar hasta completar los cupos. Presentar la documentación en la Oficina OMIL Aníbal Pinto N° 495. Vacantes disponibles y funciones: <li>Operario (2 cupos)</li><li>Supervisor (1 cupo)</li> Requisitos:'
assert.equal(parseMulchenRoles(page).length,2)
assert.equal(parseMulchenRoles(page.replace('Supervisor','Operario')).length,0)
assert.equal(adaptEngine('B',{visited:3,ready:1}).counts.processed,3)
assert.equal(adaptEngine('C',{identified:4}).counts.candidates,4)
assert.equal(usefulFromAudits([{http:403},{http:200,renderRequired:true}]),0)
console.log('V99 role and engine contracts OK')
JS
