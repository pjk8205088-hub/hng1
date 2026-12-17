const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const QRCode = require('qrcode');

const publicDir = path.join(__dirname, 'public');
const dataDir = process.env.ADMIN_DATA_DIR || path.join(__dirname, 'data');
const dataFile = process.env.ADMIN_DATA_FILE || path.join(dataDir, 'admin-data.json');
const port = Number(process.env.PORT || 3000);
const sessionTtlMs = 8 * 60 * 60 * 1000;
const sessions = new Map();
const planNames = new Map([
  ['consultation-30', 'Consulta de adaptação em Seul (30 minutos)'],
  ['basic', 'Plano Basic'],
  ['standard', 'Plano Standard'],
  ['all-in', 'Plano All-In'],
]);

const mimeTypes = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.js', 'application/javascript; charset=utf-8'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.svg', 'image/svg+xml'],
  ['.ico', 'image/x-icon'],
  ['.json', 'application/json; charset=utf-8'],
]);

const defaultData = {
  orders: [],
  members: [],
  referralCodes: [],
  products: {},
  checkout: {},
  activity: [],
};

function loadData() {
  try {
    if (!fs.existsSync(dataFile)) return structuredClone(defaultData);
    const parsed = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
    return {
      ...structuredClone(defaultData),
      ...parsed,
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      members: Array.isArray(parsed.members) ? parsed.members : [],
      referralCodes: Array.isArray(parsed.referralCodes) ? parsed.referralCodes : [],
      products: parsed.products && typeof parsed.products === 'object' ? parsed.products : {},
      checkout: parsed.checkout && typeof parsed.checkout === 'object' ? parsed.checkout : {},
      activity: Array.isArray(parsed.activity) ? parsed.activity : [],
    };
  } catch (error) {
    console.warn('Unable to load admin data; starting with an empty store.', error.message);
    return structuredClone(defaultData);
  }
}

let data = loadData();

function saveData() {
  fs.mkdirSync(path.dirname(dataFile), { recursive: true });
  const tempFile = `${dataFile}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(data, null, 2));
  fs.renameSync(tempFile, dataFile);
}

function sendJson(res, status, payload, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(JSON.stringify(payload));
}

function readJson(req, maxBytes = 512 * 1024) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      body += chunk;
      if (Buffer.byteLength(body, 'utf8') > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function readJsonWithRawBody(req, maxBytes = 512 * 1024) {
  return new Promise((resolve, reject) => {
    let rawBody = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      rawBody += chunk;
      if (Buffer.byteLength(rawBody, 'utf8') > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve({ body: rawBody ? JSON.parse(rawBody) : {}, rawBody });
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function cleanText(value, maxLength = 240) {
  return String(value ?? '').trim().slice(0, maxLength);
}

function resolvePlan(value) {
  const key = cleanText(value, 80).toLowerCase();
  if (key === 'test-100') {
    return process.env.RAILWAY_ENVIRONMENT_NAME !== 'production'
      ? { name: 'Plano Teste R$100', amount: 100, testOnly: true }
      : null;
  }
  const name = planNames.get(key);
  if (!name || process.env.HNG_PRICES_APPROVED !== 'true') return null;
  if (key === 'consultation-30') return { name, amount: 1, testOnly: false };
  const variable = { basic: 'HNG_BASIC_PRICE_BRL', standard: 'HNG_STANDARD_PRICE_BRL', 'all-in': 'HNG_ALLIN_PRICE_BRL' }[key];
  const amount = Number(process.env[variable]);
  return Number.isFinite(amount) && amount > 0 ? { name, amount, testOnly: false } : null;
}

function parseCookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').filter(Boolean).map((part) => {
    const index = part.indexOf('=');
    return [part.slice(0, index).trim(), decodeURIComponent(part.slice(index + 1).trim())];
  }));
}

function adminConfigured() {
  return Boolean(process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD);
}

function hasAdminSession(req) {
  const token = parseCookies(req).hng_admin_session;
  if (!token) return false;
  const expiresAt = sessions.get(token);
  if (!expiresAt || expiresAt < Date.now()) {
    sessions.delete(token);
    return false;
  }
  sessions.set(token, Date.now() + sessionTtlMs);
  return true;
}

function createSession() {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, Date.now() + sessionTtlMs);
  return token;
}

function sessionCookie(token, maxAge = Math.floor(sessionTtlMs / 1000)) {
  return `hng_admin_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}`;
}

function ebanxConfigured() {
  return Boolean(process.env.EBANX_INTEGRATION_KEY);
}

function ebanxEnabled() {
  return process.env.EBANX_ENABLED === 'true' && ebanxConfigured();
}

function ebanxApiBase() {
  return (process.env.EBANX_API_BASE || 'https://sandbox.ebanxpay.com').replace(/\/$/, '');
}

// dLocal Go uses a separate API and credential pair from the enterprise dLocal API.
// Keep it independently gated so Sandbox keys can never be used as live keys.
function dLocalGoEnabled() {
  return process.env.DLOCAL_GO_ENABLED === 'true'
    && Boolean(process.env.DLOCAL_GO_API_KEY && process.env.DLOCAL_GO_API_SECRET);
}

function dLocalGoApiBase() {
  const mode = process.env.DLOCAL_GO_MODE || 'sandbox';
  return (process.env.DLOCAL_GO_API_BASE || (mode === 'live' ? 'https://api.dlocalgo.com' : 'https://api-sbx.dlocalgo.com')).replace(/\/$/, '');
}

function payverseConfigured() {
  return Boolean(process.env.PAYVERSE_MID && process.env.PAYVERSE_CLIENT_KEY && process.env.PAYVERSE_SECRET_KEY);
}

function payverseEnabled() {
  const mode = process.env.PAYVERSE_MODE || 'sandbox';
  return process.env.PAYVERSE_ENABLED === 'true'
    && payverseConfigured()
    && ((mode === 'sandbox' && process.env.RAILWAY_ENVIRONMENT_NAME !== 'production')
      || (mode === 'live'
        && process.env.RAILWAY_ENVIRONMENT_NAME === 'production'
        && process.env.PAYVERSE_LIVE_ENABLED === 'true'));
}

function formatBrl(amount) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(amount) || 0);
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

// Two payment-confirmed messages (English + Portuguese) with the paid amount.
function paymentConfirmationMessages(order) {
  const amount = formatBrl(order.amount);
  const name = order.customer || 'Customer';
  const paidAt = order.paidAt ? new Date(order.paidAt) : new Date();
  const whatsapp = 'https://wa.me/821086523504';
  const en = [
    `Hello ${name},`,
    '',
    `Your payment of ${amount} has been completed successfully.`,
    '',
    `Order number: ${order.id}`,
    `Product: ${order.plan}`,
    `Amount paid: ${amount}`,
    `Payment date: ${paidAt.toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' })} (Brasília time)`,
    '',
    'Our team will contact you on WhatsApp shortly to schedule your next steps.',
    `If you have any questions, reply to this email or message us: ${whatsapp}`,
    '',
    'Thank you for choosing H&G.',
  ].join('\n');
  const pt = [
    `Olá ${name},`,
    '',
    `Seu pagamento de ${amount} foi concluído com sucesso.`,
    '',
    `Número do pedido: ${order.id}`,
    `Produto: ${order.plan}`,
    `Valor pago: ${amount}`,
    `Data do pagamento: ${paidAt.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })} (horário de Brasília)`,
    '',
    'Nossa equipe entrará em contato pelo WhatsApp em breve para agendar os próximos passos.',
    `Se tiver dúvidas, responda a este e-mail ou fale conosco: ${whatsapp}`,
    '',
    'Obrigado por escolher a H&G.',
  ].join('\n');
  return { amount, en, pt };
}

