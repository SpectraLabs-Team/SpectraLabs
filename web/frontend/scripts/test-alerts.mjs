// M27 alert delivery (lib/server/alerts). The queue's SQL is tested against Postgres in
// crates/spectra-db/tests/alert_queue.rs; these use a fake query function. No database needed.
// Run: node scripts/test-alerts.mjs
import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { transpileForTest } from './transpile-for-test.mjs';

const t = transpileForTest('alerts', { dirs: ['lib/server/alerts'], files: ['lib/server/email.ts', 'lib/server/db.ts'] });
after(t.cleanup);

const delivery = t.load('lib/server/alerts/delivery.js');
const emailAlerts = t.load('lib/server/alerts/email.js');
const prefs = t.load('lib/server/alerts/preferences.js');

const alert = (id, extra = {}) => ({
  id,
  event_id: `ev-${id}`,
  user_id: 'u1',
  attempts: 1,
  kind: 'backtest_finished',
  title: 'Backtest finished',
  body: 'Sharpe 1.2',
  payload: {},
  fired_at: new Date('2026-11-17T10:00:00Z'),
  email: 'trader@example.com',
  ...extra,
});

/** A fake `query`: CLAIM_SQL hands out `queue` once, FINISH_SQL records outcomes. */
function fakeDb(queue) {
  const finished = [];
  let pending = [...queue];
  const query = async (text, params) => {
    if (text === delivery.CLAIM_SQL) {
      const out = pending.slice(0, params[2]);
      pending = pending.slice(params[2]);
      return out;
    }
    if (text === delivery.FINISH_SQL) {
      finished.push({ id: params[0], worker: params[1], error: params[2] });
      return [{ status: params[2] === null ? 'sent' : 'failed' }];
    }
    throw new Error(`unexpected query: ${text}`);
  };
  return { query, finished };
}

describe('deliverDue', () => {
  it('sends each claimed alert once and records its outcome', async () => {
    const db = fakeDb([alert('a'), alert('b')]);
    const sends = [];
    const res = await delivery.deliverDue(db.query, 'email', 'w1', async (a) => void sends.push(a.id));
    assert.deepEqual(res, { sent: 2, failed: 0 });
    assert.deepEqual(sends, ['a', 'b']);
    assert.deepEqual(db.finished, [
      { id: 'a', worker: 'w1', error: null },
      { id: 'b', worker: 'w1', error: null },
    ]);
    // Nothing left: a second tick sends nothing again.
    const again = await delivery.deliverDue(db.query, 'email', 'w1', async (a) => void sends.push(a.id));
    assert.deepEqual(again, { sent: 0, failed: 0 });
    assert.equal(sends.length, 2);
  });

  it('records a failure and carries on with the next alert', async () => {
    const db = fakeDb([alert('a'), alert('b')]);
    const res = await delivery.deliverDue(db.query, 'email', 'w1', async (a) => {
      if (a.id === 'a') throw Object.assign(new Error('Recipient trader@example.com rejected'), { code: 'EENVELOPE', responseCode: 550 });
    });
    assert.deepEqual(res, { sent: 1, failed: 1 });
    assert.equal(db.finished[0].error, 'EENVELOPE 550: Recipient [address] rejected');
    assert.equal(db.finished[1].error, null);
  });

  it('claims no more than the limit', async () => {
    const db = fakeDb([alert('a'), alert('b'), alert('c')]);
    const res = await delivery.deliverDue(db.query, 'email', 'w1', async () => {}, 2);
    assert.equal(res.sent, 2);
  });

  it('logs retry warning for transient failure and error on max attempts failure', async () => {
    const logs = [];
    const origWarn = console.warn;
    const origError = console.error;
    console.warn = (...args) => logs.push({ level: 'warn', msg: args.join(' ') });
    console.error = (...args) => logs.push({ level: 'error', msg: args.join(' ') });
    try {
      const db = {
        query: async (text, params) => {
          if (text === delivery.CLAIM_SQL) return [alert('retry-1', { attempts: 1 }), alert('retry-3', { attempts: 3 })];
          if (text === delivery.FINISH_SQL) {
            const isMax = params[0] === 'retry-3';
            return [{ status: isMax ? 'failed' : 'queued' }];
          }
          return [];
        },
      };
      const res = await delivery.deliverDue(db.query, 'email', 'w1', async () => {
        throw new Error('Connection refused');
      });
      assert.equal(res.failed, 2);
      assert.ok(logs.some((l) => l.level === 'warn' && l.msg.includes('attempt 1 failed (will retry)')));
      assert.ok(logs.some((l) => l.level === 'error' && l.msg.includes('permanently failed after attempt 3')));
    } finally {
      console.warn = origWarn;
      console.error = origError;
    }
  });
});

