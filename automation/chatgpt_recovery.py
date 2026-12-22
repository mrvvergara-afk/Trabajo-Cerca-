"""Isolated producer recovery: plan, checkpoint, reconcile, stage in memory.
No network, credentials, cron, AppDeploy write or publication side effects.
Input evidence must come from allowed public readers; this module never invents it.
"""
from __future__ import annotations
import argparse
import datetime as dt
import hashlib
import json
import os
import re
import tempfile
from pathlib import Path
from urllib.parse import urlsplit, parse_qs
from zoneinfo import ZoneInfo

from automation.audit_chatgpt_coverage import STATES, READ, audit
from automation.chatgpt_extraction_contract import (
    canonical_source_url, fold, normalized_commune, source_identity, url_hash, validate_offer,
    COMMUNES,
)
from automation.stage_chatgpt_handoff import prepare

CHILE = ZoneInfo("America/Santiago")
RETRY = {"failed", "blocked", "unsupported", "not_attempted"}
CYCLES = (6, 9, 12, 15, 18, 21)

# Public search hints, not scraping adapters. Index results are leads only.
PORTAL_SEARCH = {
    "bne": "site:bne.gob.cl/ofertas/",
    "laborum": "site:laborum.cl/empleos/",
    "indeed": "site:cl.indeed.com/viewjob",
    "computrabajo": "site:cl.computrabajo.com/ofertas-de-trabajo/oferta-de-trabajo",
    "linkedin": "site:linkedin.com/jobs/view",
    "opcionempleo": "site:opcionempleo.cl",
}
BIOBIO = {"Mulchén", "Negrete", "Nacimiento", "Los Ángeles", "Coihue", "Coigüe"}
ANONYMOUS_EMPLOYERS = {"confidencial", "empresaconfidencial", "importanteempresa",
                       "importanteempresadelsector", "empresadelsector", "norevelado",
                       "reservado", "empresareservada"}


def portal_provider(url):
    h = urlsplit(canonical_source_url(url)).hostname or ""
    if h in {"bne.gob.cl", "bne.cl"}:
        return "bne"
    if h == "laborum.cl":
        return "laborum"
    if h == "indeed.com" or h.endswith(".indeed.com"):
        return "indeed"
    if h == "computrabajo.com" or h.endswith(".computrabajo.com"):
        if h.endswith(".pandape.computrabajo.com"):
            return "pandape_employer"
        return "computrabajo"
    if h == "linkedin.com" or h.endswith(".linkedin.com"):
        return "linkedin"
    if h == "opcionempleo.cl" or h.endswith(".opcionempleo.cl"):
        return "opcionempleo"
    return None


def portal_search_plan(source, kind):
    """Plan bounded, territorial public discovery; never synthesize apply URLs."""
    provider = source.get("provider") or (portal_provider(source["url"]) if source.get("url") else source.get("key"))
    if provider not in PORTAL_SEARCH:
        return None
    place = source.get("territory")
    if place and place != "territorio piloto":
        # Disambiguate Nacimiento (birth), Victoria (name/brand), and aliases.
        region = "Biobío" if place in BIOBIO else "Araucanía"
        queries = [f'{PORTAL_SEARCH[provider]} "{place}" "{region}" empleo']
    else:
        places = source.get("territories") or list(COMMUNES)
        # One deterministic query per group, at most four for the 12 communes.
        places = list(dict.fromkeys(places))[:12]
        queries = [PORTAL_SEARCH[provider] + " (" + " OR ".join(f'"{p}"' for p in places[i:i+3]) + ") empleo Chile"
                   for i in range(0, len(places), 3)]
    return {"provider": provider, "fallback_queries": queries,
            "fallback_query": queries[0],
            "index_evidence_only": True, "aggregator_discovery_only": provider == "opcionempleo",
            "employer_query_template": '"<cargo>" "<empresa>" "<comuna>" empleo postular',
            "require_original_and_current_application": True,
            "prefer_employer_ats_if_portal_limited": True}


