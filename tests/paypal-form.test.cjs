const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('PayPal application does not collect a Brazilian CPF', () => {
  const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
  assert.doesNotMatch(html, /<input[^>]*name="document"/);
  assert.match(html, /id="paypal-pay-button"/);
});

test('PayPal order prefers guest card checkout when eligible', () => {
  const server = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
  assert.match(server, /payment_source:\s*\{\s*paypal:\s*\{\s*experience_context:\s*\{\s*landing_page:\s*'GUEST_CHECKOUT'/);
});
