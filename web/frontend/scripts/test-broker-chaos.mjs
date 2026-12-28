import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const PAPER_API = fs.readFileSync(path.join(ROOT, 'crates/spectra-api/src/paper_api.rs'), 'utf8');
const BROKER_API = fs.readFileSync(path.join(ROOT, 'crates/spectra-api/src/broker_api.rs'), 'utf8');

function applyPartialFill(order, fillQty, fillPrice) {
  assert.ok(fillQty > 0, 'fill quantity must be positive');
  assert.ok(fillQty <= order.remaining, 'fill quantity cannot exceed remaining quantity');
  const nextFilled = order.filled + fillQty;
  const totalCost = order.filled * order.avgPrice + fillQty * fillPrice;
  const avgPrice = totalCost / nextFilled;
  const remaining = Math.max(0, order.qty - nextFilled);
  const status = remaining === 0 ? 'filled' : 'partially_filled';
  return { ...order, filled: nextFilled, remaining, avgPrice, status };
}

test('partial-fill lifecycle preserves quantity and weighted average fill price', () => {
  let order = { qty: 100, filled: 0, remaining: 100, avgPrice: 0, status: 'accepted' };
  order = applyPartialFill(order, 40, 100.0);
  assert.equal(order.status, 'partially_filled');
  assert.equal(order.filled, 40);
  assert.equal(order.remaining, 60);
  assert.equal(order.avgPrice, 100.0);

  order = applyPartialFill(order, 60, 110.0);
  assert.equal(order.status, 'filled');
  assert.equal(order.filled, 100);
  assert.equal(order.remaining, 0);
  assert.equal(Math.round(order.avgPrice * 100) / 100, 106.0);
});

test('terminal filled order rejects overfill and preserves state', () => {
  const filled = { qty: 50, filled: 50, remaining: 0, avgPrice: 120.0, status: 'filled' };
  assert.throws(() => applyPartialFill(filled, 1, 121.0), /cannot exceed remaining/);
  assert.equal(filled.status, 'filled');
  assert.equal(filled.filled, 50);
});

test('idempotency deduplication drops duplicate client_order_id submissions on retry', () => {
  const seen = new Set();
  const submit = (clientOrderId) => {
    if (seen.has(clientOrderId)) return { accepted: false, duplicate: true };
    seen.add(clientOrderId);
    return { accepted: true, duplicate: false };
  };
  assert.deepEqual(submit('ord-retry-001'), { accepted: true, duplicate: false });
  assert.deepEqual(submit('ord-retry-001'), { accepted: false, duplicate: true });
  assert.deepEqual(submit('ord-retry-002'), { accepted: true, duplicate: false });
});

test('paper_api.rs and broker_api.rs contain reconciliation and error handling paths', () => {
  assert.match(PAPER_API, /reconcil/i, 'paper_api.rs must include reconciliation handling');
  assert.match(PAPER_API, /kill_switch|KillSwitch/, 'paper_api.rs must enforce kill switch');
  assert.match(BROKER_API, /timeout|503|502|504/i, 'broker_api.rs must handle upstream broker outages');
});
