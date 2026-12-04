"""Read-only corroboration of historical Motor D assertions.

Records supplement the reconciliation report, never imports, quarantine or
catalog changes. A source decision is scoped to the exact reviewed vacancy
and must be recent enough to reuse without claiming a new live source check.
"""
from datetime import datetime, timedelta
from urllib.parse import urlsplit

from motor_d_catalog_probe import source_identity

DECISIONS = {"closed_at_source", "no_target_worksite", "worksite_confirmed"}
MAX_REVIEW_AGE = timedelta(days=3)


def generic_social_profile(raw_url):
    if not isinstance(raw_url, str):
        return False
    parsed = urlsplit(raw_url)
    return ((parsed.hostname or "").lower().removeprefix("www.") == "instagram.com"
            and len(parsed.path.strip("/").split("/")) == 1)


def load_source_review(payload, at):
    if not isinstance(payload, dict) or payload.get("schema_version") != 1:
        raise ValueError("invalid_source_review_schema")
    items = payload.get("items")
    if not isinstance(items, list):
        raise ValueError("invalid_source_review_items")
    review = {}
    ids = set()
    for item in items:
        if not isinstance(item, dict):
            raise ValueError("invalid_source_review_row")
        identifier = item.get("id_fuente")
        url = item.get("url_original")
        decision = item.get("decision")
        communes = item.get("work_communes")
        fields_valid = (isinstance(identifier, str) and bool(identifier)
                        and identifier not in ids
                        and isinstance(url, str) and url.startswith("https://")
                        and source_identity(url) is not None
                        and not generic_social_profile(url)
                        and decision in DECISIONS
                        and isinstance(item.get("evidence"), str) and item["evidence"].strip())
        if not fields_valid or (decision == "worksite_confirmed" and (
                not isinstance(communes, list) or not communes
                or not all(isinstance(c, str) and c.strip() for c in communes))):
            raise ValueError("invalid_source_review_row")
        ids.add(identifier)
        raw_stamp = item.get("reviewed_at")
        if not isinstance(raw_stamp, str):
            raise ValueError("invalid_source_review_time")
        checked = datetime.fromisoformat(raw_stamp.replace("Z", "+00:00"))
        if checked.tzinfo is None:
            raise ValueError("invalid_source_review_time")
        if timedelta(0) <= at - checked <= MAX_REVIEW_AGE:
            review[identifier] = item
    return review


def applicable_review(offer, reviews):
    check = reviews.get(offer["id_fuente"])
    if check and source_identity(check["url_original"]) == source_identity(offer["url_original"]):
        return check
    return None
