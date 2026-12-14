"""Read-only WSGI contract for a private TLS gateway. No public listener."""

import hmac
import json
from pathlib import Path
from urllib.parse import parse_qs
from .metrics import snapshot, WINDOWS
from .store import Store


def service(database, token):
    if not Path(database).is_file() or not token or len(token) < 32:
        raise ValueError("existing database and service credential required")

    def application(env, start_response):
        def result(code, payload):
            start_response(
                code,
                [
                    ("Content-Type", "application/json"),
                    ("Cache-Control", "private, no-store"),
                ],
            )
            return [json.dumps(payload, allow_nan=False).encode()]

        if not hmac.compare_digest(
            env.get("HTTP_AUTHORIZATION", "").encode(), ("Bearer " + token).encode()
        ):
            return result("403 Forbidden", {})
        if (
            env.get("REQUEST_METHOD") != "GET"
            or env.get("PATH_INFO") != "/api/admin/core-v2/metrics"
        ):
            return result("404 Not Found", {})
        q = parse_qs(env.get("QUERY_STRING", ""))
        w = q.get("window", ["24h"])[0]
        h = q.get("history", ["0"])[0]
        if w not in WINDOWS or h not in ("0", "1"):
            return result("400 Bad Request", {})
        s = Store(database, readonly=True)
        try:
            data = snapshot(s, w, h == "1")
            if s.sql("select 1 from sqlite_master where name='authority'").fetchone():
                data["environment"] = s.sql("select mode from authority").fetchone()[0]
            return result("200 OK", data)
        finally:
            s.db.close()

    return application
