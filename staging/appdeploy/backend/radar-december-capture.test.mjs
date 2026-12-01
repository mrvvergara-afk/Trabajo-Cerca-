import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
import {test} from 'node:test';

const scheduler = await readFile(new URL('./trabajando-targeted.ts', import.meta.url), 'utf8');
const imports = await readFile(new URL('../../../appdeploy_staging/chatgpt-direct-import.ts', import.meta.url), 'utf8');
const territories = await readFile(new URL('../../../snapshots/1795575572924/shared/territories.ts', import.meta.url), 'utf8');
const placeList = territories.match(/export const PRIMARY_PLACES = (\[[^\n]+\]) as const;/)?.[1];
const ranker = scheduler.slice(scheduler.indexOf('const localSlugs='), scheduler.indexOf('export async function trabajandoTargetedHandler'));
const select = new Function('publicSourceAdapter', stripTypeScriptTypes(
  'const PRIMARY_PLACES='+placeList+';\n'+ranker
)+'\nreturn selectTargetedTasks;')((url) => /^\/trabajo\/\d{5,}/.test(new URL(url).pathname));
const marker = imports.match(/const sourceDeadline=String\(old\.sourceValidThrough\|\|''\);[\s\S]*?const validDeadline=[^;]+;/)?.[0];
const stillOpen = new Function('old','Date',marker+'\nreturn validDeadline;');
const sample = Date.parse('2026-12-01T14:00:00.000Z');
const dateAt = {parse:Date.parse,now:()=>sample};

test('prioritizes territorial requisitions and preserves a sitemap slot within the existing budget', () => {
  const root = 'https://www.trabajando.cl';
  const sitemap = root+'/sitemap.xml';
  const elsewhere = root+'/trabajo/6101111-operario-providencia';
  const similar = root+'/trabajo/6101112-operario-victoriano';
  const birth = root+'/trabajo/6142710-jefe-de-mantencion-nacimiento';
  const hamlet = root+'/trabajo/6101113-operario-capitan-pastene';
  assert.deepEqual(select(new Set([elsewhere,similar,birth,hamlet,sitemap])),[sitemap,birth,hamlet,elsewhere]);
  assert.deepEqual(select(new Set([elsewhere,similar,birth])),[birth,elsewhere,similar]);
});

test('a full queue drains vacancies before reading additional sitemap pages', () => {
  const root = 'https://www.trabajando.cl';
  const jobs = Array.from({length:801},(_,i)=>root+'/trabajo/'+(6100000+i)+'-operario');
  assert.deepEqual(select(new Set([root+'/sitemap.xml',...jobs])),jobs.slice(0,4));
});

test('territory reconciliation preserves original timestamp and calendar-date expiry', () => {
  assert.equal(stillOpen({sourceValidThrough:'2027-01-16T16:29:45.000Z'},dateAt),true);
  assert.equal(stillOpen({sourceValidThrough:'2026-12-01'},dateAt),true);
  assert.equal(stillOpen({sourceValidThrough:'2026-12-01T13:59:59.000Z'},dateAt),false);
  assert.equal(stillOpen({sourceValidThrough:'invalid'},dateAt),false);
});