def aware(value):
    if not isinstance(value, str):
        raise ValueError("timestamp_required")
    parsed = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.utcoffset() is None:
        raise ValueError("timezone_required")
    return parsed


def day_for(now):
    if now.utcoffset() is None:
        raise ValueError("timezone_required")
    return now.astimezone(CHILE).date()


def assignments(inventory):
    # Verify canonical source list and discovery identifiers with existing auditor.
    audit(inventory, {})
    return {
        "sources": {x["key"]: x for x in inventory["sources"]},
        "discovery": {x["key"]: {**x, "scan_wave": i % 6}
                      for i, x in enumerate(inventory["discovery_targets"])},
    }


def empty(day):
    return {"schema_version": 1, "date": day.isoformat(), "sources": [],
            "discovery": [], "publication_confirmed": 0}


def latest(rows):
    result = {}
    for row in rows:
        parsed = aware(row["checked_at"])
        old = result.get(row["source_id"])
        if old is None or parsed >= aware(old["checked_at"]):
            result[row["source_id"]] = row
    return result


def make_plan(inventory, coverage, now, recovery_budget=4):
    if not 0 <= recovery_budget <= 12:
        raise ValueError("invalid_recovery_budget")
    day = day_for(now)
    if coverage.get("date") != day.isoformat():
        raise ValueError("coverage_date_mismatch")
    hour = now.astimezone(CHILE).hour
    wave = max((i for i,h in enumerate(CYCLES) if h <= hour), default=None)
    if wave is None:
        raise ValueError("before_first_cycle")
    current, recovered = [], []
    for kind, entries in assignments(inventory).items():
        known = latest(coverage[kind])
        for key, source in entries.items():
            w = source["scan_wave"]
            old = known.get(key)
            status = old["status"] if old else None
            if w > wave or status in READ:
                continue
            # Missing/not-attempted work precedes retries. Never repeat a blocked
            # direct route. Alternative results must remain distinct from direct.
            # A direct checkpoint is purposely persisted before fallback. Resume
            # unfinished fallback in the SAME wave after a credit/time interruption.
            # Legacy entries recorded an alternatives list when their search ran.
            fallback_done = bool(old and (old.get("fallback_attempted") is True
                                           or "alternatives" in old))
            resume_fallback = bool(old and w == wave and status in
                                   {"failed", "blocked", "unsupported"} and not fallback_done)
            if old and w == wave and status != "not_attempted" and not resume_fallback:
                continue
            url = source.get("url")
            host = urlsplit(url).hostname if url else None
            place = source.get("territory") or " ".join(source.get("territories", []))
            item = {"kind": kind, "source_id": key, "scan_wave": w,
                    "direct_url": url if not resume_fallback and status not in {"blocked", "unsupported"} else None,
                    "previous_status": status,
                    "resume_fallback_only": resume_fallback,
                    "fallback_query": f"{source['name']} {place} ofertas empleo ficha individual Chile" if kind == "sources" else f"{place} ofertas empleo ficha individual empleador municipalidad OMIL Chile",
                    "fallback_domain": host,
                    "fallback_required_on_failure": True,
                    "direct_blocked_do_not_retry": status == "blocked"}
            portal = portal_search_plan(source, kind)
            if portal:
                item.update(portal)
            if w == wave:
                current.append(item)
            elif status in (None, *RETRY):
                recovered.append(item)
    recovered.sort(key=lambda x: (x["previous_status"] not in (None, "not_attempted"),
                                  x["scan_wave"], x["kind"], x["source_id"]))
    return {"date": day.isoformat(), "wave": wave, "current": current,
            "recovery": recovered[:recovery_budget], "remaining_recovery": len(recovered[recovery_budget:])}


