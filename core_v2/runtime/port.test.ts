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

import { hash } from "./port";
import { queue, apply } from "./kernel";
import { advance, projected, type Delta } from "./incremental";
import { recovery } from "./incidents";
import { probe } from "./probe";
async function workflow(j: Journal) {
  const id = hash("canonical"),
    proof = hash("proof");
  let at = 100,
    revision = 0;
  const log: unknown[] = [];
  async function step(op: any) {
    const command = { ...op, id, at, revision, request: "r" + revision };
    assert.equal(await apply(j, command), "committed");
    assert.equal(await apply(j, command), "replayed");
    const q = await queue(j, id, at);
    assert.equal(q.revision, ++revision);
    log.push(q.job);
    at++;
    return q.job.lease?.token;
  }
  await step({ op: "admit", proof, expires: 1000, prior: false });
  const first = await step({ op: "claim", owner: "a" });
  await assert.rejects(step({ op: "claim", owner: "b" }), /busy/);
  at += 60;
  let token = await step({ op: "claim", owner: "b" });
  await assert.rejects(step({ op: "approve", token: first, proof }), /lease/);
  await step({ op: "retry", token });
  assert.deepEqual((await queue(j, id, at)).due, []);
  at += 60;
  assert.deepEqual((await queue(j, id, at)).due, [id]);
  token = await step({ op: "claim", owner: "c" });
  await step({ op: "approve", proof, token });
  token = await step({ op: "claim", owner: "c" });
  await step({ op: "dispatch", token });
  token = await step({ op: "claim", owner: "d" });
  await assert.rejects(step({ op: "dispatch", token }), /dispatch/);
  await step({
    op: "ack",
    token,
    receipt: hash("test-receipt"),
    publicId: "p",
  });
  await assert.rejects(
    step({ op: "check", publicId: "q", proof, confirmed: true }),
    /catalog/,
  );
  await step({ op: "check", publicId: "p", proof, confirmed: true });
  assert.equal((await queue(j, id, at)).job.stage, "visible");
  await step({ op: "check", publicId: "p", proof, confirmed: false });
  assert.equal((await queue(j, id, at)).job.stage, "withdrawn");
  return log;
}
test("SQLite and SDK double produce identical leases, deliveries and withdrawals", async () => {
  assert.deepEqual(
    await workflow(localJournal(new DatabaseSync(":memory:"))),
    await workflow(fixture().j),
  );
});
test("concurrent claim, restart, prior delivery and expiry", async () => {
  for (const j of [fixture().j, localJournal(new DatabaseSync(":memory:"))]) {
    const id = hash("x1"),
      proof = hash("e");
    const c = {
      id,
      at: 1,
      proof,
      expires: 50,
      prior: false,
      op: "admit" as const,
      revision: 0,
      request: "x",
    };
    await apply(j, c);
    const results = await Promise.all(
      ["a", "b"].map((owner) =>
        apply(j, {
          id,
          op: "claim",
          at: 2,
          revision: 1,
          request: owner,
          owner,
        }),
      ),
    );
    assert.deepEqual(results.sort(), ["committed", "conflict"]);
    assert.equal(
      await apply(j, { id, op: "expire", at: 51, revision: 2, request: "exp" }),
      "committed",
    );
    assert.equal((await queue(j, id, 52)).job.stage, "expired");
    const held = hash("prior");
    await apply(j, { ...c, id: held, prior: true, request: "prior" });
    await assert.rejects(
      apply(j, {
        op: "refresh",
        id: held,
        at: 3,
        proof: hash("new"),
        revision: 1,
        request: "new",
      }),
      /review/,
    );
  }
});
test("bridge regressions are not confirmations", async () => {
  const { db } = fixture();
  for (const [table, state, httpStatus, reason] of [
    ["motor_d_bridge_status", "bridge_error", undefined, "retry_read"],
    ["motor_d_bridge_status", "partial_batch", undefined, "review"],
    ["motor_d_bridge_status", "receipt_offer_mismatch", undefined, "review"],
    ["gemini_github_pull_status", "github_http_error", 401, "pause_auth"],
    [
      "chatgpt_bridge_latest",
      "no_unprocessed_chatgpt_batches",
      undefined,
      "idle",
    ],
    [
      "chatgpt_bridge_latest",
      "producer_stale_no_new_batches",
      undefined,
      "producer_check",
    ],
  ] as const) {
    db.get = async () => [{ at: "2026-01-01T00:00:00Z", state, httpStatus }];
    const rows = await collect(db, table, 1800000000);
    assert.equal(recovery(rows[0].engine, state, 1, httpStatus).reason, reason);
    assert.equal(
      rows.find((r) => r.metric === "last_report_error")?.value,
      Number(reason !== "idle"),
    );
    assert.ok(!rows.some((r) => r.metric === "visible"));
  }
  assert.equal(recovery("D", "bridge_error", 5).reason, "quarantine");
  assert.equal(recovery("GEMINI", "github_http_error", 1, 401).delay, null);
});
test("ordered projection, replay, failures and stale source without listing", async () => {
  const { db, j } = fixture();
  db.list = async () => {
    throw Error("scan prohibited");
  };
  const d: Delta = {
    source: "growth_campaigns",
    seq: 1,
    at: 1000,
    ok: true,
    rows: [
      {
        key: hash("test"),
        metric: "campaigns",
        engine: "commercial",
        value: 3,
        at: 999,
        source: "growth_campaigns",
      },
    ],
  };
  assert.equal(await advance(j, d), "committed");
  assert.equal(await advance(j, d), "replayed");
  await assert.rejects(advance(j, { ...d, seq: 3 }), /gap/);
  const report = async (at: number) =>
    nativeReport(await projected(db, at), "all");
  assert.equal((await report(1010)).metrics.campaigns.value, 3);
  assert.equal((await report(5000)).metrics.campaigns.value, null);
  await assert.rejects(
    advance(j, { ...d, seq: 2, rows: [{ ...d.rows[0], value: 4 }] }),
    /changed/,
  );
  await advance(j, { ...d, seq: 2, ok: false, rows: [] });
  assert.equal((await report(1020)).metrics.campaigns.value, null);
});
test("probe rejects production and missing authorization before I/O", async () => {
  const { sdk, db } = fixture();
  db.get = async () => {
    throw Error("unexpected read");
  };
  await assert.rejects(probe(sdk, {} as never), /disabled/);
  assert.equal(db.calls, 0);
});
test("receipt and public id reservations roll back across partitions", async () => {
  for (const j of [fixture().j, localJournal(new DatabaseSync(":memory:"))]) {
    assert.equal(await j.append({ ...cmd, unique: ["r1", "p1"] }), "committed");
    const second = { ...cmd, stream: "second", request: "second" };
    assert.equal(
      await j.append({ ...second, unique: ["r2", "p1"] }),
      "conflict",
    );
    assert.equal(await j.read("second"), null);
    assert.equal(
      await j.append({ ...second, unique: ["r2", "p2"] }),
      "committed",
    );
  }
});
import { consume } from "./incremental";
test("native source row to projection with no raw identifiers", async () => {
  const { j, db, records } = fixture();
  const now = Date.parse("2026-12-10T01:00:00Z") / 1000;
  const item = {
    id: "secret_row",
    at: "2026-12-10T00:59:00Z",
    state: "github_http_error",
    httpStatus: 401,
  };
  await consume(j, "gemini_github_pull_status", 1, now, [item]);
  await assert.rejects(
    consume(j, "notification_preferences", 1, now, []),
    /partial/,
  );
  const report = nativeReport(await projected(db, now), "24h");
  assert.equal(report.metrics.GEMINI_last_auth_blocked.value, 1);
  assert.equal(report.metrics.GEMINI_last_report_error.updated, now - 60);
  assert.equal(report.metrics.conversion.value, null);
  assert.ok(!JSON.stringify([...records]).includes("secret_row"));
});
import { scanPartition } from "./kernel";
test("partition resumes through five transient failures and reviews fresh proof", async () => {
  const file = new DatabaseSync(":memory:"),
    j = localJournal(file);
  const id = hash("retry"),
    bucket = parseInt(id.slice(0, 2), 16);
  let revision = 0,
    at = 10;
  async function run(op: any) {
    const r = await apply(j, {
      ...op,
      id,
      revision,
      at,
      request: "attempt-" + revision,
    });
    assert.equal(r, "committed");
    revision++;
  }
  await run({
    op: "admit",
    expires: null,
    prior: false,
    proof: hash("initial"),
  });
  for (let n = 1; n <= 5; n++) {
    const snapshot = await scanPartition(localJournal(file), bucket, at);
    assert.equal(snapshot.due[0].id, id);
    await run({ op: "claim", owner: "worker" });
    const q = await queue(j, id, at);
    await run({ op: "retry", token: q.job.lease?.token });
    at += 15 * 2 ** n;
  }
  assert.equal((await queue(j, id, at)).job.stage, "quarantine");
  await run({ op: "refresh", proof: hash("changed") });
  assert.equal((await queue(j, id, at)).job.stage, "extract");
});
if (process.env.SHADOW_PARITY)
  test("cross-check every historical hold against Python Store", async () => {
    const s = new DatabaseSync(process.env.SHADOW_PARITY!, { readOnly: true });
    const all = s
      .prepare(
        "select j.id,j.found,j.expires,j.item,j.state,exists(select 1 from observations o where o.id=j.id and json_extract(o.evidence,'$.prior_delivery')=1) as prior from jobs j where historical=1 order by found,id",
      )
      .all();
    assert.ok(all.length > 0);
    for (const journal of [
      localJournal(new DatabaseSync(":memory:")),
      fixture().j,
    ]) {
      for (const row of all) {
        const id = String(row.id),
          at = Number(row.found),
          input = JSON.parse(String(row.item));
        let revision = (await queue(journal, id, at)).revision;
        async function send(op: any) {
          const status = await apply(journal, {
            ...op,
            id,
            at,
            revision,
            request: hash([id, revision]),
          });
          assert.equal(status, "committed");
          revision++;
        }
        await send({
          op: "admit",
          expires: row.expires,
          proof: hash(input),
          prior: !!row.prior,
          reader: input.ocr
            ? "ocr"
            : input.restricted
              ? "restricted"
              : undefined,
        });
        if ((await queue(journal, id, at)).job.stage === "extract") {
          // At this boundary the Python reader has only supplied a hold, never an approval.
          await send({ op: "claim", owner: "isolated" });
          await send({
            op: "hold",
            token: (await queue(journal, id, at)).job.lease?.token,
          });
        }
        assert.equal((await queue(journal, id, at)).job.stage, row.state);
      }
    }
    console.log("Historical holds checked on both adapters:", all.length);
    s.close();
  });
