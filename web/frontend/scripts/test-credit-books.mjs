import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

const root = path.resolve(import.meta.dirname, '..');
const migration = fs.readFileSync(path.join(root, 'db/migrations/020_credit_books.sql'), 'utf8');
const route = fs.readFileSync(path.join(root, 'app/api/risk/books/route.ts'), 'utf8');
const authTest = fs.readFileSync(path.join(root, 'scripts/test-auth.mjs'), 'utf8');

describe('Phase 2: Credit books Postgres persistence', () => {
  it('defines credit_books table with kind check constraint and unique key', () => {
    assert.ok(migration.includes('CREATE TABLE IF NOT EXISTS credit_books'));
    assert.ok(migration.includes("CHECK (kind IN ('credit', 'counterparty', 'spread'))"));
    assert.ok(migration.includes('UNIQUE (user_id, kind, name)'));
  });

  it('requires authenticated user in both GET and POST handlers', () => {
    const matches = route.match(/await requireUser\(\)/g) ?? [];
    assert.equal(matches.length, 2, 'Both GET and POST must call requireUser()');
    assert.ok(route.includes("ON CONFLICT (user_id, kind, name)"));
  });

  it('registers risk/books GET and POST in test-auth.mjs ROUTE_RULES', () => {
    assert.ok(authTest.includes("'risk/books GET': 'user'"));
    assert.ok(authTest.includes("'risk/books POST': 'user'"));
  });

  it('mounts SavedCreditBooksControl in all 3 credit labs', () => {
    for (const [file, kind] of [
      ['components/studio/CreditRiskLab.tsx', 'kind="credit"'],
      ['components/studio/CounterpartyRiskLab.tsx', 'kind="counterparty"'],
      ['components/studio/CreditSpreadRiskLab.tsx', 'kind="spread"'],
    ]) {
      const src = fs.readFileSync(path.join(root, file), 'utf8');
      assert.ok(src.includes('<SavedCreditBooksControl'), `${file} must mount SavedCreditBooksControl`);
      assert.ok(src.includes(kind), `${file} must pass ${kind}`);
    }
  });
});
