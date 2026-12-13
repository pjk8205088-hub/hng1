const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('PayPal application does not collect a Brazilian CPF', () => {
  const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
  assert.doesNotMatch(html, /<input[^>]*name="document"/);
  assert.match(html, /id="paypal-pay-button"/);
});
