"""Validate a private, redacted capture of V99 listings. No HTTP or mutation of the catalogue."""

from datetime import datetime
import json, math, re
from ..store import canonical_url, job_source_identity, identity, normalize


def pages(s, capture):
    manifest = capture["manifestId"]
    at = capture["captured"]
    if (
        not re.fullmatch("[a-zA-Z0-9_-]{1,128}", manifest)
        or not math.isfinite(at)
        or at > s.now()
        or capture["manifestAfter"] != manifest
    ):
        raise ValueError("unstable capture")
    details = capture["details"]
    parts = capture["pages"]
    if not parts or len(parts) != capture["pageCount"]:
        raise ValueError("page count")
    expected = {
        d["public_id"]: d
        for d in s.sql(
            "select j.id,j.item,d.receipt,d.public_id from jobs j join delivery d using(id) where j.state in ('received','visible')"
        )
    }
    result = []
    for n, p in enumerate(parts):
        cursor = f"v2:{manifest}:{n}" if n else None
        more = n + 1 < len(parts)
        nxt = f"v2:{manifest}:{n+1}" if more else None
        if (
            p["cursor"] != cursor
            or p.get("nextCursor") != nxt
            or p["hasMore"] is not more
            or any(
                p.get(flag)
                for flag in ("degraded", "feedRebuilding", "totalsProvisional")
            )
            or p["totalItems"] != capture["itemCount"]
        ):
            raise ValueError("partial catalogue")
        rows = []
        for item in p["items"]:
            pid = item["id"]
            row = dict(id=pid, kind=item["kind"])
            rows.append(row)
            if item["kind"] != "job_offer":
                continue
            url = canonical_url(item["url"])
            if not url:
                raise ValueError("source")
            native = job_source_identity(url)
            if native:
                row["identity"] = identity(dict(url=url))
            # The public Computrabajo URL carries its own immutable offer ID.
            match = re.fullmatch(
                r"https://cl[.]computrabajo[.]com/ofertas-de-trabajo/[^/?]+-([A-F0-9]{32})",
                url,
            )
            if not match:
                match = re.fullmatch(
                    r"https://cl[.]indeed[.]com/viewjob\?jk=([a-f0-9]{16})", url
                )
            if match:
                row["identity"] = identity(dict(url=url, unit=match[1]))
            if pid not in expected:
                continue
            receipt = expected[pid]
            original = json.loads(receipt["item"])
            if (
                not receipt["receipt"]
                or not (native or match)
                or native != job_source_identity(original["url"])
                or row["identity"] != receipt["id"]
            ):
                raise ValueError("unproven identity")
            detail = details[pid]["item"]
            for field in (
                "id",
                "kind",
                "url",
                "workCommunes",
                "verified",
                "active",
                "review",
                "title",
                "company",
                "expiresAt",
            ):
                if item.get(field) != detail.get(field):
                    raise ValueError("detail mismatch")
            if any(
                normalize(item[k]) != normalize(original[v])
                for k, v in (("title", "title"), ("company", "employer"))
            ):
                raise ValueError("content mismatch")
            for key in ("workCommunes", "verified", "active", "review"):
                row[key] = item[key]
            if item.get("expiresAt"):
                expiry = datetime.fromisoformat(item["expiresAt"])
                if not expiry.tzinfo:
                    raise ValueError("missing offset")
                if expiry.timestamp() <= s.now():
                    row["active"] = False
        result.append(
            dict(
                items=rows,
                totalItems=p["totalItems"],
                cursor=cursor,
                nextCursor=nxt,
                complete=not more,
                snapshot=manifest,
                captured=at,
            )
        )
    return result


def receipt_map(engine, blob, receipt):
    """Match the producer's exact Git blob to every result. Never infer a public id."""
    import hashlib

    if engine not in ("CHATGPT", "D"):
        raise ValueError("unknown producer")
    batch = json.loads(blob)
    sha = hashlib.sha1(b"blob " + str(len(blob)).encode() + b"\0" + blob).hexdigest()
    if (
        sha != receipt["batchSha" if engine == "CHATGPT" else "sha"]
        or not batch["batch_id"]
        or batch["batch_id"] != receipt["batchId"]
        or receipt["id"] != batch["batch_id"]
    ):
        raise ValueError("batch mismatch")
    original = {r["id_fuente"]: r for r in batch["offers"]}
    if (
        not original
        or len(original) != len(batch["offers"])
        or len(receipt["results"]) != len(original)
    ):
        raise ValueError("cardinality")
    allowed = {
        "direct_record_queued_for_public_projection",
        "already_published",
        "already_imported_id",
        "expired",
        "review_expired",
    }
    if engine == "CHATGPT":
        allowed.add("territory_reconciled")
    else:
        allowed.add("validation_rejected")
    out = {}
    for r in receipt["results"]:
        key = r["id"]
        if not key or key not in original or key in out or r["status"] not in allowed:
            raise ValueError("receipt result")
        ids = {r.get(f) for f in ("internalId", "existingId") if r.get(f)}
        if len(ids) > 1:
            raise ValueError("ambiguous public id")
        public = next(iter(ids), None)
        if public and not re.fullmatch("[a-zA-Z0-9_-]{1,128}", public):
            raise ValueError("invalid id")
        if r["status"] == "validation_rejected" and public:
            raise ValueError("rejected receipt")
        if r["status"] in ("expired", "review_expired"):
            public = None
        out[key] = dict(
            batch=batch["batch_id"], status=r["status"], public_id=public, sha=sha
        )
    return out
