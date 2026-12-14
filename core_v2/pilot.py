"""Local operational measurements, no cloud API or billing credentials."""

import hashlib, os, time, shutil, json, tempfile
from pathlib import Path
from .metrics import observe


def upload(folder, token, stream, length):
    if not 0 < length <= 8388608:
        raise ValueError("size")
    data = stream.read(length)
    if len(data) != length or hashlib.sha256(data).hexdigest() != token:
        raise ValueError("digest")
    if not data.startswith((b"%PDF", b"\x89PNG", b"\xff\xd8")):
        raise ValueError("format")
    with tempfile.NamedTemporaryFile(dir=folder) as temp:
        temp.write(data)
        temp.flush()
        os.fsync(temp.fileno())
        target = folder / token
        try:
            os.link(temp.name, target)
        except FileExistsError:
            if (
                target.is_symlink()
                or hashlib.sha256(target.read_bytes()).hexdigest() != token
            ):
                raise ValueError("conflict")
    return dict(sha256=token, bytes=length)


def sample(s, root, backup, healthy):
    now = s.now()
    disk = shutil.disk_usage(root)
    values = dict(storage_pct=100 * disk.used / disk.total, service_up=int(healthy))
    for path, key in [
        ("memory.current", "memory_bytes"),
        ("memory.peak", "memory_peak_bytes"),
    ]:
        f = Path("/sys/fs/cgroup") / path
        if f.exists():
            values[key] = int(f.read_text())
    status = Path("/sys/fs/cgroup/cpu.stat")
    if status.exists():
        us = int(status.read_text().split("usage_usec ")[1].split()[0])
        previous = s.sql("select at from ticks where name='cpu'").fetchone()
        last = s.sql("select at from ticks where name='sample'").fetchone()
        if previous and last and 0 < now - last[0] <= 150 and us >= previous[0]:
            values["cpu_pct"] = 100 * (us - previous[0]) / 1e6 / (now - last[0])
        with s.tx():
            s.sql("insert or replace into ticks values('cpu',?)", (us,))
            s.sql("insert or replace into ticks values('sample',?)", (now,))
    net = Path("/proc/net/dev")
    if net.exists():
        rows = [
            line.split(":")[1].split()
            for line in net.read_text().splitlines()[2:]
            if line.split(":")[0].strip() != "lo"
        ]
        if rows:
            values["network_bytes"] = sum(int(r[0]) + int(r[8]) for r in rows)
    stamps = [
        p.stat().st_mtime
        for p in backup.glob("core-*.sha256")
        if p.with_suffix(".db").is_file()
    ]
    if stamps:
        values["backup_age_hours"] = max(0, now - max(stamps)) / 3600
    starts = s.sql("select at from ticks where name='starts'").fetchone()
    if starts:
        values["service_restarts"] = starts[0] - 1
    if os.getenv("TC_MONTH_USD"):
        values["monthly_estimate_usd"] = float(os.environ["TC_MONTH_USD"])
    values["resource_alarm"] = int(
        not healthy
        or values["storage_pct"] >= 75
        or values.get("memory_bytes", 0) >= 1200 * 1024**2
        or values.get("backup_age_hours", 26) > 25
        or values.get("cpu_pct", 0) > 180
    )
    for name, value in values.items():
        observe(s, str(now), now, "infra", name, value, values)
    return values
