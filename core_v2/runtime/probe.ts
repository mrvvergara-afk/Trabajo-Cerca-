import type * as SDK from "@appdeploy/sdk";
import { inspect, hash } from "./port";
type Bundle = Pick<
  typeof SDK,
  "db" | "databaseContract" | "increment" | "isAppDatabaseError"
>;
// No HTTP route, scheduled jobs, external connectors or production identifiers.
// The isolated runner must bind this literal at build time, outside the SDK.
export const approvedSandbox: string = "DISABLED";
export function inspectOnly(s: Bundle) {
  return {
    fingerprint: inspect(s),
    revision: s.databaseContract?.revision,
    capabilities: s.databaseContract?.capabilities,
    increment: typeof s.increment === "function",
  };
}
export async function probe(
  s: Bundle,
  actualApp: string,
  pinned: string,
  run: string,
) {
  if (
    !/^tcv2-isolated-[a-z0-9-]{8,48}$/.test(approvedSandbox) ||
    actualApp !== approvedSandbox ||
    !pinned ||
    inspect(s) !== pinned ||
    typeof s.increment !== "function" ||
    !/^\w{12,48}$/.test(run)
  )
    throw Error("probe disabled");
  const table = "tcv2_probe_v1",
    key = hash(run),
    marker = hash([run, "rollback"]);
  const { db } = s;
  const get = async (id: string) => {
    const r = await db.get<{ count: number; version: number; label: string }>(
      table,
      [id],
      { consistent: true },
    );
    if (r.length !== 1 || r[0] === undefined) throw Error("incomplete");
    return r[0];
  };
  if ((await get(key)) !== null) throw Error("consumed");
  const [added] = await db.transact([
    db.tx.add(table, [{ id: key, count: 0, version: 1, label: "isolated" }]),
  ]);
  if (added[0] !== key) throw Error("insert");
  const patch = (version: number) =>
    db.tx.update(
      table,
      [
        {
          id: key,
          if: { version },
          record: { version: 2, count: s.increment(1) },
        },
      ],
      { patch: true },
    );
  const [changed] = await db.transact([patch(1)]);
  if (changed[0] !== true) throw Error("patch");
  async function reject(op: () => Promise<unknown>, codes: string[]) {
    try {
      await op();
    } catch (e) {
      if (s.isAppDatabaseError(e) && codes.includes(e.code)) return e.code;
      throw e;
    }
    throw Error("expected rejection");
  }
  const conflict = await reject(
    () => db.transact([db.tx.add(table, [{ id: marker }]), patch(1)]),
    ["AppDatabaseConditionFailed", "AppDatabaseConflict"],
  );
  const duplicate = await reject(
    () => db.transact([db.tx.add(table, [{ id: key }])]),
    ["AppDatabaseDuplicateId", "AppDatabaseConflict"],
  );
  const final = await get(key);
  if (
    (await get(marker)) !== null ||
    final?.version !== 2 ||
    final.count !== 1 ||
    final.label !== "isolated"
  )
    throw Error("atomicity");
  return {
    fingerprint: pinned,
    conflict,
    duplicate,
    run: hash(run),
    verified: [
      "consistent",
      "add",
      "patch",
      "increment",
      "condition",
      "rollback",
    ],
  };
}