def checked_row(row, kind, mapping, day, now):
    if not isinstance(row, dict):
        raise ValueError("invalid_record")
    entry = mapping[kind].get(row.get("source_id"))
    if entry is None or row.get("scan_wave") != entry["scan_wave"] or row.get("status") not in STATES:
        raise ValueError("invalid_source_wave_or_status")
    timestamp = aware(row.get("checked_at"))
    if day_for(timestamp) != day or timestamp > now:
        raise ValueError("record_date_mismatch_or_future")
    if not isinstance(row.get("reason"), str) or not row["reason"].strip():
        raise ValueError("reason_required")
    canonical_source_url(row.get("evidence_url"))
    # An indexed snippet is evidence for a lead, not a direct successful read.
    if row["status"] in READ and row.get("direct_territorial_read") is not True:
        raise ValueError("effective_read_requires_direct_territorial_evidence")
    if row["status"] == "checked_found" and not row.get("candidate_urls"):
        raise ValueError("found_requires_candidate_urls")
    for url in row.get("candidate_urls", []):
        canonical_source_url(url)
    for alt in row.get("alternatives", []):
        if alt.get("method") not in {"indexed_search", "official_ats", "official_public_page"}:
            raise ValueError("invalid_alternative_method")
        canonical_source_url(alt.get("url"))
        if not isinstance(alt.get("reason"), str) or not alt["reason"].strip():
            raise ValueError("alternative_reason_required")
    return row


def merge_checkpoint(inventory, existing, delta, now):
    """Append only genuine observations; on remote SHA conflict re-read and repeat.
    Preserve all earlier rows, nonzero confirmed count, and unrelated metadata.
    """
    day = day_for(now)
    for obj in (existing, delta):
        if obj.get("schema_version") != 1 or obj.get("date") != day.isoformat():
            raise ValueError("invalid_checkpoint_date_or_schema")
    mapping = assignments(inventory)
    merged = {**existing}
    for kind in mapping:
        prior = existing.get(kind)
        incoming = delta.get(kind)
        if not isinstance(prior, list) or not isinstance(incoming, list):
            raise ValueError("invalid_checkpoint_rows")
        rows = list(prior)
        for row in incoming:
            checked_row(row, kind, mapping, day, now)
            if row not in rows:
                rows.append(row)
        merged[kind] = rows
    # New publications cannot be inferred from the checkpoint producer.
    merged["publication_confirmed"] = existing.get("publication_confirmed", 0)
    return merged


class CheckpointConflict(Exception):
    """The remote content SHA changed; never force a write."""


def persist_checkpoint(inventory, delta, now, read_remote, compare_and_write, attempts=3):
    """Adapter for a GitHub Contents reader and SHA-guarded create/update.
    read_remote returns (object or None, blob SHA or None). compare_and_write
    returns new blob SHA, or raises CheckpointConflict; other errors propagate.
    A read failure must raise, not masquerade as HTTP 404.
    """
    if not 1 <= attempts <= 5:
        raise ValueError("invalid_persistence_attempts")
    for _ in range(attempts):
        current, sha = read_remote()
        if (current is None) != (sha is None):
            raise ValueError("remote_content_sha_mismatch")
        existing = current if current is not None else empty(day_for(now))
        updated = merge_checkpoint(inventory, existing, delta, now)
        if updated == current:
            return {"status": "unchanged", "sha": sha, "coverage": updated}
        try:
            written = compare_and_write(updated, sha)
        except CheckpointConflict:
            continue
        if not written:
            raise ValueError("missing_written_sha")
        # Contents reads can briefly return the pre-write SHA. Retry the
        # read before initiating another write (observed on 2026-12-21).
        for _verify in range(3):
            observed, observed_sha = read_remote()
            if observed_sha == written and observed == updated:
                return {"status": "verified", "sha": written, "coverage": observed}
            if observed_sha not in (None, sha, written):
                # A concurrent append may already contain all our observations.
                # Confirm full preservation before declaring success.
                if (isinstance(observed, dict)
                        and observed.get("schema_version") == 1
                        and observed.get("date") == updated["date"]
                        and all(isinstance(observed.get(k), list)
                                and all(row in observed[k] for row in updated[k])
                                for k in ("sources", "discovery"))
                        and isinstance(observed.get("publication_confirmed"), int)
                        and observed["publication_confirmed"] >= updated["publication_confirmed"]):
                    return {"status": "verified_concurrent", "sha": observed_sha, "coverage": observed}
                break
        # Re-read and merge under a new SHA; never force a stale write.
    raise CheckpointConflict("checkpoint_retry_budget_exhausted")


