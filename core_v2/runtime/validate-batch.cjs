// Run against the private offline copy only. Deny all SDK operations.
const fs = require("node:fs"),
  path = require("node:path"),
  Module = require("node:module"),
  assert = require("node:assert/strict"),
  esbuild = require("esbuild");
const [overlay, file] = process.argv.slice(2);
const original = Module._load;
Module._load = function (id, ...args) {
  if (id === "@appdeploy/sdk")
    return new Proxy(
      {},
      {
        get() {
          throw Error("SDK disabled");
        },
      },
    );
  return original.call(this, id, ...args);
};
function load(name) {
  const entry = path.resolve(overlay, "backend", name + ".ts");
  const code = esbuild.buildSync({
    entryPoints: [entry],
    write: false,
    platform: "node",
    format: "cjs",
    bundle: true,
    external: ["@appdeploy/sdk"],
  }).outputFiles[0].text;
  const m = new Module(entry);
  m._compile(code, entry);
  return m.exports;
}
const { parse } = load("chatgpt-direct-import");
const { importOffer, evidenceWindow } = load("portal-evidence");
const batch = JSON.parse(fs.readFileSync(file, "utf8"));
assert.equal(batch.release, false);
assert.equal(batch.scope, "isolated");
assert.ok(batch.offers.length);
const seen = new Set();
for (const x of batch.offers) {
  const id = x.core_id;
  assert.match(id, /^[a-f0-9]{64}$/);
  assert.ok(!seen.has(id));
  seen.add(id);
  assert.ok(evidenceWindow(x, x.checked));
  assert.ok(!evidenceWindow(x, x.valid_until));
  const offer = importOffer(id, x);
  assert.equal(offer.fecha_cierre, x.employer_deadline || null);
  assert.equal(parse([offer])?.length, 1);
}
console.log("isolated parser at observation time", seen.size, "SDK disabled");
