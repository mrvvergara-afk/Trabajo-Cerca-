import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const [officialExport, qaExport] = process.argv.slice(2);
if (!officialExport || !qaExport) throw Error('Indica los directorios del código oficial y del QA SDK aislado.');
const manifest = JSON.parse(readFileSync(new URL('./manifest.json', import.meta.url), 'utf8'));
const qa = JSON.parse(readFileSync(new URL('./manifest-qa.json', import.meta.url), 'utf8'));
const officialId = 'trabajo-cerca-laboratorio-3ojgro';
const qaId = 'trabajo-cerca-qa-sdk-aislado-lykn7b';
if (qa.appId !== qaId || qa.candidatePayloadSha256 !== manifest.payloadSha256 || qa.liveBaseline !== manifest.qaPreviousSnapshot || qa.sourceBaseline !== qa.liveBaseline)
  throw Error('El manifiesto de QA no corresponde a esta candidata ni al entorno autorizado.');

const sha256 = value => createHash('sha256').update(value).digest('hex');
const qaRoot = resolve(qaExport);
for (const [path, expected] of Object.entries(qa.liveBaselineFiles)) {
  if (sha256(readFileSync(resolve(qaRoot, path))) !== expected) throw Error('La base de QA difiere en ' + path);
}
if (JSON.parse(readFileSync(resolve(qaRoot, 'cron.json'), 'utf8')).length !== 0)
  throw Error('El QA SDK aislado debe conservar sus tareas programadas desactivadas.');

const officialPayload = JSON.parse(execFileSync(process.execPath,
  [fileURLToPath(new URL('./preparar.mjs', import.meta.url)), officialExport],
  { encoding: 'utf8', maxBuffer: 12 * 1024 * 1024 }));
if (officialPayload.app_id !== officialId) throw Error('La base oficial no corresponde a Trabajo Cerca.');

const change = new Map(officialPayload.files.map(file => [file.filename, file.content]));
const officialRoot = resolve(officialExport);
const textSource = /\.(?:css|html|js|json|mjs|svg|ts|tsx|txt|webmanifest|xml)$/;
const preserve = new Set(['appdeploy.auth-login.json', 'cron.json', 'public/robots.txt']);
const qaLinks = new Set(['index.html', 'public/sitemap.xml', 'backend/house-autonomy.ts',
  'src/backup-runner.ts', 'src/restore-rehearsal.ts', 'src/restore-rehearsal-proof.tsx', 'src/storage-audit.ts']);
const qaSource = path => {
  try { return readFileSync(resolve(qaRoot, path), 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return undefined; throw error; }
};
const paths = new Set(change.keys());
for (const entry of readdirSync(officialRoot, { withFileTypes: true, recursive: true })) {
  if (entry.isFile() && textSource.test(entry.name)) paths.add(relative(officialRoot, resolve(entry.parentPath, entry.name)));
}

const files = [];
for (const filename of [...paths].sort()) {
  if (preserve.has(filename)) continue;
  if (!/^(?:(?:backend|src|shared|public|marketing|scripts|tests)\/[\w./-]+|[\w.-]+)$/.test(filename) || filename.split('/').includes('..'))
    throw Error('Ruta fuera del paquete: ' + filename);
  let content = change.get(filename) ?? readFileSync(resolve(officialRoot, filename), 'utf8');
  if (filename === 'backend/index.ts') {
    const sourcePin = "reconcileManifestId:'a7425daf-c460-4d88-98fc-adfae0b807fd', ";
    if (content.split(sourcePin).length !== 4) throw Error('Cambió el manifiesto de conciliación de la candidata.');
    content = content.replaceAll(sourcePin, '');
    if (content.includes('/api/lab/') || content.includes('runIntegratedQa')) throw Error('La candidata incluye rutas de ensayo antiguas.');
  }
  if (filename === 'backend/house-metricool.ts') {
    const target = "METRICOOL_TARGET = 'prod'";
    if (!content.includes(target)) throw Error('Cambió el destino original de Metricool.');
    content = content.replace(target, "METRICOOL_TARGET = 'lab'");
  }
  if (qaLinks.has(filename)) content = content.replaceAll(officialId, qaId);
  if (content !== qaSource(filename)) files.push({ filename, content });
}

const payload = { app_id: qaId, app_name: 'Trabajo Cerca QA SDK aislado', app_type: 'frontend+backend',
  intent: 'Validar la candidata integrada en QA SDK aislado', model: 'chat', initiator: 'agent', type: 'test',
  files, deletePaths: qa.retiredQaModules, mcp_version: '2.13' };
for (const path of payload.deletePaths) {
  if (!/^backend\/[\w-]+\.ts$/.test(path) || paths.has(path) || qaSource(path) === undefined)
    throw Error('Módulo antiguo de QA ausente o incompatible: ' + path);
}
const serialized = JSON.stringify(payload);
if (sha256(serialized) !== qa.payloadSha256) throw Error('El paquete generado difiere del manifiesto de QA.');
process.stdout.write(serialized);
