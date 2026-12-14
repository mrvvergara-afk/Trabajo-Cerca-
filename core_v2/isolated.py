"""Ephemeral loopback HTTP acceptance target. No connection to the official application."""

import json, time, hmac, sqlite3, threading, secrets
from http.server import HTTPServer, BaseHTTPRequestHandler
from contextlib import contextmanager
from .bridge import Client, signature
from .store import identity, digest


@contextmanager
def destination(path):
    token = secrets.token_hex(32)
    db = sqlite3.connect(path, check_same_thread=False)
    db.execute(
        "create table if not exists listings(id text primary key,body text,receipt text unique,public text unique)"
    )

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def response(self, obj, status=200):
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps(obj).encode())

        def do_GET(self):
            n = int(self.headers.get("Content-Length", 0))
            if not 0 <= n <= 2000000:
                return self.response({}, 400)
            data = self.rfile.read(n)
            at = self.headers.get("X-Core-Time", "")
            if not self.path.startswith("/listings/"):
                if (
                    not at.isdigit()
                    or abs(time.time() - int(at)) > 60
                    or not hmac.compare_digest(
                        signature(token, self.command, self.path, at, data),
                        self.headers.get("X-Core-Signature", ""),
                    )
                ):
                    return self.response({}, 403)
            key = self.path.split("/")[-1]
            if self.command == "POST":
                if self.path != "/v2/offers/" + key:
                    return self.response({}, 404)
                obj = json.loads(data)
                x = obj["offer"]
                if (
                    obj["id"] != key
                    or identity(x) != key
                    or x.get("hold")
                    or not x.get("origin_hash")
                ):
                    return self.response({}, 400)
                body = json.dumps(x, sort_keys=True)
                with db:
                    db.execute(
                        "insert or ignore into listings values(?,?,?,?)",
                        (key, body, secrets.token_hex(24), "test_" + key),
                    )
                if (
                    db.execute(
                        "select body from listings where id=?", (key,)
                    ).fetchone()[0]
                    != body
                ):
                    return self.response({}, 409)
            if self.path.startswith(("/v2/receipts/", "/v2/offers/")):
                row = db.execute(
                    "select receipt,public from listings where id=?", (key,)
                ).fetchone()
                if not row:
                    return self.response({}, 404)
                return self.response(dict(id=key, receipt=row[0], public_id=row[1]))
            items = []
            for raw, pid in db.execute("select body,public from listings order by id"):
                x = json.loads(raw)
                items.append(
                    dict(
                        kind="job_offer",
                        id=pid,
                        company=x["employer"],
                        title=x["title"],
                        url=x["url"],
                        workCommunes=[x["town"]],
                        active=True,
                        verified=True,
                        review=False,
                    )
                )
            manifest = digest(items)
            if self.path == "/v2/version":
                return self.response(dict(manifestId=manifest))
            if self.path == "/v2/catalog":
                return self.response(
                    dict(
                        manifestId=manifest,
                        captured=time.time(),
                        itemCount=len(items),
                        pageCount=1,
                        pages=[
                            dict(
                                items=items,
                                cursor=None,
                                hasMore=False,
                                totalItems=len(items),
                            )
                        ],
                    )
                )
            for row in items:
                if self.path == "/listings/" + row["id"]:
                    return self.response(dict(item=row))
            self.response({}, 404)

        do_POST = do_GET

    server = HTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield Client("http://127.0.0.1:" + str(server.server_port), token)
    finally:
        server.shutdown()
        thread.join()
        server.server_close()
        db.close()
