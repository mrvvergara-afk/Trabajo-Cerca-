// Run only the isolated test build against an in-memory SDK double.
const { probe, inspectOnly, approvedSandbox } = require(process.argv[2]);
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
  const run = () =>
    probe(sdk, approvedSandbox, inspectOnly(sdk).fingerprint, "local_test_001");
  assert.equal((await run()).verified.length, 6);
  assert.equal(rows.size, 1);
  assert.equal(transactions, 4);
  assert.equal(reads, 3);
  await assert.rejects(run(), /consumed/);
  assert.equal(transactions, 4);
  console.log("Probe local double only: OK");
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
