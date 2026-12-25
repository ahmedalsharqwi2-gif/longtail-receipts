const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function api(path, body) {
  const res = await fetch(path, body !== undefined
    ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
    : undefined);
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
  return json;
}

function fmtValue(f) {
  if (f.value === null || f.value === undefined) return 'n/a';
  const n = Number(f.value);
  if (Number.isFinite(n) && f.unit === 'USD') return '$' + n.toLocaleString('en-US', { maximumFractionDigits: Math.abs(n) < 1 ? 12 : 0 });
  if (Number.isFinite(n) && f.unit === '%') return n + '%';
  if (Number.isFinite(n) && f.unit === 'score') return n + ' / 100';
  return esc(f.value) + (f.unit && !Number.isFinite(n) ? ' ' + esc(f.unit) : (Number.isFinite(n) && f.unit ? ' ' + f.unit : ''));
}

function anchorHtml(run) {
  if (!run.anchor) return '';
  if (run.anchor.skipped) return `<div class="anchor"><b>Anchor:</b> skipped - ${esc(run.anchor.reason)}${run.anchor.root ? `<div class="mono">root ${esc(run.anchor.root)}</div>` : ''}</div>`;
  return `<div class="anchor">
    <b>Anchored on Solana ${esc(run.anchor.cluster)}</b> (Memo program)<br>
    <span class="mono">root ${esc(run.anchor.root)}</span><br>
    <a href="${esc(run.anchor.explorer)}" target="_blank" rel="noopener">view transaction on Solana Explorer</a>
    <div style="margin-top:8px"><button class="ghost" data-verify="${esc(run.id)}">Verify this run</button></div>
    <div class="checks" id="checks-${esc(run.id)}"></div>
  </div>`;
}

function receiptsHtml(run) {
  return `<div class="receipts"><h3>Receipts (${run.receipts.length})</h3>` + run.receipts.map(r => `
    <div class="receipt"><b>${esc(r.id)}</b> ${esc(r.endpoint)} &middot; ${esc(r.fetched_at)} &middot; sha256 ${esc(r.response_sha256.slice(0, 20))}&hellip; &middot; ${esc(r.mode)}</div>`).join('') + '</div>';
}

function figuresTable(figures) {
  return `<table><thead><tr><th>Figure</th><th>Value</th><th>Source</th></tr></thead><tbody>` +
    figures.map(f => `<tr><td>${esc(f.label)}</td><td class="num">${fmtValue(f)}</td><td class="mono">${esc(f.receipt_id)} &middot; ${esc(f.path)}</td></tr>`).join('') +
    '</tbody></table>';
}

function flagsHtml(flags) {
  return (flags || []).map(f => `<div class="flag ${f.level}">[${esc(f.level.toUpperCase())}] ${esc(f.text)}</div>`).join('');
}

function renderAnalyze(run) {
  return `<div class="card">
    <h3>${esc(run.token?.name || 'Token')} (${esc(run.token?.symbol || '?')}) <span class="badge ${esc(run.verdict)}">${esc(run.verdict)}</span></h3>
    <div class="sub">${esc(run.input.token)} &middot; run ${esc(run.id)} &middot; ${esc(run.started_at)} &middot; mode ${esc(run.mode)}</div>
    <p>${esc(run.verdict_reason)}</p>
    ${flagsHtml(run.flags)}
    ${figuresTable(run.figures)}
    ${anchorHtml(run)}
    ${receiptsHtml(run)}
  </div>`;
}

function renderScout(run) {
  const s = run.summary;
  // Older stored runs predate the rules field; fall back to the shipped defaults
  // so the thresholds line always shows numbers.
  const rules = (run.input && run.input.rules) || {};
  // Same floor as the server's LIQUIDITY_FLOOR_USD (src/agent.js). Only older stored
  // runs that predate the rules field fall back to it; newer runs carry their own.
  const minL = rules.min_liquidity_usd ?? 10000;
  const maxT = rules.max_top10_pct ?? 40;
  return `<div class="card">
    <h3>New-pool scout <span class="badge CAUTION">${s.pools_scanned} scanned</span>
      <span class="badge PASS">${s.pass} pass</span> <span class="badge CAUTION">${s.caution} caution</span> <span class="badge FAIL">${s.fail} fail</span></h3>
    <div class="sub">run ${esc(run.id)} &middot; ${esc(run.started_at)} &middot; rules: liquidity &ge; $${minL}, top 10 &le; ${maxT}%, authorities revoked</div>
    ${run.verdicts.map(v => `<div class="poolcard">
      <h4>${esc(v.pool.name || v.pool.address)} <span class="badge ${esc(v.verdict)}">${esc(v.verdict)}</span></h4>
      <div class="sub">${esc(v.pool.address)} &middot; created ${esc(v.pool.created_at || 'n/a')}</div>
      ${flagsHtml(v.flags)}
      ${figuresTable(v.figures)}
    </div>`).join('')}
    ${anchorHtml(run)}
    ${receiptsHtml(run)}
  </div>`;
}

function renderChecks(id, out) {
  const el = document.getElementById('checks-' + id);
  if (!el) return;
  el.innerHTML = '<h3>Verification</h3>' + out.checks.map(c => {
    const state = checkState(c);
    return `
    <div class="check"><span class="st ${STATE_CLASS[state]}">${STATE_LABEL[state]}</span>
    <span>${esc(c.name)}<br><span class="detail">${esc(c.detail)}</span>
    ${c.explorer ? `<br><a href="${esc(c.explorer)}" target="_blank" rel="noopener">explorer</a>` : ''}</span></div>`;
  }).join('');
}

