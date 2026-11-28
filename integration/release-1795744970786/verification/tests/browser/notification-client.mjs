import { api as catalogue } from './experience-client.mjs';
export { image } from './experience-client.mjs';

export const auth = { getUser: async () => ({ userId: 'qa-user' }) };
export const notifications = {
  configure: async () => {},
  async getEnableGuidance() {
    return window.tcTestMode === 'permission-denied'
      ? { kind: 'permission_denied', message: 'Android tiene bloqueados los avisos de este dispositivo.', steps: [] }
      : { kind: 'ready', message: '', steps: [] };
  },
  async subscribe() {
    (window.tcPushActions ??= []).push('subscribe');
    if (window.tcTestMode === 'register-failed') throw new Error('network');
    return { ok: true };
  },
  async unsubscribe() {
    (window.tcPushActions ??= []).push('unsubscribe');
    return { ok: true };
  },
  onMessage(receiver) {
    window.tcDeliverPush = receiver;
    return () => { window.tcDeliverPush = undefined; };
  },
};

export const api = {
  ...catalogue,
  async get(path) {
    if (path === '/api/notifications/preferences') return { data: { active: true, communes: ['Angol'] } };
    return catalogue.get(path);
  },
  async post(path, body) {
    if (path === '/api/notifications/preferences') (window.tcPushActions ??= []).push('save-preferences');
    if (path !== '/api/notifications/test') return catalogue.post(path, body);
    (window.tcPushActions ??= []).push('send');
    window.tcTestId = body?.testId;
    if (window.tcTestMode === 'early') {
      window.tcDeliverPush({ data: { kind: 'notification_test', testId: body?.testId } });
    }
    if (window.tcTestMode === 'rejected') return { data: { sent: 0, failed: 1 } };
    return { data: { sent: 1, failed: 0 } };
  },
};
