import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { detectCreditBreaches, validateCreditCsv } from '../lib/creditCsvValidation.ts';

describe('Phase 4: Credit CSV validation & breach alerts', () => {
  it('detects missing required columns honestly', () => {
    const res = validateCreditCsv('counterparty', 'counterparty_id,rating\nCP-1,A');
    assert.ok(res.missingColumns.includes('counterparty_name'));
    assert.ok(res.missingColumns.includes('peak_pfe'));
    assert.equal(res.validRows.length, 0);
  });

  it('rejects negative or non-numeric cells and keeps valid rows', () => {
    const csv = [
      'counterparty_id,counterparty_name,rating,replacement_cost,peak_pfe,epe',
      'CP-1,Apex Markets,A,2500000,14000000,3200000',
      'CP-2,Bad Corp,BBB,not-a-number,1000000,-500',
    ].join('\n');
    const res = validateCreditCsv('counterparty', csv);
    assert.equal(res.totalRows, 2);
    assert.equal(res.validRows.length, 1);
    assert.equal(res.validRows[0].counterparty_id, 'CP-1');
    assert.equal(res.errors.length, 2);
    assert.equal(res.errors[0].row, 3);
  });

  it('emits structured breach alerts when thresholds are exceeded', () => {
    const alerts = detectCreditBreaches({ top1Share: 0.6, wwrUpliftPct: 0.227, oasDeltaBps: 30 });
    assert.equal(alerts.length, 3);
    assert.equal(alerts[0].id, 'top1-concentration');
    assert.equal(alerts[1].severity, 'critical');
    assert.equal(alerts[2].id, 'oas-widening');
    assert.deepEqual(detectCreditBreaches({ top1Share: 0.1, wwrUpliftPct: 0.05, oasDeltaBps: 10 }), []);
  });
});
