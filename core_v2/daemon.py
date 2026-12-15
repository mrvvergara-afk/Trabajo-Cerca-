"""Independent SQLite coordinator. One process per persistent local volume."""

import re, os, json, sys, time, signal, threading, fcntl, subprocess, uuid, hmac, logging
from wsgiref.simple_server import make_server, WSGIRequestHandler
from pathlib import Path
from .store import Store, canonical_url, digest
from .runtime.shadow_worker import candidate, document
from .runtime.projection import project
from .readers import Reader, visit, admit, scan, datetime, ZONE, drain
from .backup import copy
from .service import service
from .bridge import Client
from .pilot import upload, sample
from .metrics import ENGINES

ROOT = Path(os.getenv("TC_ROOT", "/data"))
DB = ROOT / "core.db"
stop = threading.Event()


def initialize(db, mode, config, holds):
    s = Store(db)
    s.db.executescript("""
    CREATE TABLE IF NOT EXISTS authority(mode text primary key);
    CREATE TABLE IF NOT EXISTS previous(id text primary key);
    CREATE TABLE IF NOT EXISTS inbox(engine text,run text,fingerprint text,payload text,state text,updated real,primary key(engine,run));
    CREATE TABLE IF NOT EXISTS sources(url text primary key,entry text,due real,attempts integer);
    CREATE TABLE IF NOT EXISTS runs(run text primary key,engine text,at real,result text);
    CREATE TABLE IF NOT EXISTS ticks(name text primary key,at real);
    """)
    with s.tx():
        row = s.sql("select mode from authority").fetchone()
        if (
            mode not in ("shadow", "isolated")
            or row
            and row[0] != mode
            or s.sql("select 1 from jobs where historical=1").fetchone()
        ):
            raise ValueError("separate volume required")
        s.sql("insert or ignore into authority values(?)", (mode,))
        for k in holds:
            s.sql("insert or ignore into previous values(?)", (k,))
        active = {canonical_url(item["url"]) for item in config}
        for (key,) in s.sql(
            "select url from sources where json_extract(entry,'$.registered')=1"
        ).fetchall():
            if key not in active:
                s.sql("update sources set due=1e30 where url=?", (key,))
        for x in config:
            x = {**x, "registered": True}
            url = canonical_url(x["url"])
            if not url or x["engine"] not in ENGINES:
                raise ValueError("source")
            s.sql(
                "insert into sources values(?,?,0,0) on conflict(url) do update set entry=excluded.entry,due=case when due=1e30 then 0 else due end",
                (url, json.dumps(x)),
            )
    return s


def tick(s, name):
    s.sql("insert or replace into ticks values(?,?)", (name, s.now()))


def last(s, name):
    r = s.sql("select at from ticks where name=?", (name,)).fetchone()
    return r[0] if r else 0


def receive(s, engine, run, data):
    if (
        engine not in ENGINES
        or not isinstance(run, str)
        or not 1 <= len(run) <= 120
        or not isinstance(data, list)
        or not 1 <= len(data) <= 100
    ):
        raise ValueError("batch")
    fp = digest(data)
    with s.tx():
        s.sql(
            "insert or ignore into inbox values(?,?,?,?,'queued',?)",
            (engine, run, fp, json.dumps(data), s.now()),
        )
        old = s.sql(
            "select * from inbox where engine=? and run=?", (engine, run)
        ).fetchone()
        if old["fingerprint"] != fp:
            raise ValueError("conflict")
        r = s.sql(
            "select result from runs where run=?", (digest([engine, run]),)
        ).fetchone()
        return dict(
            run=run,
            engine=engine,
            state=old["state"],
            fingerprint=fp,
            result=json.loads(r[0]) if r else None,
        )


