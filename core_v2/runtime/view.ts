import { collect, feeds, type Feed, type Measurement } from "./v99";
import type { db as SDK } from "@appdeploy/sdk";
export type Reader = Pick<typeof SDK, "get" | "list">;
const windows = {
  "24h": 86400,
  "48h": 172800,
  "7d": 604800,
  "30d": 2592000,
  all: Infinity,
};
const unavailable = [
  "unique",
  "eligible",
  "pending",
  "processed",
  "sent",
  "received",
  "visible",
  "conversion",
  "coverage",
  "extraction",
  "latency",
  "availability",
  "users",
  "navigation",
  "cost_usd",
  "autonomy",
  "expired_before",
  "discrepancy",
  "oldest",
  "productivity",
  "campaigns",
  "requests",
  "notifications",
  "clicks",
  "impressions",
  "active_subscribers",
];
const gauges = new Set(["campaigns", "requests", "active_subscribers"]);
type Measure = {
  value: number | null;
  formula: string;
  denominator: number | null;
  source: string;
  updated: number | null;
};
export async function collectFrame(db: Reader, at: number) {
  const samples: Measurement[] = [],
    failed: Feed[] = [];
  for (const name of feeds) {
    try {
      samples.push(...(await collect(db, name, at)));
    } catch (e) {
      if ((e as { code?: string })?.code === "AppDatabaseQuotaExceeded")
        throw e;
      failed.push(name);
    }
  }
  return { samples, failed, at };
}
// V99 operational counts are kept apart from V2 vacancy cohorts.
export function nativeReport(
  frame: Awaited<ReturnType<typeof collectFrame>>,
  period: string,
) {
  if (!Object.hasOwn(windows, period)) throw Error("window");
  const { samples, failed, at } = frame;
  const since = at - windows[period as keyof typeof windows];
  const metrics: Record<string, Measure> = {},
    groups: Record<string, Record<string, number>> = {};
  for (const field of unavailable)
    metrics[field] = {
      value: null,
      formula: "Requiere evidencia específica V2",
      source: "sin observación",
      denominator: null,
      updated: null,
    };
  const observed = new Map<string, Measurement>();
  for (const x of samples) {
    if (x.at < since || x.at > at || failed.includes(x.source)) continue;
    if (
      observed.has(x.key) &&
      JSON.stringify(x) !== JSON.stringify(observed.get(x.key))
    )
      throw Error("inconsistent evidence");
    observed.set(x.key, x);
  }
  let critical = failed.length;
  const civilDay = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Santiago",
  });
  const totals = new Map<string, Measurement[]>();
  for (const m of [...observed.values()].sort((a, b) => a.at - b.at)) {
    const gauge = gauges.has(m.metric) || m.metric.startsWith("last_");
    const name = m.metric.startsWith("last_")
      ? m.engine + "_" + m.metric
      : m.metric;
    const entries = totals.get(name) ?? [];
    if (gauge) entries.length = 0;
    entries.push(m);
    totals.set(name, entries);
    for (const key of [
      "engine/" + m.engine,
      "source/" + m.source,
      "day/" + civilDay.format(m.at * 1000),
    ]) {
      const group = (groups[key] ??= {});
      group[m.metric] = gauge ? m.value : (group[m.metric] ?? 0) + m.value;
    }
  }
  for (const [key, rows] of totals) {
    const last = rows.at(-1)!;
    const gauge = gauges.has(last.metric) || last.metric.startsWith("last_");
    const value = rows.reduce((acc, r) => acc + r.value, 0);
    if (
      [
        "run_errors",
        "last_read_errors",
        "last_report_error",
        "notification_failures",
      ].includes(last.metric) &&
      value > 0
    )
      critical++;
    const ad = rows.some(
      (r) =>
        r.source === "growth_commercial_events" ||
        r.source === "growth_house_events",
    );
    const incomplete =
      ad &&
      failed.some(
        (t) => t === "growth_commercial_events" || t === "growth_house_events",
      );
    metrics[key] = {
      value: incomplete ? null : value,
      formula: incomplete
        ? "Lectura parcial"
        : gauge
          ? "Última medición"
          : "Suma por evento único",
      denominator: null,
      source: [...new Set(rows.map((r) => r.source))].join(", "),
      updated: last.at,
    };
  }
  return {
    schema: 2,
    window: period,
    history: false,
    generated: at,
    method: "V99 · registros nativos · sin cohorte V2",
    status: critical ? "CRITICAL" : "UNVERIFIED",
    critical,
    metrics,
    groups,
    facts: [...observed.values()],
    scans: [],
    details: [],
    reasons: Object.fromEntries(failed.map((x) => [x, "incomplete"])),
  };
}

// Share one read across admin and executive within a warm instance.
const cache = new WeakMap<
  Reader,
  { at: number; pending: ReturnType<typeof collectFrame> }
>();
export async function nativeFrame(db: Reader, at: number) {
  const entry = cache.get(db);
  if (entry && at >= entry.at && at - entry.at < 120) return entry.pending;
  const pending = collectFrame(db, at);
  cache.set(db, { at, pending });
  try {
    return await pending;
  } catch (e) {
    if (cache.get(db)?.pending === pending) cache.delete(db);
    throw e;
  }
}
