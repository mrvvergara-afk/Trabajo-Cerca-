"""Offline review only. Private files and historical store remain separate from the service."""

import json, hashlib, sys, time
from collections import Counter
from pathlib import Path
from .readers import read_jobs, extract, identity, normalize
from .store import Store, deadline


def review(s, cache, out):
    out.mkdir(mode=0o700, exist_ok=False)
    results = []
    expected = {
        x["url"]: x.get("document_sha256")
        for x in json.load(open("automation/motor_d_review/radar_ocr_pending.json"))[
            "items"
        ]
    }
    for r in s.sql("select * from jobs where historical=1 order by id"):
        item = json.loads(r["item"])
        url = item["url"]
        prior = bool(
            s.sql(
                "select 1 from observations where id=? and json_extract(evidence,'$.prior_delivery')=1",
                (r["id"],),
            ).fetchone()
        )
        file = cache / hashlib.sha256(url.encode()).hexdigest()
        meta = file.with_suffix(".json")
        code = (
            json.loads(meta.read_text())["status"] if meta.exists() else "not_fetched"
        )
        row = dict(id=r["id"], state=r["state"], previous_batch=prior, http=code)
        if r["state"] == "expired":
            cause = "expired"
        elif code != 200 or not file.exists():
            cause = "source_" + str(code)
        else:
            body = file.read_bytes()
            sha = hashlib.sha256(body).hexdigest()
            row["sha256"] = sha
            if body.startswith(b"%PDF"):
                status, text = extract(200, body, "pdf")
                row["document_match"] = (
                    expected.get(url) == sha if expected.get(url) else None
                )
                row["characters"] = len(text)
                if text:
                    (out / (sha + ".txt")).write_text(text)
                cause = "document_" + status + "_review"
            else:
                try:
                    from .readers import municipal

                    hints = list(municipal(url, body))
                    if hints:
                        row["municipal_roles"] = len(hints)
                    roles = [
                        x
                        for x in read_jobs(url, body, time.time())
                        if identity(x) == r["id"]
                    ]
                    if len(roles) != 1:
                        cause = (
                            "municipal_roles_review"
                            if hints
                            else "no_unique_structured_match"
                        )
                    else:
                        x = roles[0]
                        if x.get("hold"):
                            cause = x["hold"]
                        elif not all(
                            x.get(k)
                            for k in [
                                "published",
                                "application",
                                "unit",
                                "town",
                                "employer",
                                "title",
                            ]
                        ):
                            cause = "incomplete"
                        elif deadline(x["deadline"]) <= time.time():
                            cause = "source_expired"
                        elif prior:
                            cause = "receipt_required"
                        elif any(
                            item.get(k) and normalize(item[k]) != normalize(x[k])
                            for k in ["employer", "title", "town", "published"]
                        ):
                            cause = "conflict"
                        else:
                            cause = "recovered_for_review"
                except (TypeError, ValueError, KeyError, OverflowError):
                    cause = "invalid_source_fields"
        row["cause"] = cause
        results.append(row)
    (out / "private.json").write_text(json.dumps(results, indent=2))
    print(
        json.dumps(
            dict(
                n=len(results),
                causes=Counter(x["cause"] for x in results),
                previous=sum(x["previous_batch"] for x in results),
                pdf_match=Counter(
                    str(x["document_match"]) for x in results if "document_match" in x
                ),
                http=Counter(
                    str(x["http"]) for x in results if x["state"] != "expired"
                ),
            ),
            indent=2,
        )
    )


if __name__ == "__main__":
    review(Store(sys.argv[1], readonly=True), Path(sys.argv[2]), Path(sys.argv[3]))
