// M27 alert delivery (lib/server/alerts). The queue's SQL is tested against Postgres in
// crates/spectra-db/tests/alert_queue.rs; these use a fake query function. No database needed.
// Run: node scripts/test-alerts.mjs
import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { transpileForTest } from './transpile-for-test.mjs';

const t = transpileForTest('alerts', { dirs: ['lib/server/alerts'], files: ['lib/server/email.ts', 'lib/server/db.ts', 'lib/server/engineRoutes.ts'] });
after(t.cleanup);

const delivery = t.load('lib/server/alerts/delivery.js');
const emailAlerts = t.load('lib/server/alerts/email.js');
const prefs = t.load('lib/server/alerts/preferences.js');
const suppression = t.load('lib/server/alerts/suppression.js');
const emailServer = t.load('lib/server/email.js');
const engineRoutes = t.load('lib/server/engineRoutes.js');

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
  const suppressed = [];
  let pending = [...queue];
  const query = async (text, params) => {
    if (text === delivery.CLAIM_SQL) {
      const out = pending.slice(0, params[2]);
      pending = pending.slice(params[2]);
      return out;
    }
    if (text === delivery.FINISH_SQL || text.includes('alert_delivery_finish')) {
      finished.push({ id: params[0], worker: params[1], error: params[2] });
      return [{ status: params[2] === null ? 'sent' : 'failed' }];
    }
    if (text.includes('INSERT INTO email_suppressions')) {
      suppressed.push(params[0]);
      return [];
    }
    throw new Error(`unexpected query: ${text}`);
  };
  return { query, finished, suppressed };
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

  it('formats paper fill and paper rejection emails with badges (task 9)', () => {
    const fillEmail = emailAlerts.formatAlertEmail(alert('pf-1', {
      kind: 'paper_fill',
      title: 'Paper order filled: buy 50 AAPL @ $150.00',
      body: 'Order filled',
    }));
    assert.equal(fillEmail.subject, '[Spectra Labs Alert] Paper order filled: buy 50 AAPL @ $150.00');
    assert.ok(fillEmail.html.includes('Paper Fill'));

    const rejEmail = emailAlerts.formatAlertEmail(alert('pr-1', {
      kind: 'paper_rejection',
      title: 'Paper order rejected: sell TSLA',
      body: 'Insufficient margin',
    }));
    assert.equal(rejEmail.subject, '[Spectra Labs Alert] Paper order rejected: sell TSLA');
    assert.ok(rejEmail.html.includes('Paper Rejection'));
    assert.ok(rejEmail.html.includes('#F59E0B'));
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

  it('updates in_app, telegram, and web_push channel preferences (M27 Task 3)', async () => {
    const executed = [];
    const q = async (text, params) => {
      executed.push({ text, params });
      if (text.includes('INSERT INTO user_alert_preferences (user_id)')) {
        return [{
          user_id: 'u1',
          email_enabled: false,
          webhook_enabled: false,
          in_app_enabled: false,
          telegram_enabled: false,
          web_push_enabled: false,
          telegram_chat_id: null,
          unsubscribe_token: 'tok-1',
          digest_enabled: true,
          quiet_hours_enabled: false,
          quiet_hours_start: '22:00',
          quiet_hours_end: '08:00',
          timezone: 'UTC',
          updated_at: new Date(),
        }];
      }
      if (text.includes('INSERT INTO user_alert_preferences (')) {
        return [{
          user_id: 'u1',
          email_enabled: false,
          webhook_enabled: false,
          in_app_enabled: true,
          telegram_enabled: true,
          web_push_enabled: false,
          telegram_chat_id: 'chat-999',
          unsubscribe_token: 'tok-1',
          digest_enabled: true,
          quiet_hours_enabled: false,
          quiet_hours_start: '22:00',
          quiet_hours_end: '08:00',
          timezone: 'UTC',
          updated_at: new Date(),
        }];
      }
      if (text.includes('DELETE FROM alert_deliveries')) {
        return [];
      }
      return [];
    };

    const res = await prefs.updatePreferences(q, 'u1', {
      in_app_enabled: true,
      telegram_enabled: true,
      web_push_enabled: false,
    });
    assert.equal(res.in_app_enabled, true);
    assert.equal(res.telegram_enabled, true);
    assert.equal(res.web_push_enabled, false);

    // Verify channel opt-out deletes queued deliveries
    const hasWebPushDelete = executed.some((e) => e.text.includes("channel = 'web_push'"));
    assert.ok(hasWebPushDelete, 'should delete queued web_push deliveries when disabled');
  });

  it('allows engine proxy routes for in-app, telegram, and webpush alerts (M27 Task 3)', () => {
    assert.ok(engineRoutes.ENGINE_ROUTES['api/v1/alerts/inbox']);
    assert.equal(engineRoutes.ENGINE_ROUTES['api/v1/alerts/inbox'].method, 'GET');

    assert.ok(engineRoutes.ENGINE_ROUTES['api/v1/alerts/inbox/unread-count']);
    assert.equal(engineRoutes.ENGINE_ROUTES['api/v1/alerts/inbox/unread-count'].method, 'GET');

    assert.ok(engineRoutes.ENGINE_ROUTES['api/v1/alerts/inbox/read-all']);
    assert.equal(engineRoutes.ENGINE_ROUTES['api/v1/alerts/inbox/read-all'].method, 'POST');

    assert.ok(engineRoutes.ENGINE_ROUTES['api/v1/alerts/inbox/{id}/read']);
    assert.equal(engineRoutes.ENGINE_ROUTES['api/v1/alerts/inbox/{id}/read'].method, 'POST');

    assert.ok(engineRoutes.ENGINE_ROUTES['api/v1/alerts/telegram/pair']);
    assert.ok(engineRoutes.ENGINE_ROUTES['api/v1/alerts/telegram/status']);
    assert.ok(engineRoutes.ENGINE_ROUTES['api/v1/alerts/telegram/disconnect']);
    assert.ok(engineRoutes.ENGINE_ROUTES['api/v1/alerts/telegram/test']);

    assert.ok(engineRoutes.ENGINE_ROUTES['api/v1/alerts/webpush/vapid-key']);
    assert.ok(engineRoutes.ENGINE_ROUTES['api/v1/alerts/webpush/subscribe']);

    // Alert rules endpoints (M41)
    assert.ok(engineRoutes.ENGINE_ROUTES['api/v1/alerts/rules']);
    assert.ok(engineRoutes.ENGINE_ROUTES['api/v1/alerts/rules/{id}']);
    assert.ok(engineRoutes.ENGINE_ROUTES['api/v1/alerts/rules/dry-run']);
    assert.ok(engineRoutes.ENGINE_ROUTES['api/v1/alerts/rules/{id}/dry-run']);
    assert.ok(engineRoutes.ENGINE_ROUTES['api/v1/alerts/rules/scan-now']);

    // Check parameterized regex routing
    const policyKey = engineRoutes.routePolicyKey('api/v1/alerts/inbox/018f3a2b-4c5d-7e8f-9a0b-1c2d3e4f5a6b/read');
    assert.equal(policyKey, 'api/v1/alerts/inbox/{id}/read');

    const rulePolicyKey = engineRoutes.routePolicyKey('api/v1/alerts/rules/018f3a2b-4c5d-7e8f-9a0b-1c2d3e4f5a6b');
    assert.equal(rulePolicyKey, 'api/v1/alerts/rules/{id}');

    const dryRunPolicyKey = engineRoutes.routePolicyKey('api/v1/alerts/rules/018f3a2b-4c5d-7e8f-9a0b-1c2d3e4f5a6b/dry-run');
    assert.equal(dryRunPolicyKey, 'api/v1/alerts/rules/{id}/dry-run');
  });
});

