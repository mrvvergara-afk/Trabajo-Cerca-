"""Optional local acceptance using archived producer rows plus an authorized public detail."""

from concurrent.futures import ThreadPoolExecutor
import hashlib, json, sys, tempfile, subprocess, os, time
from pathlib import Path
import requests
from .producer import submit


def test(gemini, original):
    def read(path):
        return json.loads(Path(path).read_text())

    batch = read("automation/chatgpt_ready/index.json")["batches"][0]["file"]
    g = read(gemini)
    url = read(original + ".json")["url"]
    assert hashlib.sha256(url.encode()).hexdigest() == Path(original).name
    data = dict(
        A=read("automation/motor_a_review/pending.json")["items"][0],
        B=read("automation/motor_d_review/radar_ocr_pending.json")["items"][0],
        C=dict(url=url, html=Path(original).read_text(errors="replace"), status=200),
        D=read("automation/motor_d_discovery/territorial_daily.json")["candidates"][0],
        CHATGPT=read("automation/chatgpt_ready/" + batch)["offers"][0],
        GEMINI=(
            g["catalogo_principal_confirmadas"] + g["catalogo_principal_pendientes"]
        )[0],
    )
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp) / "documents"
        folder.mkdir()
        for doc in read("automation/motor_d_review/radar_ocr_pending.json")["items"]:
            file = (
                Path(original).parent / hashlib.sha256(doc["url"].encode()).hexdigest()
            )
            if (
                file.is_file()
                and hashlib.sha256(file.read_bytes()).hexdigest()
                == doc.get("document_sha256")
                and file.read_bytes().startswith(b"%PDF")
            ):
                (folder / doc["document_sha256"]).write_bytes(file.read_bytes())
                data["B"] = dict(doc, authorized=True, status=200, kind="pdf")
                break
        keys = tmp + "/keys"
        subprocess.run([sys.executable, "deploy/keys.py", keys], check=True)
        secret = read(keys)
        origin = "http://127.0.0.1:18878"
        env = dict(
            os.environ,
            TC_BIND="127.0.0.1",
            TC_HTTP_PORT="18878",
            TC_MODE="shadow",
            TC_READS="off",
            TC_KEYS=keys,
            TC_ROOT=tmp,
            TC_BACKUP=tmp,
        )

        def send(e):
            return submit(e, "archive", [data[e]], origin, secret[e], 180 if e == "B" else 20)

        previous = None
        for step in range(2):
            child = subprocess.Popen([sys.executable, "-m", "core_v2.daemon"], env=env)
            try:
                for _ in range(60):
                    if child.poll() is not None:
                        raise RuntimeError("daemon")
                    try:
                        if requests.get(origin + "/health", timeout=2).ok:
                            break
                    except requests.ConnectionError:
                        pass
                    time.sleep(0.2)
                else:
                    raise TimeoutError("health")
                with ThreadPoolExecutor(6) as pool:
                    results = list(pool.map(send, data))
                print(
                    {
                        r["engine"]: [
                            r["state"],
                            [j["state"] for j in r["result"]["outcomes"][0]["jobs"]],
                        ]
                        for r in results
                    }
                )
                if previous:
                    assert results == previous
                previous = results
                m = requests.get(
                    origin + "/api/admin/core-v2/metrics?window=all",
                    headers={"Authorization": "Bearer " + secret["metrics"]},
                    timeout=5,
                ).json()
                assert (
                    m["environment"] == "shadow"
                    and m["metrics"]["visible"]["value"] is None
                )
                print(
                    "observations",
                    {e: m["groups"]["engine/" + e].get("observations") for e in data},
                )
                assert all(m["groups"]["engine/" + e].get("observations") for e in data)
            finally:
                child.terminate()
                child.wait(timeout=30)


if __name__ == "__main__":
    test(*sys.argv[1:])
