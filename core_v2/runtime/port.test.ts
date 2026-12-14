import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { inspect, nativeJournal, type Journal } from "./port";
import { localJournal } from "./sqlite";
import { archive, collect, feeds } from "./v99";
import test from "node:test";

function fixture() {
  const records = new Map<string, any>();
  const db: any = {
    get: async (
      table: string,
      [id]: string[],
      options: { consistent: boolean },
    ) => {
      assert.equal(options.consistent, true);
      return [records.get(table + id) ?? null];
    },
    list: async () => ({ items: [] }),
    tx: {
      add: (table: string, [record]: any[]) => ({
        table,
        record,
        id: record.id,
      }),
      update: (table: string, [item]: any[], options: any) => {
        assert.equal(options.patch, true);
        return { table, ...item };
      },
    },
    transact: async (ops: any[]) => {
      db.calls++;
      if (db.fail === "before") throw { code: "AppDatabaseUnknownOutcome" };
      if (db.fail === "quota") throw { code: "AppDatabaseQuotaExceeded" };
      for (const op of ops) {
        const current = records.get(op.table + op.id);
        if (op.if ? op.if.revision !== current?.revision : current)
          throw { code: "AppDatabaseConditionFailed" };
      }
      for (const op of ops) records.set(op.table + op.id, op.record);
      if (db.fail === "after") throw { code: "AppDatabaseUnknownOutcome" };
      return ops.map((o) => [o.if ? true : o.id]);
    },
    calls: 0,
  };
  const sdk: any = {
    db,
    databaseContract: { revision: "lab", capabilities: ["test-only"] },
    isAppDatabaseError: (e: any) => !!e.code,
  };
  return { db, sdk, records, j: nativeJournal(sdk, inspect(sdk)!) };
}
const cmd = {
  request: "one",
  stream: "x",
  at: 1,
  revision: 0,
  kind: "admitted",
  payload: { amount: 2 },
};
async function validate(j: Journal) {
  assert.equal(await j.append(cmd), "committed");
  assert.equal(await j.append(cmd), "replayed");
  await assert.rejects(j.append({ ...cmd, stream: "different" }), /mismatch/);
  const r = await Promise.all(
    ["two", "three"].map((request) =>
      j.append({ ...cmd, request, revision: 1 }),
    ),
  );
  assert.deepEqual(r.sort(), ["committed", "conflict"]);
  assert.equal((await j.read("x"))?.revision, 2);
}
test("native port contract", () => validate(fixture().j));
test("SQLite port contract", () =>
  validate(localJournal(new DatabaseSync(":memory:"))));
