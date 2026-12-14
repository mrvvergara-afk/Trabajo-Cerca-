"""Assemble a private, offline working copy. No credentials or deployment."""

from pathlib import Path
import shutil, sys, json, hashlib

root, target = map(Path, sys.argv[1:3])
if target.exists() or root.resolve() in target.resolve().parents:
    raise ValueError("new destination required")
manifest = json.loads(Path("docs/reengineering/V99_MANIFEST.json").read_text())
for f in manifest["backend"] + manifest["support"]:
    if (
        hashlib.sha256((root / f["path"]).read_bytes().rstrip(b"\r\n")).hexdigest()
        != f["sha256_without_final_newlines"]
    ):
        raise ValueError("snapshot mismatch " + f["path"])
target.mkdir(mode=0o700)
for folder in ["backend", "shared", "src", "marketing"]:
    shutil.copytree(root / folder, target / folder)
shutil.copy("deploy/core-link.ts", target / "backend")
direct = target / "backend/chatgpt-direct-import.ts"
text = direct.read_text()
for old, new in [
    (
        "function directChatGPTImport(body:unknown)",
        "function directChatGPTImport(body:unknown, core?:{id:string;fingerprint:string;receipt:string;expiresAt:string})",
    ),
    (
        "let savedRows:Array<string|null>;",
        """if(core)Object.assign(rec,{sourceProducer:'core_v2',expiresAt:core.expiresAt,discoveredBy:'core_v2',verificationMethod:'core_v2',verificationReason:'Core V2'});
    let savedRows:Array<string|null>;""",
    ),
    (
        "db.tx.add('radar_jobs',[rec]),",
        "db.tx.add('radar_jobs',[rec]),\n        ...(core?[db.tx.add('tc_core_receipts',[{...core,public_id:id}])]:[]),",
    ),
]:
    if text.count(old) != 1:
        raise ValueError("importer drift")
    text = text.replace(old, new)
direct.write_text(text)
shutil.copy("appdeploy_staging_ui/src/core-v2-metrics.tsx", target / "src")


def adapt(path, imports, needle, change):
    p = target / path
    original = p.read_text()
    if original.count(needle) != 1:
        raise ValueError(path)
    p.write_text(imports + "\n" + original.replace(needle, needle + change, 1))


adapt(
    "backend/index.ts",
    "import {coreMetrics,link} from './core-link';",
    "const applicationRouter = router({",
    """
  'GET /api/admin/core-v2/metrics': [requireAuth(), requireAdminEmailAllowlist(ADMIN_EMAILS), coreMetrics],
  'POST /v2/offers/:id':[link('POST','/v2/offers/')],
  'GET /v2/receipts/:id':[link('GET','/v2/receipts/')],
  'GET /v2/catalog':[link('GET','/v2/catalog')],
  'GET /v2/version':[link('GET','/v2/version')],
  'GET /listings/:id':[link('GET','/listings/')],""",
)
for file, needle, label in [
    ("administrator-access", "<h3>Resumen</h3>", "Administración"),
    (
        "executive-control-center",
        'aria-label="Centro de Control de Trabajo Cerca"\n    >',
        "Ejecutivo",
    ),
]:
    adapt(
        "src/" + file + ".tsx",
        "import {CoreMetrics} from './core-v2-metrics';\nconst loadNative=async (path:string)=>(await api.get(path)).data;",
        needle,
        '\n<CoreMetrics nativeOnly load={loadNative} view="' + label + '"/>',
    )