def process(s, documents=None):
    for r in s.sql(
        "select * from inbox where state='queued' and (? is null or (engine='B')=?) order by updated limit ?",
        (documents, documents, 1 if documents else 20),
    ).fetchall():
        errors = 0
        outcomes = []
        for item in json.loads(r["payload"]):
            ids = set()
            failed = False
            try:
                source, x = candidate(
                    r["engine"], item, datetime.fromtimestamp(r["updated"], ZONE)
                )
                if not canonical_url(x["url"]):
                    raise ValueError("url")
                if any(
                    x.get(f) is not None and not isinstance(x[f], str)
                    for f in ("title", "employer", "town", "deadline", "published")
                ):
                    raise ValueError("type")
                if item.get("html") and item.get("status") == 200:
                    from .readers import read_jobs

                    for original in read_jobs(x["url"], item["html"].encode(), s.now()):
                        ids.add(admit(s, original, r["engine"], source))
                if not ids:
                    if item.get("document_sha256"):
                        x["ocr"] = True
                    ids.add(admit(s, x, r["engine"], source))
                if r["engine"] in {"GEMINI", "CHATGPT", "D", "A", "C"} and not x.get(
                    "restricted"
                ):
                    from .store import job_source_identity, COMMUNES
                    from urllib.parse import urlsplit

                    url = x["url"]
                    host = urlsplit(url).hostname
                    if (
                        job_source_identity(url)
                        and host
                        in {
                            "www.chiletrabajos.cl",
                            "chiletrabajos.cl",
                            "portal.chiletrabajos.cl",
                        }
                    ) or re.fullmatch(
                        r"https://(?:cl\.indeed\.com/viewjob\?jk=[a-f0-9]{16}|cl\.computrabajo\.com/ofertas-de-trabajo/[^/?#]+-[A-F0-9]{32})",
                        url,
                    ):
                        original = dict(
                            id=digest(url),
                            url=url,
                            engine="C",
                            towns=[x["town"]] if x.get("town") in COMMUNES else [],
                        )
                        s.sql(
                            "insert or ignore into sources values(?,?,?,0)",
                            (canonical_url(url), json.dumps(original), s.now()),
                        )
                drain(s)
                if item.get("document_sha256") and r["engine"] != "B":
                    raise ValueError("B required")
                if item.get("document_sha256") and document(
                    s, item, ROOT / "documents", historical=False
                ):
                    failed = True
                drain(s)
            except (
                TypeError,
                ValueError,
                AttributeError,
                KeyError,
                IndexError,
                OSError,
                OverflowError,
            ):
                failed = True
            errors += int(failed)
            outcomes.append(
                dict(
                    review=failed,
                    jobs=[dict(id=k, state=s.job(k)["state"]) for k in sorted(ids)],
                )
            )
        with s.tx():
            s.sql(
                "update inbox set state=?,updated=?,payload='[]' where engine=? and run=?",
                ("review" if errors else "processed", s.now(), r["engine"], r["run"]),
            )
            s.sql(
                "insert or ignore into runs values(?,?,?,?)",
                (
                    digest([r["engine"], r["run"]]),
                    r["engine"],
                    s.now(),
                    json.dumps(
                        dict(errors=errors, items=len(outcomes), outcomes=outcomes)
                    ),
                ),
            )


def crawl(s, fetcher=None, limit=6):
    reader = fetcher or Reader()
    for row in s.sql(
        "select * from sources where due<=? order by due,url limit ?", (s.now(), limit)
    ).fetchall():
        if stop.is_set():
            break
        entry = json.loads(row["entry"])
        engine = entry["engine"]
        at = s.now()
        with s.tx():
            if not s.sql(
                "update sources set due=? where url=? and due<=?",
                (at + 180, row["url"], at),
            ).rowcount:
                continue
        try:
            result = visit(s, entry, reader)
        except Exception as err:
            result = dict(http=0, error=type(err).__name__)
        drain(s)
        count = 0 if result["http"] == 200 else row["attempts"] + 1
        wait = (
            86400
            if result.get("restricted")
            or result["http"] in (401, 403, 429, 410, 404, 413)
            else min(86400, 1800 * 2 ** min(6, count))
        )
        if (
            result["http"] == 200
            and not entry.get("registered")
            and not result.get("restricted")
        ):
            wait = result.get("recheck", 21600) if result.get("candidates") else 86400
        run = uuid.uuid4().hex
        scan(s, run, engine, at, {entry["id"]: entry["towns"]}, {entry["id"]: result})
        with s.tx():
            s.sql(
                "insert into runs values(?,?,?,?)",
                (run, engine, at, json.dumps(result)),
            )
            s.sql(
                "update sources set due=?,attempts=? where url=?",
                (s.now() + wait, count, row["url"]),
            )
            tick(s, "crawler")