test("unapproved SDK and conflicts fail closed", async () => {
  const { sdk, db, j, records } = fixture();
  assert.equal(inspect({}), null);
  assert.throws(() => nativeJournal(sdk, "other"));
  db.fail = "before";
  assert.equal(await j.append(cmd), "uncertain");
  assert.equal(db.calls, 1);
  assert.equal(records.size, 0);
  db.fail = "quota";
  await assert.rejects(j.append(cmd), { code: "AppDatabaseQuotaExceeded" });
});
test("reconcile uncertain commit without second write", async () => {
  const { j, db, records } = fixture();
  db.fail = "after";
  assert.equal(await j.append(cmd), "replayed");
  assert.equal(db.calls, 1);
  assert.equal(records.size, 3);
});
test("bounded incomplete reads", async () => {
  const { j, db } = fixture();
  let n = 0;
  db.get = async () => {
    n++;
    throw { code: "AppDatabaseReadIncomplete" };
  };
  await assert.rejects(j.append(cmd));
  assert.equal(n, 3);
  assert.equal(db.calls, 0);
});
test("six engines, push, commercial, private aggregates, replay", async () => {
  const { db, j, records } = fixture();
  const at = "2026-12-12T12:00:00Z";
  db.list = async (table: string, options: any) => ({
    items: [
      {
        id: String(options.nextToken || "first"),
        engine: "B",
        status: table === "growth_advertiser_leads" ? "new" : "completed",
        finishedAt: at,
        processed: 4,
        summary: { noticesChecked: 2, checkedAt: at },
        at,
        results: [{}],
        checkedAt: at,
        sent: 1,
        failed: 0,
        matchedUsers: 1,
        active: true,
        userId: "private-user",
        event: "click",
        createdAt: at,
      },
    ],
    nextToken: options.nextToken ? undefined : "second",
  });
  const original = db.get;
  db.get = async (...args: any[]) =>
    args[0].startsWith("tc_v2_")
      ? original(...args)
      : [{ at, state: "done", queued: 3 }];
  const metrics = [];
  for (const f of feeds)
    metrics.push(...(await collect(db, f, Date.parse(at) / 1000)));
  assert.equal(
    metrics.find((m) => m.metric === "active_subscribers")?.value,
    1,
  );
  assert.equal(metrics.find((m) => m.metric === "requests")?.value, 2);
  assert.equal(metrics.filter((m) => m.metric === "clicks").length, 4);
  assert(!JSON.stringify(metrics).includes("private-user"));
  assert(!metrics.some((m) => m.metric === "visible"));
  await archive(j, metrics);
  await archive(j, metrics);
  assert.equal(records.size, metrics.length * 3);
  db.list = async () => ({
    items: [
      { engine: "C", id: "c", status: "partial", finishedAt: at, processed: 4 },
    ],
  });
  const c = await collect(
    db,
    "bc_stage_execution_receipts_v1",
    Date.parse(at) / 1000,
  );
  assert.deepEqual(
    c.map((m) => [m.engine, m.metric, m.value]),
    [["C", "run_errors", 1]],
  );
  db.list = async () => ({ items: [], nextToken: "loop" });
  await assert.rejects(collect(db, "growth_campaigns", 100), /cursor cycle/);
});

import { nativeFrame, nativeReport } from "./view";
test("same cut for panels, missing evidence and failed source", async () => {
  const { db } = fixture();
  let calls = 0;
  db.list = async (table: string) => {
    calls++;
    if (table === "growth_house_events") throw Error("offline");
    return {
      items:
        table === "bc_stage_execution_receipts_v1"
          ? [
              {
                id: "r",
                engine: "B",
                status: "completed",
                finishedAt: "2026-01-01T00:00:00Z",
                processed: 4,
              },
            ]
          : [],
    };
  };
  const now = Date.parse("2026-01-02T04:00:00Z") / 1000;
  const [a, b] = await Promise.all([
    nativeFrame(db, now),
    nativeFrame(db, now + 1),
  ]);
  assert.equal(a, b);
  const n = calls;
  const x = nativeReport(a, "48h");
  assert.equal(x.status, "CRITICAL");
  assert.equal(x.groups["engine/B"].stage_processed, 4);
  assert.equal(x.metrics.visible.value, null);
  assert.equal(x.metrics.active_subscribers.value, 0);
  assert.equal(nativeReport(b, "24h").groups["engine/B"], undefined);
  await nativeFrame(db, now + 121);
  assert.equal(calls, 2 * n);
});
test("journal to Python read model, isolated historical facts", async () => {
  const { db } = fixture();
  const now = "2025-04-10T12:00:00Z";
  db.list = async (table: string) => ({
    items: [
      {
        id: "1",
        event: "click",
        createdAt: now,
        active: true,
        userId: "test",
        engine: "C",
        finishedAt: now,
        status: "completed",
        processed: 4,
        sent: 2,
        failed: 0,
        checkedAt: now,
      },
    ],
  });
  const path = process.env.TEST_JOURNAL;
  const local = new DatabaseSync(path ?? ":memory:");
  for (const table of [
    "growth_commercial_events",
    "notification_dispatch_log",
    "notification_preferences",
    "bc_stage_execution_receipts_v1",
  ] as const) {
    const rows = await collect(db, table, Date.parse(now) / 1000);
    await archive(localJournal(local), rows);
  }
  assert.equal(
    local.prepare("select count(*) n from tc_v2_events").get()?.n,
    6,
  );
  local.close();
});