def canonical_portal_id(url):
    canonical = canonical_source_url(url)
    u = urlsplit(canonical)
    h = u.hostname or ""
    p = u.path
    provider = portal_provider(canonical)
    if provider == "bne":
        match = re.fullmatch(r"/ofertas/(\d+)", p)
        if match:
            return "bne:" + match[1]
    if provider == "laborum":
        match = re.fullmatch(r"/empleos/[^/]+-(\d{8,16})\.html", p)
        if match:
            return "laborum:" + match[1]
    if provider == "computrabajo":
        match = re.fullmatch(r"/ofertas-de-trabajo/oferta-de-trabajo(?:-[^/]+)?-([0-9a-fA-F]{32})", p)
        if match:
            return "computrabajo:" + match[1].lower()
    if provider == "pandape_employer":
        match = re.fullmatch(r"/detail/(\d+)", p, flags=re.I)
        if match:
            return "pandape:" + h + ":" + match[1]
    if provider == "linkedin":
        match = re.fullmatch(r"/jobs/view/(?:[^/]*-)?(\d+)", p)
        if match:
            return "linkedin:" + match[1]
    if provider == "indeed" and p == "/viewjob":
        jk = parse_qs(u.query).get("jk", [])
        if len(jk) == 1 and re.fullmatch(r"[a-fA-F0-9]+", jk[0]):
            return "indeed:" + jk[0].lower()
    if h == "trabajando.cl":
        match = re.match(r"/trabajo/(\d+)(?:-|$)", p)
        if match:
            return "trabajando:" + match[1]
    return source_identity(url)


def require_individual(url):
    u = urlsplit(canonical_source_url(url))
    host = u.hostname or ""
    path = u.path.lower()
    if path == "/" or re.search(r"/(?:buscar-empleo|encuentra-un-empleo|jobs/search|trabajo-empleo|empleos-busqueda)(?:/|$)", path):
        raise ValueError("generic_source_not_individual")
    provider = portal_provider(url)
    if provider == "opcionempleo":
        raise ValueError("aggregator_discovery_only_find_individual_original")
    prefixes = {"bne": "bne:", "laborum": "laborum:", "computrabajo": "computrabajo:",
                "pandape_employer": "pandape:", "indeed": "indeed:", "linkedin": "linkedin:"}
    if provider in prefixes and not canonical_portal_id(url).startswith(prefixes[provider]):
        raise ValueError(provider + "_individual_id_required")
    if host == "chiletrabajos.cl" and not canonical_portal_id(url).startswith("ct:"):
        raise ValueError("chiletrabajos_individual_id_required")
    if host == "trabajando.cl" and not canonical_portal_id(url).startswith("trabajando:"):
        raise ValueError("trabajando_individual_id_required")


def norm(value):
    return re.sub(r"[^a-z0-9]", "", fold(value))


def territory_values(values):
    output = set()
    for city in values:
        try:
            output.add(normalized_commune(city))
        except ValueError:
            # Outside-scope identities still participate in URL reconciliation.
            continue
    return output


