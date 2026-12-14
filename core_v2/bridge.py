"""Single-offer transport. An uncertain dispatch may only query a receipt."""

import hashlib, hmac, json, time
from urllib.parse import urlsplit
import requests
from .runtime.catalog import pages


def signature(key, method, path, at, body):
    return hmac.new(
        key.encode(),
        f"{method}\n{path}\n{at}\n{hashlib.sha256(body).hexdigest()}".encode(),
        hashlib.sha256,
    ).hexdigest()


class Client:
    def __init__(self, url, key):
        parsed = urlsplit(url)
        if (
            parsed.scheme != "http"
            or parsed.hostname != "127.0.0.1"
            or parsed.username
            or parsed.path
            or len(key) < 32
        ):
            raise ValueError("only local isolated receiver enabled")
        self.url = url
        self.key = key

    def call(self, path, payload=None):
        method = "POST" if payload is not None else "GET"
        body = (
            json.dumps(
                payload, ensure_ascii=False, sort_keys=True, separators=(",", ":")
            ).encode()
            if payload is not None
            else b""
        )
        at = str(int(time.time()))
        headers = {
            "X-Core-Time": at,
            "X-Core-Signature": signature(self.key, method, path, at, body),
            "Content-Type": "application/json",
        }
        try:
            with requests.Session() as session:
                session.trust_env = False
                res = session.request(
                    method,
                    self.url + path,
                    data=body,
                    headers=headers,
                    allow_redirects=False,
                    timeout=8,
                )
                if res.status_code != 200:
                    raise ConnectionError("http " + str(res.status_code))
                return res.json()
        except (requests.RequestException, ValueError) as exc:
            raise ConnectionError("transport") from exc

    def publish(self, s, limit=25):
        for _ in range(limit):
            job = s.claim(("sent", "ready"))
            if not job:
                break

            def transport(k, x):
                if job["state"] == "sent":
                    return self.call("/v2/receipts/" + k)
                return self.call("/v2/offers/" + k, dict(id=k, offer=x))

            s.send(job, transport)

    def reconcile(self, s):
        try:
            capture = self.call("/v2/catalog")
            capture["details"] = {
                row[0]: self.call("/listings/" + row[0])
                for row in s.sql(
                    "select public_id from delivery join jobs using(id) where state in ('received','visible')"
                )
            }
            capture["manifestAfter"] = self.call("/v2/version")["manifestId"]
            ok = s.reconcile(pages(s, capture))
        except (ConnectionError, KeyError, ValueError, TypeError):
            ok = False
        with s.tx():
            s._event(
                None, "catalog_ok" if ok else "catalog_error", "public detail", s.now()
            )
        return ok
