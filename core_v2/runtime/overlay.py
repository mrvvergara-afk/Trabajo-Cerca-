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
shutil.copy("deploy/portal-evidence.ts",target/"backend")
verifier=target/"backend/public-source-verifier.ts"
raw=verifier.read_text()
marker="  const all = postings(raw);"
place_marker="obras? en ejecuci"
if raw.count(place_marker)!=1:raise ValueError("worksite drift")
raw=raw.replace(place_marker,"integrarse a (?:su|nuestro) equipo de trabajo en|"+place_marker)
if raw.count(marker)!=1:raise ValueError("public verifier drift")
verifier.write_text("import {ctReview} from './portal-evidence';\n"+raw.replace(marker,"  const ct=ctReview(finalUrl,raw);if(ct)return ct;\n"+marker))
direct = target / "backend/chatgpt-direct-import.ts"
text = direct.read_text()
for old, new in [
    (
        "function directChatGPTImport(body:unknown)",
        "function directChatGPTImport(body:unknown, core?:{id:string;fingerprint:string;receipt:string;expiresAt:string})",
    ),
    (
        "let savedRows:Array<string|null>;",
        """if(core)Object.assign(rec,{coreRevision:0,coreIdentity:core.id,sourceProducer:'core_v2',expiresAt:core.expiresAt,discoveredBy:'core_v2',verificationMethod:'core_v2',verificationReason:'Core V2'});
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
direct.write_text(
    text.replace("function parse(value:unknown", "export function parse(value:unknown")
)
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
  'POST /v2/changes/:id':[link('POST','/v2/changes/')],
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

# Only the private, integrity-checked copy is patched. No effect on the existing producer workflows.
shutil.copy("deploy/change.ts", target / "backend")
shutil.copy("deploy/forward.ts", target / "backend")


def hook(file, edits):
    path = target / "backend" / (file + ".ts")
    source = path.read_text()
    for needle, patch in edits:
        if source.count(needle) != 1:
            raise ValueError(file + " drift: " + needle)
        source = source.replace(needle, patch)
    path.write_text("import {shadow} from './forward';\n" + source)


hook(
    "free-public-sources",
    [
        (
            "const handoffRecord=",
            "await shadow('A',bcHandoff.map(x=>({url:x.url,source:'free-public-sources'})));\n const handoffRecord=",
        )
    ],
)
hook(
    "motor-b-independent",
    [
        (
            "const document=await extractBDocument(url,bytes,mime);",
            "await shadow('B',[{url}],bytes);\n const document=await extractBDocument(url,bytes,mime);",
        ),
        (
            "const candidate=analyze(job.url,job.source,body,now);",
            "const candidate=analyze(job.url,job.source,body,now);await shadow('B',[{url:job.url,source:job.source,html:body,status:200}]);",
        ),
    ],
)
hook(
    "motor-c-independent",
    [
        (
            "const page=(await detail.text()).slice(0,140000);",
            "const page=(await detail.text()).slice(0,140000);await shadow('C',[{url,html:page,status:200,source:name}]);",
        )
    ],
)
hook(
    "motor-gemini-github-pull",
    [
        (
            "const normalized=records.map",
            "await shadow('GEMINI',records.map((r:any)=>({url_directa:r?.url_directa||r?.url,cargo:r?.cargo,empresa:r?.empresa,comuna_real:r?.comuna_real,fecha_publicacion:r?.fecha_publicacion})));\n const normalized=records.map",
        )
    ],
)
gem = target / "backend/motor-gemini-github-pull.ts"
gem.write_text(
    gem.read_text().replace("MOTOR_C_GITHUB_READ_TOKEN", "TC_GEMINI_CONTENTS_READ")
)
hook(
    "chatgpt-auto-import",
    [
        (
            "const output=await directChatGPTImport",
            "await shadow('CHATGPT',offers.map(x=>({url_original:x.url_original,empresa:x.empresa,cargo:x.cargo,comunas:x.comunas,fecha_publicacion:x.fecha_publicacion})));\n const output=await directChatGPTImport",
        )
    ],
)
hook(
    "motor-d-auto-import",
    [
        (
            "import { directChatGPTImport }",
            "import { directChatGPTImport, parse as parseCoreBatch }",
        ),
        (
            "let quarantinedCount=0;",
            "const invalid:string[]=[];let quarantinedCount=0;",
        ),
        (
            "const expired:Result[]=[];",
            """if(offers.some(x=>!x||typeof x!=='object'||typeof x.id_fuente!=='string'||!x.id_fuente.trim())||new Set(offers.map(x=>x.id_fuente)).size!==offers.length){invalid.push(batchId);quarantinedCount++;continue;}
            const expired:Result[]=[];""",
        ),
        (
            "const output=current.length ?",
            """await shadow('D',current.map(x=>({url:x.url_original,title:x.cargo,employer:x.empresa,work_commune:Array.isArray(x.comunas)?x.comunas[0]:null,date_source:x.fecha_publicacion,deadline:x.fecha_cierre})));
      const rejected=current.filter(x=>!parseCoreBatch([x],false));
      for(const x of rejected){
        expired.push({id:String(x.id_fuente),status:'validation_rejected'});
        current.splice(current.indexOf(x),1);
      }
      if(current.length&&!parseCoreBatch(current,false)){
        invalid.push(batchId);quarantinedCount++;console.warn('D_INVALID_BATCH',batchId);continue;
      }
      const output=current.length ?""",
        ),
        ("'already_imported_id','expired','review_expired'", "'already_imported_id','expired','review_expired','validation_rejected'"),
        ("const accepted=results.filter(x=>!['expired','review_expired']", "const accepted=results.filter(x=>!['expired','review_expired','validation_rejected']"),
        ("const known=results.length-accepted;", "const known=results.length-accepted-rejected.length;"),
        ("accepted,known,results,status:", "accepted,known,rejected:rejected.length,results,status:"),
        ("return recordStatus('imported_waiting_for_feed',{batchId,accepted,known});","return recordStatus(rejected.length?'validation_rejected':'imported_waiting_for_feed',{batchId,accepted,known,rejected:rejected.length});"),
        ("if(item.status==='expired'||item.status==='review_expired')","if(item.status==='expired'||item.status==='review_expired'||item.status==='validation_rejected')"),
        ("const expected=(batch.results||[]).filter(x=>!['expired','review_expired']", "const expected=(batch.results||[]).filter(x=>!['expired','review_expired','validation_rejected']"),
        ("if(output.statusCode!==200)return", "if(output.statusCode===400){invalid.push(batchId);quarantinedCount++;continue;}if(output.statusCode!==200)return"),
        ("for(const entry of batches as Array<Record<string,unknown>>){","batchLoop: for(const entry of batches as Array<Record<string,unknown>>){"),
        ("return recordStatus('invalid_ocr_authorization',{batchId});","{invalid.push(batchId);quarantinedCount++;continue batchLoop;}"),
        ("return recordStatus('ocr_document_changed_or_unavailable',{batchId});","{invalid.push(batchId);quarantinedCount++;continue batchLoop;}"),
        (
            "// A quiet index",
            "if(invalid.length)return recordStatus('import_error',{invalid,quarantinedCount,reason:'preflight'});\n    // A quiet index",
        ),
    ],
)
# v99 schedules fastBCPipelineHandler. The independent exports are not the scheduled workers.
hook("shadow-pdf",[
    ("offset+=chunk.length;}","offset+=chunk.length;}\n          if(bytes[0]===37||bytes[0]===137||bytes[0]===255)await shadow('B',[{url}],bytes);")
])
hook("fast-bc-html",[
    ("const page=await fetchPublicPage(url,url);","const page=await fetchPublicPage(url,url);\n  if(!page.error && page.status===200 && page.url===url)await shadow('C',[{url,html:page.raw.slice(0,350000),status:200}]);")
])
