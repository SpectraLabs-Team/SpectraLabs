// Unit tests for M47: Razorpay UPI Autopay & GST Invoice Engine
// Run: node scripts/test-billing.mjs
import { test, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);

// Transpile lib/billing.ts using typescript compiler
const ts = require(path.join(root, 'node_modules/typescript'));
const tsSource = fs.readFileSync(path.join(root, 'lib/billing.ts'), 'utf8');
const { outputText } = ts.transpileModule(tsSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});

const tempDir = path.join(root, 'node_modules', '.cache', 'billing-test');
fs.mkdirSync(tempDir, { recursive: true });
const tempFile = path.join(tempDir, 'billing.cjs');
fs.writeFileSync(tempFile, outputText);

const {
  PLANS_CATALOG,
  SELLER_METADATA,
  GST_STATE_MAP,
  validateGstin,
  calculateGstBreakdown,
} = require(tempFile);

describe('M47 Billing, Razorpay & Statutory GST Engine Tests', () => {
  it('PLANS_CATALOG contains valid tiers with accurate Indian pricing', () => {
    assert.strictEqual(PLANS_CATALOG.length, 4, 'Must support 4 tiers: Free, Plus, Pro, Institutional');
    
    const [free, plus, pro, inst] = PLANS_CATALOG;

    // Free tier
    assert.strictEqual(free.tier, 'free');
    assert.strictEqual(free.monthlyPriceInr, 0);
    assert.strictEqual(free.yearlyPriceInr, 0);
    assert.ok(free.features.length >= 4);

    // Plus tier (INR 499 / mo)
    assert.strictEqual(plus.tier, 'plus');
    assert.strictEqual(plus.monthlyPriceInr, 499);
    assert.strictEqual(plus.yearlyPriceInr, 4990);
    assert.strictEqual(plus.monthlyPricePaisa, 49900);
    assert.strictEqual(plus.yearlyPricePaisa, 499000);
    assert.strictEqual(plus.recommended, false);
    assert.ok(plus.features.some((f) => f.includes('50 backtests')));

    // Pro tier (INR 1,199 / mo)
    assert.strictEqual(pro.tier, 'pro');
    assert.strictEqual(pro.monthlyPriceInr, 1199);
    assert.strictEqual(pro.yearlyPriceInr, 11990);
    assert.strictEqual(pro.monthlyPricePaisa, 119900);
    assert.strictEqual(pro.yearlyPricePaisa, 1199000);
    assert.strictEqual(pro.recommended, true);
    assert.ok(pro.features.some((f) => f.includes('GIFT Nifty')));

    // Institutional tier (INR 7,999 / mo)
    assert.strictEqual(inst.tier, 'institutional');
    assert.strictEqual(inst.monthlyPriceInr, 7999);
    assert.strictEqual(inst.yearlyPriceInr, 79990);
    assert.strictEqual(inst.monthlyPricePaisa, 799900);
    assert.strictEqual(inst.yearlyPricePaisa, 7999000);
    assert.ok(inst.features.some((f) => f.includes('Dedicated engine cluster')));
  });

  it('SELLER_METADATA enforces statutory Maharashtra entity details', () => {
    assert.strictEqual(SELLER_METADATA.legalName, 'SpectraLabs Technologies Private Limited');
    assert.strictEqual(SELLER_METADATA.gstin, '27AAPCS1234F1Z5');
    assert.strictEqual(SELLER_METADATA.pan, 'AAPCS1234F');
    assert.strictEqual(SELLER_METADATA.state, 'Maharashtra');
    assert.strictEqual(SELLER_METADATA.stateCode, '27');
    assert.strictEqual(SELLER_METADATA.hsnSac, '998314');
  });

  it('validateGstin validates 15-character GST numbers and resolves state names', () => {
    // Valid Maharashtra GSTIN
    const mh = validateGstin('27AAPCS1234F1Z5');
    assert.strictEqual(mh.valid, true);
    assert.strictEqual(mh.stateCode, '27');
    assert.strictEqual(mh.stateName, 'Maharashtra');

    // Valid Karnataka GSTIN
    const ka = validateGstin('29AABCU9603R1ZM');
    assert.strictEqual(ka.valid, true);
    assert.strictEqual(ka.stateCode, '29');
    assert.strictEqual(ka.stateName, 'Karnataka');

    // Valid Delhi GSTIN
    const dl = validateGstin('07AAAAA0000A1Z5');
    assert.strictEqual(dl.valid, true);
    assert.strictEqual(dl.stateCode, '07');
    assert.strictEqual(dl.stateName, 'Delhi');

    // Invalid GSTINs
    assert.strictEqual(validateGstin('').valid, false);
    assert.strictEqual(validateGstin('SHORT').valid, false);
    assert.strictEqual(validateGstin('27AAPCS1234F1Z').valid, false); // 14 chars
    assert.strictEqual(validateGstin('27AAPCS1234F1Z59').valid, false); // 16 chars
    assert.strictEqual(validateGstin('XXAAPCS1234F1Z5').valid, false); // non-numeric state code
  });

  it('calculateGstBreakdown computes intra-state CGST + SGST (9% + 9%) accurately', () => {
    // Pro monthly subscription: INR 1,199 in Maharashtra (code 27)
    const breakdown = calculateGstBreakdown(1199, '27');
    assert.strictEqual(breakdown.isIntraState, true);
    assert.strictEqual(breakdown.subtotalInr, 1199);
    assert.strictEqual(breakdown.cgstInr, 107.91);
    assert.strictEqual(breakdown.sgstInr, 107.91);
    assert.strictEqual(breakdown.igstInr, 0);
    assert.strictEqual(breakdown.totalInr, 1414.82);
    assert.strictEqual(breakdown.taxRatePercent, 18);
  });

  it('calculateGstBreakdown computes inter-state IGST (18%) accurately', () => {
    // Pro monthly subscription: INR 1,199 in Karnataka (code 29)
    const breakdown = calculateGstBreakdown(1199, '29');
    assert.strictEqual(breakdown.isIntraState, false);
    assert.strictEqual(breakdown.subtotalInr, 1199);
    assert.strictEqual(breakdown.cgstInr, 0);
    assert.strictEqual(breakdown.sgstInr, 0);
    assert.strictEqual(breakdown.igstInr, 215.82);
    assert.strictEqual(breakdown.totalInr, 1414.82);
    assert.strictEqual(breakdown.taxRatePercent, 18);

    // Institutional annual subscription: INR 79,990 in Delhi (code 07)
    const instBreakdown = calculateGstBreakdown(79990, '07');
    assert.strictEqual(instBreakdown.isIntraState, false);
    assert.strictEqual(instBreakdown.subtotalInr, 79990);
    assert.strictEqual(instBreakdown.igstInr, 14398.20);
    assert.strictEqual(instBreakdown.totalInr, 94388.20);
  });
});