// Five distinct verification states, each with its own label. A failed lookup is
// not the same thing as "there is nothing to check", so they never share a badge.
const STATE_LABEL = {
  match: 'OK',
  within_tolerance: 'within tolerance',
  mismatch: 'FAIL',
  not_applicable: 'N/A',
  check_failed: 'CHECK FAILED',
};
const STATE_CLASS = {
  match: 'ok',
  within_tolerance: 'tol',
  mismatch: 'fail',
  not_applicable: 'skip',
  check_failed: 'warn',
};

function checkState(c) {
  if (c && c.status && STATE_LABEL[c.status]) return c.status;
  // Older stored runs have no status field: derive it from the boolean.
  if (!c || c.ok === null || c.ok === undefined) return 'not_applicable';
  return c.ok ? 'match' : 'mismatch';
}

async function refreshHealth() {
  try {
    const h = await api('/api/health');
    const chip = (cls, t) => `<span class="chip ${cls}">${t}</span>`;
    $('#health').innerHTML =
      chip(h.coingecko_key_configured ? 'on' : 'off', 'CoinGecko API: ' + (h.coingecko_key_configured ? 'live key' : 'no key')) +
      chip(h.solana_signer_configured ? 'on' : 'off', 'Solana signer: ' + (h.solana_signer_configured ? 'ready' : 'missing')) +
      chip('net', 'Network: Solana devnet') +
      (h.replay_fixtures ? chip('', 'replay fixtures: ' + h.replay_fixtures) : '');
  } catch { $('#health').textContent = 'server unreachable'; }
}

async function refreshRuns() {
  try {
    const runs = await api('/api/runs');
    $('#runs').innerHTML = runs.length ? runs.map(r => `
      <div class="runrow"><div><b>${esc(r.id)}</b> <span class="badge ${esc(r.kind === 'analyze' ? (r.verdict || 'ok') : 'CAUTION')}">${esc(r.kind)}</span>
      <div class="meta">${esc(r.started_at)} &middot; ${esc(r.mode)} &middot; ${r.anchored ? 'anchored' : 'not anchored'}</div></div>
      <button class="ghost" data-open="${esc(r.id)}">open</button></div>`).join('') : '<p class="hint">No runs yet.</p>';
  } catch {}
}

$('#analyzeBtn').addEventListener('click', async () => {
  const address = $('#tokenAddress').value.trim();
  if (!address) return;
  $('#analyzeBtn').disabled = true;
  $('#result').innerHTML = '<div class="spinner">Agent working: gathering receipted CoinGecko data, applying rules, anchoring on Solana&hellip;</div>';
  try {
    const run = await api('/api/analyze', { address });
    $('#result').innerHTML = renderAnalyze(run);
  } catch (e) { $('#result').innerHTML = `<div class="error">${esc(e.message)}</div>`; }
  $('#analyzeBtn').disabled = false;
  refreshRuns();
});

$('#scoutBtn').addEventListener('click', async () => {
  $('#scoutBtn').disabled = true;
  $('#result').innerHTML = '<div class="spinner">Scout working: screening the newest Solana pools&hellip;</div>';
  try {
    const run = await api('/api/scout', { limit: 5, min_liquidity_usd: Number($('#minLiq').value), max_top10_pct: Number($('#maxTop').value) });
    $('#result').innerHTML = renderScout(run);
  } catch (e) { $('#result').innerHTML = `<div class="error">${esc(e.message)}</div>`; }
  $('#scoutBtn').disabled = false;
  refreshRuns();
});

document.addEventListener('click', async (e) => {
  const vid = e.target.dataset?.verify;
  if (vid) {
    e.target.disabled = true;
    try { renderChecks(vid, await api('/api/verify/' + vid, {})); } catch (err) { alert(err.message); }
    e.target.disabled = false;
  }
  const oid = e.target.dataset?.open;
  if (oid) {
    location.hash = 'run/' + oid;
    await openRun(oid);
  }
});

async function openRun(oid) {
  const run = await api('/api/runs/' + oid);
  $('#result').innerHTML = run.kind === 'analyze' ? renderAnalyze(run) : renderScout(run);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// Deep link: /#run/<id> opens a stored run - judges can share or revisit a report.
async function openFromHash() {
  const m = location.hash.match(/^#run\/([\w-]+)$/);
  if (m) { try { await openRun(m[1]); } catch { /* run may not exist */ } }
}
window.addEventListener('hashchange', openFromHash);

refreshHealth();
openFromHash();

// "See a verified run" opens the latest anchored report so judges can click through
// a proven run without pasting an address.
(async () => {
  try {
    const runs = await api('/api/runs');
    const sample = runs.find(r => r.kind === 'analyze' && r.anchored) || runs[0];
    const link = document.getElementById('sampleRunLink');
    if (sample && link) {
      link.href = '#run/' + sample.id;
      link.addEventListener('click', (e) => { e.preventDefault(); location.hash = 'run/' + sample.id; openRun(sample.id); });
      if (!location.hash && !document.getElementById('result').innerHTML.trim()) { try { const run = await api('/api/runs/' + sample.id); $('#result').innerHTML = (run.kind === 'analyze' ? renderAnalyze(run) : renderScout(run)); } catch {} }
    } else if (link) { link.style.display = 'none'; }
  } catch { const link = document.getElementById('sampleRunLink'); if (link) link.style.display = 'none'; }
})();
refreshRuns();
