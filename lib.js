// Webhook & JSON Workbench core. Pure functions, no dependencies. Works in browser and Node.
(function (root) {
  'use strict';

  function parseJson(text) {
    try { return { ok: true, value: JSON.parse(text) }; }
    catch (e) {
      const m = /position (\d+)/.exec(e.message);
      let line = null, col = null;
      if (m) {
        const pos = +m[1], before = text.slice(0, pos).split('\n');
        line = before.length; col = before[before.length - 1].length + 1;
      }
      return { ok: false, error: e.message, line, col };
    }
  }

  function typeOf(v) {
    if (v === null) return 'null';
    if (Array.isArray(v)) return 'array';
    if (typeof v === 'number') return Number.isInteger(v) ? 'integer' : 'number';
    return typeof v;
  }

  // Infer a JSON Schema (draft 2020-12) from a sample value.
  function inferSchema(v, isRoot = true) {
    const t = typeOf(v);
    let s;
    if (t === 'object') {
      const keys = Object.keys(v);
      s = { type: 'object', properties: {}, required: keys };
      for (const k of keys) s.properties[k] = inferSchema(v[k], false);
    } else if (t === 'array') {
      s = { type: 'array', items: v.length ? mergeSchemas(v.map(x => inferSchema(x, false))) : {} };
    } else {
      s = { type: t };
      if (t === 'string') {
        if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) s.format = 'date-time';
        else if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) s.format = 'email';
        else if (/^https?:\/\//.test(v)) s.format = 'uri';
      }
    }
    if (isRoot) s = Object.assign({ $schema: 'https://json-schema.org/draft/2020-12/schema' }, s);
    return s;
  }

  function mergeSchemas(list) {
    const types = [...new Set(list.map(s => s.type))];
    if (types.length === 1 && types[0] === 'object') {
      const props = {}, counts = {};
      for (const s of list) for (const k of Object.keys(s.properties)) {
        (props[k] = props[k] || []).push(s.properties[k]);
        counts[k] = (counts[k] || 0) + 1;
      }
      const out = { type: 'object', properties: {}, required: [] };
      for (const k of Object.keys(props)) {
        out.properties[k] = mergeSchemas(props[k]);
        if (counts[k] === list.length) out.required.push(k);
      }
      return out;
    }
    if (types.length === 1) return list[0];
    if (types.length === 2 && types.includes('integer') && types.includes('number')) return { type: 'number' };
    return { type: types };
  }

  function pascal(s) {
    const p = String(s).replace(/[^A-Za-z0-9]+(.)?/g, (_, c) => c ? c.toUpperCase() : '').replace(/^./, c => c.toUpperCase());
    return /^[A-Za-z_]/.test(p) ? p : '_' + p;
  }

  // Generate TypeScript interfaces from a sample value.
  function toTypeScript(v, rootName = 'Root') {
    const decls = [];
    const seen = new Set();
    function tsType(val, name, optional) {
      const t = typeOf(val);
      if (t === 'object') {
        let n = pascal(name); let i = 2;
        while (seen.has(n)) n = pascal(name) + i++;
        seen.add(n);
        const lines = Object.keys(val).map(k => {
          const key = /^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k);
          return `  ${key}${optional && optional.has(k) ? '?' : ''}: ${tsType(val[k], k)};`;
        });
        decls.push(`export interface ${n} {\n${lines.join('\n')}\n}`);
        return n;
      }
      if (t === 'array') {
        if (!val.length) return 'unknown[]';
        if (val.every(x => typeOf(x) === 'object')) {
          // Merge all object samples into one interface; keys missing in some samples become optional.
          const merged = {}, count = {};
          for (const o of val) for (const k of Object.keys(o)) { if (!(k in merged)) merged[k] = o[k]; count[k] = (count[k] || 0) + 1; }
          const opt = new Set(Object.keys(count).filter(k => count[k] < val.length));
          return `${tsType(merged, singular(name), opt)}[]`;
        }
        const inner = [...new Set(val.map((x, i) => tsType(x, singular(name))))];
        const u = inner.length === 1 ? inner[0] : `(${inner.join(' | ')})`;
        return `${u}[]`;
      }
      if (t === 'integer' || t === 'number') return 'number';
      return t;
    }
    tsType(v, rootName);
    return decls.reverse().join('\n\n');
  }
  function singular(n) { n = String(n); return n.endsWith('ies') ? n.slice(0, -3) + 'y' : n.endsWith('s') ? n.slice(0, -1) : n + 'Item'; }

  // Deterministic mock generator from a schema (seeded PRNG).
  function mockFromSchema(schema, seed = 42) {
    let x = seed >>> 0 || 1;
    const rnd = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
    const words = ['alpha', 'bravo', 'delta', 'echo', 'nova', 'orbit', 'pixel', 'quartz'];
    function gen(s, key) {
      const t = Array.isArray(s.type) ? s.type[0] : s.type;
      if (t === 'object') { const o = {}; for (const k of Object.keys(s.properties || {})) o[k] = gen(s.properties[k], k); return o; }
      if (t === 'array') return [0, 1].map(() => gen(s.items || { type: 'string' }, key));
      if (t === 'integer') return Math.floor(rnd() * 1000);
      if (t === 'number') return Math.round(rnd() * 100000) / 100;
      if (t === 'boolean') return rnd() > 0.5;
      if (t === 'null') return null;
      if (s.format === 'date-time') return new Date(Date.UTC(2026, 0, 1) + Math.floor(rnd() * 3e10)).toISOString();
      if (s.format === 'email') return `${words[Math.floor(rnd() * 8)]}@example.com`;
      if (s.format === 'uri') return `https://example.com/${words[Math.floor(rnd() * 8)]}`;
      if (/id$/i.test(key || '')) return `${(key || 'id').slice(0, 3)}_${Math.floor(rnd() * 1e8).toString(36)}`;
      return words[Math.floor(rnd() * 8)];
    }
    return gen(schema);
  }

  // Validate value against the subset of JSON Schema produced by inferSchema.
  function validate(value, schema, path = '$') {
    const errs = [];
    const t = typeOf(value);
    const allowed = Array.isArray(schema.type) ? schema.type : schema.type ? [schema.type] : null;
    if (allowed && !allowed.includes(t) && !(t === 'integer' && allowed.includes('number'))) {
      errs.push(`${path}: expected ${allowed.join('|')}, got ${t}`);
      return errs;
    }
    if (t === 'object' && schema.properties) {
      for (const r of schema.required || []) if (!(r in value)) errs.push(`${path}.${r}: required`);
      for (const k of Object.keys(value)) if (schema.properties[k]) errs.push(...validate(value[k], schema.properties[k], `${path}.${k}`));
    }
    if (t === 'array' && schema.items) value.forEach((v, i) => errs.push(...validate(v, schema.items, `${path}[${i}]`)));
    return errs;
  }

  function shellQuote(s) { return "'" + String(s).replace(/'/g, `'\\''`) + "'"; }

  function snippets({ url, method = 'POST', headers = {}, body = '' }) {
    const h = Object.entries(headers);
    const curl = [`curl -X ${method} ${shellQuote(url)}`]
      .concat(h.map(([k, v]) => `  -H ${shellQuote(k + ': ' + v)}`))
      .concat(body ? [`  --data ${shellQuote(body)}`] : []).join(' \\\n');
    const fetchJs = `await fetch(${JSON.stringify(url)}, {\n  method: ${JSON.stringify(method)},\n  headers: ${JSON.stringify(headers, null, 2).replace(/\n/g, '\n  ')}${body ? `,\n  body: ${JSON.stringify(body)}` : ''}\n});`;
    const py = `import requests\n\nr = requests.request(${JSON.stringify(method)}, ${JSON.stringify(url)},\n    headers=${JSON.stringify(headers)}${body ? `,\n    data=${JSON.stringify(body)}` : ''})\nprint(r.status_code, r.text)`;
    return { curl, fetch: fetchJs, python: py };
  }

  // ---- Webhook signatures (HMAC-SHA256 via WebCrypto) ----
  const subtle = (root.crypto && root.crypto.subtle) || (typeof require === 'function' ? require('crypto').webcrypto.subtle : null);
  const enc = s => new TextEncoder().encode(s);
  const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  const b64 = buf => { let s = ''; for (const b of new Uint8Array(buf)) s += String.fromCharCode(b); return (typeof btoa === 'function' ? btoa(s) : Buffer.from(s, 'binary').toString('base64')); };
  async function hmac(secret, message) {
    const key = await subtle.importKey('raw', typeof secret === 'string' ? enc(secret) : secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return subtle.sign('HMAC', key, enc(message));
  }
  function b64decode(s) { const bin = typeof atob === 'function' ? atob(s) : Buffer.from(s, 'base64').toString('binary'); return Uint8Array.from(bin, c => c.charCodeAt(0)); }
  function safeEq(a, b) { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }

  const PROVIDERS = {
    // GitHub: X-Hub-Signature-256: sha256=<hex(hmac(secret, body))>
    github: {
      label: 'GitHub (X-Hub-Signature-256)',
      async sign({ secret, body }) { return 'sha256=' + hex(await hmac(secret, body)); },
      async verify({ secret, body, header }) { return safeEq(await this.sign({ secret, body }), String(header).trim()); }
    },
    // Stripe: Stripe-Signature: t=<ts>,v1=<hex(hmac(secret, ts + "." + body))>
    stripe: {
      label: 'Stripe (Stripe-Signature)',
      async sign({ secret, body, timestamp }) { return `t=${timestamp},v1=${hex(await hmac(secret, `${timestamp}.${body}`))}`; },
      async verify({ secret, body, header, now, tolerance = 300 }) {
        const parts = Object.fromEntries(String(header).split(',').map(p => p.split('=')));
        const ts = parts.t; if (!ts) return false;
        if (now != null && Math.abs(now - Number(ts)) > tolerance) return false;
        const exp = hex(await hmac(secret, `${ts}.${body}`));
        return String(header).split(',').some(p => p.startsWith('v1=') && safeEq(p.slice(3), exp));
      }
    },
    // Shopify: X-Shopify-Hmac-Sha256: base64(hmac(secret, body))
    shopify: {
      label: 'Shopify (X-Shopify-Hmac-Sha256)',
      async sign({ secret, body }) { return b64(await hmac(secret, body)); },
      async verify({ secret, body, header }) { return safeEq(await this.sign({ secret, body }), String(header).trim()); }
    },
    // Svix / Standard Webhooks: webhook-signature: v1,<base64(hmac(base64decode(whsec_...), id.ts.body))>
    svix: {
      label: 'Standard Webhooks / Svix',
      async sign({ secret, body, timestamp, id }) {
        const key = b64decode(String(secret).replace(/^whsec_/, ''));
        return 'v1,' + b64(await hmac(key, `${id}.${timestamp}.${body}`));
      },
      async verify({ secret, body, header, timestamp, id }) {
        const exp = (await this.sign({ secret, body, timestamp, id })).slice(3);
        return String(header).split(' ').some(p => p.startsWith('v1,') && safeEq(p.slice(3), exp));
      }
    }
  };

  const api = { parseJson, typeOf, inferSchema, mergeSchemas, toTypeScript, mockFromSchema, validate, snippets, PROVIDERS, hmacHex: async (s, m) => hex(await hmac(s, m)) };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.WJW = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
