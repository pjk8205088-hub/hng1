const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createReceiptMailer } = require('./receipt-mailer');

function setup(fetchImpl) {
  let time = Date.parse('2026-12-22T00:00:00Z');
  const env = { RESEND_API_KEY: 'test-key', HNG_EMAIL_FROM: 'test@example.com' };
  const order = { id: 'test-order', provider: 'paypal', status: 'paid', email: ' customer@example.com ', confirmationEmailQueuedAt: new Date(time).toISOString() };
  const opts = { env, save() {}, buildEmail: () => ({ subject: 'Receipt', text: 'Paid', html: '<p>Paid</p>' }), fetchImpl, now: () => time };
  return { order, env, opts, mailer: createReceiptMailer(opts), advance: ms => { time += ms; } };
}
const ok = () => ({ ok: true, status: 200, json: async () => ({ id: 'email-id' }) });

test('records provider acceptance and prevents sequential duplicates', async () => {
  let calls = 0;
  const s = setup(async () => { calls++; return ok(); });
  await s.mailer.send(s.order); await s.mailer.send(s.order);
  assert.equal(calls, 1); assert.equal(s.order.confirmationEmailId, 'email-id');
  assert.equal(s.order.confirmationEmailStatus, 'sent');
});
test('timeout retry survives restart with identical request body and key', async () => {
  const calls = [];
  const s = setup(async (_, options) => { calls.push(options); if (calls.length === 1) throw new Error('timeout'); return ok(); });
  await s.mailer.send(s.order);
  assert.equal(s.order.status, 'paid');
  await s.mailer.send(s.order); assert.equal(calls.length, 1);
  s.advance(60001); s.env.HNG_EMAIL_FROM = 'changed@example.com';
  const restored = JSON.parse(JSON.stringify(s.order));
  await createReceiptMailer(s.opts).send(restored);
  assert.equal(restored.confirmationEmailStatus, 'sent');
  assert.equal(calls[0].body, calls[1].body);
  assert.equal(calls[0].headers['Idempotency-Key'], calls[1].headers['Idempotency-Key']);
});
test('concurrent requests submit once', async () => {
  let finish, calls = 0;
  const s = setup(async () => { calls++; await new Promise(resolve => { finish = resolve; }); return ok(); });
  const first = s.mailer.send(s.order), second = s.mailer.send(s.order);
  finish(); await Promise.all([first, second]); assert.equal(calls, 1);
});
test('missing configuration recovers without losing paid status', async () => {
  const s = setup(async () => ok()); delete s.env.RESEND_API_KEY;
  await s.mailer.send(s.order); assert.equal(s.order.confirmationEmailStatus, 'not_configured');
  s.env.RESEND_API_KEY = 'test-key'; await s.mailer.send(s.order);
  assert.equal(s.order.confirmationEmailStatus, 'sent'); assert.equal(s.order.status, 'paid');
});
test('permanent rejection records safe error and does not loop', async () => {
  let calls = 0;
  const s = setup(async () => { calls++; return { ok: false, status: 403, json: async () => ({ name: 'validation_error', message: 'sensitive body' }) }; });
  await s.mailer.send(s.order); s.advance(600000); await s.mailer.send(s.order);
  assert.equal(calls, 1); assert.equal(s.order.confirmationEmailStatus, 'blocked');
  assert.deepEqual(s.order.confirmationEmailError, { httpStatus: 403, code: 'validation_error' });
});
test('rate limiting honors Retry-After', async () => {
  const s = setup(async () => ({ ok: false, status: 429, headers: { get: () => '120' }, json: async () => ({ name: 'rate_limit_exceeded' }) }));
  await s.mailer.send(s.order);
  assert.equal(Date.parse(s.order.confirmationEmailNextAttempt) - Date.parse(s.order.confirmationEmailLastAttempt), 120000);
});
test('unpaid and invalid address orders never submit', async () => {
  let calls = 0; const s = setup(async () => { calls++; return ok(); });
  s.order.status = 'pending'; await s.mailer.send(s.order);
  s.order.status = 'paid'; s.order.email = 'bad'; await s.mailer.send(s.order);
  assert.equal(calls, 0); assert.equal(s.order.confirmationEmailStatus, 'invalid_email');
});
test('ambiguous sends beyond idempotency window require review', async () => {
  let calls = 0; const s = setup(async () => { calls++; throw new Error('timeout'); });
  await s.mailer.send(s.order); s.advance(24 * 60 * 60 * 1000);
  await s.mailer.send(s.order); assert.equal(calls, 1);
  assert.equal(s.order.confirmationEmailStatus, 'review_required');
});
test('legacy attempts are not blindly resent', async () => {
  let calls = 0; const s = setup(async () => { calls++; return ok(); });
  delete s.order.confirmationEmailQueuedAt; s.order.confirmationEmailAttempts = 1;
  await s.mailer.send(s.order); assert.equal(calls, 0);
  assert.equal(s.order.confirmationEmailStatus, 'review_required');
});
