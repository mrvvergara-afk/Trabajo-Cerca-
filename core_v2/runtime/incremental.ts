import { hash, type Journal, type StoredEvent } from "./port";
import { latest } from "./kernel";
import { feeds, type Feed, type Measurement } from "./v99";
import type { Reader } from "./view";

import { policy } from "./incidents";
type Incident = ReturnType<typeof policy>;
type Gate = {
  reason: Incident | "quarantine";
  attempts: number;
  observed: number;
  next: number | null;
};
const stream = "metrics.v2";
type Mark = {
  gate?: Gate;
  seq: number;
  at: number;
  ok: boolean;
  fingerprint: string;
};
type Frame = {
  archive?: string;
  marks: Partial<Record<Feed, Mark>>;
  parts: Record<string, string>;
};
export type Delta = {
  source: Feed;
  seq: number;
  at: number;
  ok: boolean;
  rows: Measurement[];
  incident?: Incident;
};
const part = (key: string) => "part." + key;
type Read = (key: string) => Promise<Measurement[]>;
async function unpack(frame: Frame, read: Read) {
  const data: Measurement[] = [];
  for (const key of Object.values(frame.parts)) {
    const rows = await read(key);
    if (!Array.isArray(rows) || hash(rows.map(fields)) !== key)
      throw Error("projection integrity");
    data.push(...rows);
  }
  return data;
}
const fields = (m: Measurement) => [
  m.key,
  m.engine,
  m.source,
  m.at,
  m.metric,
  m.value,
];
// A single ordered producer per feed supplies immutable deltas, including empty heartbeats.
// Content-addressed blocks are published only after all writes are confirmed.
export async function advance(j: Journal, d: Delta) {
  const { source, seq, at, ok } = d;
  if (
    !feeds.includes(source) ||
    !Number.isSafeInteger(seq) ||
    seq < 1 ||
    !Number.isFinite(at) ||
    at <= 0 ||
    typeof ok !== "boolean" ||
    (!ok && d.rows.length)
  )
    throw Error("delta");
  const prev = await latest<Frame>(j, stream);
  const frame = prev?.state ?? { marks: {}, parts: {} };
  const old = frame.marks[source];
  const fingerprint = hash([
    source,
    seq,
    at,
    ok,
    d.incident ?? null,
    d.rows.map(fields),
  ]);
  if (old?.seq === seq && old.fingerprint === fingerprint) return "replayed";
  if (seq !== (old?.seq ?? 0) + 1 || at < (old?.at ?? 0))
    throw Error("sequence gap or conflicting cut");
  let gate = old?.gate;
  if (d.incident) {
    const observed = d.rows.find((r) => r.metric === "last_report_error")?.at;
    if (!observed || observed < (gate?.observed ?? 0))
      throw Error("stale incident");
    if (observed > (gate?.observed ?? 0)) {
      const attempts =
        d.incident === "retry_read" ? (gate?.attempts ?? 0) + 1 : 0;
      const reason = attempts >= 5 ? "quarantine" : d.incident;
      gate = {
        reason,
        attempts,
        observed,
        next:
          reason === "retry_read" ? observed + 30 * 2 ** (attempts - 1) : null,
      };
    } else if (
      gate &&
      gate.reason !== d.incident &&
      !(gate.reason === "quarantine" && d.incident === "retry_read")
    )
      throw Error("conflicting status");
  }
  const parts: Record<string, string> = { ...frame.parts };
  const changes = new Map<string, Measurement[]>();
  for (const raw of d.rows) {
    const { engine, key, metric, value, at: time } = raw;
    if (
      raw.source !== source ||
      !/^[a-f0-9]{64}$/.test(key) ||
      !Number.isSafeInteger(value) ||
      value < 0 ||
      !Number.isFinite(time) ||
      time <= 0 ||
      time > at ||
      !/^[a-zA-Z0-9_]{1,64}$/.test(metric) ||
      ![
        "A",
        "B",
        "C",
        "D",
        "CHATGPT",
        "GEMINI",
        "commercial",
        "house",
        "notifications",
      ].includes(engine)
    )
      throw Error("bad sample");
    const bucket = Math.floor(time / 86400) + "." + key[0];
    if (!changes.has(bucket)) changes.set(bucket, []);
    changes.get(bucket)!.push({ engine, key, metric, value, at: time, source });
  }
  const cold: Record<string, string> = {};
  const cutoff = Math.floor(Math.max(at, prev?.at ?? 0) / 86400) - 30;
  for (const [bucket, updates] of changes) {
    const keys = Object.keys(parts).filter((k) => k.startsWith(bucket + "."));
    const oldRows = await unpack(
      { marks: {}, parts: Object.fromEntries(keys.map((k) => [k, parts[k]])) },
      async (k) => (await j.event(part(k), 1))?.payload.rows as Measurement[],
    );
    const byId = new Map(oldRows.map((r) => [r.key, r]));
    for (const raw of updates) {
      const existing = byId.get(raw.key);
      if (existing && hash(fields(existing)) !== hash(fields(raw)))
        throw Error("changed observation");
      byId.set(raw.key, raw);
    }
    const all = [...byId.values()];
    for (let offset = 0; offset < all.length; offset += 400) {
      const rows = all.slice(offset, offset + 400),
        key = hash(rows.map(fields)),
        name = bucket + "." + offset;
      if (parts[name] === key) continue;
      const r = await j.append({
        stream: part(key),
        request: part(key),
        at: 0,
        revision: 0,
        kind: "block",
        payload: { rows },
      });
      if (r !== "committed" && r !== "replayed") return r;
      parts[name] = key;
    }
  }
  for (const [name, key] of Object.entries(parts)) {
    if (!name.includes(".") || Number(name.split(".")[0]) < cutoff) {
      cold[name] = key;
      delete parts[name];
    }
  }
  let archive = frame.archive;
  const entries = Object.entries(cold);
  for (let i = 0; i < entries.length; i += 500) {
    const links = entries.slice(i, i + 500),
      parent = archive ?? null;
    const ref = hash([parent, links]);
    const result = await j.append({
      stream: "archive." + ref,
      request: "archive." + ref,
      at: 0,
      revision: 0,
      kind: "archive",
      payload: { parent, links },
    });
    if (result !== "committed" && result !== "replayed") return result;
    archive = ref;
  }
  const revision = prev?.revision ?? 0;
  const marks = {
    ...frame.marks,
    [source]: { seq, at, ok, fingerprint, ...(gate ? { gate } : {}) },
  };
  return j.append({
    stream,
    revision,
    at: Math.max(prev?.at ?? 0, at),
    request: hash([stream, fingerprint, revision]),
    kind: "projection",
    payload: { parts, marks, ...(archive ? { archive } : {}) },
  });
}
const blocks = new WeakMap<Reader, Map<string, Measurement[]>>();
export async function projected(db: Reader, now: number, period = "all") {
  if (!Number.isFinite(now)) throw Error("bad clock");
  async function one<T>(table: string, key: string) {
    const rows = await db.get<T>(table, [key], { consistent: true });
    if (rows.length !== 1 || !rows[0]) throw Error("projection unavailable");
    return rows[0];
  }
  const head = await one<{ revision: number }>("tc_v2_heads", hash(stream));
  async function event(name: string, n: number) {
    const e = await one<StoredEvent>("tc_v2_events", hash([hash(name), n]));
    if (e.stream !== hash(name) || e.revision !== n)
      throw Error("invalid projection");
    return e.payload;
  }
  const frame = (await event(stream, head.revision)) as Frame;
  const memo = blocks.get(db) ?? new Map<string, Measurement[]>();
  const keep = new Map<string, Measurement[]>();
  const window = (
    { "24h": 1, "48h": 2, "7d": 7, "30d": 30, all: Infinity } as Record<
      string,
      number
    >
  )[period];
  if (typeof window !== "number") throw Error("window");
  const first = Math.floor(now / 86400) - window;
  const selected = Object.entries(frame.parts)
    .filter(
      ([name]) => !name.includes(".") || Number(name.split(".")[0]) >= first,
    )
    .map(([, key]) => key);
  let ref = period === "all" ? frame.archive : undefined;
  const seen = new Set<string>();
  while (ref) {
    if (seen.has(ref)) throw Error("cycle");
    seen.add(ref);
    const { links, parent } = (await event("archive." + ref, 1)) as {
      links: [string, string][];
      parent: string | null;
    };
    if (hash([parent, links]) !== ref) throw Error("archive integrity");
    for (const [, key] of links) selected.push(key);
    ref = parent ?? undefined;
  }
  const samples = await unpack(
    {
      marks: frame.marks,
      parts: Object.fromEntries(selected.map((k) => [k, k])),
    },
    async (k) => {
      const rows =
        memo.get(k) ?? ((await event(part(k), 1)).rows as Measurement[]);
      if (keep.size < 1024) keep.set(k, rows);
      return rows;
    },
  );
  blocks.set(db, keep);
  const failed = feeds.filter((f) => {
    const m = frame.marks[f];
    return !m?.ok || m.at > now || now - m.at > 3600;
  });
  return { at: now, failed, samples };
}

