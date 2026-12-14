"""Loopback-only acceptance service. No production routing."""

import json
import secrets
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from .metrics import snapshot, WINDOWS


def server(store, script, port=0):
    token = secrets.token_urlsafe()

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_GET(self):
            endpoint = urlsplit(self.path)
            if self.headers.get("Host") != "127.0.0.1:" + str(self.server.server_port):
                return self.send_error(403)
            if endpoint.path == "/" + token:
                content = b'<!doctype html><meta charset=utf-8><title>Core V2</title><div id="root"></div><script src="/panel.js"></script>'
                mime = "text/html"
            elif self.headers.get("Cookie", "").split("; ").count("lab=" + token) != 1:
                return self.send_error(403)
            elif endpoint.path == "/panel.js":
                content = Path(script).read_bytes()
                mime = "text/javascript"
            elif endpoint.path == "/api/admin/core-v2/metrics":
                q = parse_qs(endpoint.query)
                key = q.get("window", ["24h"])[0]
                history = q.get("history", ["0"])[0]
                if key not in WINDOWS or history not in ("0", "1"):
                    return self.send_error(400)
                content = json.dumps(
                    snapshot(store, key, history == "1"), allow_nan=False
                ).encode()
                mime = "application/json"
            else:
                return self.send_error(404)
            self.send_response(200)
            if mime == "text/html":
                self.send_header(
                    "Set-Cookie", "lab=" + token + "; HttpOnly; SameSite=Strict; Path=/"
                )
            self.send_header("Cache-Control", "no-store")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("Content-Type", mime + "; charset=utf-8")
            self.send_header(
                "Content-Security-Policy",
                "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
            )
            self.end_headers()
            self.wfile.write(content)

    http = HTTPServer(("127.0.0.1", port), Handler)
    return http, "http://127.0.0.1:" + str(http.server_port) + "/" + token


if __name__ == "__main__":
    from .store import Store

    path = Path(sys.argv[1])
    if not path.is_file():
        raise ValueError("missing lab db")
    http, url = server(Store(path), sys.argv[2])
    print(url, flush=True)
    http.serve_forever()
