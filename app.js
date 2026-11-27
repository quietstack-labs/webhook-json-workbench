(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const W = window.WJW;
  let lastSchema = null;

  document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => {
    document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('on', x === b));
    document.querySelectorAll('[data-p]').forEach(p => p.hidden = p.dataset.p !== b.dataset.t);
  });

  const prov = $('sig-prov');
  for (const [k, p] of Object.entries(W.PROVIDERS)) prov.add(new Option(p.label, k));
  $('sig-ts').value = Math.floor(Date.now() / 1000);
  const sigArgs = () => ({ secret: $('sig-secret').value, body: $('sig-body').value, header: $('sig-header').value,
    timestamp: $('sig-ts').value, id: $('sig-id').value });
  const show = (el, html) => { el.innerHTML = html; };
  const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

  $('sig-verify').onclick = async () => {
    try {
      const p = W.PROVIDERS[prov.value], a = sigArgs();
      const ok = await p.verify(a);
      const exp = await p.sign(a);
      show($('sig-out'), ok ? '<span class="ok">✔ Signature valid</span>' :
        `<span class="bad">✘ Signature mismatch</span>\nExpected: ${esc(exp)}\nCommon causes: body was re-serialized (use the raw bytes), wrong secret (test vs live), trailing newline, wrong timestamp/id.`);
    } catch (e) { show($('sig-out'), '<span class="bad">' + esc(e.message) + '</span>'); }
  };
  $('sig-sign').onclick = async () => {
    try { $('sig-out').textContent = await W.PROVIDERS[prov.value].sign(sigArgs()); }
    catch (e) { $('sig-out').textContent = e.message; }
  };

  function schemaFromSample() {
    const r = W.parseJson($('sc-in').value);
    if (!r.ok) { $('sc-schema').textContent = `Invalid JSON: ${r.error}${r.line ? ` (line ${r.line}, col ${r.col})` : ''}`; return null; }
    lastSchema = W.inferSchema(r.value);
    return r.value;
  }
  $('sc-go').onclick = () => {
    const v = schemaFromSample(); if (v === null) return;
    $('sc-schema').textContent = JSON.stringify(lastSchema, null, 2);
    $('sc-ts').textContent = W.toTypeScript(v, $('sc-name').value || 'Root');
  };

  $('mk-go').onclick = () => {
    if (!lastSchema && schemaFromSample() === null) return;
    $('mk-out').value = JSON.stringify(W.mockFromSchema(lastSchema, +$('mk-seed').value || 1), null, 2);
    $('mk-res').textContent = 'Generated from schema.';
  };
  $('mk-val').onclick = () => {
    if (!lastSchema && schemaFromSample() === null) return;
    const r = W.parseJson($('mk-out').value);
    if (!r.ok) { $('mk-res').textContent = 'Invalid JSON: ' + r.error; return; }
    const errs = W.validate(r.value, lastSchema);
    show($('mk-res'), errs.length ? '<span class="bad">' + errs.length + ' error(s)</span>\n' + esc(errs.join('\n')) : '<span class="ok">✔ Valid against schema</span>');
  };

  $('sn-go').onclick = () => {
    const headers = {};
    $('sn-h').value.split('\n').forEach(l => { const i = l.indexOf(':'); if (i > 0) headers[l.slice(0, i).trim()] = l.slice(i + 1).trim(); });
    const s = W.snippets({ url: $('sn-url').value, method: $('sn-method').value, headers, body: $('sn-body').value });
    $('sn-out').textContent = `# cURL\n${s.curl}\n\n// fetch\n${s.fetch}\n\n# Python\n${s.python}`;
  };
})();