test("incremental blocks reuse immutable data and publish only a complete head", async () => {
  const { db, j } = fixture();
  let gets = 0;
  const get = db.get;
  db.get = async (...args: any[]) => {
    gets++;
    return get(...args);
  };
  const rows = Array.from({ length: 1000 }, (_, i) => ({
    key: hash(i),
    source: "notification_dispatch_log" as const,
    engine: "notifications",
    metric: "notifications",
    value: 1,
    at: 1000,
  }));
  const d: Delta = {
    source: "notification_dispatch_log",
    at: 1001,
    seq: 1,
    ok: true,
    rows,
  };
  await advance(j, d);
  assert.equal(
    nativeReport(await projected(db, 1002), "all").metrics.notifications.value,
    1000,
  );
  gets = 0;
  await projected(db, 1003);
  assert.equal(gets, 2);
  db.fail = "before";
  const next = { ...d, seq: 2, rows: [{ ...rows[0], key: hash("extra") }] };
  assert.equal(await advance(j, next), "uncertain");
  assert.equal(
    nativeReport(await projected(db, 1004), "all").metrics.notifications.value,
    1000,
  );
  db.fail = undefined;
  await advance(j, next);
  gets = 0;
  assert.equal(
    nativeReport(await projected(db, 1005), "all").metrics.notifications.value,
    1001,
  );
  assert.equal(gets, 3);
});

