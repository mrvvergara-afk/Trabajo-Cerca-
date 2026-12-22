"""Durable discovery and verification worklist for the isolated ChatGPT pilot.

Only recognized individual public URLs, observation times, source keys and
controlled outcomes are persisted. No mailbox contents, job descriptions,
publication flags, secrets or catalog mutations. All publication decisions
remain in chatgpt_recovery.review (dry run here).
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import re
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit, parse_qs

from automation.chatgpt_recovery import (
    aware, atomic_json, canonical_portal_id, require_individual, review,
    portal_provider, CheckpointConflict,
)
from automation.chatgpt_extraction_contract import canonical_source_url

UTC = dt.timezone.utc
MAX_EVENTS = 20000
CHANNELS = {"coverage", "authorized_alert", "public_reader"}
OUTCOMES = {"discovered_only", "blocked", "missing_date", "missing_channel",
            "unconfirmed", "possible_duplicate", "expired_observed",
            "catalog_pending", "verified_candidate", "duplicate"}
RETRY_HOURS = {"discovered_only": 0, "blocked": 24, "missing_date": 12,
               "missing_channel": 12, "unconfirmed": 12, "possible_duplicate": 48,
               "expired_observed": 168, "catalog_pending": 3, "verified_candidate": 24, "duplicate": 168}
ID_PREFIXES = ("bne:", "laborum:", "computrabajo:", "linkedin:", "indeed:",
               "pandape:", "ct:", "trabajando:")


def individual(raw):
    """Whitelist stable IDs; discard arbitrary queries, fragments and tracking."""
    url = canonical_source_url(raw)
    u = urlsplit(url)
    provider = portal_provider(url)
    host = u.hostname or ""
    if provider == "indeed":
        values = parse_qs(u.query).get("jk", [])
        if len(values) != 1 or not re.fullmatch(r"[a-fA-F0-9]{16}", values[0]):
            raise ValueError("invalid_indeed_id")
        query = "jk=" + values[0].lower()
    else:
        query = ""
    url = urlunsplit(("https", host, u.path, query, ""))
    require_individual(url)
    identity = canonical_portal_id(url)
    if not identity.startswith(ID_PREFIXES):
        raise ValueError("unrecognized_individual_route")
    # Do not accept third-party hostname aliases or arbitrary URL tokens.
    allowed = {"bne.gob.cl", "bne.cl", "laborum.cl", "cl.indeed.com", "indeed.com",
               "cl.computrabajo.com", "computrabajo.com", "linkedin.com",
               "cl.linkedin.com", "chiletrabajos.cl", "trabajando.cl"}
    if host not in allowed and not re.fullmatch(r"[a-z0-9-]+\.pandape\.computrabajo\.com", host):
        raise ValueError("unrecognized_hostname")
    return identity, url


def stamp(value, now):
    observed = aware(value)
    if observed > now:
        raise ValueError("future_observation")
    return observed.astimezone(UTC).isoformat()


def event(raw, now):
    if not isinstance(raw, dict) or set(raw) != {"url", "observed_at", "channel", "source", "outcome"}:
        raise ValueError("invalid_queue_event_fields")
    identity, url = individual(raw["url"])
    channel, source, outcome = raw["channel"], raw["source"], raw["outcome"]
    if channel not in CHANNELS or outcome not in OUTCOMES:
        raise ValueError("invalid_channel_or_outcome")
    if not isinstance(source, str) or not re.fullmatch(r"[A-Za-z0-9_.-]{1,100}", source):
        raise ValueError("invalid_source_key")
    if channel != "public_reader" and outcome != "discovered_only":
        raise ValueError("discovery_is_not_verification")
    return {"id": identity, "url": url, "observed_at": stamp(raw["observed_at"], now),
            "channel": channel, "source": source, "outcome": outcome}


def empty():
    return {"schema_version": 1, "events": []}


def checked(existing, now):
    if not isinstance(existing, dict) or set(existing) != {"schema_version", "events"} or existing["schema_version"] != 1:
        raise ValueError("invalid_queue_schema")
    rows = existing["events"]
    if not isinstance(rows, list) or len(rows) > MAX_EVENTS:
        raise ValueError("invalid_queue_size")
    for row in rows:
        if not isinstance(row, dict) or "id" not in row:
            raise ValueError("invalid_persisted_event")
        actual = event({k: v for k, v in row.items() if k != "id"}, now)
        if actual != row:
            raise ValueError("corrupt_persisted_event")
    return rows


def merge(existing, observations, now):
    """Idempotent: do not renew an observation from a repeatedly read alert."""
    rows = list(checked(existing, now))
    seen = {json.dumps(r, sort_keys=True) for r in rows}
    alert_ids = {r["id"] for r in rows if r["channel"] == "authorized_alert"}
    for raw in observations:
        row = event(raw, now)
        if row["channel"] == "authorized_alert" and row["id"] in alert_ids:
            continue
        key = json.dumps(row, sort_keys=True)
        if key not in seen:
            rows.append(row)
            seen.add(key)
            if row["channel"] == "authorized_alert":
                alert_ids.add(row["id"])
    if len(rows) > MAX_EVENTS:
        raise ValueError("queue_capacity_review_required")
    return {"schema_version": 1, "events": rows}


def from_coverage(coverage, now):
    """Use ONLY actual individually identifiable results, never generic indexes."""
    if coverage.get("schema_version") != 1:
        raise ValueError("invalid_coverage_schema")
    observations = []
    for kind in ("sources", "discovery"):
        for r in coverage[kind]:
            if r["status"] == "not_attempted":
                continue
            urls = [r["evidence_url"], *r.get("candidate_urls", []),
                    *(a["url"] for a in r.get("alternatives", []))]
            for url in urls:
                try:
                    individual(url)
                except (ValueError, TypeError):
                    continue
                observations.append({"url": url, "observed_at": r["checked_at"],
                    "source": r["source_id"], "channel": "coverage", "outcome": "discovered_only"})
    return observations


def from_alerts(alerts, now):
    """Authorized queue is URL-only; first intake time is not publication time."""
    if set(alerts) != {"version", "urls"} or alerts["version"] != 1 or not isinstance(alerts["urls"], list) or len(alerts["urls"]) > 35:
        raise ValueError("invalid_alert_queue")
    observations = []
    for url in alerts["urls"]:
        try:
            individual(url)
        except (ValueError, TypeError):
            continue
        observations.append({"url": url, "observed_at": now.isoformat(),
            "source": "authorized-alert-queue", "channel": "authorized_alert",
            "outcome": "discovered_only"})
    return observations


def worklist(queue, now, budget=8):
    """Dedup same portal ID, retry oldest due; new discoveries don't reset retries."""
    if not isinstance(budget, int) or not 1 <= budget <= 20:
        raise ValueError("invalid_budget")
    grouped = {}
    for r in checked(queue, now):
        grouped.setdefault(r["id"], []).append(r)
    tasks, counts = [], {}
    for identity, rows in grouped.items():
        rows.sort(key=lambda r: aware(r["observed_at"]))
        first = rows[0]
        attempts = [r for r in rows if r["channel"] == "public_reader" and r["outcome"] != "discovered_only"]
        last = attempts[-1] if attempts else first
        # A discovery from another scan is never a new verification attempt.
        due = aware(last["observed_at"]) + dt.timedelta(hours=RETRY_HOURS[last["outcome"]])
        counts[last["outcome"]] = counts.get(last["outcome"], 0) + 1
        if due <= now:
            tasks.append({"id": identity, "url": rows[-1]["url"],
                          "first_seen": first["observed_at"], "last_outcome": last["outcome"],
                          "next_due": due.isoformat(), "attempts": len(attempts)})
    tasks.sort(key=lambda r: (r["next_due"], r["first_seen"], r["id"]))
    return {"unique_candidates": len(grouped), "by_outcome": counts, "due": len(tasks),
            "tasks": tasks[:budget], "publication_confirmed": 0}


