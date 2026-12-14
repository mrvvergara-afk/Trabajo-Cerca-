"""Verified online SQLite copy. Restore only into a new file."""

import hashlib
import sqlite3
import sys
from pathlib import Path


def copy(source, dest, expected=None):
    src = Path(source).resolve(strict=True)
    target = Path(dest)
    if expected and hashlib.sha256(src.read_bytes()).hexdigest() != expected:
        raise ValueError("backup checksum mismatch")
    target.touch(mode=0o600, exist_ok=False)
    original = sqlite3.connect(src.as_uri() + "?mode=ro", uri=True)
    replica = sqlite3.connect(target)
    try:
        original.backup(replica)
        if (
            replica.execute("pragma integrity_check").fetchall() != [("ok",)]
            or replica.execute("pragma foreign_key_check").fetchall()
        ):
            raise ValueError("invalid copy")
        replica.execute("select count(*) from events").fetchone()
    finally:
        replica.close()
        original.close()
    return hashlib.sha256(target.read_bytes()).hexdigest()


if __name__ == "__main__":
    print(copy(*sys.argv[1:]))
