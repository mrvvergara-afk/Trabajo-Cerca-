// Called only after signature verification and consistent receipt lookup.
export async function change(
  db: any,
  prior: any,
  id: string,
  fp: string,
  body: any,
  now = Date.now(),
) {
  const { action, revision, proof, deadline } = body || {};
  if (
    !prior ||
    prior.id !== id ||
    !prior.public_id ||
    !Number.isSafeInteger(revision) ||
    revision < 1 ||
    !["update", "expire", "withdraw"].includes(action) ||
    typeof proof !== "string" ||
    !/^[a-f0-9]{64}$/.test(proof)
  )
    return null;
  const key = id + "_" + revision;
  const lookup = async () =>
    (await db.get("tc_core_changes", [key], { consistent: true }))[0];
  const replay = await lookup();
  if (replay) return replay.fingerprint === fp ? replay : null;
  const [old] = await db.get("radar_jobs", [prior.public_id], {
    consistent: true,
  });
  if (
    !old ||
    old.kind !== "job_offer" ||
    old.sourceProducer !== "core_v2" ||
    old.coreIdentity !== id ||
    old.active !== true ||
    old.coreRevision !== revision - 1 ||
    old.review !== false
  )
    return null;
  if (action === "expire" && !(Date.parse(old.expiresAt) <= now)) return null;
  if (
    action === "update" &&
    (!(Date.parse(old.expiresAt) > now) ||
      typeof deadline !== "string" ||
      !/^\d{4}-\d\d-\d\dT.*(Z|[+-]\d\d:\d\d)$/.test(deadline) ||
      !(Date.parse(deadline) > now))
  )
    return null;
  const record =
    action === "update"
      ? {
          coreRevision: revision,
          expiresAt: deadline,
          sourceValidThrough: deadline.slice(0, 10),
        }
      : { coreRevision: revision, active: false };
  const receipt = {
    id: key,
    public_id: prior.public_id,
    action,
    revision,
    proof,
    fingerprint: fp,
    at: new Date(now).toISOString(),
  };
  await db.transact([
    db.tx.update(
      "radar_jobs",
      [
        {
          id: prior.public_id,
          record,
          if: {
            sourceProducer: "core_v2",
            coreIdentity: id,
            coreRevision: revision - 1,
            active: true,
            review: false,
            kind: "job_offer",
            expiresAt: old.expiresAt,
          },
        },
      ],
      { patch: true },
    ),
    db.tx.add("tc_core_changes", [receipt]),
    db.tx.add("public_feed_changes", [
      { source: "radar_jobs", sourceId: prior.public_id, queuedAt: receipt.at },
    ]),
  ]);
  const saved = await lookup();
  return saved?.fingerprint === fp ? saved : null;
}