def mirror_rows(catalog, now, max_age_hours=3):
    if (catalog.get("schema_version") != 1 or catalog.get("complete") is not True
            or catalog.get("producer") != "trabajo_cerca_public_feed"):
        raise ValueError("catalog_not_complete")
    rows = catalog.get("items")
    if not isinstance(rows, list) or not rows or len(rows) != catalog.get("jobIdentityCount"):
        raise ValueError("catalog_count_mismatch")
    if len(rows) + catalog.get("nonJobItemsExcluded", -1) != catalog.get("totalItemsReported"):
        raise ValueError("catalog_total_mismatch")
    if len({r["id"] for r in rows}) != len(rows) or not catalog.get("pagesChecked"):
        raise ValueError("catalog_identity_or_page_mismatch")
    digest = hashlib.sha256(json.dumps(rows, ensure_ascii=False, sort_keys=True).encode()).hexdigest()
    if digest != catalog.get("fingerprint"):
        raise ValueError("catalog_fingerprint_mismatch")
    generated = aware(catalog.get("generated_at"))
    age = now - generated
    if age < dt.timedelta(0) or age > dt.timedelta(hours=max_age_hours):
        raise ValueError("catalog_stale_or_future")
    return rows


def history_rows(index, root):
    if index.get("schema_version") != 1 or index.get("producer") != "chatgpt_territorial":
        raise ValueError("invalid_chatgpt_index")
    rows = []
    for entry in index["batches"]:
        path = entry["file"]
        if not re.fullmatch(r"20\d{6}/chatgpt-20\d{6}-[a-f0-9]{18}\.json", path):
            raise ValueError("invalid_history_path")
        obj = json.loads((root / path).read_text())
        if (obj["batch_id"] != entry["batch_id"] or obj.get("producer") != "chatgpt_territorial"
                or obj.get("approval") != "approved_for_publication" or len(obj["offers"]) != entry["count"]):
            raise ValueError("incomplete_history")
        rows.extend(obj["offers"])
    ids = {r["id_fuente"] for r in rows}
    hashes = {url_hash(r["url_original"]) for r in rows}
    if len(ids) != len(rows) or len(hashes) != len(rows) or ids != set(index["seen_offer_ids"]) or hashes != set(index["seen_url_hashes"]):
        raise ValueError("history_index_mismatch")
    return rows


def identity(row, historical=False):
    return {"id": row.get("id_fuente") if historical else row.get("id"),
            "title": row["cargo"] if historical else row["title"],
            "company": row["empresa"] if historical else row["company"],
            "communes": territory_values(row["comunas"] if historical else row["workCommunes"]),
            "url": row.get("url_original") if historical else row.get("url"),
            "hash": row.get("hash_url_sha256") if historical else row.get("urlHashSha256")}


def matching(candidate, rows):
    cid = canonical_portal_id(candidate["url_original"])
    communes = set(candidate["comunas"])
    potential = None
    for row in rows:
        same = bool(row["hash"] and row["hash"] == candidate["hash_url_sha256"])
        if row["url"]:
            try:
                same |= canonical_portal_id(row["url"]) == cid
            except ValueError:
                # Public catalog sometimes contains no safe external URL.
                pass
        title_match = norm(row["title"]) == norm(candidate["cargo"])
        company_match = norm(row["company"]) == norm(candidate["empresa"])
        anonymous = (norm(row["company"]) in ANONYMOUS_EMPLOYERS or
                     norm(candidate["empresa"]) in ANONYMOUS_EMPLOYERS)
        semantic = title_match and company_match and not anonymous
        if same or (semantic and communes & row["communes"]):
            missing = sorted(communes - row["communes"])
            return {"status": "territorial_review" if missing else "duplicate",
                    "existing_id": row["id"], "missing_communes": missing,
                    "match": "source_identity" if same else "semantic_overlap"}
        # Confidential labels are not stable employer identities. Exact title
        # + territory is a review signal, not proof or permission to merge.
        if title_match and anonymous and communes & row["communes"] and potential is None:
            potential = {"status": "possible_duplicate_review", "existing_id": row["id"],
                         "missing_communes": sorted(communes - row["communes"]),
                         "match": "anonymous_title_territory"}
    return potential