def healthy(s):
    return all(
        0 <= s.now() - last(s, key) < 180
        for key in (
            "worker",
            "documents",
            "publisher",
            "crawler",
            "backup",
            "metrics",
            "reconcile",
        )
    )


class Silent(WSGIRequestHandler):
    def log_message(self, *args):
        pass


def api(db, token, keys):
    metrics = service(db, token)

    def app(env, start):
        path = env["PATH_INFO"]

        def reply(code, obj):
            start(
                code,
                [("Content-Type", "application/json"), ("Cache-Control", "no-store")],
            )
            return [json.dumps(obj).encode()]

        if path == "/health":
            s = Store(db, readonly=True)
            try:
                ok = healthy(s)
                return reply("200 OK" if ok else "503 Unavailable", dict(ready=ok))
            finally:
                s.db.close()
        if path.startswith("/v2/document/"):
            if "B" not in keys or not hmac.compare_digest(
                env.get("HTTP_AUTHORIZATION", "").encode(),
                ("Bearer " + keys["B"]).encode(),
            ):
                return reply("403 Forbidden", {})
            if env["REQUEST_METHOD"] != "PUT":
                return reply("405 Invalid", {})
            try:
                return reply(
                    "200 OK",
                    upload(
                        ROOT / "documents",
                        path.split("/")[-1],
                        env["wsgi.input"],
                        int(env.get("CONTENT_LENGTH", "0")),
                    ),
                )
            except (ValueError, TypeError):
                return reply("400 Invalid", {})
        if path.startswith("/v2/status/"):
            from urllib.parse import parse_qs

            engine = path.split("/")[-1]
            if engine not in keys or not hmac.compare_digest(
                env.get("HTTP_AUTHORIZATION", "").encode(),
                ("Bearer " + keys[engine]).encode(),
            ):
                return reply("403 Forbidden", {})
            if env["REQUEST_METHOD"] != "GET":
                return reply("405 Invalid", {})
            run = parse_qs(env.get("QUERY_STRING", "")).get("run", [""])[0]
            s = Store(db, readonly=True)
            try:
                row = s.sql(
                    "select state,fingerprint from inbox where engine=? and run=?",
                    (engine, run),
                ).fetchone()
                if not row:
                    return reply("404 Missing", {})
                result = s.sql(
                    "select result from runs where run=?", (digest([engine, run]),)
                ).fetchone()
                return reply(
                    "200 OK",
                    dict(
                        engine=engine,
                        run=run,
                        **dict(row),
                        result=json.loads(result[0]) if result else None
                    ),
                )
            finally:
                s.db.close()
        if not path.startswith("/v2/input/"):
            return metrics(env, start)
        engine = path.split("/")[-1]
        if engine not in keys or not hmac.compare_digest(
            env.get("HTTP_AUTHORIZATION", "").encode(),
            ("Bearer " + keys[engine]).encode(),
        ):
            return reply("403 Forbidden", {})
        if env["REQUEST_METHOD"] != "POST":
            return reply("405 Invalid", {})
        s = Store(db)
        try:
            n = int(env.get("CONTENT_LENGTH") or 0)
            if not 0 < n <= 2000000:
                return reply("413 Invalid", {})
            obj = json.loads(env["wsgi.input"].read(n))
            row = receive(s, engine, obj["run"], obj["items"])
            return reply("200 OK", row)
        except (KeyError, ValueError, TypeError):
            return reply("400 Invalid", {})
        finally:
            s.db.close()

    return app


def periodic(name, action, delay):
    s = Store(DB)
    try:
        while not stop.is_set():
            try:
                if name == "monitor" and not last(s, name):
                    stop.wait(10)
                action(s)
                tick(s, name)
            except Exception as err:
                logging.error("%s %s", name, type(err).__name__)
                s.sql("insert or replace into ticks values(?,0)", (name,))
            stop.wait(delay)
    finally:
        s.db.close()