function paymentConfirmationEmail(order) {
  const { amount, en, pt } = paymentConfirmationMessages(order);
  const sandbox = order.provider === 'paypal' && process.env.PAYPAL_MODE !== 'live';
  const prefix = sandbox ? '[TEST] ' : '';
  const subject = `${prefix}H&G – Payment of ${amount} completed / Pagamento de ${amount} concluído`;
  const text = `${en}\n\n----------------------------------------\n\n${pt}`;
  const block = (title, body) => `<h2 style="font-size:18px;margin:0 0 12px">${escapeHtml(title)}</h2>`
    + `<p style="margin:0;white-space:pre-line;line-height:1.6">${escapeHtml(body)}</p>`;
  const html = '<div style="font-family:Arial,Helvetica,sans-serif;color:#1f2937;max-width:560px;margin:0 auto">'
    + (sandbox ? '<p style="background:#fef3c7;padding:8px 12px;border-radius:6px">Sandbox test – no real money was charged.</p>' : '')
    + block('Payment completed', en)
    + '<hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0">'
    + block('Pagamento concluído', pt)
    + '</div>';
  return { subject, text, html };
}

async function sendPaymentConfirmationEmail(order) {
  if (order.confirmationEmailStatus === 'sent') return;
  if (!process.env.RESEND_API_KEY || !process.env.HNG_EMAIL_FROM) {
    order.confirmationEmailStatus = 'not_configured';
    saveData();
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(order.email || '')) {
    order.confirmationEmailStatus = 'invalid_email';
    saveData();
    return;
  }
  const { subject, text, html } = paymentConfirmationEmail(order);
  order.confirmationEmailAttempts = (order.confirmationEmailAttempts || 0) + 1;
  order.confirmationEmailLastAttempt = new Date().toISOString();
  const attempt = { at: order.confirmationEmailLastAttempt, status: 'pending' };
  (order.confirmationEmailHistory ||= []).push(attempt);
  saveData();
  const bcc = (process.env.HNG_EMAIL_ADMIN_BCC || '').split(',').map((item) => item.trim()).filter(Boolean);
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': `hng-receipt-${order.id}` },
      body: JSON.stringify({
        from: process.env.HNG_EMAIL_FROM, to: [order.email], subject, text, html,
        ...(bcc.length ? { bcc } : {}),
        ...(process.env.HNG_EMAIL_REPLY_TO ? { reply_to: process.env.HNG_EMAIL_REPLY_TO } : {}),
      }),
      signal: AbortSignal.timeout(10000),
    });
    order.confirmationEmailStatus = response.ok ? 'sent' : 'failed';
    if (response.ok) order.confirmationEmailSentAt = new Date().toISOString();
  } catch { order.confirmationEmailStatus = 'failed'; }
  attempt.status = order.confirmationEmailStatus;
  saveData();
}

function paypalEnabled() {
  const mode = process.env.PAYPAL_MODE || 'sandbox';
  if (process.env.PAYPAL_ENABLED !== 'true' || !process.env.PAYPAL_CLIENT_ID || !process.env.PAYPAL_CLIENT_SECRET) return false;
  if (mode === 'sandbox') {
    return process.env.RAILWAY_ENVIRONMENT_NAME !== 'production';
  }
  return mode === 'live'
    && process.env.RAILWAY_ENVIRONMENT_NAME === 'production'
    && process.env.PAYPAL_LIVE_ENABLED === 'true'
    && process.env.PAYPAL_SANDBOX_VERIFIED === 'true'
    && process.env.PAYPAL_BRL_APPROVED === 'true'
    && process.env.HNG_PRICES_APPROVED === 'true';
}

