set -eu
: "${NODE_PATH:?set NODE_PATH to test dependencies}"
bundle=$(mktemp)
"$NODE_PATH/.bin/esbuild" core_v2/panel.tsx --bundle --jsx=automatic --minify --outfile="$bundle"
node core_v2/browser.cjs "$1" "$bundle"
