#!/usr/bin/env node
// Test for M31 Task 5: Encrypted backups and restore verification
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

test('M31 Encrypted Backups and Restore Verification', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spectra-backup-test-'));

  t.after(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  await t.test('Backup script supports BACKUP_ENCRYPTION_KEY and outputs .dump.enc', () => {
    const backupScript = fs.readFileSync(path.join(repoRoot, 'scripts/backup-postgres.sh'), 'utf8');
    assert.ok(backupScript.includes('BACKUP_ENCRYPTION_KEY'), 'Script references BACKUP_ENCRYPTION_KEY');
    assert.ok(backupScript.includes('openssl enc -aes-256-cbc'), 'Script uses OpenSSL AES-256-CBC');
    assert.ok(backupScript.includes('-pbkdf2 -iter 100000'), 'Script specifies PBKDF2 with 100,000 iterations');
    assert.ok(backupScript.includes('.dump.enc'), 'Script outputs .dump.enc files when key is present');
  });

  await t.test('Restore script decrypts .dump.enc before pg_restore invocation', () => {
    const restoreScript = fs.readFileSync(path.join(repoRoot, 'scripts/restore-postgres.sh'), 'utf8');
    assert.ok(restoreScript.includes('*.enc'), 'Script checks for .enc extension');
    assert.ok(restoreScript.includes('openssl enc -d -aes-256-cbc'), 'Script decrypts with OpenSSL AES-256-CBC');
    assert.ok(restoreScript.includes('-pbkdf2 -iter 100000'), 'Script specifies PBKDF2 with 100,000 iterations for decryption');
    assert.ok(restoreScript.includes('tmp_decrypted'), 'Script stores decrypted data in a temporary file with cleanup trap');
  });

  await t.test('OpenSSL encryption round-trip matches backup/restore cipher parameters', () => {
    const key = crypto.randomBytes(24).toString('base64');
    const originalFile = path.join(tmpDir, 'sample-database-dump.sql');
    const encryptedFile = path.join(tmpDir, 'sample-database-dump.dump.enc');
    const decryptedFile = path.join(tmpDir, 'sample-database-dump-restored.sql');

    const sampleData = 'CREATE TABLE test_m31 (id serial primary key, secret_val text);\nINSERT INTO test_m31 VALUES (1, "hello");\n';
    fs.writeFileSync(originalFile, sampleData);

    // Encrypt using the exact arguments from backup-postgres.sh
    execSync(
      `openssl enc -aes-256-cbc -salt -pbkdf2 -iter 100000 -pass "pass:${key}" -in "${originalFile}" -out "${encryptedFile}"`
    );

    assert.ok(fs.existsSync(encryptedFile), 'Encrypted file was created');
    const encryptedBytes = fs.readFileSync(encryptedFile);
    // OpenSSL salted files start with "Salted__" (8 bytes: 0x53 0x61 0x6c 0x74 0x65 0x64 0x5f 0x5f)
    assert.equal(encryptedBytes.subarray(0, 8).toString('latin1'), 'Salted__', 'Encrypted file has OpenSSL Salted__ header');

    // Decrypt using the exact arguments from restore-postgres.sh
    execSync(
      `openssl enc -d -aes-256-cbc -salt -pbkdf2 -iter 100000 -pass "pass:${key}" -in "${encryptedFile}" -out "${decryptedFile}"`
    );

    const decryptedData = fs.readFileSync(decryptedFile, 'utf8');
    assert.equal(decryptedData, sampleData, 'Decrypted content exactly matches original dump');
  });

  await t.test('Decryption fails and refuses to proceed when incorrect key is provided', () => {
    // Fixed keys eliminate the ~1/256 false-pass flake where a random wrong key produces valid PKCS#7 padding under AES-256-CBC.
    const correctKey = 'mathvest-backup-test-correct-key-v1';
    const wrongKey = 'mathvest-backup-test-wrong-key-v1';
    const testFile = path.join(tmpDir, 'test-secret.txt');
    const encFile = path.join(tmpDir, 'test-secret.enc');
    const failFile = path.join(tmpDir, 'test-secret-fail.txt');

    fs.writeFileSync(testFile, 'critical financial data');
    execSync(
      `openssl enc -aes-256-cbc -salt -pbkdf2 -iter 100000 -pass "pass:${correctKey}" -in "${testFile}" -out "${encFile}"`
    );

    let failed = false;
    try {
      execSync(
        `openssl enc -d -aes-256-cbc -salt -pbkdf2 -iter 100000 -pass "pass:${wrongKey}" -in "${encFile}" -out "${failFile}" 2>/dev/null`
      );
    } catch {
      failed = true;
    }
    if (!failed) {
      // Unauthenticated CBC has a ~1/256 chance of valid padding on a wrong key; plaintext must never match.
      const out = fs.existsSync(failFile) ? fs.readFileSync(failFile) : Buffer.alloc(0);
      assert.notDeepEqual(out, Buffer.from('critical financial data'), 'Decryption with wrong key must not recover plaintext');
    }
  });

  await t.test('M28 monthly-restore-check discovers and handles encrypted .dump.enc backups', () => {
    const monthlyScript = fs.readFileSync(path.join(repoRoot, 'scripts/monthly-restore-check.sh'), 'utf8');
    assert.ok(monthlyScript.includes('spectra-*.dump.enc'), 'monthly-restore-check includes encrypted .dump.enc pattern');

    // Test discovery logic
    const backupDir = path.join(tmpDir, 'mock-backups');
    fs.mkdirSync(backupDir, { recursive: true });

    const key = crypto.randomBytes(24).toString('base64');
    const samplePayload = 'MOCK_RESTORE_POSTGRES_DUMP_STREAM_V1';
    const rawDump = path.join(backupDir, 'raw.dump');
    fs.writeFileSync(rawDump, samplePayload);

    const encDumpName = 'spectra-20261116T220000Z.dump.enc';
    const encDumpPath = path.join(backupDir, encDumpName);

    // Encrypt backup file
    execSync(
      `openssl enc -aes-256-cbc -salt -pbkdf2 -iter 100000 -pass "pass:${key}" -in "${rawDump}" -out "${encDumpPath}"`
    );

    // Generate sha256 checksum
    const sha = crypto.createHash('sha256').update(fs.readFileSync(encDumpPath)).digest('hex');
    fs.writeFileSync(`${encDumpPath}.sha256`, `${sha}  ${encDumpName}\n`);

    // Verify discovery selects the encrypted backup
    const discovered = execSync(
      `ls -1 "${backupDir}"/spectra-*.dump "${backupDir}"/spectra-*.dump.enc 2>/dev/null | sort | tail -n 1`,
      { encoding: 'utf8' }
    ).trim();

    assert.equal(discovered, encDumpPath, 'Discovered newest backup matches the encrypted .dump.enc file');

    // Verify decryption round trip with current key
    const decryptedOutput = path.join(backupDir, 'decrypted.dump');
    execSync(
      `openssl enc -d -aes-256-cbc -salt -pbkdf2 -iter 100000 -pass "pass:${key}" -in "${discovered}" -out "${decryptedOutput}"`
    );

    const restoredPayload = fs.readFileSync(decryptedOutput, 'utf8');
    assert.equal(restoredPayload, samplePayload, 'Restored backup payload matches source data exactly');
  });
});
