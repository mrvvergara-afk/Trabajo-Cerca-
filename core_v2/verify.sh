#!/usr/bin/env bash
# Invoke from repository root with NODE_PATH and a historical Gemini export.
set -euo pipefail
: "${NODE_PATH:?test dependencies}"
work=$(mktemp -d)
export PYTHONDONTWRITEBYTECODE=1
python -m unittest discover -s core_v2 -t . -v
PYTHONPATH="automation:scripts:${PYTHONPATH:-}" python -m unittest test_motor_d_importer test_motor_d_catalog_probe test_motor_d_publication_reconciler test_stage_chatgpt_handoff test_motor_a_coverage
node core_v2/gateway.test.cjs
node --test appdeploy_staging/test_recheck_policy.ts appdeploy_staging/test_gemini_verify_scheduler.ts
"$NODE_PATH/.bin/tsc" --noEmit --jsx react-jsx --module esnext --moduleResolution bundler --target es2022 --typeRoots "$NODE_PATH/@types" --types react,react-dom appdeploy_staging_ui/src/core-v2-metrics.tsx core_v2/panel.tsx
"$NODE_PATH/.bin/esbuild" appdeploy_staging_ui/src/test_executive_metrics.ts --platform=node --bundle --outfile="$work/legacy.cjs"
node "$work/legacy.cjs"
"$NODE_PATH/.bin/esbuild" appdeploy_staging{,_backend}/index.ts appdeploy_staging_ui/src/{administrator-access,executive-control-center}.tsx --outdir="$work/parse" --jsx=automatic
python -m core_v2.shadow "$work/replay.db" --gemini "$1" >"$work/first"
python -m core_v2.shadow "$work/replay.db" --gemini "$1" >"$work/second"
diff -u "$work/first" "$work/second"
cat "$work/second"
hash=$(python -m core_v2.backup "$work/replay.db" "$work/backup.db")
python -m core_v2.backup "$work/backup.db" "$work/restored.db" "$hash"
python - "$work" <<'PY'
from core_v2.store import Store
from core_v2.metrics import snapshot
from pathlib import Path
import sys
def audit(name):
    s=Store(Path(sys.argv[1])/name,readonly=True)
    assert s.sql("pragma integrity_check").fetchone()[0]=="ok"
    assert not s.sql("pragma foreign_key_check").fetchall()
    r=snapshot(s,"all",True)
    for k in ["unique","duplicates","registered","attempted","useful","blocked","coverage","pending","expired","sufficient","visible","conversion"]:
        print(k,r["metrics"][k]["value"])
    assert len(set(x['town'] for x in r["scans"]))>=12
    assert not s.sql("select * from notices").fetchall()
    assert not s.sql("select * from delivery").fetchall()
    assert all(x['events'] for x in r['details'])
    assert snapshot(s,"all",False)["metrics"]["unique"]["value"] is None
    return list(s.db.iterdump())
assert audit("replay.db")==audit("restored.db")
print("Verified logical restore and foreign keys")
PY
bash core_v2/accept_ui.sh "$work/restored.db"
git diff --check