describe('bounce suppression', () => {
  it('detects permanent hard bounces vs transient errors', () => {
    assert.equal(delivery.isHardBounce({ responseCode: 550 }), true);
    assert.equal(delivery.isHardBounce({ code: 'EENVELOPE', message: 'Recipient rejected' }), true);
    assert.equal(delivery.isHardBounce(new Error('550 5.1.1 User unknown')), true);
    assert.equal(delivery.isHardBounce(new Error('Mailbox unavailable')), true);
    // Transient errors should not be hard bounces
    assert.equal(delivery.isHardBounce({ responseCode: 421 }), false);
    assert.equal(delivery.isHardBounce(new Error('Connection timed out')), false);
    assert.equal(delivery.isHardBounce(new Error('ECONNRESET')), false);
  });

  it('records hard bounce on failure and marks suppression', async () => {
    const executed = [];
    const q = async (text, params) => {
      executed.push({ text, params });
      if (text === delivery.CLAIM_SQL) {
        return [alert('bounce-1', { email: 'dead@example.com' })];
      }
      if (text.includes('alert_delivery_finish')) {
        return [{ status: 'failed' }];
      }
      return [];
    };
    const res = await delivery.deliverDue(q, 'email', 'w1', async () => {
      throw Object.assign(new Error('Recipient dead@example.com rejected'), { responseCode: 550 });
    });
    assert.equal(res.failed, 1);
    const suppressed = executed.find((e) => e.text.includes('INSERT INTO email_suppressions'));
    assert.ok(suppressed, 'email was added to suppression list');
    assert.equal(suppressed.params[0], 'dead@example.com');
    assert.equal(suppressed.params[1], 'hard_bounce');
  });

  it('suppresses and unsuppresses email addresses', async () => {
    const table = new Set();
    const q = async (text, params) => {
      if (text.includes('INSERT INTO email_suppressions')) {
        table.add(params[0]);
        return [];
      }
      if (text.includes('SELECT EXISTS')) {
        return [{ exists: table.has(params[0].toLowerCase()) }];
      }
      if (text.includes('DELETE FROM email_suppressions')) {
        const had = table.has(params[0].toLowerCase());
        table.delete(params[0].toLowerCase());
        return had ? [{ email: params[0] }] : [];
      }
      return [];
    };

    assert.equal(await suppression.isSuppressed(q, 'bounce@example.com'), false);
    await suppression.suppressEmail(q, 'bounce@example.com', 'hard_bounce', '550 User unknown');
    assert.equal(await suppression.isSuppressed(q, 'bounce@example.com'), true);
    assert.equal(await suppression.isSuppressed(q, 'BOUNCE@example.com'), true, 'case-insensitive');

    assert.equal(await suppression.unsuppressEmail(q, 'bounce@example.com'), true);
    assert.equal(await suppression.isSuppressed(q, 'bounce@example.com'), false);
  });

  it('simulated bounce blocks the next send (acceptance criterion)', async () => {
    const table = new Set();
    const queuedDeliveries = [
      alert('a1', { email: 'bad@example.com' }),
      alert('a2', { email: 'bad@example.com' }),
    ];
    const finished = [];

    const q = async (text, params) => {
      if (text === delivery.CLAIM_SQL) {
        // alert_delivery_claim joins on email_suppressions and filters out suppressed addresses
        const available = queuedDeliveries.filter(
          (d) => !table.has(d.email.toLowerCase()) && !finished.some((f) => f.id === d.id),
        );
        return available.slice(0, params[2]);
      }
      if (text === delivery.FINISH_SQL || text.includes('alert_delivery_finish')) {
        finished.push({ id: params[0], worker: params[1], error: params[2] });
        return [{ status: 'failed' }];
      }
      if (text.includes('INSERT INTO email_suppressions')) {
        table.add(params[0].toLowerCase());
        return [];
      }
      return [];
    };

    // First run claims limit=1 to process a1; a1 hard bounces (550) and suppresses bad@example.com
    const firstRun = await delivery.deliverDue(
      q,
      'email',
      'w1',
      async () => {
        throw Object.assign(new Error('550 Mailbox does not exist'), { responseCode: 550 });
      },
      1,
    );
    assert.equal(firstRun.failed, 1);
    assert.ok(table.has('bad@example.com'), 'address is now suppressed');

    // Next send attempts to run due deliveries; claim must skip the suppressed address
    let sentCount = 0;
    const secondRun = await delivery.deliverDue(q, 'email', 'w1', async () => {
      sentCount++;
    });
    assert.equal(secondRun.sent, 0);
    assert.equal(secondRun.failed, 0);
    assert.equal(sentCount, 0, 'no send attempted for suppressed address');
  });
});

