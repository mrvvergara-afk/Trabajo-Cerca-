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
for name in ("port", "v99", "view", "kernel", "incremental", "incidents"):
    shutil.copy("core_v2/runtime/" + name + ".ts", target / "backend")
shutil.copy("appdeploy_staging_ui/src/core-v2-metrics.tsx", target / "src")


def adapt(path, imports, needle, change):
    p = target / path
    original = p.read_text()
    if original.count(needle) != 1:
        raise ValueError(path)
    p.write_text(imports + "\n" + original.replace(needle, needle + change, 1))


adapt(
    "backend/index.ts",
    "import {nativeReport} from './view'; import {projected} from './incremental';",
    "const applicationRouter = router({",
    """
  'GET /api/admin/core-v2/metrics': [requireAuth(), requireAdminEmailAllowlist(ADMIN_EMAILS), async ({query})=>{
    const window=String(query.window??'24h');
    if(!['24h','48h','7d','30d','all'].includes(window))return error('Período inválido',400);
    if(query.history==='1')return error('Archivo V2 no conectado al perfil nativo',503);
    try{
      const result=json(nativeReport(await projected(db,Date.now()/1000,window),window));
      result.headers={...result.headers,'Cache-Control':'private, no-store','Vary':'Authorization'};
      return result;
    }catch{return error('Indicadores nativos no disponibles',503)}
  }],""",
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