function paypalApiBase() {
  return process.env.PAYPAL_MODE === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
}

async function paypalRequest(endpoint, payload, requestId) {
  const auth = Buffer.from(`${process.env.PAYPAL_CLIENT_ID}:${process.env.PAYPAL_CLIENT_SECRET}`).toString('base64');
  const tokenResponse = await fetch(`${paypalApiBase()}/v1/oauth2/token`, {
    method: 'POST', headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials', signal: AbortSignal.timeout(10000),
  });
  const token = await tokenResponse.json().catch(() => ({}));
  if (!tokenResponse.ok || !token.access_token) throw new Error('PayPal authentication unavailable.');
  const response = await fetch(`${paypalApiBase()}${endpoint}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token.access_token}`, 'Content-Type': 'application/json',
      'PayPal-Request-Id': requestId, Prefer: 'return=representation',
    },
    ...(payload ? { body: JSON.stringify(payload) } : {}),
    signal: AbortSignal.timeout(15000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`PayPal request failed (${response.status}).`);
  return result;
}

function payverseSdkUrl() {
  const mode = process.env.PAYVERSE_MODE || 'sandbox';
  return mode === 'live'
    ? 'https://ui.payverseglobal.com/js/payments.js'
    : 'https://ui-snd.payverseglobal.com/js/payments.js';
}

function payverseSign(orderId, amount, reqDate) {
  const normalizedAmount = String(Number(amount));
  const plainText = `||${process.env.PAYVERSE_SECRET_KEY}||${process.env.PAYVERSE_MID}||${orderId}||${normalizedAmount}||${reqDate}||`;
  return crypto.createHash('sha512').update(plainText, 'utf8').digest('hex');
}

function payverseApiBase() {
  return process.env.PAYVERSE_MODE === 'live'
    ? 'https://pay.payverseglobal.com'
    : 'https://pay-snd.payverseglobal.com';
}

function payverseHeaders() {
  return {
    'Content-Type': 'application/json; charset=utf-8',
    mid: process.env.PAYVERSE_MID,
    clientKey: process.env.PAYVERSE_CLIENT_KEY,
  };
}

