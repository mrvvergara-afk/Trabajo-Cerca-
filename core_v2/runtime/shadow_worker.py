"""Consume immutable, authorized local exports only. No transport or delivery."""

import re, argparse, json, time, hashlib
from pathlib import Path
from datetime import datetime
from urllib.parse import urlsplit
from automation.motor_d_express import classify, job_source_identity, normalize
from ..store import Store, digest, identity, ZONE
from ..inputs import postings
from ..shadow import drain, extract


def candidate(engine, row, stamp):
    url = row[{"CHATGPT": "url_original", "GEMINI": "url_directa"}.get(engine, "url")]
    source = row.get("source") or row.get("fuente_origen") or urlsplit(url).hostname
    if not isinstance(source, str) or not source:
        raise ValueError("source")
    x = dict(
        url=url,
        unit=job_source_identity(url),
        evidence=digest(row),
        hold="original required",
    )
    portal = re.fullmatch(
        r"https://(?:cl\.indeed\.com/viewjob\?jk=([a-f0-9]{16})|cl\.computrabajo\.com/ofertas-de-trabajo/[^/?#]+-([A-F0-9]{32}))",
        url,
    )
    if portal:
        x["unit"] = portal[1] or portal[2]
    if engine == "A":
        x.update(
            title=row.get("title_hint"),
            restricted=row.get("status") in ("blocked", "restricted"),
        )
    elif engine == "B":
        x.update(
            title=row.get("title"),
            employer=row.get("company"),
            town=row.get("commune"),
            ocr=row.get("status") == "ocr",
        )
    elif engine == "C":
        x.update(title=row.get("detailTitle") or row.get("label"))
    elif engine == "D":
        group, reason, offer = classify(row, stamp.date())
        x.update(
            title=row.get("title"),
            employer=row.get("employer"),
            published=row.get("date_source"),
            deadline=row.get("deadline"),
            town=(
                offer["comunas"][0]
                if offer and len(offer["comunas"]) == 1
                else row.get("work_commune")
            ),
            application=row.get("application_evidence"),
            legacy=group,
            hold=None if offer and len(offer["comunas"]) == 1 else reason or "worksite",
        )
    elif engine in ("CHATGPT", "GEMINI"):
        towns = row.get("comunas", [])
        x.update(
            title=row.get("cargo"),
            employer=row.get("empresa"),
            town=towns[0] if len(towns) == 1 else row.get("comuna_real"),
            published=row.get("fecha_publicacion"),
            prior_delivery=engine == "CHATGPT",
        )
    else:
        raise ValueError("engine")
    return source, x


def prior_batches(root):
    held = set()
    for name in ("chatgpt_ready", "motor_d_ready"):
        folder = root / name
        for item in json.loads((folder / "index.json").read_text())["batches"]:
            path = (folder / item["file"]).resolve()
            if folder.resolve() not in path.parents:
                raise ValueError("batch path")
            for offer in json.loads(path.read_text())["offers"]:
                url = offer["url_original"]
                held.add(
                    identity(
                        dict(
                            url=url,
                            title=offer["cargo"],
                            employer=offer["empresa"],
                            town=(
                                offer["comunas"][0]
                                if len(offer["comunas"]) == 1
                                else None
                            ),
                        )
                    )
                )
    return held


def ingest(s, engine, row, stamp, held):
    source, x = candidate(engine, row, stamp)
    for key in ("title", "town", "employer", "published", "deadline"):
        if x.get(key) is not None and not isinstance(x[key], str):
            raise ValueError(key)
    if identity(x) in held:
        x.update(prior_delivery=True, hold="prior receipt required")
    s.add(x, engine, source, True)


def enrich(s, row):
    if row["status"] != 200:
        raise ValueError("unreadable")
    roles = list(postings(row["html"], row["url"]))
    if not roles or len({identity(x) for x in roles}) != len(roles):
        raise ValueError("ambiguous")
    deferred = False
    for x in roles:
        if (
            not all(
                isinstance(x.get(k), str) and x[k].strip()
                for k in ("title", "employer", "town", "published", "unit")
            )
            or not x["application"]
        ):
            raise ValueError("incomplete")
        old = s.job(identity(x))
        if not old:
            deferred = True
            continue
        if old["state"] not in {"ocr", "evidence", "restricted"}:
            continue
        prior = json.loads(old["item"])
        if (
            prior.get("hold") not in (None, "original required", "independent review")
            or prior.get("prior_delivery")
            or prior.get("legacy") == "DESCARTADO"
        ):
            continue
        if s.sql(
            "select 1 from observations where id=? and json_extract(evidence,'$.prior_delivery')=1",
            (old["id"],),
        ).fetchone():
            continue
        if any(
            prior.get(f) and normalize(prior[f]) != normalize(x[f])
            for f in ("title", "town", "employer")
        ):
            raise ValueError("conflict")
        if old["item"] != json.dumps(x):
            s.refresh(old["id"], x)
    return deferred


