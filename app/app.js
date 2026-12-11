// Security answers notebook: keep an answer, an evidence link and a checked-on date per question,
// and save the result of a small settings check with a date.
// Prerequisite: sql/app/01-app-schema.sql -> 02-seed.sql -> 03-demo-users.sql have been run.

// ---- UI text (the Japanese copy in ja/app/ differs only in this block and the comments) ----
const T = {
  locale: 'en-US',
  roleEditor: 'editor',
  roleViewer: 'read-only',
  signedInAs: (email, role) => `${email} (${role})`,
  notMember: 'This account is not a member of this notebook.',
  checkTitle: 'Settings check (database)',
  checkHint: 'Counts tables without RLS, tables with RLS but no policy, and SECURITY DEFINER functions anyone can call, and saves the result with a date. It does not replace the Security Advisor in the dashboard; it records part of it yourself.',
  runCheck: 'Run check now',
  running: 'Checking…',
  noRunYet: 'No check has been run yet.',
  lastRun: (when, who) => `Latest: ${when} (${who})`,
  counts: (e, w, i) => `errors ${e} · warnings ${w} · info ${i}`,
  olderRuns: 'Earlier runs',
  levels: { '1-error': 'Error', '2-warning': 'Warning', '3-info': 'Info' },
  kinds: {
    rls_disabled: 'RLS disabled (anyone with the public key can read it)',
    rls_no_policy: 'RLS on, no policy (nobody can use it through the API)',
    definer_callable_by_anon: 'SECURITY DEFINER function callable without signing in',
    definer_callable_by_signed_in: 'SECURITY DEFINER function callable by any signed-in user',
  },
  noFindings: 'Nothing found.',
  categoryOrder: ['Encryption', 'Backup', 'Access control', 'Authentication', 'Logging', 'Compliance'],
  answer: 'Answer',
  evidence: 'Evidence link',
  checkedOn: 'Checked on',
  status: 'Status',
  statusDraft: 'Draft',
  statusReady: 'Ready',
  save: 'Save',
  saving: 'Saving…',
  saved: (q) => `Saved "${q}".`,
  savedNothing: 'Nothing was saved (no permission, or the row was not found).',
  conflict: (q, who, at) => `"${q}" was updated by ${who} at ${at}, after you opened this page. Nothing was overwritten. Your text is kept: compare it with the saved answer, then save again.`,
  theirVersion: 'Answer saved first:',
  stale: (days) => `checked ${days} days ago`,
  neverChecked: 'never checked',
  noEvidence: 'no evidence',
  emptyAnswer: 'no answer',
  edited: (who, when) => `Last updated: ${who} · ${when}`,
  someone: 'SQL editor (seed data)',
  exportCols: ['Category', 'Question', 'Answer', 'Evidence', 'Checked on', 'Status'],
  copied: (n) => `Copied ${n} rows (also shown below).`,
  copyFailed: (n) => `Showing ${n} rows below. Automatic copy did not work; select and copy them.`,
  error: (msg) => `Error: ${msg}`,
};
// -----------------------------------------------------------------------------------------

const STALE_DAYS = 180; // a checked-on date older than this counts as 'needs review'
const cfg = window.APP_CONFIG || {};
const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_PUBLISHABLE_KEY);
const $ = (id) => document.getElementById(id);

let me = null;      // { id, email, role }
let items = [];
let names = new Map();
const pending = new Map(); // id -> my unsaved input (used when someone else saved first)