describe('describeError', () => {
  it('never keeps an address and caps the length', () => {
    const text = delivery.describeError(new Error(`550 5.1.1 <someone.else+tag@mail.example.org>: ${'x'.repeat(800)}`));
    assert.ok(!text.includes('@'), text);
    assert.ok(text.length <= 500);
  });

  it('describes things that are not errors', () => {
    assert.equal(delivery.describeError('timeout'), 'timeout');
    assert.equal(delivery.describeError(undefined), 'undefined');
  });
});

describe('formatAlertEmail', () => {
  it('formats risk breach email with alert badge and unsubscribe link', () => {
    const formatted = emailAlerts.formatAlertEmail(alert('breach-1', {
      kind: 'risk_breach',
      title: 'Risk limit breached: max drawdown > 5%',
      body: 'Strategy alpha_1 exceeded max drawdown threshold with 6.2%.',
    }));
    assert.equal(formatted.subject, '[Spectra Labs Alert] Risk limit breached: max drawdown > 5%');
    assert.ok(formatted.html.includes('Risk Breach'));
    assert.ok(formatted.html.includes('#F43F5E'));
    assert.ok(formatted.text.includes('/settings/notifications?unsubscribe=1'));
    assert.ok(formatted.html.includes('/settings/notifications?unsubscribe=1'));
  });

  it('formats backtest finished email and escapes html characters', () => {
    const formatted = emailAlerts.formatAlertEmail(alert('bt-1', {
      kind: 'backtest_finished',
      title: 'Backtest <strategy_A & B> finished',
      body: 'Sharpe ratio: 2.1 > 1.5',
    }));
    assert.equal(formatted.subject, '[Spectra Labs Alert] Backtest <strategy_A & B> finished');
    assert.ok(formatted.html.includes('Backtest Finished'));
    assert.ok(formatted.html.includes('&lt;strategy_A &amp; B&gt;'));
    assert.ok(!formatted.html.includes('<strategy_A & B>'));
  });

  it('formats email with personalized token in unsubscribe link when present', () => {
    const formatted = emailAlerts.formatAlertEmail(alert('bt-token', {
      kind: 'backtest_finished',
      title: 'Backtest finished',
      body: 'Results ready',
      unsubscribe_token: 'tok-abc-123',
    }));
    assert.ok(formatted.text.includes('/settings/notifications?token=tok-abc-123&unsubscribe=1'));
    assert.ok(formatted.html.includes('token=tok-abc-123'));
  });
});

describe('alert preferences', () => {
  it('loads preferences and defaults to off', async () => {
    const q = async (text, params) => {
      assert.ok(text.includes('user_alert_preferences'));
      assert.equal(params[0], 'u1');
      return [{
        user_id: 'u1',
        email_enabled: false,
        webhook_enabled: false,
        unsubscribe_token: 'tok-123',
        updated_at: new Date(),
      }];
    };
    const res = await prefs.getPreferences(q, 'u1');
    assert.equal(res.email_enabled, false);
    assert.equal(res.webhook_enabled, false);
    assert.equal(res.unsubscribe_token, 'tok-123');
  });

  it('updates opt-in channel preference and deletes queued alerts on opt-out', async () => {
    const executed = [];
    const q = async (text, params) => {
      executed.push({ text, params });
      if (text.includes('INSERT INTO user_alert_preferences')) {
        return [{
          user_id: params[0],
          email_enabled: params[1],
          webhook_enabled: false,
          unsubscribe_token: 'tok-123',
          updated_at: new Date(),
        }];
      }
      return [];
    };
    // Opt-in
    const enabled = await prefs.setChannelEnabled(q, 'u1', 'email', true);
    assert.equal(enabled.email_enabled, true);
    assert.equal(executed.length, 1);

    // Opt-out
    const disabled = await prefs.setChannelEnabled(q, 'u1', 'email', false);
    assert.equal(disabled.email_enabled, false);
    assert.equal(executed.length, 3);
    assert.ok(executed[2].text.includes('DELETE FROM alert_deliveries'));
  });

  it('unsubscribes by token and cancels queued deliveries', async () => {
    const executed = [];
    const q = async (text, params) => {
      executed.push({ text, params });
      if (text.includes('UPDATE user_alert_preferences')) {
        if (params[0] === 'valid-token') {
          return [{ user_id: 'u1' }];
        }
        return [];
      }
      return [];
    };
    const bad = await prefs.unsubscribeByToken(q, 'bad-token', 'email');
    assert.equal(bad.ok, false);

    const good = await prefs.unsubscribeByToken(q, 'valid-token', 'email');
    assert.equal(good.ok, true);
    assert.equal(good.userId, 'u1');
    assert.ok(executed[executed.length - 1].text.includes('DELETE FROM alert_deliveries'));
  });
});
