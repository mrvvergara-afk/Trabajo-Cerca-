"""Producer-side delivery of an existing run. No new crawl or external AI call."""

import json, time, os, sys
from urllib.parse import urlsplit
import requests
from .metrics import ENGINES
from .store import digest


def submit(engine, run, items, origin, key, timeout=90):
    p = urlsplit(origin)
    if (
        engine not in ENGINES
        or len(key) < 32
        or not p.hostname
        or p.username
        or p.path
        or p.query
        or p.fragment
        or not (p.scheme == "https" or p.scheme == "http" and p.hostname == "127.0.0.1")
    ):
        raise ValueError("private gateway")
    payload = dict(run=run, items=items)
    until = time.monotonic() + timeout
    with requests.Session() as session:
        session.trust_env = False
        while time.monotonic() < until:
            try:
                response = session.post(
                    origin + "/v2/input/" + engine,
                    json=payload,
                    headers={"Authorization": "Bearer " + key},
                    timeout=10,
                    allow_redirects=False,
                )
            except (requests.Timeout, requests.ConnectionError):
                time.sleep(3)
                continue
            if response.status_code != 200:
                raise ValueError("input HTTP " + str(response.status_code))
            ack = response.json()
            if (ack["engine"], ack["run"], ack["fingerprint"]) != (
                engine,
                run,
                digest(items),
            ):
                raise ValueError("ack mismatch")
            if ack["state"] in ("processed", "review") and ack.get("result"):
                return ack
            time.sleep(3)
    raise TimeoutError("unknown state, resume same run and payload")


if __name__ == "__main__":
    data = json.load(sys.stdin)
    result = submit(
        sys.argv[1],
        data["run"],
        data["items"],
        os.environ["TC_ORIGIN"],
        os.environ["TC_ENGINE_KEY"],
    )
    print(json.dumps(result))
    sys.exit(0 if result["state"] == "processed" else 2)
