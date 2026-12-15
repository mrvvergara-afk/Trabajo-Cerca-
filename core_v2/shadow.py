"""Local copies only. No HTTP client, publishing credentials or notification transport."""

import argparse
import json
import re
import subprocess
from collections import Counter
from datetime import datetime
from pathlib import Path
from urllib.parse import urlsplit
from html.parser import HTMLParser
from automation.motor_d_express import classify, job_source_identity, canonical_url
from .store import Store, ZONE, digest


def read(path):
    return json.loads(Path(path).read_text())


import threading, os, time

_ocr_lock = threading.Lock()


def extract(status, body, kind="html", authorized=False):
    if kind in ("image", "pdf"):
        with _ocr_lock:
            return _extract(status, body, kind, authorized)
    return _extract(status, body, kind, authorized)


def _extract(status, body, kind="html", authorized=False):
    if status in (401, 403) or (kind == "social" and not authorized):
        return "restricted", ""
    if status != 200:
        return "retry", ""
    if kind in ("pdf", "image"):
        command = (
            ["pdftotext", "-", "-"]
            if kind == "pdf"
            else [
                "tesseract",
                "stdin",
                "stdout",
                "-l",
                os.getenv(
                    "TC_OCR_LANG",
                    (
                        "spa"
                        if Path(
                            "/usr/share/tesseract-ocr/5/tessdata/spa.traineddata"
                        ).exists()
                        else "eng"
                    ),
                ),
            ]
        )
        try:
            text = subprocess.run(
                command, input=body, capture_output=True, check=True, timeout=20
            ).stdout.decode("utf8")
        except (subprocess.SubprocessError, OSError, UnicodeError):
            return "ocr", ""
        if kind == "pdf" and not text.strip() and body.startswith(b"%PDF"):
            try:
                info = subprocess.run(
                    ["pdfinfo", "-"],
                    input=body,
                    capture_output=True,
                    check=True,
                    timeout=5,
                ).stdout
                count = int(re.search(rb"Pages:\s+(\d+)", info)[1])
                if count > 15:
                    return "ocr", ""
                pages = []
                start = time.monotonic()
                for n in range(1, count + 1):
                    if time.monotonic() - start > 100:
                        return "ocr", ""
                    image = subprocess.run(
                        [
                            "pdftoppm",
                            "-f",
                            str(n),
                            "-l",
                            str(n),
                            "-scale-to",
                            "2300" if count <= 5 else "1800",
                            "-singlefile",
                            "-png",
                            "-",
                        ],
                        input=body,
                        capture_output=True,
                        check=True,
                        timeout=15,
                    ).stdout
                    if count <= 5 and os.getenv("TC_OCR_LANG") == "spa":
                        content = subprocess.run(
                            ["tesseract", "stdin", "stdout", "-l", "spa", "--psm", "6"],
                            input=image,
                            capture_output=True,
                            check=True,
                            timeout=20,
                        ).stdout.decode()
                        state = "useful" if content.strip() else "ocr"
                    else:
                        state, content = _extract(200, image, "image")
                    if state == "ocr":
                        return "ocr", ""
                    pages.append(content)
                text = "\n".join(pages)
            except (TypeError, ValueError, OSError, subprocess.SubprocessError):
                return "ocr", ""
        if not text.strip():
            return "ocr", ""
    else:
        parts = []
        parser = HTMLParser()
        parser.handle_data = parts.append
        parser.feed(body.decode("utf8", errors="replace"))
        text = " ".join(parts)
    return (
        "useful"
        if re.search("empleo|vacante|postula|cargo|laboral", text, re.I)
        else "empty"
    ), text


def drain(s):
    while r := s.claim(("extract",)):
        s.process(r)


