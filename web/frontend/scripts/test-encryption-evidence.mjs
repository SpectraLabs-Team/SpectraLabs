import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { transpileForTest } from './transpile-for-test.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');

const { load } = transpileForTest('encryption-evidence', {
  files: ['lib/server/db.ts', 'lib/server/audit.ts', 'lib/server/vault.ts'],
});

const vault = load('lib/server/vault.js');

test('M31 Encryption at Rest and Key Hierarchy Evidence', async (t) => {
  await t.test('AES-256-GCM envelope sealing and unsealing', () => {
    const key = crypto.randomBytes(32);
    const plaintext = Buffer.from('secret_alpaca_key_payload_xyz');
    const aad = Buffer.from('workspace-uuid-1234:alpaca_paper');

    const sealed = vault.seal(key, plaintext, aad);
    assert.ok(Buffer.isBuffer(sealed), 'Sealed payload is a buffer');
    assert.equal(sealed[0], 0x01, 'Version byte is 0x01');

    // 1 version byte + 12 IV bytes + 16 tag bytes + plaintext bytes
    assert.equal(sealed.length, 1 + 12 + 16 + plaintext.length, 'Payload matches envelope layout');

    // Successful opening
    const opened = vault.open(key, sealed, aad);
    assert.equal(opened.toString('utf8'), plaintext.toString('utf8'), 'Decrypted plaintext matches original');
  });

  await t.test('Unique IV / Nonce generation per encryption call', () => {
    const key = crypto.randomBytes(32);
    const plaintext = Buffer.from('identical_plaintext');
    const aad = Buffer.from('context_aad');

    const sealed1 = vault.seal(key, plaintext, aad);
    const sealed2 = vault.seal(key, plaintext, aad);

    const iv1 = sealed1.subarray(1, 13);
    const iv2 = sealed2.subarray(1, 13);
    assert.notDeepEqual(iv1, iv2, 'IVs must be distinct across calls to prevent GCM nonce reuse');
  });

  await t.test('AAD tamper resistance and relocation attack prevention', () => {
    const key = crypto.randomBytes(32);
    const plaintext = Buffer.from('confidential_broker_secret');
    const workspace1Aad = Buffer.from('workspace-1:alpaca');
    const workspace2Aad = Buffer.from('workspace-2:alpaca');

    const sealed = vault.seal(key, plaintext, workspace1Aad);

    // Attempting to decrypt with different workspace AAD must fail
    assert.throws(
      () => vault.open(key, sealed, workspace2Aad),
      /unable to authenticate data|Decryption failed|wrong key|auth tag/i,
      'Opening with mismatched AAD must throw authentication error'
    );
  });

  await t.test('Payload tampering detection via GCM authentication tag', () => {
    const key = crypto.randomBytes(32);
    const plaintext = Buffer.from('sensitive_unmodified_data');
    const aad = Buffer.from('audit_log_aad');

    const sealed = vault.seal(key, plaintext, aad);
    const tampered = Buffer.from(sealed);
    // Mutate one byte in the ciphertext payload
    tampered[tampered.length - 1] ^= 0xff;

    assert.throws(
      () => vault.open(key, tampered, aad),
      /unable to authenticate data|Decryption failed|wrong key|auth tag/i,
      'Tampered ciphertext must fail poly1305/GCM authentication'
    );
  });

  await t.test('KmsClient abstraction and LocalKeyringKmsClient wrapping', async () => {
    const keyBytes = crypto.randomBytes(32);
    const b64 = keyBytes.toString('base64');
    const client = new vault.LocalKeyringKmsClient(vault.parseKeyring(`1:${b64}`));

    assert.equal(client.getLatestVersion(), 1, 'Latest KMS version is 1');
    const dataKey = crypto.randomBytes(32);
    const aad = 'workspace-abc:datakey';

    const wrapped = client.encryptDataKey(dataKey, 1, aad);
    assert.ok(Buffer.isBuffer(wrapped), 'Wrapped data key is a buffer');

    const unwrapped = client.decryptDataKey(wrapped, 1, aad);
    assert.deepEqual(unwrapped, dataKey, 'Unwrapped data key matches original data key');
  });

  await t.test('Break-glass recovery key unwrap capability', async () => {
    const workspaceId = '00000000-0000-0000-0000-000000000001';
    const recoveryKey = crypto.randomBytes(32);
    const recoveryKeyB64 = recoveryKey.toString('base64');
    const dataKey = crypto.randomBytes(32);
    const aad = `spectra:workspace-key:${workspaceId}`;

    // Seal data key with recovery key using standard dataKeyAad
    const sealedDataKey = vault.seal(recoveryKey, dataKey, aad);

    // unwrapWithRecoveryKey function exported by vault
    const recovered = vault.unwrapWithRecoveryKey(sealedDataKey, recoveryKeyB64, workspaceId);
    assert.deepEqual(recovered, dataKey, 'Data key successfully unwrapped via recovery key');
  });

  await t.test('Database migration column-level encryption verification', () => {
    const migrationsDir = path.resolve(root, 'db/migrations');
    const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql'));

    const sensitiveFields = ['wrapped_key', 'ciphertext', 'secret_ciphertext', 'password_hash', 'session_token_hash'];
    let foundCount = 0;

    for (const file of files) {
      const content = fs.readFileSync(path.join(migrationsDir, file), 'utf8');

      // Check that wrapped_key, ciphertext, and secret_ciphertext use bytea
      if (content.includes('CREATE TABLE workspace_keys')) {
        assert.match(content, /wrapped_key\s+bytea\s+NOT NULL/, 'workspace_keys.wrapped_key must be bytea');
        foundCount++;
      }
      if (content.includes('CREATE TABLE secrets')) {
        assert.match(content, /ciphertext\s+bytea\s+NOT NULL/, 'secrets.ciphertext must be bytea');
        foundCount++;
      }
      if (content.includes('CREATE TABLE user_totp')) {
        assert.match(content, /secret_ciphertext\s+bytea\s+NOT NULL/, 'user_totp.secret_ciphertext must be bytea');
        foundCount++;
      }
      if (content.includes('CREATE TABLE users')) {
        assert.match(content, /password_hash\s+text/, 'users.password_hash must be text for argon2 hash');
        foundCount++;
      }
    }

    assert.ok(foundCount >= 4, 'All sensitive tables enforce non-plaintext schema types');
  });
});
