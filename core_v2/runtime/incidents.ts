export function policy(engine: string, state: string, http?: unknown) {
  if (engine === "GEMINI" && http === 401) return "pause_auth";
  if (engine === "CHATGPT" && state === "no_unprocessed_chatgpt_batches")
    return "idle";
  if (/stale|unverified|awaiting_first/.test(state)) return "producer_check";
  if (
    /partial|mismatch|invalid|unapproved|changed|missing|too_many|unexpected/.test(
      state,
    )
  )
    return "review";
  if (/error|failed|unavailable/.test(state)) return "retry_read";
  return "observed";
}
export function recovery(
  engine: string,
  state: string,
  attempt: number,
  http?: unknown,
) {
  const reason = policy(engine, state, http);
  if (!Number.isInteger(attempt) || attempt < 1) throw Error("attempt");
  if (reason === "retry_read" && attempt >= 5)
    return { reason: "quarantine", delay: null };
  return {
    reason,
    delay: reason === "retry_read" ? 30 * 2 ** (attempt - 1) : null,
  };
}
