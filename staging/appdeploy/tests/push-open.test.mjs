import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const worker = readFileSync(process.argv[2], 'utf8');
const app = 'https://trabajo-cerca.test/';

function loadWorker({ windows = [], scope = app } = {}) {
  const listeners = new Map();
  const shown = [];
  const opened = [];
  const self = {
    registration: {
      scope,
      async showNotification(title, options) { shown.push({ title, options }); },
    },
    clients: {
      async matchAll() { return windows; },
      async openWindow(url) { opened.push(url); },
    },
    addEventListener(name, listener) { listeners.set(name, listener); },
  };
  runInNewContext(worker, { self, URL });
  async function dispatch(name, data) {
    let task;
    listeners.get(name)({ ...data, waitUntil(value) { task = value; } });
    assert.ok(task, 'the service worker must keep the operation alive');
    await task;
  }
  return { shown, opened, dispatch };
}

test('a new remote notification has the app logo, body and offer link', async () => {
  const messages = [];
  const state = loadWorker({ windows: [
    { visibilityState: 'visible', postMessage: p => messages.push(p) },
    { visibilityState: 'hidden', postMessage: () => assert.fail('hidden client') },
  ] });
  await state.dispatch('push', { data: { json: () => ({
    notification: { title: 'Nueva oferta en Angol', body: 'Operador' },
    data: { url: '/?place=Angol&new=1', kind: 'job_offer' },
    messageId: 'fcm-123',
  }) } });
  assert.equal(state.shown.length, 1);
  const [{ title, options }] = state.shown;
  assert.equal(title, 'Nueva oferta en Angol');
  assert.equal(options.body, 'Operador');
  assert.equal(options.icon, app + 'tc-brand-20261126-v6-192.png');
  assert.equal(options.data.url, app + '?place=Angol&new=1');
  assert.equal(options.tag, 'tc-push-fcm-123');
  assert.equal(messages[0].kind, 'job_offer');
  assert.equal(messages[0].type, 'TC_PUSH_RECEIVED');
});

test('touching a notification launches the app if there is no active window', async () => {
  const state = loadWorker();
  let closed = false;
  await state.dispatch('notificationclick', { notification: {
    data: { url: '/?place=Angol&new=1' }, close() { closed = true; },
  } });
  assert.equal(closed, true);
  assert.deepEqual(state.opened, [app + '?place=Angol&new=1']);
});

test('the local diagnostic notification focuses the current app without reloading', async () => {
  let focuses = 0;
  const state = loadWorker({ windows: [{
    url: app + '?listing=123',
    async focus() { focuses++; },
    async navigate() { assert.fail('must not navigate away from what is open'); },
  }] });
  await state.dispatch('notificationclick', { notification: { close() {} } });
  assert.equal(focuses, 1);
  assert.equal(state.opened.length, 0);
});

test('a different offer uses the existing app window and focuses it', async () => {
  const events = [];
  const state = loadWorker({ windows: [{
    url: app,
    async navigate(url) {
      events.push(url);
      return { async focus() { events.push('focus'); } };
    },
  }] });
  await state.dispatch('notificationclick', { notification: {
    data: { url: '/?listing=abc' }, close() {},
  } });
  assert.deepEqual(events, [app + '?listing=abc', 'focus']);
  assert.equal(state.opened.length, 0);
});

test('missing or foreign destinations fall back to the app scope', async () => {
  const scope = app + 'instalada/';
  const state = loadWorker({ scope });
  await state.dispatch('push', { data: { json() { throw new Error('invalid'); } } });
  assert.equal(state.shown[0].options.data.url, scope);
  for (const url of ['https://other.test/', '/fuera/', 'javascript:alert(1)']) {
    await state.dispatch('notificationclick', { notification: { data: { url }, close() {} } });
  }
  assert.deepEqual(state.opened, [scope, scope, scope]);
});

test('the first app window can disappear before navigation', async () => {
  const state = loadWorker({ windows: [{
    url: app,
    async navigate() { throw new Error('closed'); },
  }] });
  await state.dispatch('notificationclick', { notification: {
    data: { url: '/?listing=42' }, close() {},
  } });
  assert.deepEqual(state.opened, [app + '?listing=42']);
});