import { collect, archive } from "./v99";
// A trusted producer calls this after committing its source rows. Mutable stocks
// require a complete cut. A delta of preferences must never become a total.
export async function consume(
  j: Journal,
  source: Feed,
  seq: number,
  at: number,
  records: Record<string, unknown>[],
  completeStock = false,
  mirrorLocal = false,
) {
  if (
    [
      "growth_campaigns",
      "growth_advertiser_leads",
      "notification_preferences",
    ].includes(source) &&
    !completeStock
  )
    throw Error("partial stock");
  const input = {
    get: async () => {
      if (records.length !== 1) throw Error("expected current");
      return records;
    },
    list: async () => ({ items: records }),
  } as unknown as Reader;
  const rows = await collect(input, source, at);
  const bridge = rows.find((r) => r.metric === "last_report_error");
  const incident = bridge
    ? policy(bridge.engine, String(records[0].state), records[0].httpStatus)
    : undefined;
  const status = await advance(j, {
    source,
    seq,
    at,
    rows,
    ok: true,
    incident,
  });
  if (mirrorLocal && ["committed", "replayed"].includes(status))
    await archive(j, rows);
  return status;
}
export async function readGate(j: Journal, source: Feed, now: number) {
  const mark = (await latest<Frame>(j, stream))?.state.marks[source];
  const gate = mark?.gate;
  if (
    !mark?.ok ||
    !gate ||
    !Number.isFinite(now) ||
    now < mark.at ||
    now - mark.at > 3600
  )
    return { reason: "unverified", retryRead: false };
  return {
    ...gate,
    retryRead:
      gate.reason === "retry_read" && gate.next !== null && now >= gate.next,
  };
}
