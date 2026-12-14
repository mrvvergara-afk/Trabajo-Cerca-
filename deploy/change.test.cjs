const assert = require("node:assert/strict");
const { change } = require(process.argv[2]);
async function verify() {
  const id = "a".repeat(64),
    fp = "b".repeat(64),
    proof = "c".repeat(64),
    prior = { id, public_id: "j" };
  let old = {
    coreIdentity: id,
    sourceProducer: "core_v2",
    active: true,
    kind: "job_offer",
    review: false,
    expiresAt: "2030-12-01T00:00:00Z",
    coreRevision: 0,
  };
  const journal = new Map();
  const db = {
    get: async (t, [k]) => [t === "radar_jobs" ? old : journal.get(k)],
    tx: { update: (...args) => args, add: (...args) => args },
    transact: async ([patch, save, feed]) => {
      assert.equal(patch[0], "radar_jobs");
      assert.ok(patch[2].patch);
      assert.equal(feed[0], "public_feed_changes");
      for (const [k, v] of Object.entries(patch[1][0].if))
        assert.equal(old[k], v);
      old = { ...old, ...patch[1][0].record };
      const receipt = save[1][0];
      journal.set(receipt.id, receipt);
    },
  };
  const send = (action, revision, hash = fp) =>
    change(
      db,
      prior,
      id,
      hash,
      { action, revision, proof, deadline: "2031-01-01T00:00:00Z" },
      Date.parse("2030-01-01"),
    );
  assert.equal(await send("expire", 1), null);
  assert.equal(await send("update", 2), null);
  old.sourceProducer = "other";
  assert.equal(await send("withdraw", 1), null);
  old.sourceProducer = "core_v2";
  const saved = await send("update", 1);
  assert.ok(saved);
  assert.deepEqual(await send("update", 1), saved);
  assert.equal(await send("update", 1, "other"), null);
  assert.ok(await send("withdraw", 2));
  assert.equal(old.active, false);
  assert.equal(await send("update", 3), null);
  assert.equal(journal.size, 2);
  console.log(
    "Local contract only: ownership, deadline, replay, withdrawal and revision verified",
  );
}
verify().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
