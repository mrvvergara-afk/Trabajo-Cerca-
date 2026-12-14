import { policy } from "./incidents";
import type { db as SDK } from "@appdeploy/sdk";
import { hash, type Journal, type Request } from "./port";
type DB = Pick<typeof SDK, "get" | "list">;
type Row = Record<string, unknown>;
export const feeds = [
  "motor_b_latest",
  "motor_c_local_latest",
  "free_public_source_runs",
  "bc_stage_execution_receipts_v1",
  "motor_d_import_receipts",
  "chatgpt_import_receipts",
  "gemini_github_pull_status",
  "growth_commercial_events",
  "growth_house_events",
  "notification_dispatch_log",
  "growth_campaigns",
  "growth_advertiser_leads",
  "notification_preferences",
  "motor_d_bridge_status",
  "chatgpt_bridge_latest",
] as const;
export type Feed = (typeof feeds)[number];
export type Measurement = {
  engine: string;
  metric: string;
  value: number;
  at: number;
  key: string;
  source: Feed;
};
const bridges: Partial<Record<Feed, string>> = {
  motor_b_latest: "B",
  motor_c_local_latest: "C",
  gemini_github_pull_status: "GEMINI",
  motor_d_bridge_status: "D",
  chatgpt_bridge_latest: "CHATGPT",
};

export async function* pages(db: DB, table: Feed, limit = 100) {
  if (!feeds.includes(table)) throw Error("unknown feed");
  const seen = new Set<string>();
  let nextToken: string | undefined;
  for (let n = 0; n < limit; n++) {
    const p = await db.list<Row>(table, { limit: 75, nextToken });
    if (!Array.isArray(p.items)) throw Error("invalid page");
    yield p.items;
    if (!p.nextToken) return;
    if (seen.has(p.nextToken)) throw Error("cursor cycle");
    seen.add(p.nextToken);
    nextToken = p.nextToken;
  }
  throw Error("incomplete feed");
}
const time = (at: unknown) =>
  typeof at === "string" && /(?:Z|[+-]\d\d:\d\d)$/.test(at)
    ? Date.parse(at) / 1000
    : NaN;
