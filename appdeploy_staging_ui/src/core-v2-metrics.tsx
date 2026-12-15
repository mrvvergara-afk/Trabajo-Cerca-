import { useEffect, useState } from "react";
type Measure = {
  value: number | null;
  formula: string;
  denominator: number | null;
  source: string;
  updated: number | null;
};
type Report = {
  schema: 2;
  method: string;
  generated: number;
  window: string;
  history: boolean;
  status: string;
  critical: number;
  metrics: Record<string, Measure>;
  groups: Record<string, Record<string, number>>;
  details: { id: string; state: string; engine: string; age: number | null }[];
  facts: unknown[];
  scans: unknown[];
  reasons: Record<string, number>;
};
const labels: Record<string, string> = {
  stage_processed: "Procesamientos B/C",
  run_errors: "Ejecuciones fallidas",
  batch_receipts: "Recibos de lote",
  receipt_items: "Elementos con recibo",
  GEMINI_last_auth_blocked: "Gemini · acceso no autorizado (401)",
  CHATGPT_last_no_new_batch: "ChatGPT · sin lotes nuevos",
  D_last_report_error: "Motor D · error en último informe",
  active_subscribers: "Suscriptores activos",
  notification_failures: "Envíos fallidos",
  matched_user_occurrences: "Coincidencias de usuarios por envío",
  reviewed: "Avisos revisados",
  sufficient: "Evidencia suficiente",
  today: "Candidatos con fecha de origen de hoy · Chile",
  yesterday: "Candidatos con fecha de origen de ayer · Chile",
  failed: "Fuentes con errores de lectura",
  unproven: "Fuentes con lectura sin evidencia territorial",
  enabled_apply: "Postulación habilitada al comprobar",
  current_evidence: "Vigencia acreditada",
  recheck_due: "Reverificación pendiente",
  technical_hold: "Retención técnica heredada",
  ready_sources: "Fuentes con ofertas listas",
  unique: "Candidatos únicos",
  eligible: "Elegibles",
  received: "Recibidas",
  visible: "Visibilidad confirmada",
  sent: "Enviadas",
  ready: "Listas para publicar",
  cpu_pct: "CPU · % de un núcleo",
  memory_bytes: "Memoria del grupo · bytes",
  memory_peak_bytes: "Pico del grupo · bytes",
  storage_pct: "Disco ocupado · %",
  network_bytes: "Tráfico acumulado · bytes",
  service_restarts: "Reinicios desde inicialización",
  service_up: "Bucles disponibles · 1 sí, 0 no",
  resource_alarm: "Alerta de recursos · 1 activa",
  backup_age_hours: "Edad del respaldo · horas",
  monthly_estimate_usd: "Presupuesto mensual estimado · USD",
  pending: "Pendientes",
  documents_read: "Candidatos con lectura documental",
  ocr_pending: "OCR sin lectura",
  evidence_pending: "En espera de evidencia",
  processed: "Procesadas",
  expired: "Vencidas",
  rejected: "Rechazadas",
  duplicates: "Observaciones repetidas",
  expired_before: "Vencidas antes de publicar",
  territory_error: "Errores territoriales",
  discrepancy: "Discrepancias",
  registered: "Registradas",
  seeds_pending: "Fuentes iniciales sin consultar",
  reader_yield: "Lecturas útiles por fuente consultada",
  portal_valid: "Vigencia acreditada al corte",
  technical_expiry: "Plazo técnico detectado",
  review_shortlist: "Preselección por contrastar",
  catalog_review: "Similitudes en el espejo",
  absent_live: "Ausentes del catálogo actual",
  import_ready: "Listas tras conciliación oficial",
  recent24: "Origen con hora · últimas 24 h",
  recent48: "Origen con hora · últimas 48 h",
  attempted: "Intentadas",
  useful: "Lecturas útiles",
  blocked: "Bloqueadas",
  coverage: "Cobertura efectiva",
  conversion: "Conversión",
  extraction: "Extracción suficiente",
  autonomy: "Autonomía",
  productivity: "Procesadas por hora",
  latency: "Latencia media (s)",
  oldest: "Mayor espera (s)",
  availability: "Disponibilidad",
  campaigns: "Campañas",
  requests: "Solicitudes",
  users: "Usuarios",
  clicks: "Clics",
  impressions: "Impresiones",
  navigation: "Navegación",
  notifications: "Notificaciones",
  cost_usd: "Costo (USD)",
  cost_per_visible: "USD por visible",
  cost_per_process: "USD por proceso",
  uptime_seconds: "Actividad (s)",
  observed_seconds: "Observación (s)",
};
function fmt(v: number | null | undefined, key = "") {
  if (v == null || !Number.isFinite(v)) return "Sin datos";
  return new Intl.NumberFormat("es-CL", {
    maximumFractionDigits: 2,
    style: [
      "conversion",
      "coverage",
      "reader_yield",
      "autonomy",
      "extraction",
      "availability",
    ].includes(key)
      ? "percent"
      : "decimal",
  }).format(v);
}
export function CoreMetrics({
  load,
  view,
  archive = false,
  nativeOnly = false,
}: {
  load: (path: string) => Promise<unknown>;
  view: string;
  archive?: boolean;
  nativeOnly?: boolean;
}) {
  const [windowKey, select] = useState(archive ? "all" : "24h"),
    [history, setHistory] = useState(archive);
  const [revision, refresh] = useState(0),
    [group, setGroup] = useState("engine");
  const [report, set] = useState<Report | null>(null),
    [failed, error] = useState(false);
  useEffect(() => {
    let active = true;
    set(null);
    error(false);
    load(
      "/api/admin/core-v2/metrics?window=" +
        windowKey +
        "&history=" +
        Number(history),
    )
      .then((data) => {
        const r = data as Report;
        if (
          r?.schema !== 2 ||
          r.history !== history ||
          r.window !== windowKey ||
          !r.metrics?.visible ||
          !Array.isArray(r.details) ||
          !r.groups ||
          !Number.isFinite(r.generated)
        )
          throw Error("contract");
        if (active) set(r);
      })
      .catch(() => {
        if (active) error(true);
      });
    return () => {
      active = false;
    };
  }, [windowKey, history, revision, load]);
  const rows = Object.entries(report?.groups || {})
    .filter(([k]) => k.startsWith(group + "/"))
    .sort();
  const max = Math.max(1, ...rows.map(([, r]) => r.unique || 0));
  return (
    <section data-core={view} className="tcExecCenter">
      <h3>Core V2 · {view}</h3>
      <label>
        Periodo{" "}
        <select value={windowKey} onChange={(e) => select(e.target.value)}>
          {["24h", "48h", "7d", "30d", "all"].map((k) => (
            <option key={k} value={k}>
              {k === "all" ? "Histórico" : k}
            </option>
          ))}
        </select>
      </label>
      {!nativeOnly && (
        <label>
          <input
            type="checkbox"
            checked={history}
            onChange={(e) => setHistory(e.target.checked)}
          />{" "}
          Copias históricas en sombra
        </label>
      )}
      <button type="button" onClick={() => refresh((n) => n + 1)}>
        Actualizar
      </button>
      {failed ? (
        <p role="alert">
          Indicadores desconectados. Verificar servicio y permisos.
        </p>
      ) : !report ||
        report.history !== history ||
        report.window !== windowKey ? (
        <p>Consultando…</p>
      ) : (
        <>
          <p role="status">
            {report.status === "CRITICAL"
              ? "Incidencias críticas · " + report.critical
              : "Operación sin certificar"}{" "}
            · {report.method} ·{" "}
            {new Date(report.generated * 1000).toLocaleString("es-CL")}
          </p>
          {history && (
            <p>
              Reprocesamiento local. Las fechas de admisión corresponden a la
              copia. El espejo solo acredita coincidencias.
            </p>
          )}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))",
              gap: 12,
            }}
          >
            {Object.entries(report.metrics).map(([key, m]) => (
              <details key={key}>
                <summary>
                  {labels[key] || key}{" "}
                  <strong data-metric={key}>{fmt(m.value, key)}</strong>
                </summary>
                {m.formula} · base {fmt(m.denominator)} · {m.source} ·{" "}
                {m.updated
                  ? new Date(m.updated * 1000).toLocaleString("es-CL")
                  : "Sin fecha"}
              </details>
            ))}
          </div>
          <h4>Desglose y evolución</h4>
          <select
            aria-label="Agrupar"
            value={group}
            onChange={(e) => setGroup(e.target.value)}
          >
            {Object.entries({
              engine: "Motor",
              town: "Comuna",
              source: "Fuente",
              day: "Día",
              paired: "D · misma cohorte",
              comparison: "Totales históricos por motor",
            }).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          {rows.map(([k, r]) => (
            <details key={k}>
              <summary>
                {k.slice(group.length + 1)}{" "}
                {r.unique != null && (
                  <meter min={0} max={max} value={r.unique} />
                )}{" "}
                {fmt(r.unique)} · cobertura {fmt(r.coverage, "coverage")} ·
                efectividad {fmt(r.reader_yield, "reader_yield")} · sin
                consultar {fmt(r.unvisited)}
              </summary>
              {Object.entries(r).map(([key, n]) => (
                <p key={key}>
                  {labels[key] || key} · {fmt(n, key)}
                </p>
              ))}
            </details>
          ))}
          <details>
            <summary>Evidencias y motivos</summary>
            <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
              {JSON.stringify(
                {
                  reasons: report.reasons,
                  scans: report.scans,
                  facts: report.facts,
                },
                null,
                2,
              )}
            </pre>
          </details>
          <details>
            <summary>Historial por candidato</summary>
            {report.details.map((d) => (
              <details key={d.id}>
                <summary>
                  {d.engine} · {d.id.slice(0, 12)} · {d.state} · {fmt(d.age)} s
                </summary>
                <pre
                  style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
                >
                  {JSON.stringify(d, null, 2)}
                </pre>
              </details>
            ))}
          </details>
        </>
      )}
    </section>
  );
}
