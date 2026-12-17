"""Audit immutable historical ChatGPT batches at approval date; new ones at current date."""
from __future__ import annotations

import argparse
import json
import re
import subprocess
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from automation.chatgpt_extraction_contract import validate_batch, source_identity
from automation.stage_chatgpt_handoff import prepare

ROOT = Path("automation/chatgpt_ready")
LEGACY = {"chatgpt-20261116-f915fab77a162d120d"}


def audit(root, baseline_index, read_baseline, today):
    index = json.loads((root / "index.json").read_text(encoding="utf-8"))
    entries = index.get("batches", [])
    previous = baseline_index.get("batches", [])
    if (index.get("schema_version") != 1 or index.get("producer") != "chatgpt_territorial"
            or not entries or entries[:len(previous)] != previous):
        raise ValueError("historical_index_changed")
    old_ids = {row["batch_id"] for row in previous}
    ids, hashes, origins, batch_ids = set(), set(), set(), set()
    for entry in entries:
        batch_id = entry["batch_id"]
        match = re.fullmatch(r"chatgpt-(20\d{6})-[a-f0-9]{18}", batch_id)
        if not match or batch_id in batch_ids:
            raise ValueError("invalid_or_duplicate_batch_id")
        batch_ids.add(batch_id)
        day = match.group(1)
        path = day + "/" + batch_id + ".json"
        if entry.get("file") != path:
            raise ValueError("invalid_batch_path")
        approval_day = datetime.strptime(day, "%Y%m%d").date()
        if approval_day > today:
            raise ValueError("future_batch")
        raw = (root / path).read_bytes()
        historical = batch_id in old_ids
        if historical:
            if raw != read_baseline(path):
                raise ValueError("historical_batch_changed")
            validation_day = approval_day
        else:
            if (today - approval_day).days > 1:
                raise ValueError("new_batch_backdated")
            validation_day = today
        batch = json.loads(raw)
        if (batch.get("producer") != "chatgpt_territorial"
                or batch.get("approval") != "approved_for_publication"
                or batch.get("batch_id") != batch_id):
            raise ValueError("unapproved_batch")
        offers = validate_batch(batch["offers"], hashes, today=validation_day,
                                prior_source_identities=origins if not historical else None)
        if len(offers) != entry.get("count") or ids.intersection(x["id_fuente"] for x in offers):
            raise ValueError("batch_count_or_duplicate_id")
        ids.update(x["id_fuente"] for x in offers)
        hashes.update(x["hash_url_sha256"] for x in offers)
        origins.update(source_identity(x["url_original"]) for x in offers)
        empty = {"schema_version": 1, "producer": "chatgpt_territorial",
                 "batches": [], "seen_offer_ids": [], "seen_url_hashes": []}
        regenerated = prepare(batch, empty, day=day, today=validation_day)
        if regenerated[1]["batch_id"] != batch_id and not (historical and batch_id in LEGACY):
            raise ValueError("batch_hash_mismatch")
        print("CHATGPT_BATCH_VERIFIED", batch_id, "historical" if historical else "new",
              "validation_date", validation_day.isoformat(), "offers", len(offers))
    if ids != set(index.get("seen_offer_ids", [])) or hashes != set(index.get("seen_url_hashes", [])):
        raise ValueError("index_identity_mismatch")
    # The old index may contain incomplete source-identity migration. Every newly
    # introduced identity must still be explicitly recorded in the new index.
    prior_origins = set(baseline_index.get("seen_source_identities", []))
    recorded = set(index.get("seen_source_identities", []))
    if not prior_origins.issubset(recorded) or not recorded.issubset(origins):
        raise ValueError("index_source_identity_mismatch")
    for entry in entries[len(previous):]:
        for row in json.loads((root / entry["file"]).read_bytes())["offers"]:
            if source_identity(row["url_original"]) not in recorded:
                raise ValueError("new_source_identity_missing")
    return {"historical_batches": len(previous), "new_batches": len(entries)-len(previous),
            "unique_offers": len(ids)}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", required=True)
    args = parser.parse_args()
    if not re.fullmatch(r"[a-f0-9]{40}", args.base) or args.base == "0"*40:
        raise SystemExit("trusted_baseline_required")
    def read(path):
        return subprocess.check_output(["git", "show", args.base + ":" + str(ROOT / path)])
    report = audit(ROOT, json.loads(read("index.json")), read,
                   datetime.now(ZoneInfo("America/Santiago")).date())
    print("CHATGPT_INDEX_RECONCILED", json.dumps(report))


if __name__ == "__main__":
    main()
