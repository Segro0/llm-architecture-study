/* 홈 일정의 진행 상태
 * assets/status.json의 current 값 하나로 정한다.
 *   ""      시작 전. 아무 표시도 없다.
 *   "03"    3주차가 이번 주. 1~2주차는 끝남으로 보인다.
 *   "done"  모두 끝남.
 * 저장소 관리자로 로그인해 있으면(내 과제 화면에서 로그인) 각 줄에 '이번 주로' 버튼이 보인다.
 * 버튼을 누르면 이 파일을 GitHub에 저장하고, 사이트가 다시 만들어지면 모두에게 보인다.
 */
(() => {
  'use strict';

  const C = Object.assign(
    { owner: '', repo: '', branch: 'main', apiBase: 'https://api.github.com', demo: false },
    window.STUDY_CONFIG || {}
  );
  const PATH = 'assets/status.json';
  const list = document.querySelector('.sched');
  if (!list) return;
  const rows = [...list.querySelectorAll('li[data-id]')];
  const ids = rows.map((li) => li.dataset.id);
  const bar = document.getElementById('sched-admin');

  if (C.demo) {
    C.owner = C.owner || 'demo';
    C.repo = C.repo || 'llm-study';
  } else if (!C.owner || !C.repo) {
    const h = location.hostname;
    if (h.endsWith('.github.io')) {
      const seg = location.pathname.split('/').filter(Boolean);
      C.owner = C.owner || h.slice(0, -'.github.io'.length);
      C.repo = C.repo || (seg.length >= 2 ? seg[0] : h);
    }
  }

  // 내 과제 화면이 적어 둔 로그인. 3시간이 지났으면 없는 것으로 본다.
  const store = (() => {
    for (const n of ['localStorage', 'sessionStorage']) { try { if (window[n]) return window[n]; } catch (e) { /* 저장소를 못 쓰는 브라우저 */ } }
    return null;
  })();
  const read = (k) => { try { return (store && store.getItem(k)) || ''; } catch (e) { return ''; } };
  const alive = Date.now() < Number(read('llm-study-until') || 0);
  let user = null;
  try { user = alive ? JSON.parse(read('llm-study-user') || 'null') : null; } catch (e) { user = null; }
  const token = alive ? read('llm-study-token') : '';
  const admin = C.demo || !!(user && user.admin && token);

  const label = (cur) => (cur === 'done' ? '모두 끝남' : ids.includes(cur) ? `이번 주는 ${Number(cur)}주차` : '시작 전');
  let state = '';

  function paint(cur) {
    state = cur === 'done' || ids.includes(cur) ? cur : '';
    const at = state === 'done' ? ids.length : ids.indexOf(state);
    rows.forEach((li, i) => {
      const now = state !== 'done' && i === at;
      const done = at > i;
      li.classList.toggle('now', now);
      li.classList.toggle('done', done);
      let tag = li.querySelector('.tag');
      const text = now ? '이번 주' : done ? '끝남' : '';
      if (!text) { if (tag) tag.remove(); } else {
        if (!tag) { tag = document.createElement('span'); tag.className = 'tag'; li.querySelector('.t b').append(tag); }
        tag.textContent = text;
      }
      const b = li.querySelector('.sched-set');
      if (b) b.disabled = now || busy;
    });
    if (bar) for (const b of bar.querySelectorAll('button')) b.disabled = busy || b.dataset.cur === state;
  }

  // ---------- 누구나: 사이트에 올라간 상태를 읽는다 ----------
  async function loadPublic() {
    try {
      const r = await fetch(`${PATH}?t=${Date.now()}`, { cache: 'no-store' });
      if (!r.ok) return;
      const d = await r.json();
      paint(String((d && d.current) || ''));
    } catch (e) { /* 파일이 없으면 표시하지 않는다 */ }
  }

  // ---------- 운영자: 저장소의 최신 상태를 읽고 바꾼다 ----------
  const api = `${C.apiBase}/repos/${C.owner}/${C.repo}/contents/${PATH}`;
  const headers = () => ({ Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' });
  let busy = false;

  function say(text, tone) {
    const el = bar && bar.querySelector('.sched-msg');
    if (!el) return;
    el.textContent = text || '';
    el.className = `sched-msg${tone ? ` sched-${tone}` : ''}`;
  }

  async function current() {
    const r = await fetch(`${api}?ref=${encodeURIComponent(C.branch)}`, { headers: headers(), cache: 'no-store' });
    if (r.status === 404) return { cur: '', sha: null };
    if (!r.ok) throw Object.assign(new Error(String(r.status)), { status: r.status });
    const d = await r.json();
    let cur = '';
    try { cur = String(JSON.parse(atob(String(d.content || '').replace(/\s/g, ''))).current || ''); } catch (e) { cur = ''; }
    return { cur, sha: d.sha };
  }

  async function save(cur) {
    if (busy) return;
    if (C.demo) {
      paint(cur);
      say(`바꿨습니다(${label(cur)}). 미리보기라 저장되지는 않습니다.`, 'ok');
      return;
    }
    busy = true; paint(state); say('저장하고 있습니다.');
    try {
      const content = btoa(`${JSON.stringify({ current: cur }, null, 2)}\n`);
      // 작성자를 적지 않으면 GitHub 설정에 따라 실제 메일이 공개 커밋에 남는다.
      const who = { name: user.login, email: `${user.id ? `${user.id}+` : ''}${user.login}@users.noreply.github.com` };
      // 같은 때 다른 저장이 끼어들면 GitHub이 409로 거절한다. 최신 sha로 몇 번 다시 해 본다.
      for (let attempt = 0; ; attempt += 1) {
        const { sha } = await current();
        const body = Object.assign({ message: `일정: ${label(cur)}`, content, branch: C.branch, author: who, committer: who }, sha ? { sha } : {});
        const w = await fetch(api, { method: 'PUT', headers: Object.assign(headers(), { 'Content-Type': 'application/json' }), body: JSON.stringify(body) });
        if (w.ok) break;
        if (w.status !== 409 || attempt >= 3) throw Object.assign(new Error(String(w.status)), { status: w.status });
        await new Promise((r) => setTimeout(r, 700 + attempt * 800));
      }
      busy = false; paint(cur);
      say(`저장했습니다(${label(cur)}). 다른 분들에게는 몇 분 뒤에 보입니다.`, 'ok');
    } catch (e) {
      busy = false; paint(state);
      if (e.status === 401) say('로그인이 끝났습니다. 내 과제 화면에서 다시 로그인해 주세요.', 'err');
      else if (e.status === 403 || e.status === 404) say('저장할 권한이 없습니다. 저장소 관리자 계정으로 로그인했는지 확인해 주세요.', 'err');
      else if (e.status === 409) say('저장하지 못했습니다. 잠시 뒤 한 번 더 눌러 주세요.', 'err');
      else say(`저장하지 못했습니다 (${e.message}).`, 'err');
    }
  }

  function button(text, cls, fn) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `btn btn-sm ${cls}`;
    b.textContent = text;
    b.addEventListener('click', fn);
    return b;
  }

  function showAdmin() {
    if (!bar) return;
    bar.hidden = false;
    const p = document.createElement('p');
    p.textContent = C.demo
      ? '미리보기라서 누구에게나 보입니다. 실제 사이트에서는 저장소 주인에게만 보입니다. 지금 진행하는 주의 ‘이번 주로’를 누르면 앞의 주는 끝남으로 바뀝니다.'
      : '운영자에게만 보입니다. 지금 진행하는 주의 ‘이번 주로’를 누르면 앞의 주는 끝남으로 바뀝니다.';
    const row = document.createElement('div');
    row.className = 'sched-admin-row';
    const before = button('시작 전으로', 'btn-outline-secondary', () => save(''));
    before.dataset.cur = '';
    const end = button('모두 끝남', 'btn-outline-secondary', () => save('done'));
    end.dataset.cur = 'done';
    row.append(before, end);
    const msg = document.createElement('p');
    msg.className = 'sched-msg';
    msg.setAttribute('role', 'status');
    bar.append(p, row, msg);
    for (const li of rows) {
      const b = button('이번 주로', 'btn-outline-primary sched-set', () => save(li.dataset.id));
      b.setAttribute('aria-label', `${Number(li.dataset.id)}주차를 이번 주로`);
      li.append(b);
    }
    list.classList.add('editing');
  }

  async function init() {
    if (!admin) return loadPublic();
    showAdmin();
    if (C.demo) return loadPublic();
    try { paint((await current()).cur); } catch (e) {
      await loadPublic();
      if (e.status === 401) say('로그인이 끝났습니다. 내 과제 화면에서 다시 로그인하시면 버튼을 쓸 수 있습니다.', 'err');
    }
  }
  init();
})();
