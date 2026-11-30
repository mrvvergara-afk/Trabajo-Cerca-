import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import ts from 'typescript';

const scopedTables = [
  'growth_house_autonomy', 'growth_house_versions', 'growth_house_organic_metrics',
  'growth_house_organic_effects', 'municipal_open_recheck_state', 'territory_repair_audit',
  'growth_commercial_expansion_requests', 'motor_b_aux_queue', 'motor_c_local_candidates', 'radar_photo_contributions',
];
const readCalls = [];
globalThis.backupTestSdk = {
  db: {
    async list(table, options) {
      readCalls.push({ table, options });
      return { items: [{ id: 'current', __appdeploy_ddb_id: table + ':current', synthetic: true }] };
    },
  },
};
const mockModule = 'data:text/javascript,' + encodeURIComponent(`
  export const { db } = globalThis.backupTestSdk;
  export const storage = {};
  export const isAppDatabaseError = () => false;
  export const json = (data, status = 200) => ({ status, data });
  export const error = (message, status) => json({ message }, status);
`);
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@appdeploy/sdk') return { url: mockModule, shortCircuit: true };
    return next(specifier, context);
  },
});
const { adminBackupPage, backupTableAllowed } = await import('./admin-backup.ts');
test.after(() => hooks.deregister());

test('the enlarged backup scope exports application tables by physical key and excludes the credential table', async () => {
  const scope = await adminBackupPage({ body: { kind: 'scope' } });
  const { revision, tables } = scope.data;
  assert.equal(revision, 'application-backup-v5');
  assert.equal(scope.data.fullPlatformBackup, false);
  for (const table of scopedTables) {
    assert.ok(tables.includes(table), table);
    const page = await adminBackupPage({ body: { kind: 'table', table, revision } });
    assert.equal(page.status, 200);
    assert.equal(page.data.revision, revision);
    assert.equal(page.data.items[0].__appdeploy_ddb_id, table + ':current');
    assert.match(page.headers['Cache-Control'], /no-store/);
  }
  assert.ok(!tables.includes('growth_house_metricool'));
  assert.equal((await adminBackupPage({ body: { kind: 'table', table: 'growth_house_metricool', revision } })).status, 400);
  assert.equal((await adminBackupPage({ body: { kind: 'table', table: scopedTables[0], revision: 'application-backup-v4' } })).status, 409);
  assert.deepEqual(readCalls.map(call => call.table), scopedTables);
  assert.ok(readCalls.every(call => call.options.appdeploy_system_id === true));
});

test('all static table names used in SDK calls are covered or explicitly excluded', () => {
  const backend = new URL('./', import.meta.url);
  const tables = new Set();
  for (const name of readdirSync(backend).filter(file => file.endsWith('.ts'))) {
    const source = ts.createSourceFile(name, readFileSync(new URL(name, backend), 'utf8'), ts.ScriptTarget.Latest, true);
    const constants = new Map();
    for (const statement of source.statements.filter(ts.isVariableStatement)) {
      for (const { name, initializer } of statement.declarationList.declarations) {
        if (ts.isIdentifier(name) && initializer && ts.isStringLiteralLike(initializer)) constants.set(name.text, initializer.text);
      }
    }
    const visit = node => {
      if (ts.isCallExpression(node) && /^(db\.|db\.tx\.)(list|get|add|update|delete)$/.test(node.expression.getText(source))) {
        const name = node.arguments[0];
        if (name && ts.isStringLiteralLike(name)) tables.add(name.text);
        if (name && ts.isIdentifier(name) && constants.has(name.text)) tables.add(constants.get(name.text));
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  assert.ok(tables.size >= 98);
  assert.equal(tables.has('growth_house_metricool'), true);
  tables.delete('growth_house_metricool');
  assert.deepEqual([...tables].filter(table => !backupTableAllowed(table)).sort(), []);
});
