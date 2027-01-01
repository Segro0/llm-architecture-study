/* 과제 관리 화면
 * 사이트 안에서 GitHub 저장소의 내 과제 폴더(submissions/주차/내ID/)를 올리고, 고치고, 지운다.
 * 파일을 바꿀 때마다 index.md를 다시 만들어서, 그 주 페이지 목록과 과제 페이지가 늘 실제 파일과 맞게 한다.
 */
(() => {
  'use strict';

  const C = Object.assign(
    { owner: '', repo: '', branch: 'main', authUrl: '', apiBase: 'https://api.github.com', demo: false },
    window.STUDY_CONFIG || {}
  );

  // 주차 목록은 assets/weeks.js에 있다. manage.qmd가 이 파일보다 먼저 불러온다.
  const WEEKS = window.STUDY_WEEKS;
  const CODE = { py: 'python', json: 'json', txt: 'text' };
  const REPORT = new Set(['md']);
  const IMG = new Set(['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp']);
  const LINK = new Set(['csv']);
  const JOB = new Set(['sh', 'bash', 'yaml', 'yml', 'toml']);
  const TYPES = '코드(.py .json .txt), 그림(.png .jpg .gif .svg .webp), .csv';
  const STATUS = ['통과', '일부만 통과', '못 함', '아직 안 돌려 봄'];
  const MAX = 1024 * 1024;
  const MAX_REPORT = 300 * 1024;
  const TK = 'llm-study-token';
  const UK = 'llm-study-user'; // 사이트의 다른 페이지가 '고치기' 링크를 보일지 정할 때 읽는다
  const XK = 'llm-study-until'; // 로그인이 끝나는 때 (밀리초). 다른 페이지도 이 값을 본다
  const HOURS = 3;
  const NK = 'llm-study-names'; // 제출 현황의 이름 칸. 운영자 브라우저에만 둔다
  const LK = 'llm-study-login'; // 이 탭에서 로그인 버튼을 눌렀다는 표시
  const FENCE = '``````';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const $ = (id) => document.getElementById(id);
  const ext = (n) => ((n.match(/\.([^.]+)$/) || [])[1] || '').toLowerCase();
  const kind = (n) => (ext(n) in CODE ? 'code' : REPORT.has(ext(n)) ? 'report' : IMG.has(ext(n)) ? 'img' : LINK.has(ext(n)) ? 'link' : '');

  // 공개 사이트에 올라가면 안 되는 것처럼 보이는 글자. 찾으면 올리기 전에 한 번 묻는다.
  const SUSPECT = [
    [/gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}/, 'GitHub 토큰처럼 보입니다'],
    [/\bsk-[A-Za-z0-9_-]{20,}/, 'API 키(sk-)처럼 보입니다'],
    [/\bhf_[A-Za-z0-9]{20,}/, 'Hugging Face 토큰처럼 보입니다'],
    [/\bAKIA[0-9A-Z]{16}\b/, 'AWS 키처럼 보입니다'],
    [/\b(api[_-]?key|secret|access[_-]?token|auth[_-]?token|token|password|passwd)\b\s*[:=]\s*['"][A-Za-z0-9_-]{20,}['"]/i, '키나 비밀번호를 적은 것처럼 보입니다'],
    [/['"]\/(mnt|nfs|scratch|data|datasets|shared|home|workspace|raid|lustre|gpfs)\/[^'"\s]*['"]/, '서버 경로처럼 보입니다'],
    [/^\s*(apiVersion|namespace)\s*:|^\s*kind\s*:\s*(Job|Pod|Deployment)\b/, '쿠버네티스 작업 설정처럼 보입니다'],
  ];
  function scanText(text) {
    const found = [];
    String(text).split('\n').forEach((line, i) => {
      let label = '';
      for (const [re, l] of SUSPECT) if (re.test(line)) { label = l; break; }
      if (!label && /wandb/i.test(line) && /\b[0-9a-f]{40}\b/.test(line)) label = 'wandb 키처럼 보입니다';
      if (label) found.push({ line: i + 1, label });
    });
    return found.slice(0, 20);
  }

  // 글로 된 파일을 올리기 전에 고치고 살핀다.
  function checkText(name, text) {
    const out = { text: String(text), notes: [], findings: [], problem: '' };
    if (ext(name) === 'md') {
      const fm = out.text.match(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---[ \t]*\r?\n?/);
      if (fm) { out.text = out.text.slice(fm[0].length); out.notes.push(`${name}: 맨 위 머리말(---)은 빼고 올렸습니다.`); }
      if (out.text.includes('{{<')) { out.problem = '보고서에는 {{< 를 쓸 수 없습니다. 사이트를 만드는 명령과 겹치기 때문입니다.'; return out; }
    }
    out.findings = scanText(out.text).map((x) => `${name} ${x.line}번째 줄: ${x.label}`);
    return out;
  }
  const validName = (n) => /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/.test(n) && n !== 'index.md';

  // ---------- 저장소 위치 ----------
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

  // ---------- 토큰 보관: 로그인하고 3시간 동안. 탭을 닫아도 남는다 ----------
  const safe = (name) => { try { return window[name] || null; } catch (e) { return null; } };
  const box = () => safe('localStorage') || safe('sessionStorage');
  const tokenStore = {
    expired: false,
    get() {
      const s = box();
      try {
        const v = s && s.getItem(TK);
        if (!v) return '';
        if (!(Date.now() < Number(s.getItem(XK) || 0))) { this.clear(); this.expired = true; return ''; }
        return v;
      } catch (e) { return ''; }
    },
    set(v) {
      this.clear();
      const s = box();
      try { if (s) { s.setItem(TK, v); s.setItem(XK, String(Date.now() + HOURS * 3600 * 1000)); } } catch (e) { /* 무시 */ }
    },
    clear() {
      for (const s of [safe('sessionStorage'), safe('localStorage')]) {
        try { if (s) { s.removeItem(TK); s.removeItem(UK); s.removeItem(XK); } } catch (e) { /* 무시 */ }
      }
    },
    // 로그인한 사람을 토큰과 같은 곳에 적어 둔다.
    setUser(u) {
      const s = box();
      try { if (s) s.setItem(UK, JSON.stringify(u)); } catch (e) { /* 무시 */ }
    },
  };
  const EXPIRED = `로그인한 지 ${HOURS}시간이 지나 로그아웃되었습니다. 다시 로그인해 주세요.`;

  // ---------- base64 ----------
  const b64FromBytes = (bytes) => {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  };
  const b64FromText = (t) => b64FromBytes(new TextEncoder().encode(t));
  const textFromB64 = (b) => new TextDecoder().decode(Uint8Array.from(atob((b || '').replace(/\s/g, '')), (c) => c.charCodeAt(0)));
  const b64Size = (b) => { const s = (b || '').replace(/\s/g, ''); return Math.floor((s.length * 3) / 4) - (s.endsWith('==') ? 2 : s.endsWith('=') ? 1 : 0); };

  // ---------- GitHub API ----------
  let token = '';
  const apiErr = (status, message) => Object.assign(new Error(message), { status });

  async function api(method, path, body) {
    if (C.demo) return demoApi(method, path, body);
    // 3시간이 지났으면 GitHub에 묻기 전에 로그인 화면으로 돌린다
    if (!tokenStore.get()) throw Object.assign(apiErr(401, EXPIRED), { expired: true });
    const headers = { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}` };
    if (body) headers['Content-Type'] = 'application/json';
    let res;
    try {
      res = await fetch(C.apiBase + path, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
    } catch (e) {
      throw apiErr(0, '인터넷 연결을 확인해 주세요.');
    }
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (!res.ok) throw apiErr(res.status, (data && data.message) || res.statusText);
    return data;
  }

  const contents = (p) => `/repos/${C.owner}/${C.repo}/contents/${p.split('/').map(encodeURIComponent).join('/')}`;

  async function listDir(dir) {
    try {
      const d = await api('GET', `${contents(dir)}?ref=${encodeURIComponent(C.branch)}`);
      return Array.isArray(d) ? d.filter((x) => x.type === 'file').sort((x, y) => (x.name < y.name ? -1 : 1)) : [];
    } catch (e) {
      if (e.status === 404) return [];
      throw e;
    }
  }
  const readFile = (path) => api('GET', `${contents(path)}?ref=${encodeURIComponent(C.branch)}`);

  // 여러 파일을 커밋 하나로 저장한다.
  // changes: [{ path, b64 }] 는 쓰기, [{ path, del: true }] 는 지우기.
  // 같은 순간에 다른 사람이 저장해 GitHub이 거절하면, 최신 상태 위에 다시 쌓아 몇 초 뒤 다시 저장한다.
  const git = (p) => `/repos/${C.owner}/${C.repo}/git/${p}`;
  const headRef = () => `refs/heads/${C.branch.split('/').map(encodeURIComponent).join('/')}`;
  async function commit(changes, message) {
    if (!changes.length) return null;
    const blobs = new Map();
    for (const c of changes) {
      if (c.del) continue;
      const b = await api('POST', git('blobs'), { content: c.b64, encoding: 'base64' });
      blobs.set(c.path, b.sha);
    }
    const entries = changes.map((c) => ({ path: c.path, mode: '100644', type: 'blob', sha: c.del ? null : blobs.get(c.path) }));
    for (let attempt = 0; ; attempt += 1) {
      const ref = await api('GET', git(headRef().replace(/^refs\//, 'ref/')));
      const head = ref.object.sha;
      const base = await api('GET', git(`commits/${head}`));
      const tree = await api('POST', git('trees'), { base_tree: base.tree.sha, tree: entries });
      // 작성자를 적지 않으면 GitHub 설정에 따라 그 사람의 실제 메일이 공개 커밋에 남는다.
      const made = await api('POST', git('commits'), { message, tree: tree.sha, parents: [head], author: S.author });
      try {
        await api('PATCH', git(headRef()), { sha: made.sha, force: false });
        return made.sha;
      } catch (e) {
        if ((e.status !== 409 && e.status !== 422) || attempt >= 4) throw e;
        say('같은 순간에 다른 분이 저장해서, 잠시 뒤 다시 저장하겠습니다.');
        await sleep(700 + attempt * 800 + Math.random() * 600);
      }
    }
  }

  // ---------- 미리보기용 가짜 저장소 ----------
  // raceOnce를 true로 두면 다음 저장 한 번을 '다른 사람이 먼저 저장함'으로 거절한다(시험용).
  const D = { files: new Map(), n: 0, head: 'c0', blobs: new Map(), trees: new Map(), commits: new Map(), saves: 0, raceOnce: false };
  window.__studyDemo = D;
  function demoPut(path, text) { D.files.set(path, { b64: b64FromText(text), sha: `demo${++D.n}` }); }
  const DEMO_PEOPLE = { 'demo-user': '', 'jiwoo-k': 'Jiwoo Kim', 'seo-h': '', 'parkdy': 'Park Doyun' };
  if (C.demo) {
    // 제출 현황 표를 보여 주려고 다른 참가자의 과제를 조금 넣어 둔다
    const sub = (wk, who, names) => {
      for (const n of names) demoPut(`submissions/${wk}/${who}/${n}`, n.endsWith('.md') ? '## 만든 것\n\n...\n' : 'print("hi")\n');
      demoPut(`submissions/${wk}/${who}/index.md`, `---\ntitle: "${who}"\n---\n`);
    };
    sub('01', 'jiwoo-k', ['model.py', 'report.md']);
    sub('02', 'jiwoo-k', ['train.py', 'report.md']);
    sub('01', 'seo-h', ['model.py']);
    sub('01', 'parkdy', ['gpt.py', 'week1-notes.md']);
    sub('02', 'parkdy', ['bpe.py', 'report.md']);
    demoPut('submissions/03/demo-user/report.md', '## Attention이 하는 일\n\n토큰끼리 서로를 참고하게 해 줍니다.\n');
    demoPut('submissions/03/demo-user/index.md', '---\ntitle: "demo-user"\n---\n');
    demoPut('submissions/01/reference/index.md', [
      '---', 'title: "참고 코드"', 'description: "이번 주 과제의 출발점"', 'order: 0', '---', '',
      '[참고 코드 고치기](../../../manage.html?week=01&folder=reference){.manage-link}', '',
      '이 코드를 내 폴더로 가져온 뒤, MultiHeadAttention의 forward만 지우고 다시 짜 보세요.', '',
      '## 코드', '', '### model.py', '', `${FENCE}python`, '{{< include model.py >}}', FENCE, '',
    ].join('\n'));
    demoPut('submissions/01/reference/model.py', 'import torch\nimport torch.nn as nn\n\n\nclass MultiHeadAttention(nn.Module):\n    ...\n');
  }
  async function demoApi(method, path, body) {
    await new Promise((r) => setTimeout(r, 150));
    if (path === '/user') return { login: 'demo-user' };
    const R = `/repos/${C.owner}/${C.repo}`;
    if (path === R) return { permissions: { push: true, admin: true } };
    const u = path.match(/^\/users\/([^/?]+)/);
    if (u) return { login: u[1], name: DEMO_PEOPLE[u[1]] || null };
    if (path.startsWith(`${R}/collaborators`)) return Object.keys(DEMO_PEOPLE).map((login) => ({ login }));
    if (path.startsWith(`${R}/git/trees/${C.branch}`)) {
      return { truncated: false, tree: [...D.files.keys()].map((p) => ({ path: p, type: 'blob' })) };
    }
    if (path.startsWith(`${R}/git/`)) return demoGit(method, path.slice(R.length + 5), body);
    const m = path.match(/\/contents\/([^?]*)/);
    if (!m) throw apiErr(404, 'Not Found');
    const p = m[1].split('/').map(decodeURIComponent).join('/');
    const info = (k) => ({ type: 'file', name: k.split('/').pop(), path: k, sha: D.files.get(k).sha, size: b64Size(D.files.get(k).b64) });
    if (method === 'GET') {
      if (D.files.has(p)) return Object.assign(info(p), { content: D.files.get(p).b64, encoding: 'base64' });
      const kids = [...D.files.keys()].filter((k) => k.startsWith(`${p}/`) && !k.slice(p.length + 1).includes('/'));
      if (!kids.length) throw apiErr(404, 'Not Found');
      return kids.map(info);
    }
    const cur = D.files.get(p);
    if (method === 'PUT') {
      if (cur && body.sha !== cur.sha) throw apiErr(409, 'sha가 맞지 않습니다');
      if (!cur && body.sha) throw apiErr(422, '파일이 없습니다');
      const sha = `demo${++D.n}`;
      D.files.set(p, { b64: body.content, sha });
      return { content: { sha, path: p } };
    }
    if (method === 'DELETE') {
      if (!cur) throw apiErr(404, 'Not Found');
      if (body.sha !== cur.sha) throw apiErr(409, 'sha가 맞지 않습니다');
      D.files.delete(p);
      return { commit: {} };
    }
    throw apiErr(405, 'Method Not Allowed');
  }
  // 커밋 하나로 저장하는 길(blobs, trees, commits, refs)을 흉내 낸다
  function demoGit(method, p, body) {
    const id = (k) => `${k}${++D.n}`;
    if (method === 'POST' && p === 'blobs') { const sha = id('b'); D.blobs.set(sha, body.content); return { sha }; }
    if (method === 'GET' && p === `ref/heads/${C.branch}`) return { object: { sha: D.head } };
    if (method === 'GET' && p.startsWith('commits/')) return { sha: p.slice(8), tree: { sha: `t-${p.slice(8)}` } };
    if (method === 'POST' && p === 'trees') { const sha = id('t'); D.trees.set(sha, body.tree); return { sha }; }
    if (method === 'POST' && p === 'commits') { const sha = id('c'); D.commits.set(sha, body); return { sha }; }
    if (method === 'PATCH' && p === `refs/heads/${C.branch}`) {
      const c = D.commits.get(body.sha);
      if (D.raceOnce) { D.raceOnce = false; D.head = id('c'); }
      if (!c || c.parents[0] !== D.head) throw apiErr(422, 'Update is not a fast forward');
      for (const e of D.trees.get(c.tree)) {
        if (e.sha === null) D.files.delete(e.path);
        else D.files.set(e.path, { b64: D.blobs.get(e.sha), sha: id('demo') });
      }
      D.head = body.sha;
      D.saves += 1;
      return { object: { sha: body.sha } };
    }
    throw apiErr(404, 'Not Found');
  }

  // ---------- index.md 만들기와 읽기 ----------
  const q = (s) => JSON.stringify(String(s == null ? '' : s));
  const esc = (t) => String(t || '').trim().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '  \n');
  const unesc = (t) => String(t || '').replace(/ {2}\n/g, '\n').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim();
  const oneLine = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const escLine = (t) => oneLine(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  // 참고 코드가 아직 없을 때 페이지에 적는 말. 운영자가 쓴 설명으로 치지 않는다.
  const NOT_YET = '아직 준비 중입니다. 모임 전에 올려 드리겠습니다.';

  function buildIndex(f, files, week, folder, login) {
    const ref = folder === 'reference';
    const names = files.map((x) => x.name).filter((n) => n !== 'index.md').sort();
    const code = names.filter((n) => kind(n) === 'code');
    const mds = names.filter((n) => ext(n) === 'md');
    const imgs = names.filter((n) => kind(n) === 'img');
    const links = names.filter((n) => kind(n) === 'link');
    const back = `../../../manage.html?week=${week}${ref ? '&folder=reference' : ''}`;
    const out = ['---', `title: ${q(ref ? '참고 코드' : login)}`];
    if (ref) out.push(`description: ${q(escLine(f.desc) || '이번 주 과제의 출발점')}`);
    out.push(ref ? 'order: 0' : `status: ${q(f.status || STATUS[3])}`);
    const edit = ref ? `[참고 코드 고치기](${back}){.manage-link}` : `[보고서 고치기](${back}&view=report){.manage-link} [파일 고치기](${back}){.manage-link}`;
    out.push('---', '', edit, '');
    if (ref) {
      if (f.note && f.note.trim()) out.push(esc(f.note), '');
      else if (!names.length) out.push(NOT_YET, '');
    } else {
      out.push('## 확인 시험', '', esc(f.status || STATUS[3]), '');
    }
    // 보고서(.md)는 그 글이 그대로 이 페이지의 본문이 된다.
    for (const n of mds) out.push(`{{< include ${n} >}}`, '');
    if (code.length) {
      out.push('## 코드', '');
      for (const n of code) out.push(`### ${n}`, '', `${FENCE}${CODE[ext(n)]}`, `{{< include ${n} >}}`, FENCE, '');
    }
    if (imgs.length && mds.length) out.push('## 그림 파일', '', ...imgs.map((n) => `- [${n}](${n})`), '');
    else if (imgs.length) out.push('## 그림', '', ...imgs.flatMap((n) => [`![${n}](${n})`, '']));
    if (links.length) out.push('## 다른 파일', '', ...links.map((n) => `- [${n}](${n})`), '');
    return out.join('\n');
  }

  function parseIndex(text) {
    const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
    const fm = {};
    const body = m ? m[2] : text;
    if (m) {
      for (const line of m[1].split('\n')) {
        const k = line.match(/^([A-Za-z_]+):\s*(.*)$/);
        if (!k) continue;
        let v = k[2];
        try { v = JSON.parse(v); } catch (e) { v = v.replace(/^["']|["']$/g, ''); }
        fm[k[1]] = v;
      }
    }
    const top = [];
    for (const line of body.split('\n')) {
      if (/^## /.test(line) || line.startsWith('{{< include')) break;
      top.push(line);
    }
    const note = unesc(top.filter((l) => !l.includes('{.manage-link}')).join('\n'));
    return {
      desc: unesc(fm.description || ''),
      status: String(fm.status || ''),
      note: note === NOT_YET ? '' : note,
    };
  }

  // ---------- 보고서 안내와 글 ----------
  // 안내 파일(assets/templates/report-주.md)의 <!-- --> 안 '이름: 내용' 줄은 작성 화면에만 보이고,
  // 주석 밖의 글(예: 빈 표)은 글칸에 처음부터 들어간다.
  const trimBlock = (t) => String(t).replace(/\r\n?/g, '\n').replace(/^\n+|\s+$/g, '');
  const COMMENT = /<!--([\s\S]*?)-->/g;
  function readTemplate(text) {
    const t = String(text).replace(/\r\n?/g, '\n');
    return {
      guide: [...t.matchAll(COMMENT)].flatMap((m) => m[1].split('\n')).map((x) => x.trim()).filter(Boolean),
      start: trimBlock(t.replace(COMMENT, '')),
    };
  }

  // 비었거나 처음 값 그대로면 보고서가 없는 것으로 본다.
  function composeReport(text, start) {
    const body = trimBlock(text);
    return body && body !== start ? `${body}\n` : '';
  }

  const reportName = (files) => {
    const md = files.map((x) => x.name).filter((n) => ext(n) === 'md' && n !== 'index.md').sort();
    return md.includes('report.md') ? 'report.md' : md[0] || '';
  };

  // ---------- 화면 상태 ----------
  // 주차와 폴더는 들어온 주소(?week=02&folder=reference)로 정해지고 화면에서 바꾸지 않는다.
  const S = { login: '', admin: false, week: '', folder: '', files: [], indexText: '', info: { desc: '', status: STATUS[3], note: '' }, report: null, busy: false, view: 'weeks' };
  const dir = () => `submissions/${S.week}/${S.folder}`;
  const isRef = () => S.folder === 'reference';
  const week = () => WEEKS.find((x) => x.id === S.week);
  const weekName = () => { const w = week(); return w ? `${Number(w.id)}주차 ${w.name}` : S.week; };

  function say(text, tone) {
    const el = $('mgr-status');
    el.textContent = text || '';
    el.className = `mgr-status${tone ? ` mgr-${tone}` : ''}`;
  }

  function setBusy(b) {
    S.busy = b;
    for (const el of document.querySelectorAll('#mgr-app button, #mgr-app input, #mgr-app select, #mgr-app textarea')) {
      if (el.dataset.keep !== '1') el.disabled = b;
    }
  }

  async function guard(task, done) {
    if (S.busy) return;
    setBusy(true);
    try {
      await task();
      if (done) say(done, 'ok');
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(false);
    }
  }

  function handleError(e) {
    if (e.status === 401) {
      tokenStore.clear();
      token = '';
      showLogin(e.expired ? EXPIRED : '로그인이 끝났거나 토큰이 맞지 않습니다. 다시 로그인해 주세요.');
      return;
    }
    if (e.status === 403) return say('권한이 없습니다. 초대를 수락하셨는지, 토큰 권한에 public_repo가 있는지 확인해 주세요.', 'err');
    if (e.status === 409 || e.status === 422) {
      const t = '저장하지 못했습니다. 최신 상태를 다시 불러왔으니 한 번 더 저장해 주세요.';
      say(t, 'err');
      // 작성 화면에서는 쓰던 글을 건드리지 않는다.
      if (S.view === 'work') load().catch(() => {}).then(() => say(t, 'err'));
      return;
    }
    say(`문제가 생겼습니다: ${e.message || e}`, 'err');
  }

  // ---------- 로그인 ----------
  function showLogin(msg) {
    $('mgr-app').hidden = true;
    $('mgr-login').hidden = false;
    $('mgr-oauth').hidden = !C.authUrl;
    // 버튼 로그인을 설정했으면 토큰 칸은 보이지 않는다
    $('mgr-token-box').hidden = !!C.authUrl;
    $('mgr-token-box').open = !C.authUrl;
    $('mgr-login-msg').textContent = msg || '';
  }

  async function enter() {
    $('mgr-login').hidden = true;
    $('mgr-app').hidden = false;
    setBusy(true);
    say('로그인을 확인하고 있습니다.');
    try {
      const user = await api('GET', '/user');
      const repo = await api('GET', `/repos/${C.owner}/${C.repo}`);
      const perm = repo.permissions || {};
      S.login = user.login;
      S.author = { name: user.login, email: `${user.id ? `${user.id}+` : ''}${user.login}@users.noreply.github.com` };
      S.admin = !!perm.admin;
      $('mgr-who').textContent = S.login;
      if (!perm.push) {
        setBusy(false);
        say(`아직 협업자로 등록되지 않았습니다. 운영자에게 GitHub ID(${S.login})를 알려 주시고, 메일로 온 초대를 수락한 뒤 이 페이지를 새로고침해 주세요.`, 'err');
        return;
      }
      tokenStore.setUser({ login: S.login, admin: S.admin, id: user.id });
      const q = new URLSearchParams(location.search);
      const want = q.get('week');
      S.week = WEEKS.some((w) => w.id === want) ? want : '';
      S.folder = q.get('folder') === 'reference' && S.admin ? 'reference' : S.login;
      $('mgr-board-btn').hidden = !S.admin;
      setBusy(false);
      say('');
      if (q.get('view') === 'board' && S.admin) {
        showView('board');
        await guard(loadBoard);
      } else if (!S.week) {
        showView('weeks');
      } else {
        const report = q.get('view') === 'report' && !isRef();
        if (report) await openReport();
        else { showView('work'); await load(); }
      }
    } catch (e) {
      setBusy(false);
      if (e.status === 404) say(`저장소 ${C.owner}/${C.repo}를 찾지 못했습니다. assets/config.js의 owner와 repo를 확인해 주세요.`, 'err');
      else handleError(e);
    }
  }

  // ---------- 불러오기와 그리기 ----------
  function fillInfo() {
    $('mgr-status-sel').value = S.info.status;
    $('mgr-note').value = S.info.note;
  }

  async function readFolder() {
    S.files = await listDir(dir());
    const idx = S.files.find((x) => x.name === 'index.md');
    S.indexText = idx ? textFromB64((await readFile(idx.path)).content) : '';
    const f = S.indexText ? parseIndex(S.indexText) : { desc: '', status: '', note: '' };
    S.info = { desc: f.desc, status: STATUS.includes(f.status) ? f.status : STATUS[3], note: f.note };
    fillInfo();
    // 보고서와 거기에 넣은 그림은 '파일 올리기' 화면에서 다루지 않는다.
    const md = isRef() ? '' : reportName(S.files);
    const file = S.files.find((x) => x.name === md);
    const text = file ? textFromB64((await readFile(file.path)).content) : '';
    S.reportFiles = new Set(md ? [md, ...usedImages(text)] : []);
  }

  const usedImages = (text) => [...String(text).matchAll(/!\[[^\]]*\]\(\s*([^)\s]+)|<img[^>]+src=["']([^"']+)/g)]
    .map((m) => (m[1] || m[2]).replace(/^\.\//, ''))
    .filter((n) => IMG.has(ext(n)));
  const ownFiles = () => S.files.filter((x) => x.name !== 'index.md' && !S.reportFiles.has(x.name));

  function pageLinks(back, view) {
    $(back).href = `weeks/${week().slug}.html`;
    $(view).hidden = !S.files.some((x) => x.name === 'index.md');
    $(view).href = `${dir()}/index.html`;
  }

  async function load() {
    setBusy(true);
    say('불러오고 있습니다.');
    try {
      await readFolder();
      hideWarn();
      $('mgr-title').textContent = `${weekName()} · ${isRef() ? '참고 코드' : '파일 올리기'}`;
      pageLinks('mgr-back', 'mgr-view');
      $('mgr-ref-info').hidden = !isRef();
      $('mgr-report-note').hidden = !S.reportFiles.size;
      renderExpect();
      renderFiles();
      say('');
    } finally {
      setBusy(false);
    }
  }

  function renderFiles() {
    const tbody = $('mgr-files');
    tbody.textContent = '';
    const list = ownFiles();
    $('mgr-nofiles').hidden = list.length > 0 || isRef();
    $('mgr-ref-empty').hidden = !isRef() || list.length > 0;
    for (const file of list) {
      const tr = document.createElement('tr');
      const name = document.createElement('td');
      name.textContent = file.name;
      const size = document.createElement('td');
      size.textContent = file.size < 1024 ? `${file.size} B` : `${(file.size / 1024).toFixed(1)} KB`;
      size.className = 'mgr-dim';
      const act = document.createElement('td');
      act.className = 'mgr-act';
      act.append(twoStep('지우기', '정말 지울까요?', () => removeFile(file)));
      tr.append(name, size, act);
      tbody.append(tr);
    }
  }
  // 이번 주에 올릴 파일. 안내일 뿐이고 이름이 같은지는 따지지 않는다.
  function renderExpect() {
    const p = $('mgr-expect');
    const w = week();
    p.textContent = '';
    p.hidden = isRef() || !w || !Array.isArray(w.files);
    if (p.hidden) return;
    if (!w.files.length) { p.textContent = '이번 주는 올릴 코드가 없습니다. 보고서만 작성하시면 됩니다.'; return; }
    p.append('이번 주에 올릴 파일: ');
    w.files.forEach((n, i) => {
      const t = document.createElement('code');
      t.textContent = n;
      p.append(i ? ', ' : '', t);
    });
    p.append('. 파일 이름은 바꾸셔도 됩니다.');
  }

  function button(label, cls, fn) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `btn btn-sm ${cls}`;
    b.textContent = label;
    b.addEventListener('click', fn);
    return b;
  }

  // 두 번 눌러야 실행되는 버튼 (확인 창 대신)
  function twoStep(label, ask, fn) {
    const b = button(label, 'btn-outline-danger', () => {
      if (b.dataset.armed === '1') { b.dataset.armed = ''; b.textContent = label; fn(); return; }
      b.dataset.armed = '1';
      b.textContent = ask;
      setTimeout(() => { if (b.dataset.armed === '1') { b.dataset.armed = ''; b.textContent = label; } }, 4000);
    });
    return b;
  }

  // ---------- 쓰기 ----------
  const formFields = () => ({
    desc: S.info.desc,
    status: $('mgr-status-sel').value,
    note: $('mgr-note').value,
  });

  // 올리기 전 확인 상자
  function showWarn(items, onGo) {
    const ul = $('mgr-warn-list');
    ul.textContent = '';
    for (const t of items) { const li = document.createElement('li'); li.textContent = t; ul.append(li); }
    $('mgr-warn').hidden = false;
    $('mgr-warn-go').onclick = () => { hideWarn(); onGo(); };
    $('mgr-warn-cancel').onclick = () => { hideWarn(); say('올리지 않았습니다.'); };
    $('mgr-warn').scrollIntoView({ block: 'nearest' });
  }
  function hideWarn() { $('mgr-warn').hidden = true; }
  const msg = (what) => `${Number(S.week)}주차 ${isRef() ? '참고 코드' : S.login}: ${what}`;

  // 파일 이름 목록으로 index.md를 새로 만든다. 같은 커밋에 함께 넣는다.
  function indexChange(names, fields) {
    const list = [...new Set(names)].filter((n) => n !== 'index.md').map((name) => ({ name }));
    const text = buildIndex(fields || formFields(), list, S.week, S.folder, S.login);
    return { path: `${dir()}/index.md`, b64: b64FromText(text), text };
  }
  const names = (files) => files.map((x) => x.name);

  function saveRefInfo() {
    guard(async () => {
      const files = await listDir(dir());
      const idx = indexChange(names(files));
      if (files.some((x) => x.name === 'index.md') && idx.text === S.indexText) return load();
      await commit([idx], msg('설명 저장'));
      await load();
    }, '저장했습니다. 몇 분 뒤 그 주 페이지에서 보실 수 있습니다.');
  }

  function checkName(n) {
    if (ext(n) === 'ipynb') return '노트북 파일은 받지 않습니다. 코드는 .py로 내려받아 올리고(Colab은 File → Download), 결과 그림은 ‘보고서 작성’에 붙여 넣어 주세요.';
    if (JOB.has(ext(n))) return '실행 스크립트와 작업 설정(.sh .yaml .yml)은 연구실 안에서만 쓰고 여기에는 올리지 말아 주세요. 학습 설정은 .json으로 올리시면 됩니다.';
    if (!validName(n)) return '파일 이름에는 영문, 숫자, . _ -만 쓸 수 있고, 영문이나 숫자로 시작해야 합니다. index.md라는 이름은 쓸 수 없습니다.';
    if (!kind(n)) return `올릴 수 있는 파일은 ${TYPES}입니다.`;
    return '';
  }

  function uploadFiles(fileList, force) {
    const files = [...fileList];
    if (!files.length) return;
    guard(async () => {
      const ready = [];
      const skipped = [];
      const findings = [];
      const notes = [];
      for (const f of files) {
        const problem = (ext(f.name) === 'md' && !isRef() ? '보고서는 주차 페이지의 ‘보고서 작성’에서 써 주세요.' : '')
          || checkName(f.name) || (f.size > MAX ? '1MB가 넘습니다' : '');
        if (problem) { skipped.push(`${f.name}: ${problem}`); continue; }
        let bytes = new Uint8Array(await f.arrayBuffer());
        if (kind(f.name) === 'code' || kind(f.name) === 'report') {
          const c = checkText(f.name, new TextDecoder().decode(bytes));
          if (c.problem) { skipped.push(`${f.name}: ${c.problem}`); continue; }
          if (c.notes.length) { bytes = new TextEncoder().encode(c.text); notes.push(...c.notes); }
          findings.push(...c.findings);
        }
        ready.push({ name: f.name, b64: b64FromBytes(bytes) });
      }
      if (findings.length && !force) {
        if (skipped.length) say(`올리지 못한 파일: ${skipped.join(' / ')}`, 'err');
        showWarn(findings, () => uploadFiles(files, true));
        return;
      }
      if (ready.length) {
        say(`올리고 있습니다: ${ready.map((r) => r.name).join(', ')}`);
        const have = names(await listDir(dir()));
        const changes = ready.map((r) => ({ path: `${dir()}/${r.name}`, b64: r.b64 }));
        changes.push(indexChange([...have, ...ready.map((r) => r.name)]));
        await commit(changes, msg(ready.length === 1 ? `${ready[0].name} 올림` : `파일 ${ready.length}개 올림`));
      }
      await load();
      if (skipped.length) throw new Error(`올리지 못한 파일: ${skipped.join(' / ')}`);
      if (ready.length) say(['올렸습니다. 몇 분 뒤 그 주 페이지에서 보실 수 있습니다.', ...notes].join(' '), 'ok');
    }, '');
  }

  function removeFile(file) {
    guard(async () => {
      const files = await listDir(dir());
      const rest = files.filter((x) => x.name !== file.name);
      const target = files.find((x) => x.name === file.name);
      if (!target) return load();
      // 파일과 목록을 한 커밋에서 같이 바꾸니 사이트 빌드가 깨지는 중간 상태가 없다.
      const changes = [{ path: target.path, del: true }];
      if (rest.some((x) => x.name === 'index.md')) changes.push(indexChange(names(rest)));
      await commit(changes, msg(`${file.name} 지움`));
      await load();
    }, `${file.name}을 지웠습니다.`);
  }

  function removeAll() {
    guard(async () => {
      await readFolder();
      const idx = S.files.find((x) => x.name === 'index.md');
      const changes = ownFiles().map((f) => ({ path: f.path, del: true }));
      // 주 페이지의 '참고 코드 보기'가 참고 코드의 index.md를 가리키니, 지우지 않고 처음 상태로 돌린다.
      if (isRef()) changes.push({ path: `${dir()}/index.md`, b64: b64FromText(buildIndex({}, [], S.week, S.folder, S.login)) });
      else if (S.reportFiles.size) changes.push(indexChange([...S.reportFiles].filter((n) => S.files.some((x) => x.name === n))));
      else if (idx) changes.push({ path: idx.path, del: true });
      await commit(changes, msg('파일 모두 지움'));
      await load();
    }, '올린 파일을 모두 지웠습니다.');
  }

  // ---------- 보고서 작성 ----------
  // 쓰는 글은 이 브라우저에 임시 저장한다. 로그인이 끝나거나 창을 닫아도 남는다.
  const draftKey = () => `llm-study-draft:${S.week}:${S.login}`;
  const readDraft = () => {
    try {
      const d = JSON.parse(localStorage.getItem(draftKey()) || 'null');
      return d && typeof d.text === 'string' ? d : null;
    } catch (e) { return null; }
  };
  function dropDraft() { try { localStorage.removeItem(draftKey()); } catch (e) { /* 무시 */ } }

  const area = () => $('mgr-report-text');

  function keepDraft() {
    if (S.view !== 'writer' || !S.report) return;
    const { sha, saved, start } = S.report;
    const text = area().value;
    const status = $('mgr-status-sel').value;
    if (composeReport(text, start) === composeReport(saved, start) && status === S.info.status) return dropDraft();
    try { localStorage.setItem(draftKey(), JSON.stringify({ base: sha, status, text })); } catch (e) { /* 무시 */ }
  }

  function setTab(preview) {
    area().hidden = preview;
    $('mgr-preview').hidden = !preview;
    for (const [id, on] of [['mgr-tab-write', !preview], ['mgr-tab-preview', preview]]) {
      $(id).classList.toggle('active', on);
      $(id).setAttribute('aria-pressed', String(on));
    }
  }

  function fillBox(text) {
    area().value = text;
    setTab(false);
  }

  function renderGuide(lines) {
    const list = $('mgr-guide-list');
    list.textContent = '';
    for (const line of lines) {
      const li = document.createElement('li');
      const m = line.match(/^([^:]{1,10}):\s*(.+)$/);
      if (m) {
        const b = document.createElement('b');
        b.textContent = m[1];
        li.append(b, ` ${m[2]}`);
      } else li.textContent = line;
      list.append(li);
    }
    $('mgr-guide').hidden = !lines.length;
  }

  async function loadTemplate() {
    try {
      const r = await fetch(`assets/templates/report-${S.week}.md`, { cache: 'no-store' });
      if (r.ok) return readTemplate(await r.text());
    } catch (e) { /* 안내 없이 쓴다 */ }
    return { guide: [], start: '' };
  }

  // 미리보기. 같은 폴더의 그림은 저장소에서 읽어 와 보여 준다.
  const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };
  function openPreview() {
    guard(async () => {
      say('미리보기를 만들고 있습니다.');
      const text = area().value;
      const files = await listDir(dir());
      const urls = new Map();
      for (const n of new Set(usedImages(text))) {
        const f = files.find((x) => x.name === n);
        if (f) urls.set(n, `data:${MIME[ext(n)]};base64,${(await readFile(f.path)).content.replace(/\s/g, '')}`);
      }
      const view = $('mgr-preview');
      view.textContent = '';
      view.append(window.renderMarkdown(text, {
        image: (src) => (/^https?:\/\//i.test(src) ? src : urls.get(src.replace(/^\.\//, '')) || ''),
        link: (href) => (/^([a-z][a-z0-9+.-]*:|#|\/)/i.test(href) ? href : `${dir()}/${href}`),
      }));
      if (!view.textContent.trim() && !view.querySelector('img')) view.textContent = '아직 쓴 글이 없습니다.';
      setTab(true);
      say('');
    });
  }

  function openReport() {
    return guard(async () => {
      say('불러오고 있습니다.');
      await readFolder();
      const name = reportName(S.files);
      const file = S.files.find((x) => x.name === name);
      const tpl = await loadTemplate();
      const saved = file ? trimBlock(textFromB64((await readFile(file.path)).content)) : tpl.start;
      S.report = { name: name || 'report.md', sha: file ? file.sha : '', saved, start: tpl.start };
      const draft = readDraft();
      renderGuide(tpl.guide);
      fillBox(draft ? draft.text : saved);
      if (draft) {
        if (STATUS.includes(draft.status)) $('mgr-status-sel').value = draft.status;
        $('mgr-draft-text').textContent = draft.base === S.report.sha
          ? '저장하지 않고 남아 있던 글을 불러왔습니다.'
          : '저장하지 않고 남아 있던 글을 불러왔습니다. 그 사이 저장된 보고서가 바뀌었으니 확인해 주세요.';
      }
      $('mgr-draft').hidden = !draft;
      $('mgr-writer-title').textContent = `${weekName()} · 보고서 작성`;
      renderReportLinks();
      hideWarn();
      showView('writer');
      say('');
    });
  }

  function renderReportLinks() {
    pageLinks('mgr-writer-back', 'mgr-writer-view');
    $('mgr-report-danger').hidden = !S.report.sha;
  }

  // 보고서 글과 작성 화면에서 넣은 그림(fig1.png …)을 지운다. 다른 파일은 그대로 둔다.
  function removeReport() {
    guard(async () => {
      await readFolder();
      const { name } = S.report;
      const gone = S.files.filter((x) => x.name === name || (S.reportFiles.has(x.name) && /^fig\d+\./.test(x.name)));
      if (!gone.length) return;
      const rest = S.files.filter((x) => x.name !== 'index.md' && !gone.includes(x));
      const idx = S.files.find((x) => x.name === 'index.md');
      const changes = gone.map((f) => ({ path: f.path, del: true }));
      if (rest.length) changes.push(indexChange(names(rest), S.info));
      else if (idx) changes.push({ path: idx.path, del: true });
      await commit(changes, msg('보고서 지움'));
      dropDraft();
      $('mgr-draft').hidden = true;
      await readFolder();
      const tpl = await loadTemplate();
      S.report = { name: 'report.md', sha: '', saved: tpl.start, start: tpl.start };
      fillBox(tpl.start);
      renderReportLinks();
    }, '보고서를 지웠습니다.');
  }

  function discardDraft() {
    dropDraft();
    $('mgr-draft').hidden = true;
    fillBox(S.report.saved);
    fillInfo();
    say('저장된 내용으로 되돌렸습니다.');
  }

  function saveReport(force) {
    if (S.busy) return;
    const text = area().value;
    const { name, start } = S.report;
    const c = checkText(name, composeReport(text, start));
    if (c.problem) return say(c.problem, 'err');
    if (new TextEncoder().encode(c.text).length > MAX_REPORT) return say('보고서가 300KB를 넘습니다. 긴 출력은 파일로 올려 주세요.', 'err');
    if (c.findings.length && force !== true) return showWarn(c.findings, () => saveReport(true));
    guard(async () => {
      say('저장하고 있습니다.');
      const files = await listDir(dir());
      const cur = files.find((x) => x.name === name);
      if (!c.text && cur) throw new Error('보고서가 비어 있습니다. 보고서를 지우려면 아래 ‘보고서 지우기’를 눌러 주세요.');
      const changes = c.text ? [{ path: `${dir()}/${name}`, b64: b64FromText(c.text) }] : [];
      changes.push(indexChange(c.text ? [...names(files), name] : names(files)));
      await commit(changes, msg(c.text ? '보고서 저장' : '정보 저장'));
      dropDraft();
      $('mgr-draft').hidden = true;
      await readFolder();
      S.report.saved = text;
      S.report.sha = (S.files.find((x) => x.name === name) || {}).sha || '';
      renderReportLinks();
    }, ['저장했습니다. 몇 분 뒤 그 주 페이지에서 보실 수 있습니다.', ...c.notes].join(' '));
  }

  // 그림은 바로 올리고, 커서 자리에 ![](이름)을 넣는다.
  const IMG_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg' };
  function addImages(fileList) {
    const files = [...fileList].filter((f) => f.type in IMG_TYPES);
    if (!files.length) return say('보고서에는 그림 파일(.png .jpg .gif .svg .webp)만 넣을 수 있습니다.', 'err');
    if (files.some((f) => f.size > MAX)) return say('그림이 1MB를 넘습니다. 크기를 줄여서 다시 넣어 주세요.', 'err');
    const target = area();
    const at = target.selectionStart;
    guard(async () => {
      say('그림을 올리고 있습니다.');
      const have = names(await listDir(dir()));
      const changes = [];
      const added = [];
      let n = 1;
      for (const f of files) {
        while (have.some((x) => x.toLowerCase().startsWith(`fig${n}.`))) n += 1;
        const name = `fig${n}.${IMG_TYPES[f.type]}`;
        n += 1;
        changes.push({ path: `${dir()}/${name}`, b64: b64FromBytes(new Uint8Array(await f.arrayBuffer())) });
        added.push(name);
      }
      // 아직 저장하지 않은 '확인 시험' 값은 올리지 않는다.
      changes.push(indexChange([...have, ...added], S.info));
      await commit(changes, msg(`그림 ${added.length}개 올림`));
      const before = target.value.slice(0, at);
      const after = target.value.slice(at);
      const head = `${before}${before && !before.endsWith('\n') ? '\n\n' : ''}${added.map((x) => `![](${x})`).join('\n\n')}`;
      target.value = `${head}${after && !after.startsWith('\n') ? '\n\n' : ''}${after}`;
      setTab(false);
      target.selectionStart = target.selectionEnd = head.length;
      keepDraft();
    }, '그림을 넣었습니다. 글도 저장해 주세요.');
  }

  // ---------- 제출 현황 (운영자만) ----------
  // 줄은 저장소 협업자와 과제 폴더가 있는 사람, 칸은 주차.
  // 그 주 폴더에 보고서(.md)가 있으면 '올림'. 파일 이름이나 내용은 보지 않는다.
  const readNames = () => { try { return JSON.parse(localStorage.getItem(NK) || '{}') || {}; } catch (e) { return {}; } };
  const writeNames = (o) => { try { localStorage.setItem(NK, JSON.stringify(o)); } catch (e) { /* 무시 */ } };
  const NOT_PEOPLE = new Set(['reference', '_template']);

  async function loadBoard() {
    say('제출 현황을 불러오고 있습니다.');
    const R = `/repos/${C.owner}/${C.repo}`;
    const [people, tree] = await Promise.all([
      api('GET', `${R}/collaborators?per_page=100`),
      api('GET', `${R}/git/trees/${encodeURIComponent(C.branch)}?recursive=1`),
    ]);
    const done = new Map(); // ID(소문자) -> 보고서가 있는 주차
    const folders = new Map(); // ID(소문자) -> 폴더 이름 그대로
    for (const e of (tree && tree.tree) || []) {
      const m = e.type === 'blob' && e.path.match(/^submissions\/(\d\d)\/([^/]+)\/([^/]+)$/);
      if (!m || NOT_PEOPLE.has(m[2])) continue;
      const key = m[2].toLowerCase();
      if (!folders.has(key)) folders.set(key, m[2]);
      if (!done.has(key)) done.set(key, new Set());
      if (ext(m[3]) === 'md' && m[3] !== 'index.md') done.get(key).add(m[1]);
    }
    const rows = new Map();
    const owner = C.owner.toLowerCase();
    for (const p of people || []) {
      const key = String(p.login).toLowerCase();
      if (key === owner && !folders.has(key)) continue; // 저장소 주인은 과제를 냈을 때만 줄이 생긴다
      rows.set(key, p.login);
    }
    for (const [key, login] of folders) if (!rows.has(key)) rows.set(key, login);
    const list = [...rows.values()].sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : 1));
    const profile = {};
    await Promise.all(list.map(async (login) => {
      try { profile[login] = ((await api('GET', `/users/${encodeURIComponent(login)}`)) || {}).name || ''; } catch (e) { profile[login] = ''; }
    }));
    let current = '';
    try {
      const r = await fetch(`assets/status.json?t=${Date.now()}`, { cache: 'no-store' });
      if (r.ok) current = String(((await r.json()) || {}).current || '');
    } catch (e) { current = ''; }
    renderBoard(list, done, folders, profile, current);
    say(tree && tree.truncated ? '저장소에 파일이 너무 많아 일부만 세었습니다.' : '');
  }

  function renderBoard(list, done, folders, profile, current) {
    const saved = readNames();
    const table = $('mgr-board-table');
    table.textContent = '';
    const cell = (tag, text, cls) => {
      const e = document.createElement(tag);
      if (text != null) e.textContent = text;
      if (cls) e.className = cls;
      return e;
    };
    const has = (login, id) => (done.get(login.toLowerCase()) || new Set()).has(id);
    const head = document.createElement('thead');
    const hr = document.createElement('tr');
    hr.append(cell('th', '이름'), cell('th', 'ID'));
    for (const w of WEEKS) {
      const th = cell('th', String(Number(w.id)), w.id === current ? 'now' : '');
      th.title = `${Number(w.id)}주차 ${w.name}${w.id === current ? ' (이번 주)' : ''}`;
      hr.append(th);
    }
    for (const th of hr.children) th.scope = 'col';
    head.append(hr);
    const body = document.createElement('tbody');
    for (const login of list) {
      const key = login.toLowerCase();
      const tr = document.createElement('tr');
      const nameTd = cell('td', null, 'mgr-board-name');
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.className = 'form-control form-control-sm';
      inp.value = saved[key] || profile[login] || '';
      inp.placeholder = '이름';
      inp.setAttribute('aria-label', `${login}의 이름`);
      inp.addEventListener('change', () => {
        const o = readNames();
        const v = inp.value.trim();
        if (!v || v === profile[login]) delete o[key]; else o[key] = v;
        writeNames(o);
        if (!v) inp.value = profile[login] || '';
        say('이름을 이 브라우저에 저장했습니다.', 'ok');
      });
      nameTd.append(inp);
      tr.append(nameTd, cell('td', login, 'mgr-board-id'));
      for (const w of WEEKS) {
        const td = cell('td', null, w.id === current ? 'now' : '');
        if (has(login, w.id)) {
          const a = cell('a', '올림');
          a.href = `submissions/${w.id}/${folders.get(key) || login}/index.html`;
          td.classList.add('yes');
          td.append(a);
        } else {
          td.append(cell('span', '–'), cell('span', '안 올림', 'visually-hidden'));
          td.firstChild.setAttribute('aria-hidden', 'true');
        }
        tr.append(td);
      }
      body.append(tr);
    }
    const foot = document.createElement('tfoot');
    const fr = document.createElement('tr');
    const ft = cell('th', '올린 사람');
    ft.scope = 'row';
    ft.colSpan = 2;
    fr.append(ft);
    for (const w of WEEKS) fr.append(cell('td', `${list.filter((l) => has(l, w.id)).length}/${list.length}`, w.id === current ? 'now' : ''));
    foot.append(fr);
    table.append(head, body, foot);
    $('mgr-board-empty').hidden = list.length > 0;
    table.hidden = !list.length;
  }

  // ---------- 화면 바꾸기 ----------
  // weeks: 주차를 정하지 않고 들어온 화면, work: 파일, writer: 보고서, board: 제출 현황(운영자)
  function showView(view) {
    S.view = view;
    for (const v of ['weeks', 'work', 'writer', 'board']) $(`mgr-${v}`).hidden = v !== view;
    $('mgr-board-btn').textContent = view === 'board' ? '내 과제로' : '제출 현황';
    remember();
  }

  function toggleBoard() {
    if (S.busy) return;
    hideWarn();
    say('');
    if (S.view !== 'board') { S.from = S.view; showView('board'); guard(loadBoard); return; }
    const back = S.from || (S.week ? 'work' : 'weeks');
    showView(back);
    if (back === 'work') guard(load);
  }

  // 새로고침하거나 다시 로그인해도 같은 화면으로 돌아오게 주소에 적어 둔다.
  function remember() {
    try {
      const u = new URL(location.href);
      const set = (k, v) => (v ? u.searchParams.set(k, v) : u.searchParams.delete(k));
      set('week', S.week);
      set('folder', S.week && isRef() ? 'reference' : '');
      set('view', { writer: 'report', board: 'board' }[S.view] || '');
      history.replaceState(null, '', u);
    } catch (e) { /* 주소를 못 바꾸는 환경 */ }
  }

  // ---------- 시작 ----------
  function init() {
    for (const w of WEEKS) {
      const li = document.createElement('li');
      const name = document.createElement('span');
      name.textContent = `${Number(w.id)}주차 ${w.name}`;
      li.append(name);
      for (const [label, q] of [['파일 올리기', ''], ['보고서 작성', '&view=report']]) {
        const a = document.createElement('a');
        a.href = `manage.html?week=${w.id}${q}`;
        a.textContent = label;
        li.append(a);
      }
      $('mgr-week-list').append(li);
    }
    $('mgr-save').addEventListener('click', saveRefInfo);
    $('mgr-pick').addEventListener('change', (e) => { uploadFiles(e.target.files); e.target.value = ''; });
    $('mgr-delete-all').replaceWith(Object.assign(twoStep('올린 파일 전부 지우기', '정말 전부 지울까요?', removeAll), { id: 'mgr-delete-all' }));
    const drop = $('mgr-drop');
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('mgr-over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('mgr-over'));
    drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('mgr-over'); uploadFiles(e.dataTransfer.files); });
    for (const s of STATUS) $('mgr-status-sel').append(new Option(s, s));

    $('mgr-report-delete').replaceWith(Object.assign(twoStep('보고서 지우기', '정말 지울까요?', removeReport), { id: 'mgr-report-delete' }));
    $('mgr-report-save').addEventListener('click', () => saveReport(false));
    $('mgr-draft-drop').addEventListener('click', discardDraft);
    $('mgr-status-sel').addEventListener('change', keepDraft);
    $('mgr-img').addEventListener('change', (e) => {
      const files = [...e.target.files];
      e.target.value = '';
      if (S.report && files.length) addImages(files);
    });
    $('mgr-tab-write').addEventListener('click', () => setTab(false));
    $('mgr-tab-preview').addEventListener('click', openPreview);
    const text = $('mgr-report-text');
    text.addEventListener('input', keepDraft);
    text.addEventListener('paste', (e) => {
      const data = e.clipboardData;
      const files = [...((data && data.files) || [])].filter((f) => f.type.startsWith('image/'));
      // 표 계산 프로그램처럼 글과 그림이 함께 오면 글을 붙인다.
      if (!files.length || data.getData('text/plain')) return;
      e.preventDefault();
      addImages(files);
    });
    text.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
    text.addEventListener('drop', (e) => {
      if (!e.dataTransfer.files.length) return;
      e.preventDefault();
      addImages(e.dataTransfer.files);
    });

    $('mgr-board-btn').addEventListener('click', toggleBoard);
    $('mgr-board-reload').addEventListener('click', () => guard(loadBoard));
    $('mgr-logout').addEventListener('click', () => { tokenStore.clear(); token = ''; showLogin('로그아웃했습니다.'); });
    $('mgr-oauth').addEventListener('click', () => {
      const back = location.href.split('#')[0];
      try { safe('sessionStorage').setItem(LK, '1'); } catch (e) { /* 무시 */ }
      location.href = `${C.authUrl.replace(/\/$/, '')}/login?return=${encodeURIComponent(back)}`;
    });
    $('mgr-token-link').href = 'https://github.com/settings/tokens/new?description=LLM%20%EC%8A%A4%ED%84%B0%EB%94%94%20%EC%82%AC%EC%9D%B4%ED%8A%B8&scopes=public_repo';
    $('mgr-token-go').addEventListener('click', () => {
      const v = $('mgr-token').value.trim();
      if (!v) return;
      token = v;
      tokenStore.set(v);
      $('mgr-token').value = '';
      enter();
    });

    // 로그인 중계에서 돌아왔을 때: 주소의 #gh_token=을 읽고 바로 지운다.
    const h = location.hash.match(/gh_token=([^&]+)/);
    const herr = location.hash.match(/gh_error=([^&]+)/);
    // 이 탭에서 로그인 버튼을 누르지 않았다면 받지 않는다. 남이 만든 링크로 그 사람이 되는 것을 막는다.
    let stray = false;
    if (h || herr) {
      try { history.replaceState(null, '', location.href.split('#')[0]); } catch (e) { /* 무시 */ }
      let asked = false;
      try { asked = safe('sessionStorage').getItem(LK) === '1'; safe('sessionStorage').removeItem(LK); } catch (e) { /* 무시 */ }
      if (h && asked) tokenStore.set(decodeURIComponent(h[1]));
      stray = !!h && !asked;
    }

    if (C.demo) {
      $('mgr-demo').hidden = false;
      token = 'demo';
      tokenStore.set(token); // 다른 페이지의 고치기 링크가 미리보기에서도 보이게
      return enter();
    }
    if (!C.owner || !C.repo) {
      $('mgr-login').hidden = false;
      $('mgr-login-msg').textContent = '저장소 위치를 알 수 없습니다. assets/config.js에 owner와 repo를 적어 주세요.';
      $('mgr-token-box').hidden = true;
      $('mgr-oauth').hidden = true;
      return;
    }
    token = tokenStore.get();
    if (token) enter();
    else if (stray) showLogin('이 탭에서 시작한 로그인이 아닙니다. 로그인 버튼을 눌러 다시 로그인해 주세요.');
    else showLogin(herr ? `로그인하지 못했습니다: ${decodeURIComponent(herr[1])}` : tokenStore.expired ? EXPIRED : '');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  // 시험용으로 밖에서 쓸 수 있게 둔다.
  window.__studyManage = { buildIndex, parseIndex, readTemplate, composeReport };
})();
