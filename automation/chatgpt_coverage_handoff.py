"""Read-only staging coverage handoff. No catalog, GitHub, or publication writes."""
import argparse
from datetime import date, datetime, timezone
import json
from pathlib import Path
from zoneinfo import ZoneInfo

from automation.audit_chatgpt_coverage import STATES, audit

CHILE = ZoneInfo("America/Santiago")


def report_handoff(inventory, staging, day, *, staging_ref):
    """Validate recovered source attempts independently of a publisher or feed."""
    expected_day = date.fromisoformat(day)
    if not isinstance(staging, dict) or staging.get("schema_version") != 1 or staging.get("date") != day:
        raise ValueError("staging_coverage_schema_or_day")
    # Prevent any candidate, batch, or claimed publication payload being treated
    # as coverage. Extra producer-only sections belong in their original artifact.
    if not set(staging) <= {"schema_version", "date", "sources", "discovery"}:
        raise ValueError("staging_not_coverage_only")
    index = {key: {row["key"]: row for row in inventory.get(name, [])}
             for key, name in (("sources", "sources"), ("discovery", "discovery_targets"))}
    validated = {"date": day, "sources": [], "discovery": [], "publication_confirmed": 0}
    excluded = []
    for kind, entries in index.items():
        raw = staging.get(kind, [])
        if not isinstance(raw, list):
            raise ValueError(f"staging_{kind}_not_list")
        for row in raw:
            key = row.get("source_id") if isinstance(row, dict) else None
            entry = entries.get(key) if isinstance(key, str) else None
            stamp = None
            try:
                stamp = datetime.fromisoformat(row["checked_at"])
            except (KeyError, TypeError, ValueError):
                pass
            reason = None
            if entry is None:
                reason = "unregistered_inventory_key"
            elif not stamp or stamp.utcoffset() is None or stamp.astimezone(CHILE).date() != expected_day:
                reason = "invalid_chile_attempt_timestamp"
            elif (not isinstance(row.get("scan_wave"), int) or isinstance(row.get("scan_wave"), bool)
                  or row["scan_wave"] not in range(6)):
                reason = "invalid_scan_wave"
            elif entry.get("scan_wave") is not None and row["scan_wave"] != entry["scan_wave"]:
                reason = "inventory_wave_mismatch"
            elif kind == "sources" and row.get("url") != entry.get("url"):
                reason = "inventory_url_mismatch"
            elif not isinstance(row.get("status"), str) or row["status"] not in STATES:
                reason = "unsupported_attempt_status"
            if reason:
                excluded.append({"kind": kind, "source_id": key, "reason": reason})
                continue
            admitted = {k: row[k] for k in ("source_id", "scan_wave", "status", "url", "evidence", "reason")
                        if isinstance(row.get(k), (str, int))}
            admitted["checked_at"] = stamp.astimezone(timezone.utc).isoformat(timespec="microseconds")
            validated[kind].append(admitted)
    metric = audit(inventory, validated)
    # Unknown/malformed staging rows may be useful for follow-up, but cannot
    # certify a complete recovered run, even if all expected keys are present.
    for k in ("daily_attempt_coverage_complete", "daily_effective_coverage_complete"):
        metric[k] = not excluded and metric[k]
    # Produce a candidate envelope readable by both existing auditors. Do not
    # write it or use generation time as evidence a source was attempted.
    source_results = [{**row, "attempted_at": row["checked_at"]}
                      for row in validated["sources"]]
    attempts = [row["attempted_at"] for row in source_results
                if row["status"] != "not_attempted"]
    dual_format = {**validated, "schema_version": 1, "source_results": source_results,
                   "run_at": max(attempts, default=None),
                   "inventory_endpoints": metric["inventory_endpoints"],
                   "coverage_complete": metric["daily_effective_coverage_complete"]}
    return {"schema": "trabajo-cerca.chatgpt-coverage-handoff.v1", "date": day,
            "read_only": True, "staging_ref": staging_ref, "audit": metric,
            "excluded_staging_rows": excluded, "validated_coverage": dual_format}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--inventory", type=Path, default=Path("automation/chatgpt_source_inventory_v1.json"))
    parser.add_argument("--staging", type=Path, required=True)
    parser.add_argument("--chile-date", required=True)
    parser.add_argument("--staging-ref", required=True, help="Immutable source commit or blob reference")
    args = parser.parse_args()
    loaded = [json.loads(path.read_text(encoding="utf-8")) for path in (args.inventory, args.staging)]
    print(json.dumps(report_handoff(*loaded, args.chile_date, staging_ref=args.staging_ref),
                     ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