import { readGate } from "./incremental";
test("persist recovery gate without counting a repeated report as a new failure", async () => {
  const file = new DatabaseSync(":memory:");
  const source = "motor_d_bridge_status";
  const now = 1800000000;
  const record = (seq: number, t: number, state: string) =>
    consume(localJournal(file), source, seq, t, [
      { at: new Date(t * 1000).toISOString(), state },
    ]);
  await record(1, now, "bridge_error");
  await record(2, now, "bridge_error");
  const gate = (t: number) => readGate(localJournal(file), source, t);
  assert.equal((await gate(now + 29)).retryRead, false);
  assert.equal((await gate(now + 30)).retryRead, true);
  for (let i = 3; i <= 6; i++) await record(i, now + i * 300, "bridge_error");
  assert.equal((await gate(now + 1801)).reason, "quarantine");
  await record(7, now + 1802, "no_unprocessed_batches_producer_confirmed");
  assert.equal((await gate(now + 1802)).reason, "observed");
});
test("day rotation, overflow, delayed input and historical reconstruction", async () => {
  const { j, db } = fixture();
  const rows = Array.from({ length: 901 }, (_, i) => ({
    engine: "notifications",
    key: "b" + hash(i).slice(1),
    at: 100,
    metric: "notifications",
    value: 1,
    source: "notification_dispatch_log" as const,
  }));
  const d: Delta = { source: rows[0].source, at: 101, seq: 1, ok: true, rows };
  await advance(j, d);
  const now = 34 * 86400;
  await advance(j, {
    ...d,
    seq: 2,
    at: now,
    rows: [{ ...rows[0], key: hash("new"), at: now }],
  });
  await advance(j, {
    ...d,
    seq: 3,
    at: now,
    rows: [{ ...rows[0], key: hash("late") }],
  });
  assert.equal((await projected(db, now, "30d")).samples.length, 1);
  assert.equal(
    nativeReport(await projected(db, now), "all").metrics.notifications.value,
    903,
  );
});