function status(msg, isError = false) {
  const el = $('status');
  el.textContent = msg || '';
  el.className = isError ? 'error' : '';
}
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function when(iso) {
  return new Date(iso).toLocaleString(T.locale, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}
function daysSince(dateStr) {
  if (!dateStr) return null;
  const ms = Date.now() - new Date(dateStr + 'T00:00:00').getTime();
  return Math.floor(ms / 86400000);
}
// only http(s) evidence links become links (no javascript: URLs)
function safeUrl(u) {
  try { const x = new URL(u); return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : null; } catch { return null; }
}
function todo(it) {
  const d = daysSince(it.checked_on);
  return !it.answer.trim() || !it.evidence_url || d === null || d > STALE_DAYS || it.status !== 'ready';
}

async function load() {
  const { data: { user } } = await sb.auth.getUser();
  if (!user) { $('login').hidden = false; $('board').hidden = true; $('who').hidden = true; return; }
  const { data: team, error: tErr } = await sb.rpc('qa_team_names');
  if (tErr) return status(T.error(tErr.message), true);
  names = new Map((team || []).map((t) => [t.user_id, t]));
  const mine = names.get(user.id);
  if (!mine) { status(T.notMember, true); return; }
  me = { id: user.id, email: user.email, role: mine.role };
  $('who-text').textContent = T.signedInAs(me.email, me.role === 'editor' ? T.roleEditor : T.roleViewer);
  $('who').hidden = false; $('login').hidden = true; $('board').hidden = false;
  await Promise.all([renderChecks(), loadItems()]);
}

async function loadItems() {
  const { data, error } = await sb.from('qa_items').select('*').order('id');
  if (error) return status(T.error(error.message), true);
  items = data;
  renderItems();
}

function renderItems() {
  const onlyTodo = $('only-todo').checked;
  const editable = me.role === 'editor';
  const cats = [...new Set([...T.categoryOrder, ...items.map((i) => i.category)])];
  let html = '';
  for (const cat of cats) {
    const list = items.filter((i) => i.category === cat && (!onlyTodo || todo(i)));
    if (!list.length) continue;
    html += `<h2 class="category">${esc(cat)}</h2>`;
    for (const it of list) {
      const d = daysSince(it.checked_on);
      const badges = [];
      if (!it.answer.trim()) badges.push(`<span class="badge bad">${T.emptyAnswer}</span>`);
      if (!it.evidence_url) badges.push(`<span class="badge warn">${T.noEvidence}</span>`);
      if (d === null) badges.push(`<span class="badge warn">${T.neverChecked}</span>`);
      else if (d > STALE_DAYS) badges.push(`<span class="badge warn">${T.stale(d)}</span>`);
      const link = safeUrl(it.evidence_url);
      const who = names.get(it.updated_by)?.display_name || T.someone;
      const mine = pending.get(it.id); // on a conflict, show my input and their answer below it
      const v = mine ? { ...it, ...mine } : it;
      html += `<div class="item${mine ? ' conflict' : ''}" data-id="${it.id}">
        <div class="q">${esc(it.question)}</div>
        <label>${T.answer}<textarea rows="3" data-f="answer" ${editable ? '' : 'readonly'}>${esc(v.answer)}</textarea></label>
        ${mine ? `<div class="theirs"><b>${T.theirVersion}</b> ${esc(it.answer)}</div>` : ''}
        <div class="row">
          <label><span>${T.evidence}${link ? ` <a href="${esc(link)}" target="_blank" rel="noopener">↗</a>` : ''}</span>
            <input type="url" data-f="evidence_url" value="${esc(v.evidence_url)}" ${editable ? '' : 'readonly'}></label>
          <label>${T.checkedOn}<input type="date" data-f="checked_on" value="${esc(v.checked_on)}" ${editable ? '' : 'readonly'}></label>
          <label>${T.status}<select data-f="status" ${editable ? '' : 'disabled'}>
            <option value="draft" ${v.status === 'draft' ? 'selected' : ''}>${T.statusDraft}</option>
            <option value="ready" ${v.status === 'ready' ? 'selected' : ''}>${T.statusReady}</option></select></label>
          ${editable ? `<button data-save="${it.id}">${T.save}</button>` : ''}
        </div>
        <div class="meta">${badges.join('')}<span class="muted">${T.edited(esc(who), when(it.updated_at))}</span></div>
      </div>`;
    }
  }
  $('items').innerHTML = html;
}

async function save(id, btn) {
  const box = document.querySelector(`.item[data-id="${id}"]`);
  const val = (f) => box.querySelector(`[data-f="${f}"]`).value;
  const patch = {
    answer: val('answer'),
    evidence_url: val('evidence_url').trim() || null,
    checked_on: val('checked_on') || null,
    status: val('status'),
  };
  const loaded = items.find((i) => i.id === id);
  btn.disabled = true; btn.textContent = T.saving;
  // .select() returns the rows really updated (RLS turns a denied update into 0 rows, not an error).
  // The updated_at condition makes it 0 rows if someone saved after this page loaded it.
  const { data, error } = await sb.from('qa_items').update(patch)
    .eq('id', id).eq('updated_at', loaded.updated_at).select();
  btn.disabled = false; btn.textContent = T.save;
  if (error) return status(T.error(error.message), true);
  if (!data.length) {
    const { data: now } = await sb.from('qa_items').select('*').eq('id', id);
    if (now?.length && now[0].updated_at !== loaded.updated_at) {
      pending.set(id, patch);
      items = items.map((i) => (i.id === id ? now[0] : i));
      renderItems();
      const who = names.get(now[0].updated_by)?.display_name || T.someone;
      return status(T.conflict(now[0].question, who, when(now[0].updated_at)), true);
    }
    return status(T.savedNothing, true);
  }
  pending.delete(id);
  items = items.map((i) => (i.id === id ? data[0] : i));
  renderItems();
  status(T.saved(data[0].question));
}

async function renderChecks() {
  const { data, error } = await sb.from('qa_checks').select('*').order('run_at', { ascending: false }).limit(5);
  if (error) return status(T.error(error.message), true);
  const editable = me.role === 'editor';
  const count = (f, lv) => f.filter((x) => x.level === lv).length;
  let html = `<h2>${T.checkTitle}</h2><p class="hint">${T.checkHint}</p>`;
  if (editable) html += `<button id="run-check">${T.runCheck}</button>`;
  if (!data.length) {
    html += `<p class="muted">${T.noRunYet}</p>`;
  } else {
    const [last, ...older] = data;
    const f = last.findings;
    const who = names.get(last.run_by)?.display_name || T.someone;
    html += `<h3>${T.lastRun(when(last.run_at), esc(who))}: ${T.counts(count(f, '1-error'), count(f, '2-warning'), count(f, '3-info'))}</h3>`;
    html += f.length
      ? `<ul class="findings">${f.map((x) => `<li><span class="badge ${x.level === '1-error' ? 'bad' : x.level === '2-warning' ? 'warn' : ''}">${T.levels[x.level]}</span> <code>${esc(x.item)}</code> ${esc(T.kinds[x.kind] || x.kind)}</li>`).join('')}</ul>`
      : `<p class="muted">${T.noFindings}</p>`;
    if (older.length) {
      html += `<div class="runs">${T.olderRuns}: ${older.map((r) => `${when(r.run_at)} (${T.counts(count(r.findings, '1-error'), count(r.findings, '2-warning'), count(r.findings, '3-info'))})`).join(' / ')}</div>`;
    }
  }
  $('check-card').innerHTML = html;
  const btn = $('run-check');
  if (btn) btn.onclick = runCheck;
}

async function runCheck() {
  const btn = $('run-check');
  btn.disabled = true; btn.textContent = T.running;
  const { error } = await sb.rpc('qa_run_check');
  if (error) { btn.disabled = false; btn.textContent = T.runCheck; return status(T.error(error.message), true); }
  status('');
  await renderChecks();
}

async function exportTsv() {
  // Tabs/newlines would break the columns. A cell starting with = + - @ could run as a
  // spreadsheet formula when pasted, so it gets a leading apostrophe (shown as text).
  const clean = (s) => {
    const v = String(s ?? '').replace(/[\t\r\n]+/g, ' ').trim();
    return /^[=+\-@]/.test(v) ? `'${v}` : v;
  };
  const rows = [T.exportCols, ...items.map((i) => [i.category, i.question, i.answer, i.evidence_url, i.checked_on, i.status === 'ready' ? T.statusReady : T.statusDraft])];
  const text = rows.map((r) => r.map(clean).join('\t')).join('\n');
  $('export-text').value = text;
  $('export-card').hidden = false;
  try { await navigator.clipboard.writeText(text); status(T.copied(items.length)); }
  catch { status(T.copyFailed(items.length)); }
}

$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const { error } = await sb.auth.signInWithPassword({ email: $('email').value, password: $('password').value });
  if (error) return status(T.error(error.message), true);
  $('password').value = '';
  status('');
  await load();
});
$('logout').addEventListener('click', async () => { await sb.auth.signOut(); location.reload(); });
$('only-todo').addEventListener('change', renderItems);
$('export').addEventListener('click', exportTsv);
$('items').addEventListener('click', (e) => {
  const id = e.target.dataset.save;
  if (id) save(Number(id), e.target);
});

load();
