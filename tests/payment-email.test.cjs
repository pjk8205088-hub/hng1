const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const start = source.indexOf('function formatBrl(');
const end = source.indexOf('async function sendPaymentConfirmationEmail(', start);
const helpers = source.slice(start, end);

function run(expr, env = {}) {
  return vm.runInNewContext(`${helpers}\n${expr}`, { process: { env }, Intl, Date, String, Number });
}

const order = { id: 'CHK-1', customer: 'Ana <b>', email: 'ana@example.com', plan: 'Plano Basic', amount: 1, provider: 'paypal', paidAt: '2026-12-17T12:00:00Z' };

test('English and Portuguese messages both include the paid amount', () => {
  const { amount, en, pt } = run(`paymentConfirmationMessages(${JSON.stringify(order)})`);
  assert.match(amount, /R\$\s?1,00/);
  assert.ok(en.includes(`Your payment of ${amount} has been completed`));
  assert.ok(pt.includes(`Seu pagamento de ${amount} foi concluído`));
  assert.ok(en.includes('CHK-1') && pt.includes('CHK-1'));
});

test('email contains both languages, escapes HTML and marks sandbox', () => {
  const sandbox = run(`paymentConfirmationEmail(${JSON.stringify(order)})`, { PAYPAL_MODE: 'sandbox' });
  assert.ok(sandbox.subject.startsWith('[TEST]'));
  assert.ok(sandbox.html.includes('Payment completed') && sandbox.html.includes('Pagamento concluído'));
  assert.ok(!sandbox.html.includes('<b>') && sandbox.html.includes('&lt;b&gt;'));
  const live = run(`paymentConfirmationEmail(${JSON.stringify(order)})`, { PAYPAL_MODE: 'live' });
  assert.ok(!live.subject.includes('[TEST]'));
  assert.ok(!live.html.includes('Sandbox'));
});

test('PayPal return sends the confirmation email after marking paid', () => {
  const handler = source.slice(source.indexOf("if (pathname === '/api/payments/paypal/return'"));
  assert.ok(handler.indexOf("order.status = 'paid'") < handler.indexOf('await sendPaymentConfirmationEmail(order)'));
});
