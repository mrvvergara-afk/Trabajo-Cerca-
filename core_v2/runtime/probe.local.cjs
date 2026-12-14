// Run only the isolated test build against an in-memory SDK double.
const { generateKeyPairSync, sign } = require("node:crypto");
const fs = require("node:fs");
const keys = [generateKeyPairSync("ed25519"), generateKeyPairSync("ed25519")];
const pub = (i) =>
  keys[i].publicKey.export({ type: "spki", format: "der" }).toString("base64");
const outfile = process.argv[2] + "/probe.cjs";
require("esbuild").buildSync({
  stdin: {
    contents: fs
      .readFileSync(__dirname + "/probe.ts", "utf8")
      .replace("OWNER_DISABLED", pub(0))
      .replace("PLATFORM_DISABLED", pub(1))
      .replace('"DISABLED"', '"tcv2-isolated-localtest"'),
    loader: "ts",
    resolveDir: __dirname,
  },
  bundle: true,
  platform: "node",
  outfile,
});
const { probe, inspectOnly, approvedSandbox, bundleDigest } = require(outfile);
const assert = require("node:assert/strict");
const rows = new Map();
let reads = 0,
  transactions = 0;
const sdk = {
  databaseContract: { revision: "local", capabilities: ["double"] },
  isAppDatabaseError: (e) => !!e.code,
  increment: (amount) => ({ amount }),
  db: {
    list: async () => {
      throw Error("unexpected scan");
    },
    get: async (t, [id], options) => {
      assert.equal(t, "tcv2_probe_v1");
      assert.equal(options.consistent, true);
      reads++;
      return [rows.get(id) ?? null];
    },
    tx: {
      add: (t, [record]) => ({ t, record }),
      update: (t, [op], opts) => ({ t, op, opts }),
    },
    transact: async (ops) => {
      transactions++;
      const staged = new Map(rows),
        results = [];
      for (const { t, record, op, opts } of ops) {
        assert.equal(t, "tcv2_probe_v1");
        if (record) {
          if (staged.has(record.id)) throw { code: "AppDatabaseDuplicateId" };
          staged.set(record.id, record);
          results.push([record.id]);
        } else {
          assert.equal(opts.patch, true);
          const current = staged.get(op.id);
          if (current.version !== op.if.version)
            throw { code: "AppDatabaseConditionFailed" };
          staged.set(op.id, {
            ...current,
            version: op.record.version,
            count: current.count + op.record.count.amount,
          });
          results.push([true]);
        }
      }
      for (const [id, r] of staged) rows.set(id, r);
      return results;
    },
  },
};
(async () => {
  const bytes = Buffer.from("test-only bundle"),
    issued = Math.floor(Date.now() / 1000);
  function context(extra = {}) {
    const statement = JSON.stringify({
      app: approvedSandbox,
      partition: approvedSandbox,
      run: "local_test_001",
      issued,
      expires: issued + 60,
      invocation: "local",
      contract: inspectOnly(sdk).fingerprint,
      bundle: bundleDigest(bytes),
      table: "tcv2_probe_v1",
      isolated: true,
      privateOnly: true,
      credits: 0,
      usd: 0,
      quote: "a".repeat(64),
      ...extra,
    });
    const sig = (i) =>
      sign(null, Buffer.from(statement), keys[i].privateKey).toString("base64");
    return {
      statement,
      owner: sig(0),
      platform: sig(1),
      bytes,
      invocation: "local",
      stop: new AbortController().signal,
    };
  }
  for (const bad of [
    { ...context(), owner: "bad" },
    context({ credits: 2 }),
    context({ partition: "official" }),
    context({ expires: issued }),
    { ...context(), stop: AbortSignal.abort() },
    { ...context(), bytes: Buffer.from("changed") },
  ]) {
    await assert.rejects(probe(sdk, bad));
  }
  assert.equal(reads, 0);
  const run = () => probe(sdk, context());
  assert.equal((await run()).verified.length, 6);
  assert.equal(rows.size, 1);
  assert.equal(transactions, 4);
  assert.equal(reads, 3);
  await assert.rejects(
    probe(sdk, context({ run: "different_0001" })),
    /consumed/,
  );
  assert.equal(transactions, 4);
  console.log("Probe local double only: OK");
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
