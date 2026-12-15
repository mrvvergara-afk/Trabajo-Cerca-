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
  return {
    status: "review_ready" as const,
    reason: "technical_expiry_unconfirmed",
    url,
    title: h ? text(h[1]) : "",
    company: line?.[1] || "",
    work_commune: line?.[2] || "",
    work_location_verified: false,
    source_published_at: posted,
  };
}
