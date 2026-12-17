import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

function read(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

// 1. Custom modular pricing includes live broker integration & stock price alerts
const customPricing = read('components/billing/CustomFeaturePricingBuilder.tsx');
assert.ok(customPricing.includes('live_broker_integration'), 'Missing live_broker_integration in custom pricing');
assert.ok(customPricing.includes('stock_price_alerts'), 'Missing stock_price_alerts in custom pricing');

// 2. Tier limits enforce 2 stocks on Plus & Pro, more (25) on Institutional
const tierLimits = read('lib/useSubscriptionTier.ts');
assert.ok(tierLimits.includes('liveBrokerAllowed: false'), 'Free/Plus should disable liveBrokerAllowed by default');
assert.ok(tierLimits.includes('liveBrokerAllowed: true'), 'Pro/Institutional should allow liveBrokerAllowed');
assert.ok(tierLimits.includes('maxTrackedAlertStocks: 2'), 'Plus/Pro should limit tracked alert stocks to 2');
assert.ok(tierLimits.includes('maxTrackedAlertStocks: 25'), 'Institutional should allow 25 tracked alert stocks');

// 3. Live account modal enforces Groww-only availability + Non-Advisory & Loss Liability Agreement
const liveModal = read('components/studio/LiveAccountConnectModal.tsx');
assert.ok(liveModal.includes('Groww'), 'Missing Groww live option');
assert.ok(liveModal.includes('is not available right now'), 'Missing unavailable notice for non-Groww providers');
assert.ok(liveModal.includes('future updates'), 'Missing future updates message for non-Groww providers');
assert.ok(liveModal.includes('does NOT give trading or investment advice'), 'Missing no-advice clause');
assert.ok(liveModal.includes('NOT responsible for any financial loss'), 'Missing no-loss-liability clause');
assert.ok(liveModal.includes('I AGREE'), 'Missing explicit I AGREE confirmation');

// 4. StudioShell & MarketSettings wire LiveAccountConnectModal
const shell = read('components/studio/StudioShell.tsx');
const settings = read('components/studio/MarketSettings.tsx');
assert.ok(shell.includes('LiveAccountConnectModal'), 'StudioShell missing LiveAccountConnectModal');
assert.ok(settings.includes('LiveAccountConnectModal'), 'MarketSettings missing LiveAccountConnectModal');

// 5. NotificationDrawer & StockNotificationPanel implement "Notify me on this" with stock limits
const drawer = read('components/alerts/NotificationDrawer.tsx');
const stockPanel = read('components/alerts/StockNotificationPanel.tsx');
assert.ok(drawer.includes('StockNotificationPanel'), 'NotificationDrawer missing StockNotificationPanel');
assert.ok(stockPanel.includes('Notify me on this'), 'StockNotificationPanel missing Notify me on this button');
assert.ok(stockPanel.includes('maxStocks'), 'StockNotificationPanel missing maxStocks limit enforcement');

console.log('test-live-and-stock-alerts: all assertions passed');
