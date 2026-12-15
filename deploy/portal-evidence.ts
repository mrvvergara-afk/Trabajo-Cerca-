// Pure adapter for the existing v99 HTML worker. No SDK or remote requests.
export function technicalClose(
  url: string,
  published: string,
  deadline: string,
) {
  if (!/^https:\/\/cl\.computrabajo\.com\/ofertas-de-trabajo\//.test(url))
    return false;
  const civil = (s: string) =>
    Date.parse(String(s).slice(0, 10) + "T00:00:00Z");
  return civil(deadline) - civil(published) === 60 * 86400000;
}
export function ctReview(url: string, raw: string) {
  const found = url.match(
    /^https:\/\/cl\.computrabajo\.com\/ofertas-de-trabajo\/[^/?#]+-([A-F0-9]{32})$/,
  );
  if (!found) return;
  const text = (v: string) =>
    v
      .replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const h = raw.match(
    /<h1\b[^>]*>([\s\S]*?)<\/h1>\s*<p\b[^>]*>([\s\S]*?)<\/p>/i,
  );
  const line = h && text(h[2]).match(/^(.+) - ([^,]+),/);
  const posted = raw.match(/"datePosted"\s*:\s*"(\d{4}-\d\d-\d\d)/)?.[1] || "";
  const until = raw.match(/"validThrough"\s*:\s*"(\d{4}-\d\d-\d\d)/)?.[1] || "";
  if (!technicalClose(url, posted, until)) return;
  const apply = Array.from(
    raw.matchAll(
      /<a\b([^>]*data-href-offer-apply="([^"]+)"[^>]*)>([\s\S]*?)<\/a>/gi,
    ),
  ).some(([, attrs, href, label]) => {
    if (
      /disabled|hidden|display:\s*none|visibility:\s*hidden/i.test(attrs) ||
      !/^postular(me)?$/i.test(text(label))
    )
      return false;
    try {
      const u = new URL(href.replace(/&amp;/g, "&"));
      return (
        u.origin === "https://candidato.cl.computrabajo.com" &&
        u.searchParams.getAll("oi").join(",") === found[1]
      );
    } catch {
      return false;
    }
  });
  return {
    portal_expiry: until,
    application_state: apply ? "enabled" : "unknown",
    status: "review_ready" as const,
    reason: apply ? "linked_application_recheck" : "application_missing",
    url,
    title: h ? text(h[1]) : "",
    company: line?.[1] || "",
    work_commune: line?.[2] || "",
    work_location_verified: false,
    source_published_at: posted,
  };
}

// Only the signed single-publisher route can carry repeat observations.
// The horizon is an internal recheck, never a public application deadline.
export function evidenceWindow(x: any, now = Date.now() / 1000) {
  if (
    !x ||
    x.hold ||
    x.application !== true ||
    x.application_state !== "enabled" ||
    !Number.isInteger(x.checked) ||
    !Number.isFinite(x.valid_until) ||
    x.checked > now ||
    x.valid_until <= now ||
    x.valid_until > x.checked + 3600 ||
    !/^[a-f0-9]{64}$/.test(x.origin_hash) ||
    !x.title ||
    !x.employer ||
    !x.town ||
    !/^\d{4}-\d{2}-\d{2}$/.test(x.published)
  )
    return false;
  const civil = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Santiago",
  }).format(x.checked * 1000);
  const age = (Date.parse(civil) - Date.parse(x.published)) / 86400000;
  if (
    !Number.isFinite(age) ||
    age < 0 ||
    new Date(x.published).toISOString().slice(0, 10) !== x.published
  )
    return false;
  if (
    x.portal_expiry &&
    (!Number.isFinite(Date.parse(x.portal_expiry)) ||
      (x.portal_expiry.length === 10
        ? x.portal_expiry < civil
        : Date.parse(x.portal_expiry) <= now * 1000))
  )
    return false;
  if (x.confidence === "observed") return age <= 1 || !!x.deadline;
  return (
    x.confidence === "corroborated" &&
    Number.isInteger(x.previous_checked) &&
    x.checked - x.previous_checked >= 300 &&
    x.checked - x.previous_checked <= 86400 &&
    /^[a-f0-9]{64}$/.test(x.previous_hash)
  );
}

export function importOffer(id: string, x: any) {
  return {
    id_fuente: id,
    cargo: x.title,
    empresa: x.employer,
    comunas: [x.town],
    ubicacion_trabajo: x.town,
    url_original: x.url,
    fecha_publicacion: x.published,
    fecha_cierre: x.employer_deadline || null,
    justificacion: "Core V2",
  };
}
