"""Verify the accepted release, remove private material locally, install on a new host only."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import tarfile
import tempfile
import zipfile

BASE = "2c5daeab8efb851b544a2491da0788734ee8edc0"
ORIGINAL = "e76337833c98368211c58f7f8bc37ee07fe985a4c8aa1d65540c910e3d35b8a2"
IMAGE = "54cf8dca31bcb48b64aac2d89decb84385e401da2841a14cdf4382de8dccd5f4"
BLOB = "32127da4e3b3e1ea54f311f3a7624cecc404ced4c299c9bd9fd81cdb8455938e"
SEAL = "a907ed3f564e40f3510cf281eb87b289b19bf703ba0fd071301ce795192fe91c"
TAR = "tc-core-pilot3.tar.gz"
ROOT = Path("/opt/trabajo-cerca")
FILES = ["COMMIT.txt", TAR] + [
    "deploy/" + name
    for name in "Dockerfile Dockerfile.dockerignore compose.yaml example.env gateway.conf keys.py pilot.sh watch.service watch.timer".split()
]


def require(ok, reason):
    if not ok:
        raise SystemExit(reason)


def sha(stream):
    return hashlib.file_digest(stream, "sha256").hexdigest()


def verify(z):
    names = z.namelist()
    require(
        len(names) == len(set(names)) and set(FILES) <= set(names),
        "Inventario alterado",
    )
    require(z.read("COMMIT.txt").decode().strip() == BASE, "Commit incorrecto")
    hashes = {}
    for name in FILES:
        with z.open(name) as f:
            hashes[name] = sha(f)
    require(hashes[TAR] == BLOB, "Imagen comprimida incorrecta")
    seal = hashlib.sha256(json.dumps(hashes, sort_keys=True).encode()).hexdigest()
    require(seal == SEAL, "Inventario SHA256 incorrecto " + seal)
    with z.open(TAR) as data, tarfile.open(fileobj=data, mode="r|gz") as tar:
        manifest = None
        config = None
        for item in tar:
            if item.name == "manifest.json":
                manifest = json.load(tar.extractfile(item))
            if item.name == "blobs/sha256/" + IMAGE:
                raw = tar.extractfile(item).read()
                require(hashlib.sha256(raw).hexdigest() == IMAGE, "Digest incorrecto")
                config = json.loads(raw)
        require(
            manifest
            and len(manifest) == 1
            and manifest[0]["Config"] == "blobs/sha256/" + IMAGE
            and manifest[0]["RepoTags"] == ["tc-core:pilot3"],
            "Manifiesto incorrecto",
        )
        require(
            config
            and config["architecture"] == "amd64"
            and config["os"] == "linux"
            and config["config"]["User"] == "10001:10001",
            "Plataforma/usuario incorrecto",
        )


def run(*args, cwd=None):
    return subprocess.check_output(args, cwd=cwd, text=True).strip()


def install(z):
    require(
        os.geteuid() == 0
        and platform.machine() == "x86_64"
        and platform.system() == "Linux",
        "Requiere Linux AMD64 y root",
    )
    require(
        not ROOT.exists() and not Path("/etc/trabajo-cerca").exists(),
        "Solo primera instalación",
    )
    require(
        os.cpu_count() >= 2 and shutil.disk_usage("/opt").free >= 8 * 1024**3,
        "CPU o disco insuficiente",
    )
    require(
        int(Path("/proc/meminfo").read_text().split("MemTotal:")[1].split()[0])
        >= 1750000,
        "RAM insuficiente",
    )
    run("docker", "compose", "version")
    run("systemctl", "is-active", "docker")
    require(
        not run(
            "docker",
            "ps",
            "-aq",
            "--filter",
            "label=com.docker.compose.project=tc-shadow",
        ),
        "Proyecto existente",
    )
    require(
        not any(
            v.startswith("tc-shadow")
            for v in run("docker", "volume", "ls", "-q").splitlines()
        ),
        "Volúmenes existentes",
    )
    require(
        not any(
            k.startswith("TC_")
            or k.startswith("COMPOSE_")
            or k in ("DOCKER_HOST", "DOCKER_CONTEXT")
            for k in os.environ
        ),
        "Entorno no limpio",
    )
    require(
        run("docker", "context", "inspect", "--format", "{{.Endpoints.docker.Host}}")
        == "unix:///var/run/docker.sock",
        "Se requiere Docker local",
    )
    stage = Path(tempfile.mkdtemp(dir=ROOT.parent))
    for name in FILES:
        p = stage / name
        p.parent.mkdir(exist_ok=True)
        with z.open(name) as src, p.open("xb") as dst:
            shutil.copyfileobj(src, dst)
    (stage / "deploy/pilot.sh").chmod(0o700)
    stage.rename(ROOT)

    def pilot(cmd):
        return run("deploy/pilot.sh", cmd, cwd=ROOT)

    try:
        pilot("offline")
        status = json.loads(pilot("report"))
        require(
            status["profile"] == "shadow"
            and status["dispatches"] == 0
            and not any(status["runs"].values()),
            "Estado inicial inesperado",
        )
        cid = run(
            "docker",
            "ps",
            "-q",
            "--filter",
            "label=com.docker.compose.project=tc-shadow",
            "--filter",
            "label=com.docker.compose.service=core",
        )
        require(len(cid.splitlines()) == 1, "Servicio ambiguo")
        require(
            run("docker", "exec", cid, "cat", "/sys/fs/cgroup/memory.max")
            == "1468006400",
            "Límite RAM no aplicado",
        )
        require(
            run("docker", "exec", cid, "printenv", "TC_READS") == "off",
            "Lecturas activadas",
        )
        pilot("backup")
        pilot("timer")
        print("Sombra privada sin entradas. Día 1 pendiente.")
    except BaseException:
        subprocess.run(["deploy/pilot.sh", "stop"], cwd=ROOT)
        raise


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("archive", type=Path)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--prepare", type=Path)
    group.add_argument("--install", action="store_true")
    args = parser.parse_args()
    with args.archive.open("rb") as f:
        original = sha(f) == ORIGINAL
        with zipfile.ZipFile(f) as z:
            require(
                original or (set(z.namelist()) == set(FILES) and not args.prepare),
                "ZIP no reconocido",
            )
            verify(z)
            if args.prepare:
                with zipfile.ZipFile(args.prepare, "x") as dest:
                    for name in FILES:
                        with dest.open(name, "w") as dst, z.open(name) as src:
                            shutil.copyfileobj(src, dst)
                os.chmod(args.prepare, 0o600)
            if args.install:
                require(not original, "Preparar primero el archivo sin datos privados")
                install(z)
            else:
                print("Verificado", BASE, "original" if original else "servidor", IMAGE)


if __name__ == "__main__":
    main()
