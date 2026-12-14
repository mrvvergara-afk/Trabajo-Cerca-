import type * as SDK from "@appdeploy/sdk";
import { inspect, hash } from "./port";
import { createHash, createPublicKey, verify } from "node:crypto";
const ownerKey: string = "OWNER_DISABLED";
const platformKey: string = "PLATFORM_DISABLED";
type Permit = {
  app: string;
  partition: string;
  run: string;
  issued: number;
  expires: number;
  invocation: string;
  contract: string;
  bundle: string;
  table: string;
  isolated: boolean;
  privateOnly: boolean;
  credits: number;
  usd: number;
  quote: string;
};
export type Context = {
  statement: string;
  owner: string;
  platform: string;
  invocation: string;
  bytes: Uint8Array;
  stop: AbortSignal;
};
function signed(key: string, sig: string, message: string) {
  const publicKey = createPublicKey({
    key: Buffer.from(key, "base64"),
    type: "spki",
    format: "der",
  });
  return (
    publicKey.asymmetricKeyType === "ed25519" &&
    verify(null, Buffer.from(message), publicKey, Buffer.from(sig, "base64"))
  );
}
export function bundleDigest(bytes: Uint8Array) {
  if (!bytes.byteLength) throw Error("empty artifact");
  return createHash("sha256").update(bytes).digest("hex");
}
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
// Only a private host may supply Context. Both signatures bind exactly the same bytes.
export async function probe(s: Bundle, ctx: Context) {
  if (
    !/^tcv2-isolated-[a-z0-9-]{8,48}$/.test(approvedSandbox) ||
    ownerKey === platformKey
  )
    throw Error("probe disabled");
  if (
    !signed(ownerKey, ctx.owner, ctx.statement) ||
    !signed(platformKey, ctx.platform, ctx.statement)
  )
    throw Error("signature");
  const p: Permit = JSON.parse(ctx.statement),
    run = p.run,
    pinned = p.contract;
  const table = "tcv2_probe_v1",
    key = hash(["once", approvedSandbox]),
    marker = hash([run, "rollback"]);
  const digest = bundleDigest(ctx.bytes);
  if (
    typeof p.run !== "string" ||
    typeof p.invocation !== "string" ||
    typeof p.quote !== "string" ||
    p.app !== approvedSandbox ||
    p.partition !== approvedSandbox ||
    !ctx.invocation ||
    p.invocation !== ctx.invocation ||
    p.table !== table ||
    p.isolated !== true ||
    p.privateOnly !== true ||
    p.usd !== 0 ||
    !Number.isFinite(p.credits) ||
    p.credits < 0 ||
    p.credits > 1 ||
    !/^[a-f0-9]{64}$/.test(p.quote) ||
    digest !== p.bundle ||
    !pinned ||
    inspect(s) !== pinned ||
    typeof s.increment !== "function" ||
    !/^\w{12,48}$/.test(run) ||
    !Number.isSafeInteger(p.issued) ||
    !Number.isSafeInteger(p.expires) ||
    p.expires - p.issued > 60
  )
    throw Error("permit");
  const check = () => {
    const now = Date.now() / 1000;
    if (ctx.stop.aborted || now < p.issued || now >= p.expires)
      throw Error("stopped");
  };
  const { db } = s;
  const get = async (id: string) => {
    check();
    const r = await db.get<{ count: number; version: number; label: string }>(
      table,
      [id],
      { consistent: true },
    );
    if (r.length !== 1 || r[0] === undefined) throw Error("incomplete");
    return r[0];
  };
  if ((await get(key)) !== null) throw Error("consumed");
  check();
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
  check();
  const [changed] = await db.transact([patch(1)]);
  if (changed[0] !== true) throw Error("patch");
  async function reject(op: () => Promise<unknown>, codes: string[]) {
    try {
      check();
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
    contractDigest: pinned,
    bundleDigest: digest,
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
