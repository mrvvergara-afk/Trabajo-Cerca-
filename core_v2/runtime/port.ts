import { createHash } from "node:crypto";
import type * as SDK from "@appdeploy/sdk";

export type Request = {
  stream: string;
  revision: number;
  request: string;
  kind: string;
  at: number;
  unique?: string[];
  payload: Record<string, unknown>;
};
export type Outcome = "committed" | "replayed" | "conflict" | "uncertain";
export type StoredEvent = ReturnType<typeof encode>["event"];
export interface Journal {
  event(stream: string, revision: number): Promise<StoredEvent | null>;
  read(stream: string): Promise<{ revision: number; kind: string } | null>;
  append(command: Request): Promise<Outcome>;
}
export const hash = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");
export function encode(c: Request) {
  if (
    !c.stream ||
    !c.request ||
    !c.kind ||
    !Number.isSafeInteger(c.revision) ||
    c.revision < 0 ||
    !Number.isFinite(c.at)
  )
    throw Error("invalid command");
  const stream = hash(c.stream),
    id = hash(c.request),
    revision = c.revision + 1;
  const guards = (c.unique ?? []).map((k) => hash(["unique", k]));
  if (guards.length > 2 || new Set(guards).size !== guards.length)
    throw Error("guards");
  const event = {
    ...(guards.length ? { guards } : {}),
    id: hash([stream, revision]),
    stream,
    revision,
    kind: c.kind,
    at: c.at,
    payload: c.payload,
  };
  if (Buffer.byteLength(JSON.stringify(event)) > 180000)
    throw Error("event too large");
  const receipt = { id, stream, revision, fingerprint: hash(event) };
  return { event, receipt, guards };
}
export function replay(
  expected: ReturnType<typeof encode>["receipt"],
  stored: Record<string, unknown>,
) {
  if (
    stored.stream !== expected.stream ||
    stored.fingerprint !== expected.fingerprint ||
    stored.revision !== expected.revision
  )
    throw Error("receipt mismatch");
  return "replayed" as const;
}
type Runtime = Pick<
  typeof SDK,
  "db" | "databaseContract" | "isAppDatabaseError"
>;
// This fingerprint covers the declared database contract only. See probe.ts for artifact verification.
export function inspect(sdk: Partial<Runtime>) {
  const d = sdk.db,
    contract = sdk.databaseContract;
  if (
    !contract?.revision ||
    !Array.isArray(contract.capabilities) ||
    !contract.capabilities.length ||
    [
      d?.get,
      d?.list,
      d?.transact,
      d?.tx?.add,
      d?.tx?.update,
      sdk.isAppDatabaseError,
    ].some((x) => typeof x !== "function")
  )
    return null;
  return hash([contract.revision, [...contract.capabilities].sort()]);
}
export function nativeJournal(sdk: Runtime, approvedContract: string): Journal {
  if (!approvedContract || inspect(sdk) !== approvedContract)
    throw Error("unverified SDK");
  const { db, isAppDatabaseError } = sdk;
  async function one<T>(table: string, key: string) {
    for (let attempt = 0; ; attempt++) {
      try {
        const records = await db.get<T>(table, [key], { consistent: true });
        if (records.length !== 1 || records[0] === undefined)
          throw Error("incomplete read");
        return records[0];
      } catch (e) {
        if (
          !isAppDatabaseError(e) ||
          attempt >= 2 ||
          ![
            "AppDatabaseReadIncomplete",
            "AppDatabaseGatewayUnavailable",
          ].includes(e.code)
        )
          throw e;
      }
    }
  }
  return {
    event: (stream, revision) =>
      one<StoredEvent>("tc_v2_events", hash([hash(stream), revision])),
    read: (stream) => one("tc_v2_heads", hash(stream)),
    async append(command) {
      const { event, receipt, guards } = encode(command);
      const prior = () =>
        one<Record<string, unknown>>("tc_v2_receipts", receipt.id);
      const existing = await prior();
      if (existing) return replay(receipt, existing);
      const head = { revision: event.revision, kind: event.kind, at: event.at };
      try {
        const write =
          command.revision === 0
            ? db.tx.add("tc_v2_heads", [{ id: event.stream, ...head }])
            : db.tx.update(
                "tc_v2_heads",
                [
                  {
                    id: event.stream,
                    if: { revision: command.revision },
                    record: head,
                  },
                ],
                { patch: true },
              );
        const [a, b, c, ...reserved] = await db.transact([
          write,
          db.tx.add("tc_v2_events", [event]),
          db.tx.add("tc_v2_receipts", [receipt]),
          ...guards.map((id) =>
            db.tx.add("tc_v2_unique", [{ id, event: event.id }]),
          ),
        ]);
        if (
          guards.every((id, i) => reserved[i]?.[0] === id) &&
          a[0] === (command.revision === 0 ? event.stream : true) &&
          b[0] === event.id &&
          c[0] === receipt.id
        )
          return "committed";
      } catch (e) {
        if (!isAppDatabaseError(e)) throw e;
        if (
          ![
            "AppDatabaseConflict",
            "AppDatabaseConditionFailed",
            "AppDatabaseDuplicateId",
            "AppDatabaseUnknownOutcome",
            "AppDatabaseGatewayUnavailable",
          ].includes(e.code)
        )
          throw e;
        const found = await prior();
        if (found) return replay(receipt, found);
        return [
          "AppDatabaseConflict",
          "AppDatabaseConditionFailed",
          "AppDatabaseDuplicateId",
        ].includes(e.code)
          ? "conflict"
          : "uncertain";
      }
      const found = await prior();
      return found ? replay(receipt, found) : "uncertain";
    },
  };
}
