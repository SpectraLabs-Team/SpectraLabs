import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import pg from 'pg';

const root = path.resolve(import.meta.dirname, '..');

test('018_audit_retention.sql defines archive table, retention policy, and archive function', async () => {
  const sql = fs.readFileSync(path.join(root, 'db/migrations/018_audit_retention.sql'), 'utf8');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS audit_events_archive/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS audit_retention_policies/);
  assert.match(sql, /archive_audit_events_older_than/);

  const url = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
  if (!url) return;

  const auditSql = fs.readFileSync(path.join(root, 'db/migrations/006_audit.sql'), 'utf8');
  const schema = `audit_ret_test_${Date.now()}`;
  const pool = new pg.Pool({ connectionString: url });
  const client = await pool.connect();
  try {
    await client.query(`CREATE SCHEMA ${schema}`);
    await client.query(`SET search_path TO ${schema}, public`);
    await client.query(auditSql);
    await client.query(sql);

    const { rows: policyRows } = await client.query(
      'SELECT retention_days FROM audit_retention_policies WHERE id = 1',
    );
    assert.equal(policyRows.length, 1);
    assert.equal(policyRows[0].retention_days, 2555);

    const { rows: fnRows } = await client.query('SELECT archive_audit_events_older_than(2555) AS copied');
    assert.ok(Number(fnRows[0].copied) >= 0);
  } finally {
    await client.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`).catch(() => {});
    client.release();
    await pool.end();
  }
});