def schema_matches(value, schema):
    """Dependency-free validator for the exact vocabulary of our offer schema.
    Unknown constraints fail closed. The dedicated QA also uses JSON Schema 2020-12.
    """
    supported = {"$schema", "$id", "title", "description", "type", "properties",
                 "additionalProperties", "required", "minLength", "maxLength", "pattern",
                 "format", "enum", "items", "minItems", "maxItems", "uniqueItems",
                 "allOf", "if", "then"}
    if set(schema) - supported:
        raise ValueError("unsupported_schema_keyword")
    types = {"object": dict, "array": list, "string": str, "null": type(None)}
    allowed = schema.get("type")
    if allowed:
        allowed = [allowed] if isinstance(allowed, str) else allowed
        if any(name not in types for name in allowed):
            raise ValueError("unsupported_schema_type")
        if not any(isinstance(value, types[name]) for name in allowed):
            return False
    if "enum" in schema and value not in schema["enum"]:
        return False
    if isinstance(value, dict):
        if not set(schema.get("required", [])) <= set(value):
            return False
        props = schema.get("properties", {})
        if schema.get("additionalProperties") is False and set(value) - set(props):
            return False
        if any(not schema_matches(value[key], item) for key, item in props.items() if key in value):
            return False
    if isinstance(value, str):
        if not schema.get("minLength", 0) <= len(value) <= schema.get("maxLength", len(value)):
            return False
        if "pattern" in schema and not re.search(schema["pattern"], value):
            return False
        if schema.get("format"):
            if schema["format"] != "date":
                raise ValueError("unsupported_schema_format")
            try:
                if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
                    return False
                dt.date.fromisoformat(value)
            except ValueError:
                return False
    if isinstance(value, list):
        if not schema.get("minItems", 0) <= len(value) <= schema.get("maxItems", len(value)):
            return False
        if schema.get("uniqueItems") and len({json.dumps(x, sort_keys=True) for x in value}) != len(value):
            return False
        if "items" in schema and any(not schema_matches(x, schema["items"]) for x in value):
            return False
    if any(not schema_matches(value, x) for x in schema.get("allOf", [])):
        return False
    if "if" in schema and schema_matches(value, schema["if"]) and "then" in schema:
        return schema_matches(value, schema["then"])
    return True


