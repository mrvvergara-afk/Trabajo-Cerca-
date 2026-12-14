// Exercising the real parser in the private overlay. No network, SDK or records written.
const esbuild = require("esbuild"),
  path = require("node:path"),
  fs = require("node:fs"),
  assert = require("node:assert/strict");
const out = path.join(process.argv[2], "parser.cjs");
fs.writeFileSync(
  path.join(process.argv[2], "disabled.cjs"),
  "module.exports={}",
);
esbuild.buildSync({
  entryPoints: [path.join(process.argv[2], "backend/chatgpt-direct-import.ts")],
  platform: "node",
  bundle: true,
  alias: { "@appdeploy/sdk": path.join(process.argv[2], "disabled.cjs") },
  outfile: out,
});
const { parse } = require(out);
const read = (name) =>
  JSON.parse(fs.readFileSync("automation/motor_d_ready/" + name));
let count = 0,
  rejected = 0,
  invalid = 0,
  valid = 0;
for (const b of read("index.json").batches) {
  const { offers } = read(b.file);
  count += offers.length;
  if (!parse(offers)) {
    rejected++;
    invalid += offers.filter((row) => !parse([row])).length;
  } else valid++;
}
assert(valid > 0 && invalid > 0);
console.log({ count, rejected, invalid, valid });