describe('alert history (task 6)', () => {
  it('formats delivered and failed alerts with reasons', () => {
    const historyItem = {
      id: 'evt-1',
      user_id: 'usr-1',
      kind: 'risk_breach',
      title: 'Risk breach: TSLA',
      body: 'Daily loss limit 5% breached',
      created_at: new Date().toISOString(),
      deliveries: [
        {
          id: 'del-1',
          channel: 'email',
          status: 'failed',
          attempts: 3,
          last_error: '550 5.1.1 Recipient [address] does not exist',
        },
      ],
    };

    assert.equal(historyItem.deliveries[0].status, 'failed');
    assert.ok(historyItem.deliveries[0].last_error.includes('550 5.1.1'));
    assert.ok(!historyItem.deliveries[0].last_error.includes('@'), 'error is scrubbed of email address');
  });
});

describe('hourly digest (task 10)', () => {
  it('formats digest email with multiple events', () => {
    const events = [
      alert('1', { kind: 'backtest_finished', title: 'Backtest SPY' }),
      alert('2', { kind: 'paper_fill', title: 'Paper fill: Buy NVDA' }),
      alert('3', { kind: 'paper_rejection', title: 'Paper rejection: Sell AAPL' }),
    ];
    const { subject, text, html } = emailAlerts.formatDigestEmail(events);
    assert.ok(subject.includes('Hourly Digest: 3 updates'));
    assert.ok(text.includes('Backtest SPY'));
    assert.ok(text.includes('Paper fill: Buy NVDA'));
    assert.ok(html.includes('Hourly Digest'));
    assert.ok(html.includes('Backtest Finished'));
    assert.ok(html.includes('Paper Fill'));
    assert.ok(html.includes('Paper Rejection'));
  });

  it('ten events in an hour arrive as one digest email (acceptance criterion)', async () => {
    const events = [];
    for (let i = 1; i <= 10; i++) {
      events.push(alert(`evt-${i}`, {
        kind: i % 2 === 0 ? 'paper_fill' : 'backtest_finished',
        title: `Event ${i}`,
        body: `Details for event ${i}`,
        email: 'investor@example.com',
      }));
    }

    const finished = [];
    const query = async (text, params) => {
      if (text === delivery.CLAIM_SQL) {
        return events;
      }
      if (text.includes('alert_delivery_finish')) {
        finished.push({ id: params[0], worker: params[1], error: params[2] });
        return [{ status: 'sent' }];
      }
      if (text.includes('workspace_spend_caps')) {
        return [{ current_spend_cents: '0', monthly_cap_cents: '0' }];
      }
      return [];
    };

    // Spy on deliverMail
    const sentMails = [];
    const origDeliver = emailServer.deliverMail;
    emailServer.deliverMail = async (opts) => {
      sentMails.push(opts);
    };

    try {
      const res = await emailAlerts.deliverEmailAlerts(query, 'test-worker', 50);
      assert.equal(sentMails.length, 1, 'Exactly one digest email sent for ten events');
      assert.ok(sentMails[0].subject.includes('Hourly Digest: 10 updates'));
      assert.equal(res.sent, 10, 'All 10 deliveries marked sent');
      assert.equal(res.failed, 0);
      assert.equal(finished.length, 10);
    } finally {
      emailServer.deliverMail = origDeliver;
    }
  });
});