def review(candidates, catalog, index, root, now, *, stage=False):
    """Require individual original, fresh application evidence and explicit dates.
    Stage only reviewed evidence, never publish or mutate any repository files.
    """
    day = day_for(now)
    rows = [identity(r) for r in mirror_rows(catalog, now)]
    rows += [identity(r, True) for r in history_rows(index, root)]
    good, decisions = [], []
    for proposed in candidates:
        label = proposed.get("offer", {}).get("id_fuente")
        try:
            offer = validate_offer(proposed["offer"], today=day)
            require_individual(offer["url_original"])
            # Explicit, format-aware schema validation in addition to Python rules.
            schema = json.loads(Path(__file__).with_name("chatgpt_extraction_schema.json").read_text())
            if not schema_matches(offer, schema):
                raise ValueError("strict_json_schema_failed")
            observed = aware(proposed.get("verified_at"))
            if observed > now or now - observed > dt.timedelta(hours=48):
                raise ValueError("verification_stale_or_future")
            if (proposed.get("original_read") is not True or proposed.get("application_open") is not True
                    or not str(proposed.get("evidence_excerpt", "")).strip()):
                raise ValueError("original_and_open_application_evidence_required")
            if proposed.get("evidence_kind", "direct_original") not in {"direct_original", "employer_ats"}:
                raise ValueError("indexed_or_aggregator_evidence_is_discovery_only")
            if canonical_portal_id(proposed["evidence_url"]) != canonical_portal_id(offer["url_original"]):
                raise ValueError("evidence_not_individual_original")
            discovered_via = proposed.get("discovered_via", [])
            if not isinstance(discovered_via, list) or len(discovered_via) > 8:
                raise ValueError("invalid_discovery_provenance")
            discovered_via = list(dict.fromkeys(canonical_source_url(u) for u in discovered_via))
            if offer["fecha_publicacion"] is None:
                raise ValueError("undated_pending_compatible_route")
            if offer.get("fecha_cierre") and offer["fecha_cierre"] < offer["fecha_publicacion"]:
                raise ValueError("closing_before_publication")
            if offer["enlace_postulacion"] is None and not str(proposed.get("presential_instructions", "")).strip():
                raise ValueError("application_channel_required")
            if offer["id_fuente"] in index["seen_offer_ids"]:
                raise ValueError("duplicate_chatgpt_id")
            duplicate = matching(offer, rows)
            if duplicate:
                decisions.append({"id": label, **duplicate, **({"discovered_via": discovered_via} if discovered_via else {})})
                continue
            if any(x["id_fuente"] == offer["id_fuente"] for x in good):
                raise ValueError("duplicate_chatgpt_id_in_review")
            good.append(offer)
            rows.append(identity(offer, True))
            decisions.append({"id": label, "status": "validated_not_published", **({"discovered_via": discovered_via} if discovered_via else {})})
        except (KeyError, ValueError, TypeError) as exc:
            decisions.append({"id": label, "status": "pending_or_rejected", "reason": str(exc)})
    output = {"decisions": decisions, "validated": len(good), "publication_confirmed": 0,
              "catalog_fingerprint": catalog["fingerprint"]}
    if stage and good:
        relative, batch, updated = prepare({"schema_version": 1, "producer": "chatgpt_territorial",
            "approval": "approved_for_publication", "offers": good[:15]}, index, today=day)
        output["staged"] = {"file": relative, "batch": batch, "index": updated,
                            "requires_atomic_git_commit": True}
        output["remaining_validated"] = len(good[15:])
    return output


def atomic_json(path, value):
    """Write a local output atomically; remote writes require a separate CAS."""
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, name = tempfile.mkstemp(dir=path.parent, prefix=".recovery-")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump(value, handle, ensure_ascii=False, indent=2)
            handle.write("\n")
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(name, path)
    finally:
        if os.path.exists(name):
            os.unlink(name)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["plan", "merge", "review"])
    parser.add_argument("--inventory", type=Path, default=Path("automation/chatgpt_source_inventory_v1.json"))
    parser.add_argument("--coverage", type=Path)
    parser.add_argument("--delta", type=Path)
    parser.add_argument("--recovery-budget", type=int, default=4)
    parser.add_argument("--catalog", type=Path, default=Path("automation/catalog_public_identities.json"))
    parser.add_argument("--history", type=Path, default=Path("automation/chatgpt_ready"))
    parser.add_argument("--candidates", type=Path)
    parser.add_argument("--stage", action="store_true")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    now = dt.datetime.now(dt.timezone.utc)
    read = lambda path: json.loads(path.read_text(encoding="utf-8"))
    if args.mode in {"plan", "merge"}:
        if not args.coverage:
            parser.error("--coverage required")
        coverage = read(args.coverage) if args.coverage.exists() else empty(day_for(now))
        inventory = read(args.inventory)
        result = (make_plan(inventory, coverage, now, args.recovery_budget) if args.mode == "plan"
                  else merge_checkpoint(inventory, coverage, read(args.delta), now))
    else:
        if not args.candidates:
            parser.error("--candidates required")
        result = review(read(args.candidates), read(args.catalog), read(args.history / "index.json"),
                        args.history, now, stage=args.stage)
    if args.output:
        atomic_json(args.output, result)
    else:
        print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
