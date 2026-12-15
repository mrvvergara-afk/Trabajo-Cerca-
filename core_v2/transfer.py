"""Pull Gemini from its authorized Git remote or accept a fresh approved ChatGPT export."""

import json, os, subprocess, sys, tempfile
from pathlib import Path
from .producer import submit
from .store import digest


def gemini():
    remote = "https://github.com/mrvvergara-afk/motor-rastreo-gemini.git"
    with tempfile.TemporaryDirectory() as repo:

        def git(*args):
            return subprocess.check_output(
                ["git", "-C", repo, *args],
                timeout=90,
                env=dict(os.environ, GIT_TERMINAL_PROMPT="0"),
            )

        git("init", "-q")
        git(
            "fetch",
            "--quiet",
            "--filter=blob:none",
            "--depth=1",
            remote,
            "refs/heads/main",
        )
        rev = git("rev-parse", "FETCH_HEAD").decode().strip()
        payload = json.loads(
            git("show", rev + ":output/trabajo_cerca_review_queue_v2.json")
        )
    return rev, principal(payload)


def principal(payload):
    if payload["metadata"]["schema_version"] != "gemini_review_v2":
        raise ValueError("schema")
    rows = (
        payload["catalogo_principal_confirmadas"]
        + payload["catalogo_principal_pendientes"]
    )
    if not rows:
        raise ValueError("empty producer")
    return rows


def handoff(engine, rows, origin, key):
    for pos in range(0, len(rows), 100):
        part = rows[pos : pos + 100]
        yield submit(engine, digest(part), part, origin, key)


if __name__ == "__main__":
    engine = sys.argv[1]
    if engine == "GEMINI":
        ref, rows = gemini()
    elif engine == "CHATGPT":
        from automation.stage_chatgpt_handoff import prepare

        _, batch, _ = prepare(
            json.load(sys.stdin),
            json.loads(Path("automation/chatgpt_ready/index.json").read_text()),
        )
        ref, rows = batch["batch_id"], batch["offers"]
    else:
        raise ValueError("engine")
    review = False
    for ack in handoff(
        engine, rows, os.environ["TC_ORIGIN"], os.environ["TC_ENGINE_KEY"]
    ):
        print(
            json.dumps(
                dict(
                    source=ref,
                    run=ack["run"],
                    state=ack["state"],
                    items=ack["result"]["items"],
                    errors=ack["result"]["errors"],
                )
            )
        )
        review |= ack["state"] != "processed"
    sys.exit(2 if review else 0)
