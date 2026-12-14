#!/bin/bash
# Local package checks only. No deployment or access to external services.
set -euo pipefail
cd "$(dirname "$0")/.."
export NODE_PATH="${NODE_PATH:-$PWD/core_v2/node_modules}"
python -m unittest core_v2.test_order2
bash core_v2/runtime/integration.sh
if command -v docker >/dev/null; then
  docker compose --env-file deploy/example.env -f deploy/compose.yaml config -q
fi
out=$(mktemp -d)
"$NODE_PATH/.bin/esbuild" deploy/change.ts --platform=node --bundle --outfile="$out/change.cjs"
node deploy/change.test.cjs "$out/change.cjs"
python -m unittest core_v2.test_pilot
