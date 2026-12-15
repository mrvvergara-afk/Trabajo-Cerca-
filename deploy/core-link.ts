import { technicalClose, evidenceWindow, importOffer } from "./portal-evidence";
import { change } from "./change";
import { db, secrets, json, error } from "@appdeploy/sdk";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { directChatGPTImport } from "./chatgpt-direct-import";
import {
  currentPublicFeedManifest,
  readPublicFeedPage,
  readPublicFeedItem,
} from "./public-feed";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
function canonical(x: any): string {
  if (Array.isArray(x)) return "[" + x.map(canonical).join(",") + "]";
  if (x !== null && typeof x === "object")
    return (
      "{" +
      Object.keys(x)
        .sort()
        .map((k) => JSON.stringify(k) + ":" + canonical(x[k]))
        .join(",") +
      "}"
    );
  return JSON.stringify(x);
}
function privateJSON(data: any) {
  const r = json(data);
  r.headers["Cache-Control"] = "private, no-store";
  return r;
}
export async function coreMetrics({ query }: any) {
  try {
    const period = String(query.window || "24h");
    if (
      !["24h", "48h", "7d", "30d", "all"].includes(period) ||
      query.history === "1"
    )
      return error("perfil", 400);
    const origin = await secrets.readSecret("TC_METRICS_ORIGIN");
    const token = await secrets.readSecret("TC_METRICS_TOKEN");
    if (!/^https:\/\/[a-z0-9.-]+$/.test(origin) || token.length < 32)
      throw Error();
    const response = await fetch(
      origin + "/api/admin/core-v2/metrics?history=0&window=" + period,
      {
        headers: { Authorization: "Bearer " + token },
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!response.ok) throw Error();
    const data = (await response.json()) as any;
    if (
      data.schema !== 2 ||
      data.history !== false ||
      data.window !== period ||
      data.environment !== "operational"
    )
      throw Error();
    return privateJSON(data);
  } catch {
    return error("Core no disponible", 503);
  }
}

export const link = (method: string, route: string) => async (ctx: any) => {
  try {
    const id = ctx.params?.id || "";
    if (route.endsWith("/") && !/^[a-zA-Z0-9_-]{1,128}$/.test(id))
      return error("id", 400);
    const h = Object.fromEntries(
      Object.entries(ctx.event?.headers || {}).map(([k, v]) => [
        k.toLowerCase(),
        String(v),
      ]),
    );
    const at = h["x-core-time"],
      given = h["x-core-signature"];
    if (
      !/^\d{10}$/.test(at) ||
      Math.abs(Date.now() / 1000 - Number(at)) > 60 ||
      !/^[0-9a-f]{64}$/.test(given)
    )
      return error("auth", 403);
    const key = await secrets.readSecret("TC_BRIDGE_KEY");
    if (!key || key.length < 32) return error("disabled", 503);
    const fp = sha(method === "POST" ? canonical(ctx.body) : "");
    const expected = createHmac("sha256", key)
      .update([method, route + id, at, fp].join("\n"))
      .digest();
    if (!timingSafeEqual(expected, Buffer.from(given, "hex")))
      return error("auth", 403);
    if (route === "/listings/") {
      const item = await readPublicFeedItem(id);
      return item ? privateJSON({ item }) : error("missing", 404);
    }
    if (route === "/v2/catalog" || route === "/v2/version") {
      const m = await currentPublicFeedManifest();
      if (!m) throw Error();
      const { manifestId, manifest } = m;
      if (route === "/v2/version") return privateJSON({ manifestId });
      if (manifest.pages.length > 100) throw Error();
      const pages = [];
      for (let n = 0; n < manifest.pages.length; n++) {
        const cursor = "v2:" + manifestId + ":" + n;
        const page = (await readPublicFeedPage(cursor)) as any;
        if (
          !page ||
          page.degraded ||
          page.feedRebuilding ||
          page.totalsProvisional
        )
          throw Error();
        pages.push({
          cursor: n ? cursor : null,
          hasMore: page.hasMore,
          nextCursor: page.nextCursor ?? null,
          totalItems: page.totalItems,
          items: page.items.map((x: any) => ({
            id: x.id,
            kind: x.kind,
            title: x.title,
            company: x.company,
            url: x.url,
            workCommunes: x.workCommunes,
            verified: x.verified,
            active: x.active,
            review: x.review,
            expiresAt: x.expiresAt,
          })),
        });
      }
      return privateJSON({
        manifestId,
        captured: Date.now() / 1000,
        itemCount: manifest.itemCount,
        pageCount: pages.length,
        pages,
      });
    }
    if (!/^[0-9a-f]{64}$/.test(id)) return error("identity", 400);
    const lookup = async () =>
      (await db.get<any>("tc_core_receipts", [id], { consistent: true }))[0];
    const prior = await lookup();
    if (route === "/v2/changes/") {
      const saved = await change(db, prior, id, fp, ctx.body);
      return saved ? privateJSON(saved) : error("conflict", 409);
    }
    if (prior)
      return method === "GET" || prior.fingerprint === fp
        ? privateJSON(prior)
        : error("conflict", 409);
    if (method === "GET") return error("unknown", 404);
    const x = ctx.body.offer;
    if (
      ctx.body.id !== id ||
      !x ||
      !x.application ||
      x.hold ||
      !x.published ||
      !evidenceWindow(x) ||
      !x.unit ||
      (x.deadline &&
        technicalClose(x.url, x.published, x.deadline) &&
        x.employer_deadline !== x.deadline) ||
      !x.evidence ||
      !/^([a-f0-9]{64})$/.test(x.origin_hash) ||
      !(
        /^https:\/\/www\.chiletrabajos\.cl\/trabajo\//.test(x.url) ||
        (/^https:\/\/cl\.computrabajo\.com\/ofertas-de-trabajo\/[^/?#]+-[A-F0-9]{32}$/.test(
          x.url,
        ) &&
          x.url.slice(-32) === x.unit) ||
        (/^https:\/\/portal\.chiletrabajos\.cl\/empresa\/serfonac\/trabajo\/[^/?#]+-\d+$/.test(
          x.url,
        ) &&
          x.unit === "chiletrabajos:" + x.url.split("-").pop()) ||
        (/^https:\/\/cl\.indeed\.com\/viewjob\?jk=[a-f0-9]{16}$/.test(x.url) &&
          x.url.slice(-16) === x.unit)
      )
    )
      return error("review", 422);
    let expires = x.deadline || new Date(x.valid_until * 1000).toISOString();
    if (/^\d{4}-\d{2}-\d{2}$/.test(expires)) {
      const day = new Intl.DateTimeFormat("sv-SE", {
        timeZone: "America/Santiago",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      });
      const next = [3, 4]
        .map((hour) => Date.parse(expires + "T0" + hour + ":00:00Z") + 86400000)
        .find(
          (t) =>
            Number.isFinite(t) &&
            day.format(t - 1) === expires &&
            day.format(t) !== expires,
        );
      if (!next) return error("deadline", 422);
      expires = new Date(next).toISOString();
    }
    if (
      !/T.*(Z|[+-]\d\d:\d\d)$/.test(expires) ||
      !(Date.parse(expires) > Date.now())
    )
      return error("deadline", 422);
    const response = await directChatGPTImport(
      {
        producer: "motor_d_territorial",
        commit: true,
        offers: [importOffer(id, x)],
      },
      { id, fingerprint: fp, receipt: sha(id + fp), expiresAt: expires },
    );
    const saved = await lookup();
    if (saved && saved.fingerprint === fp) return privateJSON(saved);
    return error(
      "requires reconciliation",
      response.statusCode === 400 ? 422 : 409,
    );
  } catch {
    return error("unconfirmed", 503);
  }
};