def backup(s):
    if s.now() - last(s, "copied") < 86400:
        return
    directory = Path(os.environ["TC_BACKUP"])
    target = directory / ("core-" + str(time.time_ns()) + ".db")
    checksum = copy(DB, target)
    target.with_suffix(".sha256").write_text(checksum + "\n")
    tick(s, "copied")


def project_files(s):
    if not any((ROOT / "metrics").glob("*.json")):
        return
    result = subprocess.run(
        [
            "node",
            os.getenv("TC_INBOX", "/app/inbox.cjs"),
            str(DB),
            str(ROOT / "metrics"),
        ],
        timeout=60,
        capture_output=True,
    )
    if result.returncode not in (0, 2):
        raise RuntimeError("metric input")
    for _ in range(20):
        if project(s, False) < 500:
            break
    if result.returncode:
        raise ValueError("incomplete input")


def main():
    if sys.argv[1:] == ["health"]:
        import urllib.request

        with urllib.request.urlopen(
            "http://127.0.0.1:" + os.getenv("TC_HTTP_PORT", "8080") + "/health",
            timeout=3,
        ) as res:
            return
    os.umask(0o077)
    lock = (ROOT / "instance.lock").open("a")
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    mode = os.getenv("TC_MODE", "shadow")
    keys = json.loads(Path(os.environ["TC_KEYS"]).read_text())
    admin = keys.pop("metrics")
    if (
        len(admin) < 32
        or len(set([admin, *keys.values()])) != 1 + len(keys)
        or any(k not in ENGINES or len(v) < 32 for k, v in keys.items())
    ):
        raise ValueError("scoped keys required")
    for name in ("metrics", "documents"):
        (ROOT / name).mkdir(exist_ok=True)
    config = json.loads(
        Path(os.getenv("TC_SOURCES", "deploy/sources.json")).read_text()
    )
    holds = json.loads(Path(os.getenv("TC_HOLDS", "deploy/holds.json")).read_text())
    s = initialize(DB, mode, config, holds)
    s.sql("update ticks set at=0 where name not in ('copied','starts')")
    s.sql(
        "insert into ticks values('starts',1) on conflict(name) do update set at=at+1"
    )
    s.db.close()
    client = (
        Client(os.environ["TC_DESTINATION"], os.environ["TC_BRIDGE_KEY"])
        if mode == "isolated"
        else None
    )

    def worker(s):
        s.expire()
        drain(s)
        process(s, False)

    def publisher(s):
        if client:
            client.publish(s)

    def reconcile(s):
        if client and not client.reconcile(s):
            raise RuntimeError("catalog")

    enabled = os.getenv("TC_READS", "off") == "exclusive"

    def monitor(s):
        if sample(s, ROOT, Path(os.environ["TC_BACKUP"]), healthy(s))["resource_alarm"]:
            logging.error("resource_alarm")

    tasks = [
        ("worker", worker, 3),
        ("documents", lambda s: process(s, True), 1),
        ("crawler", lambda s: crawl(s) if enabled else None, 30),
        ("publisher", publisher, 10),
        ("reconcile", reconcile, 30),
        ("backup", backup, 60),
        ("metrics", project_files, 60),
        ("monitor", monitor, 60),
    ]
    threads = [
        threading.Thread(target=periodic, args=task, daemon=True) for task in tasks
    ]
    for t in threads:
        t.start()
    server = make_server(
        os.getenv("TC_BIND", "127.0.0.1"),
        int(os.getenv("TC_HTTP_PORT", "8080")),
        api(DB, admin, keys),
        handler_class=Silent,
    )
    server.timeout = 1
    for sig in (signal.SIGINT, signal.SIGTERM):
        signal.signal(sig, lambda *_: stop.set())
    print(json.dumps(dict(mode=mode, reads=enabled, workers=len(threads))))
    while not stop.is_set():
        server.handle_request()
    server.server_close()
    for t in threads:
        t.join(5)


if __name__ == "__main__":
    main()
