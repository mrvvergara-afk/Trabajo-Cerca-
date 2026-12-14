import { createRoot } from "react-dom/client";
import { CoreMetrics } from "../appdeploy_staging_ui/src/core-v2-metrics";
async function load(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw Error("Servicio no disponible");
  return r.json();
}
createRoot(document.getElementById("root")!).render(
  <>
    <CoreMetrics view="Administración" load={load} archive />
    <CoreMetrics view="Ejecutivo" load={load} archive />
  </>,
);
