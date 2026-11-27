const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const W = require('../lib.js');

const sample = { id: 'evt_1', created: '2026-11-27T10:00:00Z', amount: 1299, rate: 1.5, paid: true, email: 'a@b.co',
  items: [{ sku: 'A', qty: 1 }, { sku: 'B', qty: 2, note: 'gift' }], meta: null };

test('parseJson ok and error with line/col', () => {
  assert.ok(W.parseJson('{"a":1}').ok);
  const r = W.parseJson('{\n"a": 1,\n}');
  assert.equal(r.ok, false);
  assert.ok(r.error);
});

test('inferSchema types, formats and required', () => {
  const s = W.inferSchema(sample);
  assert.equal(s.$schema.includes('2020-12'), true);
  assert.equal(s.properties.amount.type, 'integer');
  assert.equal(s.properties.rate.type, 'number');
  assert.equal(s.properties.created.format, 'date-time');
  assert.equal(s.properties.email.format, 'email');
  assert.equal(s.properties.meta.type, 'null');
  assert.deepEqual(s.properties.items.items.required, ['sku', 'qty']);
});

test('mergeSchemas integer+number -> number, mixed -> union', () => {
  assert.deepEqual(W.mergeSchemas([{ type: 'integer' }, { type: 'number' }]), { type: 'number' });
  assert.deepEqual(W.mergeSchemas([{ type: 'string' }, { type: 'null' }]).type, ['string', 'null']);
});

test('validate passes own sample, catches errors', () => {
  const s = W.inferSchema(sample);
  assert.deepEqual(W.validate(sample, s), []);
  const bad = Object.assign({}, sample, { amount: 'x' }); delete bad.id;
  const errs = W.validate(bad, s);
  assert.ok(errs.some(e => e.includes('$.id: required')));
  assert.ok(errs.some(e => e.includes('$.amount: expected integer')));
});

test('toTypeScript generates nested interfaces', () => {
  const ts = W.toTypeScript(sample, 'StripeEvent');
  assert.match(ts, /export interface StripeEvent \{/);
  assert.match(ts, /items: Item\[\];/);
  assert.match(ts, /note\?: string;/);
  assert.match(ts, /amount: number;/);
  assert.match(ts, /meta: null;/);
  const ts2 = W.toTypeScript({ 'weird-key': 1, list: [] });
  assert.match(ts2, /"weird-key": number;/);
  assert.match(ts2, /list: unknown\[\];/);
});

test('mockFromSchema deterministic and schema-valid', () => {
  const s = W.inferSchema(sample);
  const a = W.mockFromSchema(s, 7), b = W.mockFromSchema(s, 7);
  assert.deepEqual(a, b);
  assert.deepEqual(W.validate(a, s), []);
  assert.match(a.id, /^id_/);
});

test('snippets produce curl/fetch/python', () => {
  const sn = W.snippets({ url: 'https://x.io/hook', headers: { 'Content-Type': 'application/json' }, body: `{"it's":1}` });
  assert.match(sn.curl, /curl -X POST 'https:\/\/x.io\/hook'/);
  assert.match(sn.curl, /'\\''/);
  assert.match(sn.fetch, /method: "POST"/);
  assert.match(sn.python, /requests.request/);
});

const secret = 'whsec_test', body = '{"ok":true}';
test('github signature matches node crypto', async () => {
  const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(body).digest('hex');
  assert.equal(await W.PROVIDERS.github.sign({ secret, body }), expected);
  assert.equal(await W.PROVIDERS.github.verify({ secret, body, header: expected }), true);
  assert.equal(await W.PROVIDERS.github.verify({ secret, body: body + ' ', header: expected }), false);
});

test('stripe signature with tolerance', async () => {
  const ts = 1764230400;
  const expected = crypto.createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex');
  const header = await W.PROVIDERS.stripe.sign({ secret, body, timestamp: ts });
  assert.equal(header, `t=${ts},v1=${expected}`);
  assert.equal(await W.PROVIDERS.stripe.verify({ secret, body, header, now: ts + 10 }), true);
  assert.equal(await W.PROVIDERS.stripe.verify({ secret, body, header, now: ts + 1000 }), false);
});

test('shopify base64 signature', async () => {
  const expected = crypto.createHmac('sha256', secret).update(body).digest('base64');
  assert.equal(await W.PROVIDERS.shopify.sign({ secret, body }), expected);
  assert.equal(await W.PROVIDERS.shopify.verify({ secret, body, header: expected }), true);
});

test('svix / standard webhooks signature', async () => {
  const keyB64 = Buffer.from('supersecretkey123').toString('base64');
  const sec = 'whsec_' + keyB64, id = 'msg_1', ts = 1764230400;
  const expected = crypto.createHmac('sha256', Buffer.from(keyB64, 'base64')).update(`${id}.${ts}.${body}`).digest('base64');
  assert.equal(await W.PROVIDERS.svix.sign({ secret: sec, body, timestamp: ts, id }), 'v1,' + expected);
  assert.equal(await W.PROVIDERS.svix.verify({ secret: sec, body, timestamp: ts, id, header: 'v1,bogus v1,' + expected }), true);
});

test('index.html has service CTA, wallet and mailto', () => {
  const html = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /mailto:alborotv@gmail\.com/);
  assert.match(html, /0x9bf9be52795B16B15984Cb031bA26A8718a05737/);
  assert.match(html, /\$99/);
  assert.match(html, /\$299/);
});