async function payverseRequest(pathname, options = {}) {
  const response = await fetch(`${payverseApiBase()}${pathname}`, {
    ...options,
    headers: { ...payverseHeaders(), ...options.headers },
    signal: AbortSignal.timeout(10000),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(`PayVerse API returned HTTP ${response.status}.`);
  return body;
}

async function payverseReconcileOrder(orderIndex) {
  const order = data.orders[orderIndex];
  if (order.provider !== 'payverse' || !order.payverseReqDate) throw new Error('PayVerse 주문 정보가 없습니다.');
  if (order.status === 'paid') return { verified: true, status: 'paid' };
  if (order.status !== 'pending') return { verified: false, status: order.status };
  const date = order.payverseReqDate.slice(0, 8);
  const result = await payverseRequest(`/payment/search/orderId/${encodeURIComponent(order.id)}?date=${date}`);
  if (result.resultStatus !== 'SUCCESS') return { verified: false, status: result.resultStatus || 'UNKNOWN' };
  if (result.orderId !== order.id
    || result.requestCurrency !== 'BRL'
    || Number(result.requestAmount) !== Number(order.amount)
    || result.transactionType !== '0040'
    || result.transactionStatus !== 'SUCCESS'
    || !result.tid) {
    return { verified: false, status: 'MISMATCH' };
  }
  data.orders[orderIndex] = { ...order, providerPaymentId: String(result.tid), status: 'paid', paidAt: new Date().toISOString() };
  saveData();
  return { verified: true, status: 'paid' };
}

function ebanxJwsSignature(rawBody) {
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', kid: process.env.EBANX_JWS_KID, b64: false, crit: ['b64'] })).toString('base64url');
  const signature = crypto.sign('RSA-SHA256', Buffer.from(header + '.' + rawBody, 'utf8'), process.env.EBANX_JWS_PRIVATE_KEY);
  return header + '..' + signature.toString('base64url');
}

async function dLocalGoRequest(pathname, payload, method = 'POST') {
  const response = await fetch(`${dLocalGoApiBase()}${pathname}`, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.DLOCAL_GO_API_KEY}:${process.env.DLOCAL_GO_API_SECRET}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    ...(method === 'GET' ? {} : { body: JSON.stringify(payload) }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.message || body.error || `dLocal Go request failed (${response.status}).`);
  return body;
}

async function ebanxRequest(pathname, payload) {
  const response = await fetch(`${ebanxApiBase()}${pathname}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.status === 'ERROR') {
    throw new Error(body.status_description || body.error || `EBANX request failed (${response.status}).`);
  }
  return body;
}

function validCpf(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (!/^\d{11}$/.test(digits) || /^(\d)\1{10}$/.test(digits)) return false;
  const checkDigit = (length) => {
    let sum = 0;
    for (let index = 0; index < length; index += 1) sum += Number(digits[index]) * (length + 1 - index);
    const remainder = (sum * 10) % 11;
    return remainder === 10 ? 0 : remainder;
  };
  return checkDigit(9) === Number(digits[9]) && checkDigit(10) === Number(digits[10]);
}

function resolveFile(requestPath) {
  const cleanPath = decodeURIComponent(requestPath.split('?')[0]).replace(/^\/+/, '');
  if (cleanPath === 'admin') return path.join(publicDir, 'admin.html');
  const candidate = cleanPath ? path.join(publicDir, cleanPath) : path.join(publicDir, 'index.html');
  if (candidate.startsWith(publicDir) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
    return candidate;
  }
  return path.join(publicDir, 'index.html');
}

async function handleApi(req, res, pathname) {
  if (pathname === '/api/admin/login' && req.method === 'POST') {
    if (!adminConfigured()) {
      return sendJson(res, 503, { error: '서버에 관리자 계정이 설정되지 않았습니다.' });
    }
    const body = await readJson(req, 16 * 1024);
    const email = cleanText(body.email, 160).toLowerCase();
    const password = String(body.password ?? '');
    const adminEmails = [process.env.ADMIN_EMAIL, ...(process.env.ADMIN_EMAIL_ALIASES || '').split(',')]
      .map((value) => cleanText(value, 160).toLowerCase())
      .filter(Boolean);
    if (!adminEmails.includes(email) || password !== process.env.ADMIN_PASSWORD) {
      return sendJson(res, 401, { error: '이메일 또는 비밀번호가 올바르지 않습니다.' });
    }
    const token = createSession();
    return sendJson(res, 200, { ok: true, email }, { 'Set-Cookie': sessionCookie(token) });
  }

  if (pathname === '/api/admin/session' && req.method === 'GET') {
    return hasAdminSession(req)
      ? sendJson(res, 200, { authenticated: true, email: process.env.ADMIN_EMAIL })
      : sendJson(res, 401, { authenticated: false });
  }

  if (pathname === '/api/admin/logout' && req.method === 'POST') {
    const token = parseCookies(req).hng_admin_session;
    if (token) sessions.delete(token);
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie('', 0) });
  }

  if (pathname === '/api/checkout' && req.method === 'POST') {
    const body = await readJson(req, 64 * 1024);
    const now = new Date();
    const selectedPlan = resolvePlan(body.plan);
    if (!selectedPlan) return sendJson(res, 400, { error: 'Plan price is not approved or this test product is unavailable.' });
    if (selectedPlan.testOnly && (!paypalEnabled() || process.env.PAYPAL_MODE !== 'sandbox')) return sendJson(res, 503, { error: 'PayPal Sandbox payment is not available.' });
    const order = {
      id: cleanText(body.id, 80) || `CHK-${Date.now()}`,
      customer: cleanText(body.customer || body.name, 120) || 'Cliente sem nome',
      whatsapp: cleanText(body.whatsapp || body.phone, 80),
      email: cleanText(body.email, 160),
      plan: selectedPlan.name,
      paymentMethod: body.paymentMethod === 'card' ? 'card' : 'pix',
      paymentDate: cleanText(body.paymentDate, 40) || now.toLocaleString('pt-BR'),
      arrival: cleanText(body.arrival, 120),
      amount: selectedPlan.amount,
      referralCode: cleanText(body.referralCode, 80) || '—',
      status: 'pending',
    };
    if (data.orders.some((item) => item.id === order.id)) {
      return sendJson(res, 409, { error: 'Order ID already exists.' });
    }
    data.orders = [order, ...data.orders].slice(0, 500);
    const memberEmail = order.email.toLowerCase();
    const memberIndex = data.members.findIndex((member) => member.email?.toLowerCase() === memberEmail && memberEmail);
    const member = {
      id: memberIndex >= 0 ? data.members[memberIndex].id : `MEM-${Date.now()}`,
      name: order.customer,
      email: order.email,
      whatsapp: order.whatsapp,
      plan: order.plan,
      referralCode: order.referralCode,
      arrival: order.arrival,
      joinedAt: order.paymentDate,
      status: 'active',
    };
    if (memberIndex >= 0) data.members[memberIndex] = { ...data.members[memberIndex], ...member };
    else data.members = [member, ...data.members].slice(0, 500);
    saveData();
    return sendJson(res, 201, { ok: true, orderId: order.id });
  }

  if (pathname === '/api/payment-provider' && req.method === 'GET') {
    const providers = paypalEnabled()
      ? [{ id: 'paypal', label: 'PayPal', mode: process.env.PAYPAL_MODE || 'sandbox', currency: 'BRL', methods: ['wallet'] }]
      : [];
    const provider = providers[0]?.id || 'unavailable';
    const plans = {};
    for (const key of planNames.keys()) {
      const plan = resolvePlan(key);
      if (plan) plans[key] = { amount: plan.amount, currency: 'BRL' };
    }
    const enabled = providers.length > 0;
    const status = enabled ? (providers[0].mode === 'live' ? 'live_ready' : 'sandbox_ready') : 'setup_pending';
    return sendJson(res, 200, { status, provider, providers, enabled, plans });
  }

  if (pathname === '/api/payments/paypal' && req.method === 'POST') {
    if (!paypalEnabled()) return sendJson(res, 503, { error: 'PayPal is not enabled.' });
    const body = await readJson(req, 64 * 1024);
    const selectedPlan = resolvePlan(body.plan);
    if (!selectedPlan) return sendJson(res, 400, { error: 'Invalid plan or unapproved price.' });
    if (selectedPlan.testOnly && process.env.PAYPAL_MODE === 'live') return sendJson(res, 403, { error: 'Test product is sandbox only.' });
    const orderId = cleanText(body.orderId, 80);
    const order = data.orders.find((item) => item.id === orderId);
    if (!order || order.status !== 'pending' || order.plan !== selectedPlan.name || Number(order.amount) !== selectedPlan.amount || (order.provider && order.provider !== 'paypal')) {
      return sendJson(res, 409, { error: 'Order is not eligible for PayPal checkout.' });
    }
    if (order.paypalOrderId) return sendJson(res, 409, { error: 'PayPal order already created.' });
    const siteOrigin = process.env.PAYPAL_SITE_ORIGIN || 'https://hng1.com';
    if (!/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(siteOrigin)) return sendJson(res, 503, { error: 'PayPal return origin is invalid.' });
    const created = await paypalRequest('/v2/checkout/orders', {
      intent: 'CAPTURE',
      purchase_units: [{ reference_id: orderId, custom_id: orderId, description: selectedPlan.name,
        amount: { currency_code: 'BRL', value: selectedPlan.amount.toFixed(2) } }],
      payment_source: { paypal: { experience_context: { landing_page: 'GUEST_CHECKOUT', user_action: 'PAY_NOW', shipping_preference: 'NO_SHIPPING',
        return_url: `${siteOrigin}/api/payments/paypal/return`, cancel_url: `${siteOrigin}/?payment=paypal-cancelled` } } },
    }, `create-${orderId}`);
    const checkoutUrl = created.links?.find((link) => ['payer-action', 'approve'].includes(link.rel))?.href;
    const validCheckoutUrl = /^https:\/\/(www\.)?paypal\.com\//i.test(checkoutUrl || '')
      || /^https:\/\/www\.sandbox\.paypal\.com\//i.test(checkoutUrl || '');
    if (!created.id || !validCheckoutUrl) return sendJson(res, 502, { error: 'PayPal did not return a valid approval URL.' });
    order.provider = 'paypal';
    order.paypalOrderId = created.id;
    order.paypalCurrency = 'BRL';
    saveData();
    return sendJson(res, 201, { ok: true, provider: 'paypal', checkoutUrl });
  }

  if (req.method === 'POST' && ['/api/payments/payverse', '/api/payments/ebanx/pix', '/api/payments/dlocal-go'].includes(pathname)) {
    return sendJson(res, 410, { error: 'New checkout is available through PayPal only.' });
  }

  if (pathname === '/api/payments/paypal/return' && req.method === 'GET') {
    const siteOrigin = process.env.PAYPAL_SITE_ORIGIN || 'https://hng1.com';
    const token = new URL(req.url, siteOrigin).searchParams.get('token');
    const order = data.orders.find((item) => item.provider === 'paypal' && item.paypalOrderId === token);
    if (order?.status === 'paid') {
      res.writeHead(303, { Location: `${siteOrigin}/?payment=paypal-success&orderId=${encodeURIComponent(order.id)}` });
      res.end();
      return;
    }
    if (!paypalEnabled() || !order || order.status !== 'pending') return sendJson(res, 409, { error: 'PayPal order is not eligible for capture.' });
    let capture;
    try {
      capture = await paypalRequest(`/v2/checkout/orders/${encodeURIComponent(token)}/capture`, null, `capture-${order.id}`);
    } catch {
      res.writeHead(303, { Location: `${siteOrigin}/?payment=paypal-pending` });
      res.end();
      return;
    }
    const unit = capture.purchase_units?.[0];
    const payment = unit?.payments?.captures?.[0];
    if (capture.id !== token || capture.status !== 'COMPLETED' || unit?.reference_id !== order.id ||
      unit?.custom_id !== order.id || payment?.status !== 'COMPLETED' ||
      payment?.amount?.currency_code !== 'BRL' || Number(payment?.amount?.value) !== Number(order.amount)) {
      return sendJson(res, 502, { error: 'PayPal capture could not be matched to the local order.' });
    }
    order.providerPaymentId = payment.id;
    order.status = 'paid';
    order.paidAt = new Date().toISOString();
    saveData();
    await sendPaymentConfirmationEmail(order);
    res.writeHead(303, { Location: `${siteOrigin}/?payment=paypal-success&orderId=${encodeURIComponent(order.id)}` });
    res.end();
    return;
  }

  if (pathname === '/api/payments/paypal/status' && req.method === 'GET') {
    const orderId = new URL(req.url, 'https://hng1.com').searchParams.get('orderId');
    const order = data.orders.find((item) => item.provider === 'paypal' && item.id === orderId);
    if (!order) return sendJson(res, 404, { error: 'PayPal order not found.' });
    if (order.status !== 'paid') return sendJson(res, 200, { paid: false });
    return sendJson(res, 200, {
      paid: true, amount: Number(order.amount), currency: order.paypalCurrency || 'BRL',
      amountText: formatBrl(order.amount), plan: order.plan, paidAt: order.paidAt || '',
      emailStatus: order.confirmationEmailStatus || 'not_sent',
    });
  }

  if (pathname === '/api/payments/payverse' && req.method === 'POST') {
    if (!payverseEnabled()) return sendJson(res, 503, { error: 'PayVerse 결제가 아직 활성화되지 않았습니다.' });
    const body = await readJson(req, 64 * 1024);
    const selectedPlan = resolvePlan(body.plan);
    if (!selectedPlan) return sendJson(res, 400, { error: 'Invalid plan.' });
    if (selectedPlan.testOnly && process.env.PAYVERSE_MODE === 'live') return sendJson(res, 403, { error: 'Test product is sandbox only.' });
    const orderId = cleanText(body.orderId, 100) || `CHK-${Date.now()}`;
    const reqDate = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
    const amount = Number(selectedPlan.amount);
    const orderIndex = data.orders.findIndex((item) => item.id === orderId);
    const order = data.orders[orderIndex];
    if (!order || order.status !== 'pending' || Number(order.amount) !== amount || (order.provider && order.provider !== 'payverse')) {
      return sendJson(res, 409, { error: 'Order is not eligible for PayVerse checkout.' });
    }
    const currency = 'BRL';
    data.orders[orderIndex] = { ...order, provider: 'payverse', payverseReqDate: reqDate, payverseAmount: amount, payverseCurrency: currency };
    saveData();
    return sendJson(res, 200, {
      ok: true,
      provider: 'payverse',
      payverse: {
        sdkUrl: payverseSdkUrl(),
        mid: process.env.PAYVERSE_MID,
        clientKey: process.env.PAYVERSE_CLIENT_KEY,
        reqDate,
        orderId,
        productName: selectedPlan.name,
        requestCurrency: currency,
        requestAmount: String(amount),
        customerId: cleanText(body.email || body.customer || 'customer', 30),
        returnUrl: process.env.PAYVERSE_RETURN_URL || 'https://www.hng1.com/?payment=return',
        webhookUrl: process.env.PAYVERSE_WEBHOOK_URL || 'https://www.hng1.com/api/webhooks/payverse',
        sign: payverseSign(orderId, amount, reqDate),
      },
    });
  }

  if (pathname === '/api/payments/payverse/confirm' && req.method === 'POST') {
    if (!payverseEnabled()) return sendJson(res, 503, { error: 'PayVerse is not enabled.' });
    const body = await readJson(req, 16 * 1024);
    const orderId = cleanText(body.orderId, 100);
    const orderIndex = data.orders.findIndex((item) => item.id === orderId && item.provider === 'payverse');
    if (orderIndex < 0) return sendJson(res, 404, { error: 'PayVerse order not found.' });
    const result = await payverseReconcileOrder(orderIndex);
    return sendJson(res, 200, { ok: true, ...result });
  }

  if (pathname === '/api/webhooks/payverse' && req.method === 'POST') {
    if (!payverseEnabled()) return sendJson(res, 503, { receiveResult: 'FAILED' });
    const body = await readJson(req, 64 * 1024);
    const { orderId, tid, sign, approvalDay } = body;
    if (body.type !== 'Sale' || body.resultStatus !== 'SUCCESS') return sendJson(res, 200, { receiveResult: 'SUCCESS' });
    if (body.mid !== process.env.PAYVERSE_MID || typeof orderId !== 'string' || !/^[a-z0-9_-]{1,20}$/i.test(tid || '') || !/^\d{8}$/.test(approvalDay || '') || typeof sign !== 'string' || !/^[a-f0-9]{128}$/i.test(sign)) {
      return sendJson(res, 400, { receiveResult: 'FAILED' });
    }
    const expected = payverseSign(orderId, body.requestAmount, approvalDay);
    if (!crypto.timingSafeEqual(Buffer.from(sign, 'hex'), Buffer.from(expected, 'hex'))) return sendJson(res, 403, { receiveResult: 'FAILED' });
    const order = data.orders.find((item) => item.id === orderId && item.provider === 'payverse');
    if (!order || order.status !== 'pending') return sendJson(res, 200, { receiveResult: 'SUCCESS' });
    const host = process.env.PAYVERSE_MODE === 'live' ? 'pay.payverseglobal.com' : 'pay-snd.payverseglobal.com';
    let transaction;
    try {
      const response = await fetch('https://' + host + '/payment/search/transaction/' + encodeURIComponent(tid), {
        headers: { mid: process.env.PAYVERSE_MID, clientKey: process.env.PAYVERSE_CLIENT_KEY },
        redirect: 'error', signal: AbortSignal.timeout(10000),
      });
      if (response.ok) transaction = await response.json();
    } catch {}
    if (transaction?.resultStatus !== 'SUCCESS' || transaction.transactionStatus !== 'SUCCESS' || transaction.transactionType !== '0040' || transaction.tid !== tid || transaction.orderId !== orderId || transaction.requestCurrency !== order.payverseCurrency || Number(transaction.requestAmount) !== order.payverseAmount) {
      return sendJson(res, 502, { receiveResult: 'FAILED' });
    }
    const index = data.orders.findIndex((item) => item === order);
    if (index < 0) return sendJson(res, 409, { receiveResult: 'FAILED' });
    data.orders[index] = { ...order, providerPaymentId: tid, status: 'paid' };
    saveData();
    return sendJson(res, 200, { receiveResult: 'SUCCESS' });
  }

  if (pathname === '/api/payments/ebanx/pix' && req.method === 'POST') {
    if (!ebanxEnabled()) return sendJson(res, 503, { error: 'EBANX 결제 자격증명이 등록되지 않았습니다.' });
    const body = await readJson(req, 64 * 1024);
    const selectedPlan = resolvePlan(body.plan);
    if (!selectedPlan) return sendJson(res, 400, { error: 'Invalid plan.' });
    if (selectedPlan.testOnly) return sendJson(res, 403, { error: 'Test product is PayVerse sandbox only.' });
    const orderId = cleanText(body.orderId, 80) || `CHK-${Date.now()}`;
    const payment = await ebanxRequest('/ws/direct', {
      integration_key: process.env.EBANX_INTEGRATION_KEY,
      payment: {
        payment_type_code: 'pix',
        merchant_payment_code: orderId,
        currency_code: 'BRL',
        amount_total: selectedPlan.amount,
        country: 'br',
        name: cleanText(body.customer || body.name, 120) || 'Cliente',
        email: cleanText(body.email, 160),
        document: cleanText(body.document, 32).replace(/\D/g, ''),
        notification_url: process.env.EBANX_NOTIFICATION_URL || 'https://www.hng1.com/api/webhooks/ebanx',
      },
    });
    const orderIndex = data.orders.findIndex((item) => item.id === orderId);
    if (orderIndex >= 0) {
      data.orders[orderIndex] = { ...data.orders[orderIndex], provider: 'ebanx', providerPaymentId: String(payment.payment?.hash || ''), status: 'pending' };
      saveData();
    }
    const qrCodeValue = payment.payment?.pix?.qr_code_value || '';
    const qrCodeImage = qrCodeValue ? await QRCode.toDataURL(qrCodeValue, { margin: 1, width: 320 }) : '';
    return sendJson(res, 201, {
      ok: true,
      provider: 'ebanx',
      status: payment.payment?.status || 'PE',
      checkoutUrl: payment.payment?.redirect_url || payment.redirect_url || '',
      qrCodeValue,
      qrCodeImage,
      qrCodeUrl: payment.payment?.qrcode_url || '',
      paymentHash: payment.payment?.hash || '',
    });
  }

  if (pathname === '/api/webhooks/ebanx' && req.method === 'POST') {
    const body = await readJson(req, 64 * 1024);
    const payment = body.payment || body;
    const orderIndex = data.orders.findIndex((item) => item.id === String(payment.merchant_payment_code || ''));
    if (orderIndex >= 0) {
      data.orders[orderIndex] = { ...data.orders[orderIndex], provider: 'ebanx', providerPaymentId: String(payment.hash || ''), status: payment.status === 'CO' ? 'paid' : payment.status === 'CA' ? 'payment_failed' : 'pending' };
      saveData();
    }
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === '/api/payments/dlocal-go' && req.method === 'POST') {
    if (!dLocalGoEnabled()) return sendJson(res, 503, { error: 'dLocal Go Sandbox API 키와 Secret이 설정되지 않았습니다.' });
    const body = await readJson(req, 64 * 1024);
    const selectedPlan = resolvePlan(body.plan);
    if (!selectedPlan) return sendJson(res, 400, { error: 'Invalid plan.' });
    if (selectedPlan.testOnly) return sendJson(res, 403, { error: 'Test product is PayVerse sandbox only.' });
    const orderId = cleanText(body.orderId, 80) || `CHK-${Date.now()}`;
    const payment = await dLocalGoRequest('/v1/payments', {
      country: 'BR',
      currency: 'BRL',
      amount: Number(selectedPlan.amount),
      order_id: orderId,
      description: selectedPlan.name,
      notification_url: process.env.DLOCAL_GO_NOTIFICATION_URL || 'https://www.hng1.com/api/webhooks/dlocal-go',
      success_url: process.env.DLOCAL_GO_SUCCESS_URL || 'https://www.hng1.com/?payment=success',
      back_url: process.env.DLOCAL_GO_BACK_URL || 'https://www.hng1.com/?payment=return',
      payer: {
        name: cleanText(body.customer || body.name, 120) || 'Cliente',
        email: cleanText(body.email, 160),
      },
    });
    const orderIndex = data.orders.findIndex((item) => item.id === orderId);
    if (orderIndex >= 0) {
      data.orders[orderIndex] = { ...data.orders[orderIndex], provider: 'dlocal-go', providerPaymentId: String(payment.id || payment.payment_id || ''), status: String(payment.status || 'pending').toLowerCase() };
      saveData();
    }
    return sendJson(res, 201, { ok: true, provider: 'dlocal-go', paymentId: payment.id || payment.payment_id, status: payment.status, checkoutUrl: payment.redirect_url || payment.checkout_url || '' });
  }

  if (pathname === '/api/webhooks/dlocal-go' && req.method === 'POST') {
    const body = await readJson(req, 64 * 1024);
    const orderId = String(body.order_id || body.orderId || '');
    const orderIndex = data.orders.findIndex((item) => item.id === orderId);
    if (orderIndex >= 0) {
      const status = String(body.status || data.orders[orderIndex].status).toLowerCase();
      data.orders[orderIndex] = { ...data.orders[orderIndex], provider: 'dlocal-go', providerPaymentId: String(body.id || body.payment_id || data.orders[orderIndex].providerPaymentId || ''), status };
      saveData();
    }
    return sendJson(res, 200, { ok: true });
  }

  if (!pathname.startsWith('/api/admin/')) return false;
  if (!hasAdminSession(req)) {
    sendJson(res, 401, { error: '관리자 로그인이 필요합니다.' });
    return true;
  }

  if (pathname === '/api/admin/state' && req.method === 'GET') {
    return sendJson(res, 200, data);
  }

  if (pathname === '/api/admin/orders/refund-record' && req.method === 'POST') {
    const body = await readJson(req, 16 * 1024);
    const order = data.orders.find((item) => item.id === cleanText(body.orderId, 80));
    if (!order) return sendJson(res, 404, { error: '주문을 찾을 수 없습니다.' });
    if (!['paid', 'partially_refunded'].includes(order.status)) return sendJson(res, 409, { error: '결제 완료 주문만 기록할 수 있습니다.' });
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= Number(order.refundedAmount || 0) || amount > Number(order.amount) || Math.abs(Math.round(amount * 100) - amount * 100) > 0.000001) return sendJson(res, 400, { error: '환불 누적 금액을 확인하세요.' });
    order.manualRefunds = [...(order.manualRefunds || []), { total: amount, recordedAt: new Date().toISOString(), source: 'admin-external' }];
    order.refundedAmount = amount;
    order.status = amount === Number(order.amount) ? 'refunded' : 'partially_refunded';
    saveData();
    return sendJson(res, 200, { ok: true, order });
  }

  if (pathname === '/api/admin/orders/refund' && req.method === 'POST') {
    const body = await readJson(req, 16 * 1024);
    const orderId = cleanText(body.orderId, 80);
    const orderIndex = data.orders.findIndex((item) => item.id === orderId);
    if (orderIndex < 0) return sendJson(res, 404, { error: '주문을 찾을 수 없습니다.' });
    const order = data.orders[orderIndex];
    if (!order.providerPaymentId) return sendJson(res, 400, { error: 'PG 결제 ID가 없는 주문입니다.' });
    if (order.status === 'refunded' || order.status === 'refund_pending' || order.refundStatus === 'success') return sendJson(res, 409, { error: '이미 환불 요청된 주문입니다.' });
    if (order.provider === 'payverse' && order.status !== 'paid') return sendJson(res, 409, { error: '결제 완료가 검증되지 않은 주문입니다.' });
    let refund;
        if (order.provider === 'paypal') {
      if (!paypalEnabled()) return sendJson(res, 503, { error: 'PayPal is not enabled.' });
      if (order.status !== 'paid') return sendJson(res, 409, { error: 'Only paid PayPal orders can be refunded.' });
      const captureId = cleanText(order.providerPaymentId, 80);
      refund = await paypalRequest('/v2/payments/captures/' + encodeURIComponent(captureId) + '/refund', {
        amount: { currency_code: 'BRL', value: Number(order.amount).toFixed(2) },
      }, 'refund-' + order.id);
      if (refund.status === 'COMPLETED') refund.resultStatus = 'SUCCESS';
      else if (refund.status === 'PENDING') refund.resultStatus = 'PENDING';
      else return sendJson(res, 502, { error: 'PayPal refund ' + String(refund.status || 'failed') + '.' });
    } else if (order.provider === 'payverse') {
      if (!payverseEnabled()) return sendJson(res, 503, { error: 'PayVerse is not enabled.' });
      const reqDate = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
      const amount = String(Number(order.amount));
      const sign = crypto.createHash('sha512')
        .update(`||${process.env.PAYVERSE_SECRET_KEY}||${process.env.PAYVERSE_MID}||${amount}||${reqDate}||`, 'utf8')
        .digest('hex');
      refund = await payverseRequest('/payment/cancel', {
        method: 'POST',
        body: JSON.stringify({
          reqDate,
          tid: order.providerPaymentId,
          currency: 'BRL',
          amount,
          cancelWorker: 'H&G admin',
          cancelReason: cleanText(body.reason, 255) || 'Customer refund',
          sign,
        }),
      });
      if (!['SUCCESS', 'PROCESSING', 'PENDING'].includes(refund.resultStatus)) {
        return sendJson(res, 502, { error: `PayVerse refund ${refund.resultStatus || 'failed'}.` });
      }
    } else if (order.provider === 'dlocal-go') {
      if (!dLocalGoEnabled()) return sendJson(res, 503, { error: 'dLocal Go Sandbox API 키와 Secret이 설정되지 않았습니다.' });
      refund = await dLocalGoRequest('/v1/refunds', {
        payment_id: order.providerPaymentId,
        amount: Number(order.amount),
        currency: 'BRL',
        order_refund_id: `REF-${order.id}-${Date.now()}`.slice(0, 100),
      });
    } else {
      return sendJson(res, 400, { error: 'Automatic refund is not supported for this provider.' });
    }
    const refundStatus = String(refund.resultStatus || refund.status || 'pending').toLowerCase();
    data.orders[orderIndex] = {
      ...order,
      refundId: String(refund.cancelTid || refund.id || ''),
      refundStatus,
      status: refundStatus === 'success' ? 'refunded' : 'refund_pending',
      refundedAt: new Date().toISOString(),
    };
    saveData();
    return sendJson(res, 200, { ok: true, refundId: refund.cancelTid || refund.id, status: refund.resultStatus || refund.status, order: data.orders[orderIndex] });
  }

  if (pathname === '/api/admin/state' && req.method === 'POST') {
    const body = await readJson(req);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return sendJson(res, 400, { error: '관리자 데이터 형식이 올바르지 않습니다.' });
    }
    data = {
      ...structuredClone(defaultData),
      ...body,
      orders: Array.isArray(body.orders) ? body.orders.slice(0, 500) : [],
      members: Array.isArray(body.members) ? body.members.slice(0, 500) : [],
      referralCodes: Array.isArray(body.referralCodes) ? body.referralCodes.slice(0, 200) : [],
      products: body.products && typeof body.products === 'object' ? body.products : {},
      checkout: body.checkout && typeof body.checkout === 'object' ? body.checkout : {},
      activity: Array.isArray(body.activity) ? body.activity.slice(0, 100) : [],
    };
    saveData();
    return sendJson(res, 200, { ok: true, savedAt: new Date().toISOString() });
  }

  sendJson(res, 404, { error: '관리자 기능을 찾을 수 없습니다.' });
  return true;
}

const server = http.createServer(async (req, res) => {
  if (process.env.RAILWAY_SERVICE_NAME === 'www-redirect') {
    res.writeHead(308, {
      Location: `https://hng1.com${req.url || '/'}`,
      'Cache-Control': 'no-store',
    });
    res.end();
    return;
  }

  const pathname = (req.url || '/').split('?')[0];
  if (pathname.startsWith('/api/')) {
    try {
      const handled = await handleApi(req, res, pathname);
      if (handled !== false) return;
    } catch (error) {
      if (!res.headersSent) sendJson(res, 400, { error: error.message || 'Request failed.' });
      return;
    }
  }

  const filePath = resolveFile(req.url || '/');
  const ext = path.extname(filePath).toLowerCase();
  const type = mimeTypes.get(ext) || 'application/octet-stream';
  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Server error');
      return;
    }
    res.writeHead(200, {
      'Content-Type': type,
      'Cache-Control': ['.html', '.js'].includes(ext) ? 'no-cache' : 'public, max-age=3600',
    });
    res.end(content);
  });
});

server.listen(port, () => {
  console.log(`H&G landing page listening on port ${port}`);
});
