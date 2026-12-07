const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
const script = fs.readFileSync(path.join(root, 'public/app.js'), 'utf8');
const dictionaries = vm.runInNewContext(`${script.split('function normalizeLanguage')[0]}; I18N;`);
const keys = [...html.matchAll(/data-i18n(?:-alt|-aria|-placeholder)?="([^"]+)"/g)].map((match) => match[1]);

test('each visible label and accessibility attribute has translations in all three languages', () => {
  for (const language of ['ko', 'en', 'pt']) {
    for (const key of keys) {
      assert.ok(typeof dictionaries[language][key] === 'string' && dictionaries[language][key].trim(), `${language}: missing ${key}`);
    }
  }
});

test('Korean copy contains Korean, including FAQ answers and price captions', () => {
  for (const [key, value] of Object.entries(dictionaries.ko)) {
    if (key === 'partner.instagram') {
      assert.equal(value, '@ansa.tour');
      continue;
    }
    assert.match(value, /[가-힣]/u, `Untranslated Korean label: ${key}: ${value}`);
  }
});

test('all dictionaries have the same keys so repeated language switches cannot retain old copy', () => {
  const expected = Object.keys(dictionaries.pt).sort();
  assert.deepEqual(Object.keys(dictionaries.ko).sort(), expected);
  assert.deepEqual(Object.keys(dictionaries.en).sort(), expected);
});

test('footer business details keep the same official identifiers in every language', () => {
  for (const language of ['ko', 'en', 'pt']) {
    const copy = dictionaries[language];
    assert.match(copy['business.name'], /에이치앤지/u);
    assert.match(copy['business.representative'], /김호현/u);
    assert.match(copy['business.registration'], /823-32-01422/u);
    assert.match(copy['business.phone'], /\+82-10-5561-3505/u);
    assert.match(copy['business.address'], /경기도 화성시 병점구 효행로 1338-44/u);
  }
  assert.match(dictionaries.en['business.address'], /South Korea/u);
  assert.match(dictionaries.pt['business.address'], /Coreia do Sul/u);
});

test('PayPal homepage button is localized and cannot initiate an unconfigured payment', () => {
  assert.match(html, /<button[^>]*payment-badge--paypal[^>]*type="button"[^>]*disabled[^>]*data-i18n="payment\.paypalPending"/u);
  assert.equal(dictionaries.ko['payment.paypalPending'], 'PayPal 결제 준비 중');
  assert.equal(dictionaries.en['payment.paypalPending'], 'PayPal coming soon');
  assert.equal(dictionaries.pt['payment.paypalPending'], 'PayPal em preparação');
});