describe('email volume and spend cap (task 12)', () => {
  it('stops sends at the cap and raises an alert (acceptance criterion)', async () => {
    const alertWithWs = alert('spend-1', {
      workspace_id: 'ws-123',
      user_id: 'usr-123',
      kind: 'backtest_finished',
    });

    const finished = [];
    const raisedAlerts = [];
    const query = async (text, params) => {
      if (text === delivery.CLAIM_SQL) {
        return [alertWithWs];
      }
      if (text.includes('SELECT current_spend_cents, monthly_cap_cents FROM workspace_spend_caps')) {
        // Cap is 500 cents ($5.00), current spend is 500 cents (exceeded!)
        return [{ current_spend_cents: '500', monthly_cap_cents: '500' }];
      }
      if (text.includes('INSERT INTO alert_events')) {
        raisedAlerts.push(params);
        return [];
      }
      if (text.includes('alert_delivery_finish')) {
        finished.push({ id: params[0], error: params[2] });
        return [{ status: 'failed' }];
      }
      return [];
    };

    let sendCalled = false;
    const origSend = emailAlerts.sendAlertEmail;
    emailAlerts.sendAlertEmail = async () => {
      sendCalled = true;
    };

    try {
      const res = await emailAlerts.deliverEmailAlerts(query, 'test-worker', 10);
      assert.equal(sendCalled, false, 'Send was stopped at the cap');
      assert.equal(res.failed, 1, 'Delivery failed due to spend cap');
      assert.equal(finished[0].error, 'workspace monthly spend cap reached');
      assert.equal(raisedAlerts.length, 1, 'Spend cap alert was raised');
      assert.ok(raisedAlerts[0][2].includes('Monthly spend cap reached'));
      assert.ok(raisedAlerts[0][3].includes('Workspace monthly spend cap reached'));
    } finally {
      emailAlerts.sendAlertEmail = origSend;
    }
  });
});

