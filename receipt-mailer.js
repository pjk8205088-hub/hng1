// A persisted, single-process outbox. Use a persistent ADMIN_DATA_DIR volume.
function createReceiptMailer({ env, save, buildEmail, fetchImpl = fetch, now = Date.now }) {
  const active = new Map();
  const retryWindow = 23 * 60 * 60 * 1000;
  async function deliver(order) {
    if (order.status !== 'paid' || order.provider !== 'paypal' || order.confirmationEmailStatus === 'sent') return;
    if (order.confirmationEmailNextAttempt && Date.parse(order.confirmationEmailNextAttempt) > now()) return;
    if (['invalid_email', 'blocked', 'review_required'].includes(order.confirmationEmailStatus)) return;
    // Old failures lack a reliable first-attempt timestamp. Do not risk a duplicate.
    if (!order.confirmationEmailQueuedAt && order.confirmationEmailAttempts) {
      order.confirmationEmailStatus = 'review_required'; save(); return;
    }
    if (order.confirmationEmailFirstAttempt && now() - Date.parse(order.confirmationEmailFirstAttempt) >= retryWindow) {
      order.confirmationEmailStatus = 'review_required'; save(); return;
    }
    if (!env.RESEND_API_KEY || !env.HNG_EMAIL_FROM) {
      console.error("[receipt-mailer] Email not configured: missing RESEND_API_KEY or HNG_EMAIL_FROM. Set them in Railway environment variables.");
      order.confirmationEmailStatus = 'not_configured';
      order.confirmationEmailError = { code: 'missing_email_configuration' };
      save(); return;
    }
    const email = String(order.email || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      order.confirmationEmailStatus = 'invalid_email'; save(); return;
    }
    order.confirmationEmailQueuedAt ||= new Date(now()).toISOString();
    // Freeze the request so retries use exactly the same idempotent payload.
    if (!order.confirmationEmailPayload) {
      const bcc = (env.HNG_EMAIL_ADMIN_BCC || '').split(',').map(x => x.trim()).filter(Boolean);
      order.confirmationEmailPayload = {
        from: env.HNG_EMAIL_FROM, to: [email], ...buildEmail(order),
        ...(bcc.length ? { bcc } : {}),
        ...(env.HNG_EMAIL_REPLY_TO ? { reply_to: env.HNG_EMAIL_REPLY_TO } : {}),
      };
    }
    const at = new Date(now()).toISOString();
    order.confirmationEmailFirstAttempt ||= at;
    order.confirmationEmailLastAttempt = at;
    order.confirmationEmailAttempts = (order.confirmationEmailAttempts || 0) + 1;
    order.confirmationEmailStatus = 'pending';
    const attempt = { at, status: 'pending' };
    order.confirmationEmailHistory = [...(order.confirmationEmailHistory || []).slice(-19), attempt];
    save();
    let retryable = true;
    let retryAfter = 0;
    try {
      const response = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': `hng-receipt-${order.id}` },
        body: JSON.stringify(order.confirmationEmailPayload), signal: AbortSignal.timeout(10000),
      });
      const result = await response.json().catch(() => ({}));
      if (response.ok && result.id) {
        // 'sent' means accepted by Resend, not confirmed inbox delivery.
        order.confirmationEmailStatus = 'sent';
        order.confirmationEmailId = result.id;
        order.confirmationEmailSentAt = new Date(now()).toISOString();
        delete order.confirmationEmailError;
        delete order.confirmationEmailNextAttempt;
      } else {
        retryable = response.status === 429 || response.status >= 500 || response.ok;
        const code = String(result.name || 'provider_error').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
        order.confirmationEmailError = { httpStatus: response.status, code };
        order.confirmationEmailStatus = retryable ? 'failed' : 'blocked';
        const header = response.headers?.get('retry-after');
        retryAfter = Number(header) * 1000 || Math.max(0, Date.parse(header) - now()) || 0;
      }
    } catch {
      order.confirmationEmailStatus = 'failed';
      order.confirmationEmailError = { code: 'network_or_timeout' };
    }
    if (order.confirmationEmailStatus === 'failed' && retryable) {
      const delay = Math.max(retryAfter, Math.min(60 * 60 * 1000, 60000 * 2 ** Math.min(order.confirmationEmailAttempts - 1, 6)));
      order.confirmationEmailNextAttempt = new Date(now() + delay).toISOString();
    }
    attempt.status = order.confirmationEmailStatus;
    if (order.confirmationEmailError) attempt.error = { ...order.confirmationEmailError };
    save();
  }
  function send(order) {
    if (active.has(order.id)) return active.get(order.id);
    const task = deliver(order).finally(() => active.delete(order.id));
    active.set(order.id, task);
    return task;
  }
  return { send };
}
module.exports = { createReceiptMailer };
