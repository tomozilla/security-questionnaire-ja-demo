// セキュリティ回答メモ帳: 質問ごとに回答・根拠リンク・確認日を残し、簡単な設定チェックの結果を日付つきで保存する。
// 前提: sql/app/01-app-schema.sql → 02-seed.sql → 03-demo-users.sql を実行済み。

// ---- 画面の文言（英語版 app/ との違いはこのブロックとコメントだけ） ----
const T = {
  locale: 'ja-JP',
  roleEditor: '編集者',
  roleViewer: '閲覧のみ',
  signedInAs: (email, role) => `${email}（${role}）`,
  notMember: 'このアカウントはメモ帳のメンバーではありません。',
  checkTitle: '設定チェック（データベース）',
  checkHint: 'RLSのない表・ポリシーのない表・誰でも呼べるSECURITY DEFINER関数を数えて、日付つきで保存します。ダッシュボードのSecurity Advisorの代わりではなく、その一部を自分で記録するためのものです。',
  runCheck: '今すぐチェック',
  running: 'チェック中…',
  noRunYet: 'まだ一度もチェックしていません。',
  lastRun: (when, who) => `最新: ${when}（${who}）`,
  counts: (e, w, i) => `エラー ${e}・警告 ${w}・情報 ${i}`,
  olderRuns: '以前の結果',
  levels: { '1-error': 'エラー', '2-warning': '警告', '3-info': '情報' },
  kinds: {
    rls_disabled: 'RLSが無効（公開キーで誰でも読める）',
    rls_no_policy: 'RLSは有効・ポリシーなし（APIからは誰も使えない）',
    definer_callable_by_anon: 'SECURITY DEFINER関数を未ログインでも呼べる',
    definer_callable_by_signed_in: 'SECURITY DEFINER関数をログインした人なら誰でも呼べる',
  },
  noFindings: '見つかったものはありません。',
  categoryOrder: ['暗号化', 'バックアップ', 'アクセス制御', '認証', 'ログ', '第三者認証'],
  answer: '回答',
  evidence: '根拠のリンク',
  checkedOn: '確認した日',
  status: '状態',
  statusDraft: '下書き',
  statusReady: '回答済み',
  save: '保存',
  saving: '保存中…',
  saved: (q) => `「${q}」を保存しました。`,
  savedNothing: '保存できませんでした（権限がないか、行が見つかりません）。',
  conflict: (q, who, at) => `「${q}」は、この画面を開いた後で ${who} が ${at} に更新していました。上書きはしていません。あなたの入力は残してあるので、先に保存された内容と見比べてから、もう一度保存してください。`,
  theirVersion: '先に保存された回答:',
  stale: (days) => `確認から${days}日`,
  neverChecked: '未確認',
  noEvidence: '根拠なし',
  emptyAnswer: '回答なし',
  edited: (who, when) => `最終更新: ${who}・${when}`,
  someone: 'SQLエディタ（初期データ）',
  exportCols: ['カテゴリ', '質問', '回答', '根拠', '確認日', '状態'],
  copied: (n) => `${n}件をコピーしました（下にも表示しています）。`,
  copyFailed: (n) => `${n}件を下に表示しました。自動コピーはできなかったので、選択してコピーしてください。`,
  error: (msg) => `エラー: ${msg}`,
};
// -----------------------------------------------------------------------------------------

const STALE_DAYS = 180; // これより古い確認日は「要確認」扱い
const cfg = window.APP_CONFIG || {};
const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_PUBLISHABLE_KEY);
const $ = (id) => document.getElementById(id);

let me = null;      // { id, email, role }
let items = [];
let names = new Map();
const pending = new Map(); // id -> 自分の未保存の入力（他の人が先に保存していたとき用）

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
// 根拠リンクは http(s) だけをリンクにする（javascript: などを踏ませない）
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
      const mine = pending.get(it.id); // 衝突したときは自分の入力を表示し、相手の回答を下に出す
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
  // .select() を付けて、実際に更新された行を返させる（RLSで0件でもエラーにならないため）。
  // updated_at も条件に入れ、画面を開いた後で誰かが更新していたら0件になるようにする。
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
      html += `<div class="runs">${T.olderRuns}: ${older.map((r) => `${when(r.run_at)}（${T.counts(count(r.findings, '1-error'), count(r.findings, '2-warning'), count(r.findings, '3-info'))}）`).join(' / ')}</div>`;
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
  // タブや改行は列を崩すので空白に。= + - @ で始まるセルは貼り付け先で数式として
  // 動くことがあるので、先頭に ' を付けて文字として扱わせる。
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