def document(s, row, folder, historical=True):
    if (
        row.get("authorized") is not True
        or row.get("status") != 200
        or row["kind"] not in ("image", "pdf")
    ):
        raise ValueError("permission")
    from ..store import canonical_url

    url = canonical_url(row["url"])
    if not url:
        raise ValueError("url")
    token = row["document_sha256"]
    import re

    if not re.fullmatch("[0-9a-f]{64}", token):
        raise ValueError("digest")
    s.sql(
        "create table if not exists document_reviews(digest text,source text,status text,text_hash text,primary key(digest,source))"
    )
    source = digest(url)
    if s.sql(
        "select 1 from document_reviews where digest=? and source=?", (token, source)
    ).fetchone():
        return False
    path = folder / token
    if not path.exists():
        return True
    if (
        folder.is_symlink()
        or path.is_symlink()
        or not path.is_file()
        or path.stat().st_size > 8388608
    ):
        raise ValueError("file")
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != token:
        raise ValueError("checksum")
    matches = []
    for job in s.sql(
        "select id,item from jobs where historical=? and state in ('ocr','evidence')",
        (historical,),
    ):
        item = json.loads(job["item"])
        if canonical_url(item["url"]) == url:
            matches.append(job["id"])
    if not matches:
        return True
    status, text = extract(200, data, row["kind"])
    if status == "ocr":
        status = "manual_review"
    save_text(folder.parent, token, text)
    with s.tx():
        s.sql(
            "insert into document_reviews values(?,?,?,?)",
            (token, source, status, digest(text)),
        )
        for k in matches:
            s._event(k, "document_read", status, [token, digest(text)])
    return False


def poll(s, inbox):
    if s.sql("select 1 from jobs where historical=0 limit 1").fetchone():
        raise ValueError("shadow database only")
    s.sql(
        "create table if not exists shadow_batches(hash text primary key,at real,errors integer)"
    )
    s.sql(
        "create table if not exists shadow_files(stamp text primary key, hash text not null)"
    )
    s.sql(
        "create table if not exists shadow_rejections(hash text, position integer, primary key(hash,position))"
    )
    result = dict(files=0, errors=0, deferred=0)
    held = prior_batches(Path("automation"))
    s.expire()
    drain(s)
    for p in sorted(inbox.glob("*.json")):
        if p.is_symlink() or not p.is_file():
            continue
        st = p.stat()
        stamp_key = digest(
            [p.name, st.st_dev, st.st_ino, st.st_size, st.st_ctime_ns, st.st_mtime_ns]
        )
        if s.sql(
            "select 1 from shadow_files join shadow_batches using(hash) where stamp=?",
            (stamp_key,),
        ).fetchone():
            continue
        with p.open("rb") as f:
            token = hashlib.file_digest(f, "sha256").hexdigest()
        s.sql("insert or ignore into shadow_files values(?,?)", (stamp_key, token))
        if s.sql("select 1 from shadow_batches where hash=?", (token,)).fetchone():
            continue
        errors = 0
        deferred = False
        try:
            if p.stat().st_size > 16 * 1024**2:
                raise ValueError("size")
            data = p.read_bytes()
            if hashlib.sha256(data).hexdigest() != token:
                continue
            batch = json.loads(data)
            stamp = datetime.fromisoformat(batch["at"])
            if (
                not stamp.tzinfo
                or stamp.timestamp() > s.now()
                or not isinstance(batch["items"], list)
            ):
                raise ValueError("envelope")
            engine = batch["engine"]
            for i, row in enumerate(batch["items"]):
                try:
                    if engine == "DOCUMENT":
                        drain(s)
                        deferred = (
                            document(s, row, inbox.parent / "documents") or deferred
                        )
                    elif engine == "HTML":
                        drain(s)
                        deferred = enrich(s, row) or deferred
                    else:
                        ingest(s, engine, row, stamp.astimezone(ZONE), held)
                except (
                    KeyError,
                    TypeError,
                    ValueError,
                    IndexError,
                    AttributeError,
                    OSError,
                    OverflowError,
                ):
                    errors += 1
                    with s.tx():
                        if s.sql(
                            "insert or ignore into shadow_rejections values(?,?)",
                            (token, i),
                        ).rowcount:
                            s._event(None, "quarantine", "shadow record", [token, i])
            drain(s)
        except (KeyError, TypeError, ValueError, AttributeError, RecursionError):
            errors += 1
        if deferred:
            result["deferred"] += 1
            result["errors"] += errors
            continue
        with s.tx():
            s.sql(
                "insert or ignore into shadow_batches values(?,?,?)",
                (token, s.now(), errors),
            )
        result["files"] += 1
        result["errors"] += errors
    return result


def save_text(root, token, text):
    if text.strip():
        out = root / "review"
        if out.is_symlink():
            raise ValueError("review directory")
        out.mkdir(mode=0o700, exist_ok=True)
        import os, tempfile

        with tempfile.NamedTemporaryFile(mode="w", dir=out, delete=False) as review:
            review.write(text)
        os.replace(review.name, out / (token + ".txt"))


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("db", type=Path)
    cli.add_argument("inbox", type=Path)
    cli.add_argument("--once", action="store_true")
    args = cli.parse_args()
    if not args.inbox.is_dir():
        cli.error("missing inbox")
    s = Store(args.db)
    while True:
        report = poll(s, args.inbox)
        print(json.dumps(report), flush=True)
        if args.once:
            raise SystemExit(2 if report["errors"] else 0)
        time.sleep(60)