def ingest(s, d, root, gemini=None):
    inv = d["source_inventory"]
    roster = {x["id"]: x for x in inv["pending"] + inv["ranking_all"]}
    assert len(roster) == inv["registered_total"]
    by_url = {x["url"]: x for x in d["sources"]}
    source_ids = {x["name"]: i for i, x in roster.items()}
    stamp = datetime.fromisoformat(d["date"])
    with s.tx():
        s.sql("insert or ignore into inputs values(?,1)", (d["date"],))
        for i, x in roster.items():
            r = by_url.get(x["url"], {})
            status = "unattempted"
            if r:
                status = "failed"
                if r.get("http") in (401, 403, 429) or r["status"] == "http_restricted":
                    status = "blocked"
                elif r.get("http") == 200:
                    status = (
                        "useful"
                        if r.get("candidates")
                        and r["status"] == "scanned_with_candidates"
                        else "unproven"
                    )
            for town in x["communes"] or [""]:
                s.sql(
                    "insert or ignore into scans values(?,?,?,?,?,?)",
                    (d["date"], "D", i, town, stamp.timestamp(), status),
                )

    def add(x, engine, source):
        if not canonical_url(x["url"]):
            with s.tx():
                s._event(None, "quarantine", "invalid URL " + engine, x)
            return
        s.add(x, engine, source, True)

    for c in d["candidates"]:
        group, reason, offer = classify(c, stamp.date())
        x = dict(
            url=c["url"],
            title=c.get("title"),
            employer=c.get("employer"),
            town=offer["comunas"][0] if offer else c.get("work_commune"),
            application=c.get("application_evidence"),
            published=c.get("date_source"),
            evidence=digest(c),
            deadline=c.get("deadline"),
            unit=job_source_identity(c["url"]),
            hold=None if offer else reason,
            legacy=group,
        )
        add(x, "D", source_ids.get(c["source"], c["source"]))
    for c in read(root / "motor_a_review/pending.json")["items"]:
        add(
            dict(
                url=c["url"],
                title=c["title_hint"],
                hold="original required",
                evidence=digest(c),
                deadline=c.get("deadline_hint"),
            ),
            "A",
            c["source"],
        )
    for c in read(root / "motor_d_review/radar_ocr_pending.json")["items"]:
        add(
            dict(
                url=c["url"], ocr=True, evidence=digest(c), deadline=c.get("deadline")
            ),
            "B",
            c["source"],
        )
    for name, engine in [("chatgpt", "CHATGPT"), ("motor_d", "D")]:
        folder = root / (name + "_ready")
        index = read(folder / "index.json")
        held = {b["batch_id"] for b in index.get("quarantined_batches", [])}
        for batch in index["batches"]:
            b = read(folder / batch["file"])
            for x in b["offers"]:
                u = x["url_original"]
                add(
                    dict(
                        url=u,
                        title=x["cargo"],
                        employer=x["empresa"],
                        published=x.get("fecha_publicacion"),
                        town=x["comunas"][0] if len(x["comunas"]) == 1 else None,
                        evidence=digest(x),
                        prior_delivery=True,
                        batch=b["batch_id"],
                        deadline=x.get("fecha_cierre"),
                        hold=(
                            "quarantine"
                            if b["batch_id"] in held
                            else "prior receipt required"
                        ),
                    ),
                    engine,
                    urlsplit(u).hostname,
                )
    if gemini:
        g = read(gemini)
        for suffix in ("confirmadas", "pendientes"):
            for c in g["catalogo_principal_" + suffix]:
                add(
                    dict(
                        url=c["url_directa"],
                        town=c.get("comuna_real"),
                        title=c.get("cargo"),
                        employer=c.get("empresa"),
                        published=c.get("fecha_publicacion"),
                        evidence=digest(c),
                        hold="independent review",
                    ),
                    "GEMINI",
                    c.get("fuente_origen"),
                )
    with s.tx():
        for group, n in Counter(
            classify(x, stamp.date())[0] for x in d["candidates"]
        ).items():
            token = digest([d["date"], group])
            s.sql("insert or ignore into inputs values(?,1)", (token,))
            s.sql(
                "insert or ignore into facts values(?,?,?,?,?,?)",
                (
                    token,
                    stamp.timestamp(),
                    "D",
                    "legacy_" + group,
                    n,
                    digest(d["candidates"]),
                ),
            )
    drain(s)


def compare(s, root):
    catalog = read(root / "catalog_public_identities.json")
    if not catalog["complete"] or len(catalog["items"]) != catalog["jobIdentityCount"]:
        raise ValueError("incomplete mirror")

    def key(url):
        return job_source_identity(url) or canonical_url(url)

    by_source = {}
    for r in catalog["items"]:
        if r.get("url"):
            by_source.setdefault(key(r["url"]), []).append(r)
    result = Counter()
    with s.tx():
        for j in s.sql("select * from jobs"):
            x = json.loads(j["item"])
            rows = by_source.get(key(x["url"]), [])
            reason = "absent"
            if len(rows) > 1:
                reason = "ambiguous"
            elif rows:
                reason = (
                    "source_only"
                    if not j["town"]
                    else (
                        "same_site"
                        if [j["town"]] == rows[0]["workCommunes"]
                        else "territory"
                    )
                )
            result[reason] += 1
            proof = [catalog["fingerprint"], j["id"], reason]
            s.sql("insert or ignore into inputs values(?,1)", (digest(proof),))
            s.sql(
                "insert or ignore into facts values(?,?,?,?,?,?)",
                (
                    digest(proof),
                    datetime.fromisoformat(catalog["generated_at"]).timestamp(),
                    j["engine"],
                    "mirror_" + reason,
                    1,
                    digest(proof),
                ),
            )
    return result


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("database")
    a.add_argument("--gemini")
    a.add_argument("--root", type=Path, default=Path("automation"))
    args = a.parse_args()
    s = Store(args.database)
    d = read(args.root / "motor_d_discovery/territorial_daily.json")
    ingest(s, d, args.root, args.gemini)
    print("mirror", dict(compare(s, args.root)))
    for row in s.sql("select engine,state,count(*) from jobs group by engine,state"):
        print(*row)
    print("observations", s.sql("select count(*) from observations").fetchone()[0])
    print("integrity", s.sql("pragma integrity_check").fetchone()[0])