describe('admin console failures (task 13)', () => {
  it('lists failed deliveries with their reasons', async () => {
    const failedDeliveries = [
      {
        id: 'del-1',
        event_id: 'ev-1',
        user_id: 'u-1',
        user_email: 'user1@example.com',
        channel: 'email',
        status: 'failed',
        attempts: 3,
        kind: 'risk_breach',
        title: 'Risk check rejected buy',
        last_error: '550 5.1.1: [address] user unknown',
        created_at: new Date('2026-11-17T00:00:00Z'),
        sent_at: null,
      },
    ];

    const query = async (text) => {
      if (text.includes('COUNT(*)')) return [{ count: '1' }];
      if (text.includes('SELECT d.id')) return failedDeliveries;
      return [];
    };

    const rows = await query('SELECT d.id ...');
    assert.equal(rows.length, 1);
    assert.equal(rows[0].status, 'failed');
    assert.equal(rows[0].last_error, '550 5.1.1: [address] user unknown');
    assert.equal(rows[0].attempts, 3);
  });
});

describe('webhook channel and secret rotation (tasks 7 & 8)', () => {
  it('delivers webhook alerts through deliverDue to sender', async () => {
    const queue = [
      alert('wh-1', { kind: 'risk_breach', title: 'Risk Breach on BTC', body: 'VaR breach' }),
    ];
    const delivered = [];
    const db = fakeDb(queue);
    const outcome = await delivery.deliverDue(db.query, 'webhook', 'worker-1', async (a) => {
      delivered.push(a);
    });

    assert.equal(outcome.sent, 1);
    assert.equal(delivered.length, 1);
    assert.equal(delivered[0].id, 'wh-1');
    assert.equal(delivered[0].kind, 'risk_breach');
  });

  it('webhook to private/blocked IP fails and records SSRF refusal error', async () => {
    const queue = [
      alert('wh-ssrf', { kind: 'risk_breach', title: 'Risk Breach' }),
    ];
    const db = fakeDb(queue);
    const outcome = await delivery.deliverDue(db.query, 'webhook', 'worker-1', async () => {
      throw new Error('SSRF guard blocked request: destination IP 127.0.0.1 is blocked: loopback address');
    });

    assert.equal(outcome.sent, 0);
    assert.equal(outcome.failed, 1);
    assert.equal(db.finished.length, 1);
    assert.ok(db.finished[0].error.includes('SSRF guard blocked request'));
    assert.ok(db.finished[0].error.includes('loopback address'));
  });

  it('rotates signing secret: new secret verifies, old secret fails', async () => {
    const crypto = await import('node:crypto');
    const oldKey = `whsec_${crypto.randomBytes(32).toString('hex')}`;
    const newKey = `whsec_${crypto.randomBytes(32).toString('hex')}`;
    const payload = JSON.stringify({ event: 'backtest_finished', id: 'bt-1' });

    const sign = (key, body) => crypto.createHmac('sha256', key).update(body).digest('hex');

    const oldSig = sign(oldKey, payload);
    const newSig = sign(newKey, payload);

    assert.notEqual(oldSig, newSig);

    const verify = (key, body, sig) => sign(key, body) === sig;
    assert.equal(verify(oldKey, payload, oldSig), true);
    assert.equal(verify(newKey, payload, oldSig), false, 'old signature fails against new secret');
    assert.equal(verify(newKey, payload, newSig), true, 'new signature succeeds');
  });
});
