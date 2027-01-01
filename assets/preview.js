/* 보고서 '미리보기': Markdown 글을 화면 요소로 바꾼다.
 * innerHTML을 쓰지 않고 요소를 하나씩 만들어서, 글에 HTML이나 스크립트가 있어도 글자로만 보인다.
 * 사이트는 Quarto가 만들기 때문에 수식처럼 여기와 다르게 보이는 것이 있다.
 * Quarto처럼 문단 바로 아랫줄의 목록·제목·표는 따로 나누지 않는다. 빈 줄이 있어야 나뉜다. */
(() => {
  'use strict';

  const FENCE = /^\s*(`{3,}(?=[^`]*$)|~{3,})/;
  const HEAD = /^(#{1,6})\s+(.*?)(?:\s+#+)?\s*(?:\{[^}]*\})?\s*$/;
  const HR = /^\s*([-*_])(?:\s*\1){2,}\s*$/;
  const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
  const QUOTE = /^\s*>/;
  const RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

  const el = (tag, ...kids) => { const e = document.createElement(tag); e.append(...kids); return e; };
  // javascript: 같은 주소는 링크로 만들지 않는다.
  const safeUrl = (u) => {
    const v = String(u).replace(/[\u0000-\u0020]/g, '');
    return /^(https?:|mailto:)/i.test(v) || !/^[a-z][a-z0-9+.-]*:/i.test(v);
  };

  function image(alt, src, o) {
    const url = o.image(src);
    if (!url) { const s = el('span', `[그림을 찾지 못했습니다: ${src}]`); s.className = 'mgr-missing'; return s; }
    const img = el('img');
    img.src = url;
    img.alt = alt;
    return img;
  }

  function link(label, href, o) {
    if (!safeUrl(href)) return inline(el('span'), label, o);
    const a = inline(el('a'), label, o);
    a.href = o.link(href);
    a.target = '_blank';
    a.rel = 'noopener';
    return a;
  }

  // 한 줄 안의 모양. 가장 앞에서 걸리는 것부터 처리한다.
  const RULES = [
    [/(`+)([\s\S]*?[^`])\1(?!`)/, (m) => el('code', m[2].replace(/^ ([\s\S]*) $/, '$1'))],
    [/\\([\\`*_{}[\]()#+\-.!|$~<>])/, (m) => m[1]],
    [/\$\$?[^$]+\$\$?/, (m) => m[0]], // 수식은 적은 그대로 둔다
    [/!\[([^\]]*)\]\(\s*([^)\s]+)[^)]*\)(?:\{[^}]*\})?/, (m, o) => image(m[1], m[2], o)],
    [/\[((?:[^[\]]|\[[^\]]*\])+)\]\(\s*([^)\s]+)[^)]*\)(?:\{[^}]*\})?/, (m, o) => link(m[1], m[2], o)],
    [/<((?:https?:\/\/|mailto:)[^>\s]+)>/, (m, o) => link(m[1], m[1], o)],
    [/\*\*(?=\S)([\s\S]*?\S)\*\*/, (m, o) => inline(el('strong'), m[1], o)],
    [/~~(?=\S)([\s\S]*?\S)~~/, (m, o) => inline(el('del'), m[1], o)],
    [/\*(?=[^\s*])([^*]*?[^\s*])\*/, (m, o) => inline(el('em'), m[1], o)],
    [/(?<![\p{L}\p{N}_])_(?=[^\s_])([^_]*?[^\s_])_(?![\p{L}\p{N}_])/u, (m, o) => inline(el('em'), m[1], o)],
  ];

  function inline(parent, text, o) {
    let rest = text;
    while (rest) {
      let best = null;
      for (const [re, make] of RULES) {
        const m = re.exec(rest);
        if (m && (!best || m.index < best.m.index)) best = { m, make };
      }
      if (!best) break;
      parent.append(rest.slice(0, best.m.index), best.make(best.m, o));
      rest = rest.slice(best.m.index + best.m[0].length);
    }
    parent.append(rest);
    return parent;
  }

  const isTable = (lines, i) => lines[i].includes('|') && i + 1 < lines.length && lines[i + 1].includes('|') && RULE.test(lines[i + 1]);
  const cells = (line) => line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim());

  function table(parent, lines, i, o) {
    const align = cells(lines[i + 1]).map((c) => (/^:-+:$/.test(c) ? 'center' : /-:$/.test(c) ? 'right' : ''));
    const row = (tag, line) => {
      const tr = el('tr');
      cells(line).forEach((c, k) => {
        const cell = inline(el(tag), c, o);
        if (align[k]) cell.style.textAlign = align[k];
        tr.append(cell);
      });
      return tr;
    };
    const body = el('tbody');
    let j = i + 2;
    while (j < lines.length && lines[j].includes('|') && lines[j].trim()) { body.append(row('td', lines[j])); j += 1; }
    const t = el('table', el('thead', row('th', lines[i])), body);
    t.className = 'table';
    parent.append(t);
    return j;
  }

  function list(parent, lines, i, o) {
    const first = lines[i].match(ITEM);
    const indent = first[1].length;
    const ordered = /\d/.test(first[2]);
    const sibling = (line) => {
      const m = line !== undefined && line.match(ITEM);
      return m && m[1].length === indent && /\d/.test(m[2]) === ordered ? m : null;
    };
    const next = (j) => { while (j < lines.length && !lines[j].trim()) j += 1; return j; };
    const lead = (line) => line.match(/^\s*/)[0].length;
    const box = el(ordered ? 'ol' : 'ul');
    if (ordered) box.start = parseInt(first[2], 10);
    let j = i;
    let m = sibling(lines[j]);
    while (m) {
      const width = lines[j].length - m[3].length; // 항목 글이 시작하는 칸
      const body = [m[3]];
      j += 1;
      while (j < lines.length) {
        const line = lines[j];
        if (!line.trim()) {
          const k = next(j);
          if (k >= lines.length || lead(lines[k]) <= indent) break;
          body.push('');
        } else if (lead(line) > indent) {
          body.push(line.slice(Math.min(lead(line), width)));
        } else if (ITEM.test(line)) {
          break;
        } else {
          body.push(line.trim()); // 들여 쓰지 않고 이어 쓴 줄
        }
        j += 1;
      }
      const li = el('li');
      blocks(li, body, o, true);
      if (!body.includes('') && li.firstElementChild && li.firstElementChild.tagName === 'P') li.firstElementChild.replaceWith(...li.firstElementChild.childNodes);
      box.append(li);
      const k = next(j);
      m = sibling(lines[k]);
      if (m) j = k;
    }
    parent.append(box);
    return j;
  }

  // 글 덩어리를 차례로 만든다. inItem이면 항목 안이라서, 아랫줄의 하위 목록을 빈 줄 없이 나눈다.
  function blocks(parent, lines, o, inItem) {
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      const fence = line.match(FENCE);
      const head = line.match(HEAD);
      if (!line.trim()) {
        i += 1;
      } else if (fence) {
        const mark = fence[1];
        const indent = line.indexOf(mark);
        const code = [];
        i += 1;
        while (i < lines.length) {
          const end = lines[i].match(FENCE);
          if (end && end[1][0] === mark[0] && end[1].length >= mark.length && lines[i].trim() === end[1]) break;
          code.push(lines[i].replace(new RegExp(`^ {0,${indent}}`), ''));
          i += 1;
        }
        i += 1;
        parent.append(el('pre', el('code', code.join('\n'))));
      } else if (head) {
        parent.append(inline(el(`h${head[1].length}`), head[2], o));
        i += 1;
      } else if (HR.test(line)) {
        parent.append(el('hr'));
        i += 1;
      } else if (ITEM.test(line)) {
        i = list(parent, lines, i, o);
      } else if (QUOTE.test(line)) {
        const inner = [];
        while (i < lines.length && lines[i].trim()) { inner.push(lines[i].replace(/^\s*> ?/, '')); i += 1; }
        const quote = el('blockquote');
        quote.className = 'blockquote';
        blocks(quote, inner, o, false);
        parent.append(quote);
      } else if (isTable(lines, i)) {
        i = table(parent, lines, i, o);
      } else {
        const text = [];
        while (i < lines.length && lines[i].trim() && !FENCE.test(lines[i]) && !(inItem && ITEM.test(lines[i]))) { text.push(lines[i]); i += 1; }
        const p = el('p');
        // 줄 끝의 빈칸 두 개나 \ 는 줄 바꿈
        text.join('\n').split(/(?: {2,}|\\)\n/).forEach((part, k) => {
          if (k) p.append(el('br'));
          inline(p, part.trim(), o);
        });
        parent.append(p);
      }
    }
  }

  // 맨 위 머리말(---)은 올릴 때 빠지고, 코드 칸 밖의 <!-- --> 는 사이트에서도 보이지 않는다.
  function clean(text) {
    const source = String(text).replace(/\r\n?/g, '\n').replace(/^\uFEFF?---\n[\s\S]*?\n---[ \t]*(\n|$)/, '');
    const out = [];
    let fence = '';
    let hidden = false;
    for (const line of source.split('\n')) {
      const f = !hidden && line.match(FENCE);
      if (f) {
        if (!fence) fence = f[1];
        else if (f[1][0] === fence[0] && f[1].length >= fence.length) fence = '';
      }
      if (f || fence) { out.push(line); continue; }
      let kept = '';
      let rest = line;
      for (;;) {
        if (hidden) {
          const end = rest.indexOf('-->');
          if (end < 0) break;
          rest = rest.slice(end + 3);
          hidden = false;
        } else {
          const begin = rest.indexOf('<!--');
          if (begin < 0) { kept += rest; break; }
          kept += rest.slice(0, begin);
          rest = rest.slice(begin + 4);
          hidden = true;
        }
      }
      out.push(kept);
    }
    return out;
  }

  // o.image(src)는 보여 줄 그림 주소(없으면 ''), o.link(href)는 링크가 갈 주소를 돌려준다.
  window.renderMarkdown = (text, o) => {
    const root = document.createDocumentFragment();
    blocks(root, clean(text), o, false);
    return root;
  };
})();
