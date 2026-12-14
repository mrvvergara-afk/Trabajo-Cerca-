"""Private lab only. Feed originals to local shadow over verified TLS."""

import sys, hashlib, json, time, requests, os
from pathlib import Path

folder, cache, details = map(Path, sys.argv[1:4])
keys = json.loads((folder / "keys.json").read_text())


def call(role, method, path, expected=200, **kwargs):
    time.sleep(0.21)
    r = requests.request(
        method,
        "https://localhost:18443" + path,
        headers={"Authorization": "Bearer " + keys[role]},
        timeout=20,
        verify=str(folder / "fullchain.pem"),
        allow_redirects=False,
        **kwargs
    )
    assert r.status_code == expected, (r.status_code, path)
    return r.json()


call("C", "GET", "/api/admin/core-v2/metrics", 403)
jobs = []
for f in cache.glob("*.json"):
    data = json.loads(f.read_text())
    file = f.with_suffix("")
    if not file.exists() or not file.read_bytes().startswith(b"%PDF"):
        continue
    body = file.read_bytes()
    sha = hashlib.sha256(body).hexdigest()
    path = "/v2/document/" + sha
    call("C", "PUT", path, 403, data=b"%PDF-bad")
    call("B", "PUT", path, 400, data=b"%PDF-bad")
    for _ in range(2):
        assert call("B", "PUT", path, data=body)["sha256"] == sha
    jobs.append(
        (
            "B",
            dict(
                url=data["url"],
                kind="pdf",
                authorized=True,
                status=200,
                document_sha256=sha,
            ),
        )
    )
for f in details.glob("*.json"):
    url = json.loads(f.read_text())["url"]
    if url.endswith(("3946561", "3946495")):
        jobs.append(
            ("C", dict(url=url, html=f.with_suffix("").read_text(), status=200))
        )
pending = set()
for role, item in jobs:
    run = hashlib.sha256(item["url"].encode()).hexdigest()
    a = call(role, "POST", "/v2/input/" + role, json=dict(run=run, items=[item]))
    pending.add((role, run))
print("inputs", len(pending), flush=True)
until = time.time() + 440
while pending and time.time() < until:
    for role, run in list(pending):
        r = call(role, "GET", "/v2/status/" + role + "?run=" + run)
        if r["state"] == "queued":
            continue
        assert r["state"] == "processed" and not r["result"]["errors"], r["state"]
        pending.remove((role, run))
    if pending:
        time.sleep(2)
assert not pending
for w in ("24h", "48h", "7d", "30d", "all"):
    data = call("metrics", "GET", "/api/admin/core-v2/metrics?window=" + w)
    m = data["metrics"]
    assert (
        data["environment"] == "shadow"
        and m["visible"]["value"] is None
        and m["conversion"]["value"] is None
    )
    print(
        w,
        {
            k: m[k]["value"]
            for k in (
                "unique",
                "ready",
                "documents_read",
                "service_restarts",
                "storage_pct",
                "resource_alarm",
            )
        },
    )
