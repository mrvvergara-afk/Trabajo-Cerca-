import { hash, type Journal, type Outcome } from "./port";
export async function latest<T>(j: Journal, stream: string) {
  const h = await j.read(stream);
  if (!h) return null;
  const e = await j.event(stream, h.revision);
  if (
    !e ||
    e.stream !== hash(stream) ||
    e.id !== hash([e.stream, h.revision]) ||
    e.revision !== h.revision ||
    h.kind !== e.kind
  )
    throw Error("incomplete journal");
  return { revision: h.revision, at: e.at, state: e.payload as T };
}
type Stage =
  | "ocr"
  | "restricted"
  | "extract"
  | "evidence"
  | "ready"
  | "sent"
  | "received"
  | "visible"
  | "expired"
  | "quarantine"
  | "withdrawn";
type Job = {
  stage: Stage;
  found: number;
  due: number;
  expires: number | null;
  attempts: number;
  lease?: { token: string; until: number };
  proof: string;
  receipt?: string;
  publicId?: string;
  outbox?: string;
  visibleAt?: number;
};
type Bucket = { jobs: Record<string, Job>; action: string };
type Command = { id: string; at: number; revision: number; request: string } & (
  | {
      op: "admit";
      proof: string;
      expires: number | null;
      prior: boolean;
      reader?: "ocr" | "restricted";
    }
  | { op: "claim"; owner: string }
  | { op: "retry" | "dispatch" | "hold"; token: string }
  | { op: "approve"; token: string; proof: string }
  | { op: "ack"; token: string; receipt: string; publicId: string }
  | { op: "refresh"; proof: string }
  | { op: "check"; proof: string; publicId: string; confirmed: boolean }
  | { op: "expire" }
);
const valid = (s: string) => typeof s === "string" && /^[a-f0-9]{64}$/.test(s);
export function partition(id: string) {
  if (!valid(id)) throw Error("identity");
  return "work." + id.slice(0, 2);
}
export async function queue(j: Journal, id: string, now: number) {
  const head = await latest<Bucket>(j, partition(id));
  const jobs = head?.state.jobs ?? {};
  const due = Object.entries(jobs)
    .filter(
      ([, x]) =>
        ["extract", "ready", "sent"].includes(x.stage) &&
        x.due <= now &&
        (!x.lease || x.lease.until <= now) &&
        (x.expires === null || x.expires > now),
    )
    .sort(([, a], [, b]) => a.due - b.due || a.found - b.found)
    .map(([key]) => key);
  return { revision: head?.revision ?? 0, job: jobs[id], due };
}
// A command is retried with exactly the original revision and timestamp.
export async function apply(j: Journal, c: Command): Promise<Outcome> {
  const { at, id, revision, request } = c,
    stream = partition(id);
  if (
    !Number.isFinite(at) ||
    at < 0 ||
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    !request
  )
    throw Error("command");
  const base = revision ? await j.event(stream, revision) : null;
  if (
    revision &&
    (!base || base.stream !== hash(stream) || base.revision !== revision)
  )
    return "conflict";
  if (base && base.at > at) throw Error("clock regression");
  const jobs = structuredClone(
    (base?.payload as Bucket | undefined)?.jobs ?? {},
  );
  const x = jobs[id];
  if (c.op === "admit") {
    if (x) return "conflict";
    if (
      (c.reader !== undefined && !["ocr", "restricted"].includes(c.reader)) ||
      !valid(c.proof) ||
      typeof c.prior !== "boolean" ||
      (c.expires !== null && !Number.isFinite(c.expires))
    )
      throw Error("admission");
    jobs[id] = {
      stage:
        c.expires !== null && c.expires <= at
          ? "expired"
          : (c.reader ?? (c.prior ? "evidence" : "extract")),
      found: at,
      due: at,
      expires: c.expires,
      proof: c.proof,
      attempts: 0,
      ...(c.prior ? { outbox: id } : {}),
    };
  } else {
    if (!x) throw Error("unknown job");
    const expired = x.expires !== null && x.expires <= at;
    if (expired && c.op !== "expire") throw Error("expired");
    if (
      ["retry", "hold", "approve", "dispatch", "ack"].includes(c.op) &&
      !("token" in c)
    )
      throw Error("missing lease");
    if (
      "token" in c &&
      (!x.lease || x.lease.token !== c.token || x.lease.until <= at)
    )
      throw Error("lost lease");
    const move = (stage: Stage) => {
      x.stage = stage;
      x.attempts = 0;
      x.due = at;
      delete x.lease;
    };
    switch (c.op) {
      case "expire":
        if (!expired || ["expired", "withdrawn"].includes(x.stage))
          throw Error("expiry");
        move("expired");
        break;
      case "claim":
        if (
          !c.owner ||
          !["extract", "ready", "sent"].includes(x.stage) ||
          x.due > at ||
          (x.lease && x.lease.until > at)
        )
          throw Error("busy");
        if (x.attempts >= 5) {
          move("quarantine");
          break;
        }
        x.attempts++;
        x.lease = {
          token: hash([id, c.owner, request, revision]),
          until: at + 60,
        };
        break;
      case "retry":
        delete x.lease;
        if (x.attempts >= 5) move("quarantine");
        else x.due = at + Math.min(3600, 15 * 2 ** x.attempts);
        break;
      case "hold":
        if (x.stage !== "extract") throw Error("stage");
        move("evidence");
        break;
      case "refresh":
        if (
          !["evidence", "quarantine", "ocr", "restricted"].includes(x.stage) ||
          x.outbox ||
          !valid(c.proof) ||
          x.proof === c.proof
        )
          throw Error("review");
        x.proof = c.proof;
        move("extract");
        break;
      case "approve":
        if (x.stage !== "extract" || !valid(c.proof) || x.outbox)
          throw Error("approval");
        x.proof = c.proof;
        x.outbox = id;
        move("ready");
        break;
      case "dispatch":
        if (x.stage !== "ready" || x.outbox !== id) throw Error("dispatch");
        move("sent");
        break;
      case "ack":
        if (
          x.stage !== "sent" ||
          !valid(c.receipt) ||
          !/^[-_a-zA-Z0-9]{1,128}$/.test(c.publicId)
        )
          throw Error("receipt");
        x.receipt = c.receipt;
        x.publicId = c.publicId;
        move("received");
        break;
      case "check":
        if (
          !["received", "visible"].includes(x.stage) ||
          !x.receipt ||
          c.publicId !== x.publicId ||
          !valid(c.proof) ||
          typeof c.confirmed !== "boolean"
        )
          throw Error("catalog");
        x.proof = c.proof;
        if (c.confirmed) {
          x.visibleAt ??= at;
          move("visible");
        } else if (x.stage === "visible") move("withdrawn");
        break;
      default:
        throw Error("operation");
    }
  }
  return j.append({
    stream,
    request,
    revision,
    at,
    kind: c.op,
    unique:
      c.op === "ack" ? ["receipt:" + c.receipt, "public:" + c.publicId] : [],
    payload: { jobs, action: hash(c) },
  });
}

export async function scanPartition(j: Journal, bucket: number, at: number) {
  if (
    !Number.isInteger(bucket) ||
    bucket < 0 ||
    bucket > 255 ||
    !Number.isFinite(at)
  )
    throw Error("bucket");
  const key = bucket.toString(16).padStart(2, "0").padEnd(64, "0");
  const current = await latest<Bucket>(j, partition(key));
  const work = Object.entries(current?.state.jobs ?? {}).filter(
    ([, job]) => !["expired", "withdrawn"].includes(job.stage),
  );
  const expired = work
    .filter(([, x]) => x.expires !== null && x.expires <= at)
    .map(([id]) => id);
  const jobs = work.filter(
    ([, x]) =>
      ["extract", "ready", "sent"].includes(x.stage) &&
      x.due <= at &&
      (!x.lease || x.lease.until <= at) &&
      (x.expires === null || x.expires > at),
  );
  jobs.sort(([, a], [, b]) => a.due - b.due || a.found - b.found);
  return {
    revision: current?.revision ?? 0,
    expired,
    due: jobs.map(([id, x]) => ({
      id,
      stage: x.stage,
      age: at - x.found,
      action: x.stage === "sent" ? "reconcile" : x.stage,
    })),
  };
}
