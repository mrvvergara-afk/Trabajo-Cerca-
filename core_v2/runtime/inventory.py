"""Compare a privately retrieved AppDeploy snapshot with the pinned Git tree."""

import hashlib, json, subprocess, sys
from pathlib import Path

BASE = "7d7f3a74cbbffb090eee44e8a26416ba59cdb576"


def sha(data):
    return hashlib.sha256(data.rstrip(b"\r\n")).hexdigest()


def manifest(root):
    files = subprocess.check_output(
        ["git", "ls-tree", "-r", "--name-only", BASE], text=True
    ).splitlines()
    rows = []
    for path in sorted(root.glob("backend/*.ts")):
        name = path.name
        candidates = [
            p
            for p in files
            if Path(p).name == name
            and p.startswith(
                ("appdeploy_staging/", "appdeploy_staging_backend/", "backend/")
            )
        ]
        matches = [
            p
            for p in candidates
            if sha(subprocess.check_output(["git", "show", BASE + ":" + p]))
            == sha(path.read_bytes())
        ]
        rows.append(
            dict(
                path="backend/" + name,
                sha256_without_final_newlines=sha(path.read_bytes()),
                state="match" if matches else "different" if candidates else "missing",
                github=candidates,
                other_copies=[
                    p for p in files if Path(p).name == name and p not in candidates
                ],
            )
        )
    if len(rows) != 73:
        raise ValueError("expected 73 backend files")
    return dict(
        app="trabajo-cerca-laboratorio-3ojgro",
        snapshot="1797036931742",
        version="v99",
        base=BASE,
        backend=rows,
        support=[
            dict(
                path=str(p.relative_to(root)),
                sha256_without_final_newlines=sha(p.read_bytes()),
            )
            for p in sorted(root.rglob("*"))
            if p.is_file()
            and (
                p.relative_to(root).parts[0] in ("src", "shared", "marketing")
                or p.name in ("cron.json", "package.json")
            )
        ],
    )


if __name__ == "__main__":
    print(json.dumps(manifest(Path(sys.argv[1])), indent=2))
