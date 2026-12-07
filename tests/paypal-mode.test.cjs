const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const start = source.indexOf('function paypalEnabled()');
const end = source.indexOf('function paypalApiBase()', start);
const functions = source.slice(start, end);

function enabled(overrides = {}) {
  const env = {
    PAYPAL_CLIENT_ID: 'sandbox-client', PAYPAL_CLIENT_SECRET: 'sandbox-secret',
    PAYPAL_ENABLED: 'true', PAYPAL_MODE: 'sandbox', RAILWAY_ENVIRONMENT_NAME: 'staging',
    ...overrides,
  };
  return vm.runInNewContext(`${functions}\npaypalEnabled()`, { process: { env } });
}

test('PayPal requires explicit enablement and both credentials', () => {
  assert.equal(enabled({ PAYPAL_ENABLED: '' }), false);
  assert.equal(enabled({ PAYPAL_CLIENT_ID: '' }), false);
  assert.equal(enabled({ PAYPAL_CLIENT_SECRET: '' }), false);
});

test('sandbox PayPal cannot run in production', () => {
  assert.equal(enabled(), true);
  assert.equal(enabled({ RAILWAY_ENVIRONMENT_NAME: 'production' }), false);
});

test('live PayPal requires merchant, BRL, price, and sandbox approvals', () => {
  const live = { PAYPAL_MODE: 'live', RAILWAY_ENVIRONMENT_NAME: 'production', PAYPAL_LIVE_ENABLED: 'true',
    PAYPAL_SANDBOX_VERIFIED: 'true', PAYPAL_BRL_APPROVED: 'true', HNG_PRICES_APPROVED: 'true' };
  assert.equal(enabled(live), true);
  for (const key of ['PAYPAL_LIVE_ENABLED', 'PAYPAL_SANDBOX_VERIFIED', 'PAYPAL_BRL_APPROVED', 'HNG_PRICES_APPROVED']) {
    assert.equal(enabled({ ...live, [key]: '' }), false, key);
  }
});

test('PayPal return captures server-side and checks capture before paid state', () => {
  const handler = source.slice(source.indexOf("if (pathname === '/api/payments/paypal/return'"), source.indexOf("if (pathname === '/api/payments/payverse'", source.indexOf("if (pathname === '/api/payments/paypal/return'")));
  for (const required of ['paypalOrderId === token', '/capture', "capture.status !== 'COMPLETED'", "payment?.status !== 'COMPLETED'", "payment?.amount?.currency_code !== 'BRL'", 'Number(payment?.amount?.value) !== Number(order.amount)', 'unit?.reference_id !== order.id', "order.status = 'paid'"]) {
    assert.ok(handler.includes(required), required);
  }
});