// Emit only aggregate numbers and opaque identities. Never export preferences, ads or leads.
export async function collect(
  db: DB,
  table: Feed,
  now: number,
): Promise<Measurement[]> {
  if (!feeds.includes(table)) throw Error("unknown feed");
  const out: Measurement[] = [];
  const emit = (
    engine: string,
    key: string,
    metric: string,
    value: unknown,
    at: number,
  ) => {
    if (
      typeof value !== "number" ||
      !Number.isSafeInteger(value) ||
      value < 0 ||
      !Number.isFinite(at) ||
      at > now
    )
      throw Error("invalid measurement " + table);
    out.push({
      engine,
      metric,
      value,
      at,
      key: hash([table, key, metric]),
      source: table,
    });
  };
  const bridge = bridges[table];
  if (bridge) {
    const [r] = await db.get<Row>(table, ["current"], { consistent: true });
    if (!r) throw Error("missing status");
    const at = time(r.at);
    if (!Number.isFinite(at) || at > now) throw Error("bridge time");
    if (
      ["GEMINI", "CHATGPT", "D"].includes(bridge) &&
      typeof r.state !== "string"
    )
      throw Error("missing bridge status");
    if (Array.isArray(r.errors))
      emit(bridge, String(at), "last_read_errors", r.errors.length, at);
    for (const field of [
      "visited",
      "ready",
      "reviews",
      "queueLength",
      "identified",
      "submitted",
      "rejected",
      "received",
      "queued",
      "inserted",
      "duplicates",
      "indexedBatches",
      "newCount",
      "producerSourcesChecked",
      "producerSourcesAccessible",
    ]) {
      if (r[field] != null)
        emit(bridge, String(at), "last_" + field, r[field], at);
    }
    const action = policy(bridge, String(r.state ?? ""), r.httpStatus);
    if (bridge === "GEMINI" && typeof r.httpStatus === "number")
      emit(
        bridge,
        String(at),
        "last_auth_blocked",
        Number(action === "pause_auth"),
        at,
      );
    if (bridge === "CHATGPT" && typeof r.state === "string")
      emit(
        bridge,
        String(at),
        "last_no_new_batch",
        Number(action === "idle" || action === "producer_check"),
        at,
      );
    if (typeof r.state === "string")
      emit(
        bridge,
        String(at),
        "last_report_error",
        Number(!["idle", "observed"].includes(action)),
        at,
      );
    return out;
  }
  const ids = new Set<string>(),
    subscribers = new Set<string>();
  let count = 0;
  for await (const rows of pages(db, table)) {
    for (const r of rows) {
      const key = r.id;
      if (typeof key !== "string" || !key || ids.has(key))
        throw Error("missing or repeated row key");
      ids.add(key);
      if (table === "growth_campaigns") {
        if (r.status === "active") {
          const start = time(r.startAt),
            end = time(r.endAt);
          if (!Number.isFinite(start + end))
            throw Error("invalid campaign period");
          if (start <= now && end >= now) count++;
        }
      } else if (table === "growth_advertiser_leads") {
        if (r.status === "new") count++;
      } else if (table === "notification_preferences") {
        if (r.active === true && typeof r.userId === "string" && r.userId)
          subscribers.add(r.userId);
      } else if (table === "notification_dispatch_log") {
        if (r.initialized === true) continue;
        for (const [field, name] of [
          ["sent", "notifications"],
          ["failed", "notification_failures"],
          ["matchedUsers", "matched_user_occurrences"],
        ]) {
          if (r[field] != null)
            emit("notifications", key, name, r[field], time(r.checkedAt));
        }
      } else if (table === "free_public_source_runs") {
        const s = r.summary as Row;
        emit("A", key, "reviewed", s.noticesChecked, time(s.checkedAt));
      } else if (table === "bc_stage_execution_receipts_v1") {
        if (r.engine !== "B" && r.engine !== "C") throw Error("unknown stage");
        const ok = r.status === "completed" && !r.error;
        emit(r.engine, key, "run_errors", Number(!ok), time(r.finishedAt));
        if (ok)
          emit(
            r.engine,
            key,
            "stage_processed",
            r.processed,
            time(r.finishedAt),
          );
      } else if (
        table === "motor_d_import_receipts" ||
        table === "chatgpt_import_receipts"
      ) {
        if (!Array.isArray(r.results)) throw Error("missing receipt results");
        const engine = table === "motor_d_import_receipts" ? "D" : "CHATGPT";
        emit(engine, key, "batch_receipts", 1, time(r.at));
        emit(engine, key, "receipt_items", r.results.length, time(r.at));
      } else {
        const metric: Record<string, string> = {
          click: "clicks",
          impression: "impressions",
          form_started: "form_started",
          registration_completed: "registration_completed",
          profile_published: "profile_published",
          employer_added: "employer_added",
          advertiser_captured: "advertiser_captured",
          trial_activated: "trial_activated",
          paid_conversion: "paid_conversion",
        };
        if (typeof r.event === "string" && Object.hasOwn(metric, r.event))
          emit(
            table === "growth_house_events" ? "house" : "commercial",
            key,
            metric[r.event],
            1,
            time(r.createdAt),
          );
      }
    }
  }
  if (table === "growth_campaigns")
    emit("commercial", String(now), "campaigns", count, now);
  if (table === "growth_advertiser_leads")
    emit("commercial", String(now), "requests", count, now);
  if (table === "notification_preferences")
    emit(
      "notifications",
      String(now),
      "active_subscribers",
      subscribers.size,
      now,
    );
  return out;
}
type Archived = Omit<Measurement, "source"> & {
  source: Feed | "authorized_audience";
};
export function command(m: Archived): Request {
  return {
    stream: m.key,
    revision: 0,
    request: m.key,
    at: m.at,
    kind: "measurement",
    payload: { ...m },
  };
}
export async function archive(j: Journal, measurements: Archived[]) {
  for (const m of measurements) {
    const status = await j.append(command(m));
    if (status !== "committed" && status !== "replayed") throw Error(status);
  }
}