def persist(existing_reader, compare_and_write, observations, now, attempts=3):
    """Connector adapter: expected blob SHA on every write; no force or blind replace."""
    for _ in range(attempts):
        existing, sha = existing_reader()
        merged = merge(existing, observations, now)
        if merged == existing:
            return existing, sha
        try:
            written_sha = compare_and_write(sha, merged)
        except CheckpointConflict:
            continue
        # Event subset allows another producer's subsequent additions.
        for _ in range(3):
            confirmed, confirmed_sha = existing_reader()
            confirmed_rows = checked(confirmed, now)
            if all(r in confirmed_rows for r in merged["events"]):
                return confirmed, confirmed_sha
        raise RuntimeError("queue_write_unconfirmed:" + str(written_sha))
    raise CheckpointConflict("queue_cas_retry_exhausted")


def reconcile(candidates, catalog, index, history, now):
    """Existing strict gate; a failed mirror is a retry, never an approval."""
    return review(candidates, catalog, index, history, now, stage=False)


def reconcile_queue(queue, candidates, catalog, index, history, now):
    """Persist only decisions from the existing dry gate, never a synthetic pass.

    A stale/incomplete mirror raises before any queue mutation. Callers retain
    the discovery file and can separately record the real catalog blocker.
    """
    checked(queue, now)
    result = reconcile(candidates, catalog, index, history, now)
    observations = []
    for candidate, decision in zip(candidates, result["decisions"], strict=True):
        status = decision["status"]
        reason = decision.get("reason", "")
        outcome = {"validated_not_published": "verified_candidate", "duplicate": "duplicate",
                   "territorial_review": "possible_duplicate",
                   "possible_duplicate_review": "possible_duplicate"}.get(status, "unconfirmed")
        if reason == "undated_pending_compatible_route":
            outcome = "missing_date"
        elif reason == "application_channel_required":
            outcome = "missing_channel"
        try:
            url = candidate["offer"]["url_original"]
            individual(url)
            observed_at = stamp(candidate["verified_at"], now)
        except (ValueError, KeyError, TypeError):
            continue
        observations.append({"url": url, "observed_at": observed_at,
            "source": "strict-dry-review", "channel": "public_reader", "outcome": outcome})
    return merge(queue, observations, now), result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("ingest", "plan", "merge", "reconcile"))
    parser.add_argument("--queue", type=Path, required=True)
    parser.add_argument("--coverage", type=Path, action="append", default=[])
    parser.add_argument("--alerts", type=Path)
    parser.add_argument("--events", type=Path)
    parser.add_argument("--candidates", type=Path)
    parser.add_argument("--catalog", type=Path)
    parser.add_argument("--history", type=Path)
    parser.add_argument("--report", type=Path)
    parser.add_argument("--budget", type=int, default=8)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    now = dt.datetime.now(UTC)
    read = lambda p: json.loads(p.read_text(encoding="utf-8"))
    queue = read(args.queue)
    if args.mode == "plan":
        result = worklist(queue, now, args.budget)
    elif args.mode == "reconcile":
        if not all((args.candidates, args.catalog, args.history, args.report)):
            parser.error("reconcile requires candidates, catalog, history and report")
        result, report = reconcile_queue(queue, read(args.candidates), read(args.catalog),
            read(args.history / "index.json"), args.history, now)
        atomic_json(args.report, report)
    else:
        observations = []
        for path in args.coverage:
            observations.extend(from_coverage(read(path), now))
        if args.alerts:
            observations.extend(from_alerts(read(args.alerts), now))
        if args.events:
            observations.extend(read(args.events))
        # No verified status via CLI; only an actual dry review may justify that.
        if any(o.get("outcome") == "verified_candidate" for o in observations):
            raise ValueError("verified_candidate_requires_dry_review")
        result = merge(queue, observations, now)
    atomic_json(args.output, result)


if __name__ == "__main__":
    main()
