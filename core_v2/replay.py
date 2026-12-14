"""Replay only previously obtained originals into a new, non-publishing volume."""

import hashlib, json, sys, resource, time
from pathlib import Path
from collections import Counter
from .daemon import initialize, crawl
from .store import Store
from .metrics import snapshot
from .readers import Reader


def run(history, folder, out, download=False):
    start = time.monotonic()
    entries = {}
    cache = Path(folder)
    reader = Reader()
    if download:
        cache.mkdir(mode=0o700, exist_ok=True)
    for row in Store(history, readonly=True).sql(
        "select item from jobs where historical=1 and state!='expired'"
    ):
        x = json.loads(row["item"])
        url = x["url"]
        tag = hashlib.sha256(url.encode()).hexdigest()
        file = cache / tag
        meta = file.with_suffix(".json")
        if download and not meta.exists():
            from urllib.parse import urlsplit

            host = urlsplit(url).hostname or ""
            if any(
                host == d or host.endswith("." + d)
                for d in ("facebook.com", "instagram.com", "x.com")
            ):
                continue
            try:
                code, body = reader.fetch(url)
            except Exception:
                code, body = 0, b""
            reader.seen.clear()
            if code == 200:
                file.write_bytes(body)
            meta.write_text(json.dumps(dict(url=url, status=code)))
        if not meta.exists():
            continue
        entries[url] = dict(
            id=tag,
            engine="B" if url.lower().endswith(".pdf") else "C",
            towns=[x["town"]] if x.get("town") else [],
            url=url,
        )

    class Offline:
        def fetch(self, url):
            path = cache / hashlib.sha256(url.encode()).hexdigest()
            info = json.loads(path.with_suffix(".json").read_text())
            if info["url"] != url:
                raise ValueError("cache")
            code = info["status"]
            return (
                code if isinstance(code, int) else 0,
                path.read_bytes() if code == 200 else b"",
            )

    out = Path(out)
    out.mkdir(mode=0o700, exist_ok=False)
    s = initialize(
        out / "core.db",
        "shadow",
        entries.values(),
        json.loads(Path("deploy/holds.json").read_text()),
    )
    crawl(s, Offline(), len(entries))
    results = [json.loads(r[0]) for r in s.sql("select result from runs")]
    metrics = snapshot(s, "all")["metrics"]
    print(
        json.dumps(
            dict(
                scope="offline replay",
                urls=len(results),
                useful=sum(bool(x.get("useful")) for x in results),
                bytes=sum(x.get("bytes", 0) for x in results),
                http=Counter(x["http"] for x in results),
                errors=Counter(x["error"] for x in results if x.get("error")),
                states=dict(s.sql("select state,count(*) from jobs group by state")),
                observations=s.sql("select count(*) from observations").fetchone()[0],
                metrics={
                    k: metrics[k]["value"]
                    for k in ("unique", "visible", "conversion", "latency")
                },
                elapsed=time.monotonic() - start,
                rss_kib=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
                storage=sum(p.stat().st_size for p in out.iterdir()),
            )
        )
    )


if __name__ == "__main__":
    run(*sys.argv[1:4], download=sys.argv[4:] == ["--read-authorized"])
