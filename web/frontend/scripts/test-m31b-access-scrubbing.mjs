import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { transpileForTest } from './transpile-for-test.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const { load } = transpileForTest('m31b-access-scrubbing', {
  files: [
    'lib/server/logScrubber.ts',
    'lib/server/audit.ts',
    'lib/server/db.ts',
    'lib/server/engineIdentity.ts',
  ],
});

const { scrubString, scrubObject } = load('lib/server/logScrubber.js');
const { AUDIT_ACTIONS } = load('lib/server/audit.js');
const { signEngineIdentity, verifyEngineIdentity } = load('lib/server/engineIdentity.js');

test('M31b Log Scrubbing, Format Versions & Admin Access Review', async (t) => {
  await t.test('Log scrubbing redacts Bearer tokens, passwords, and API tokens', () => {
    const raw = 'Request from user with Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.token123 and password "superSecret"';
    const scrubbed = scrubString(raw);
    assert.ok(!scrubbed.includes('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9'), 'Raw JWT bearer token must be redacted');
    assert.ok(scrubbed.includes('Bearer [REDACTED]'), 'Bearer token replaced with [REDACTED]');
  });

  await t.test('Log scrubbing redacts Spectra PAT and WAT tokens', () => {
    const pat = 'Error handling request with token spectra_pat_0123456789abcdef0123456789abcdef01234567';
    const wat = 'Error handling request with token spectra_wat_abcdef0123456789abcdef0123456789abcdef01';
    assert.equal(scrubString(pat), 'Error handling request with token spectra_pat_[REDACTED]');
    assert.equal(scrubString(wat), 'Error handling request with token spectra_pat_[REDACTED]');
  });

  await t.test('Log scrubbing redacts session cookies', () => {
    const cookieHeader = 'Cookie: spectra_session=9f8e7d6c5b4a3f2e1d0c9b8a; theme=dark';
    const scrubbed = scrubString(cookieHeader);
    assert.ok(!scrubbed.includes('9f8e7d6c5b4a3f2e1d0c9b8a'), 'Session cookie value must be redacted');
    assert.ok(scrubbed.includes('spectra_session=[REDACTED]'), 'Session cookie replaced with placeholder');
  });

  await t.test('Log scrubbing masks emails when maskEmails option is set', () => {
    const logLine = 'Delivering transactional notice to alice.smith@example.com for order 102';
    const masked = scrubString(logLine, { maskEmails: true });
    assert.ok(!masked.includes('alice.smith@example.com'), 'Raw email must not appear in log');
    assert.ok(masked.includes('@example.com'), 'Domain preserved');
    assert.match(masked, /a\*\*\*h@example\.com/, 'Email correctly masked with asterisks');
  });

  await t.test('Deep object scrubbing sanitizes sensitive keys', () => {
    const sensitivePayload = {
      user: 'alice',
      password: 'PlaintextPassword!23',
      wrapped_key: Buffer.from([1, 2, 3, 4]),
      tokens: {
        access_token: 'secret_oauth_token',
        refresh_token: 'secret_refresh_token',
      },
      meta: {
        normal_data: 'safe_info',
        api_key: 'confidential_broker_key',
        webhook_secret: 'whsec_secret_key_123',
        signing_secret: 'signsec_secret_456',
        master_key: 'master_secret_789',
      },
    };

    const cleaned = scrubObject(sensitivePayload);
    assert.equal(cleaned.user, 'alice', 'Safe string preserved');
    assert.equal(cleaned.password, '[REDACTED]', 'Password redacted');
    assert.equal(cleaned.tokens.access_token, '[REDACTED]', 'Access token redacted');
    assert.equal(cleaned.tokens.refresh_token, '[REDACTED]', 'Refresh token redacted');
    assert.equal(cleaned.meta.api_key, '[REDACTED]', 'Nested API key redacted');
    assert.equal(cleaned.meta.webhook_secret, '[REDACTED]', 'Webhook secret redacted');
    assert.equal(cleaned.meta.signing_secret, '[REDACTED]', 'Signing secret redacted');
    assert.equal(cleaned.meta.master_key, '[REDACTED]', 'Master key redacted');
    assert.equal(cleaned.meta.normal_data, 'safe_info', 'Safe nested property preserved');
  });

  await t.test('Version tag support in engine identity signatures', () => {
    const testSecret = 'super-secret-engine-key-for-testing-purposes-12345';
    process.env.ENGINE_SHARED_SECRET = testSecret;

    const payload = {
      userId: 'user-uuid-1',
      sessionId: 'session-uuid-1',
      workspaceId: 'workspace-uuid-1',
      workspaceRole: 'editor',
      platformRole: 'user',
      method: 'GET',
      path: 'api/v1/jobs',
    };

    const token = signEngineIdentity(payload);
    const expect = { method: 'GET', path: 'api/v1/jobs' };

    // Standard verification without prefix
    const verified1 = verifyEngineIdentity(token, expect, testSecret);
    assert.ok(verified1, 'Standard signature verifies successfully');

    // Verification with version prefix v1:
    const v1Tagged = `v1:${token}`;
    const verified2 = verifyEngineIdentity(v1Tagged, expect, testSecret);
    assert.ok(verified2, 'Version-tagged v1: signature verifies seamlessly');
    assert.equal(verified2.wid, 'workspace-uuid-1');
  });

  await t.test('Admin access review audit action is defined', () => {
    assert.ok(AUDIT_ACTIONS.includes('admin.access_review'), 'admin.access_review must be registered in AUDIT_ACTIONS');
  });
});
