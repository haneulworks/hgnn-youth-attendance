#!/usr/bin/env node
/*
 * publish-kit 코드 검사 (피그마 없이 동작)
 *
 *   node .publish-kit/kit-scan.js lint [파일…]       금지 규칙 R1~R5 위반 목록
 *   node .publish-kit/kit-scan.js inventory          실제로 쓰인 색·글자·간격·반경·그림자·z-index·브레이크포인트 빈도
 *   node .publish-kit/kit-scan.js dupes              같은 선언 묶음이 여러 곳에 있는 곳 (공통 컴포넌트 후보)
 *
 * 옵션: --json (JSON으로 출력), --config <경로> (기본: 가장 가까운 .publish-kit/config.json)
 * 파일을 주지 않으면 프로젝트의 .css/.scss/.html 전체를 본다.
 * 줄 끝에 `kit-ignore` 주석이 있으면 그 줄은 검사하지 않는다.
 */
const fs = require('fs');
const path = require('path');

// ---------- 설정 ----------
const args = process.argv.slice(2);
const mode = args[0] && !args[0].startsWith('--') ? args.shift() : 'lint';
const asJson = args.includes('--json');
const cfgIdx = args.indexOf('--config');
const cfgArg = cfgIdx > -1 ? args[cfgIdx + 1] : null;
const fileArgs = args.filter((a, i) => !a.startsWith('--') && !(cfgIdx > -1 && i === cfgIdx + 1));

function findRoot(dir) {
  let d = dir;
  for (let i = 0; i < 40; i++) {
    if (fs.existsSync(path.join(d, '.publish-kit', 'config.json'))) return d;
    const p = path.dirname(d);
    if (p === d) break;
    d = p;
  }
  return null;
}

const cfgPath = cfgArg ? path.resolve(cfgArg) : (() => {
  const r = findRoot(process.cwd());
  return r ? path.join(r, '.publish-kit', 'config.json') : null;
})();
let cfg = {};
try { if (cfgPath) cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')); } catch (e) { cfg = {}; }
const ROOT = cfgPath ? path.dirname(path.dirname(cfgPath)) : process.cwd();

const clean = (list) => (list || []).filter((p) => typeof p === 'string' && p.trim() && !p.includes('['));
const PATHS_COMMON = clean(cfg.paths && cfg.paths.common);
const PATHS_PAGES = clean(cfg.paths && cfg.paths.pages);
const TOKEN_FILES = clean(cfg.tokenFiles);
const IGNORE = ['node_modules/', '.git/', '.publish-kit/', 'dist/', 'build/', 'vendor/', 'vendors/', 'lib/', '*.min.css'].concat(clean(cfg.ignore));
const REM = Number(cfg.remBase) || 16;
const BP_STARTS = (() => {
  const b = cfg.breakpoints || { 'bp-sm': [0, 767], 'bp-md': [768, 1023], 'bp-lg': [1024, 1439], 'bp-xl': [1440, null] };
  return Object.values(b).map((r) => r[0]).filter((n) => typeof n === 'number' && n > 0);
})();

// ---------- 경로 패턴 ----------
const toPosix = (p) => p.replace(/\\/g, '/');
function globToRegex(pattern) {
  let p = toPosix(pattern.trim()).replace(/^\.\//, '');
  if (p.endsWith('/')) p += '**';
  let re = '';
  for (let i = 0; i < p.length; i++) {
    const c = p[i];
    if (c === '*') {
      if (p[i + 1] === '*') { re += '.*'; i++; if (p[i + 1] === '/') i++; } else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  if (!p.includes('/')) return new RegExp('(^|/)' + re + '$');
  return new RegExp('(^|/)' + re + '$');
}
const matches = (rel, pats) => pats.some((pt) => { try { return globToRegex(pt).test(rel); } catch (e) { return false; } });
function kindOf(rel) {
  if (matches(rel, PATHS_COMMON)) return 'common';
  if (matches(rel, PATHS_PAGES)) return 'page';
  return 'other';
}
function isTokenFile(rel) {
  if (TOKEN_FILES.length) return matches(rel, TOKEN_FILES);
  return /(^|\/)_?(tokens?|variables?|vars|design-tokens|theme)\.(s?css)$/i.test(rel);
}

// ---------- 파일 모으기 ----------
function walk(dir, out) {
  let ents = [];
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return out; }
  for (const e of ents) {
    const abs = path.join(dir, e.name);
    const rel = toPosix(path.relative(ROOT, abs)) + (e.isDirectory() ? '/' : '');
    if (matches(rel, IGNORE) || IGNORE.some((ig) => ig.endsWith('/') && rel.startsWith(ig))) continue;
    if (e.isDirectory()) walk(abs, out);
    else if (/\.(s?css|html?)$/i.test(e.name)) out.push(abs);
  }
  return out;
}
const files = fileArgs.length
  ? fileArgs.map((f) => path.resolve(f)).filter((f) => fs.existsSync(f) && /\.(s?css|html?)$/i.test(f))
  : walk(ROOT, []);

// ---------- 파서 ----------
function stripComments(src) {
  let out = '';
  let i = 0, q = null, paren = 0;
  while (i < src.length) {
    const c = src[i], n = src[i + 1];
    if (q) { out += c; if (c === '\\') { out += n || ''; i += 2; continue; } if (c === q) q = null; i++; continue; }
    if (c === '"' || c === "'") { q = c; out += c; i++; continue; }
    if (c === '(') paren++;
    if (c === ')') paren = Math.max(0, paren - 1);
    if (c === '/' && n === '*') {
      const end = src.indexOf('*/', i + 2);
      const chunk = end === -1 ? src.slice(i) : src.slice(i, end + 2);
      const keep = /kit-ignore/.test(chunk) ? ' /*KITIGNORE*/' : '';
      out += keep + chunk.replace(/[^\n]/g, ' ').slice(keep.length);
      i = end === -1 ? src.length : end + 2;
      continue;
    }
    if (c === '/' && n === '/' && paren === 0 && src[i - 1] !== ':') {
      const end = src.indexOf('\n', i);
      const chunk = end === -1 ? src.slice(i) : src.slice(i, end);
      const keep = /kit-ignore/.test(chunk) ? ' /*KITIGNORE*/' : '';
      out += keep + ' '.repeat(Math.max(0, chunk.length - keep.length));
      i = end === -1 ? src.length : end;
      continue;
    }
    out += c; i++;
  }
  return out;
}

function joinSel(parent, child) {
  if (!parent || parent.startsWith('@')) return child;
  if (child.startsWith('@')) return parent;
  if (child.includes('&')) return child.replace(/&/g, parent);
  return parent + ' ' + child;
}

// 선언 목록: {prop, value, line, selector, media[], file}
function parseCss(src, file, lineOffset) {
  const text = stripComments(src);
  const decls = [];
  const stack = [];
  let buf = '', bufLine = 1, line = 1, paren = 0, q = null, interp = 0;
  const ignoredLines = new Set();
  text.split('\n').forEach((l, idx) => { if (l.includes('KITIGNORE')) ignoredLines.add(idx + 1); });
  const curSel = () => { for (let k = stack.length - 1; k >= 0; k--) if (!stack[k].at) return stack[k].sel; return ''; };
  const curMedia = () => stack.filter((s) => s.at && /^@media/i.test(s.raw)).map((s) => s.raw);
  const inMixin = () => stack.some((s) => s.at && /^@(mixin|function)/i.test(s.raw));
  const flushDecl = () => {
    const raw = buf.trim();
    if (raw) {
      const m = raw.match(/^([a-zA-Z-]+|\$[\w-]+|--[\w-]+)\s*:\s*([\s\S]+)$/);
      if (m && !raw.startsWith('@')) {
        const ln = bufLine + lineOffset;
        if (!ignoredLines.has(bufLine)) {
          decls.push({ prop: m[1].toLowerCase(), value: m[2].replace(/\s+/g, ' ').trim(), line: ln, selector: curSel(), media: curMedia(), file, inMixin: inMixin() });
        }
      }
    }
    buf = '';
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\n') line++;
    if (q) { buf += c; if (c === q && text[i - 1] !== '\\') q = null; continue; }
    if (c === '"' || c === "'") { q = c; buf += c; continue; }
    if (c === '(') paren++;
    if (c === ')') paren = Math.max(0, paren - 1);
    if (c === '{' && text[i - 1] === '#') { interp++; buf += c; continue; }
    if (c === '}' && interp > 0) { interp--; buf += c; continue; }
    if (paren > 0) { if (!buf.trim()) bufLine = line; buf += c; continue; }
    if (c === '{') {
      const raw = buf.trim().replace(/\s+/g, ' ');
      const at = raw.startsWith('@');
      stack.push({ raw, at, sel: at ? curSel() : joinSel(curSel(), raw), line: bufLine + lineOffset });
      buf = '';
      continue;
    }
    if (c === ';') { flushDecl(); continue; }
    if (c === '}') { flushDecl(); stack.pop(); continue; }
    if (!buf.trim() && /\S/.test(c)) bufLine = line;
    buf += c;
  }
  // @media 줄 정보
  const medias = [];
  const re = /@media[^{]*/g;
  let mm;
  while ((mm = re.exec(text))) {
    const ln = text.slice(0, mm.index).split('\n').length;
    if (!ignoredLines.has(ln)) medias.push({ raw: mm[0].trim(), line: ln + lineOffset, file });
  }
  // 규칙(선택자 블록)별 선언 묶음
  return { decls, medias };
}

function parseFile(abs) {
  const rel = toPosix(path.relative(ROOT, abs));
  const src = fs.readFileSync(abs, 'utf8');
  if (/\.html?$/i.test(abs)) {
    const decls = [], medias = [];
    // <style> 블록
    const styleRe = /<style[^>]*>([\s\S]*?)<\/style>/gi;
    let m;
    while ((m = styleRe.exec(src))) {
      const off = src.slice(0, m.index + m[0].indexOf('>') + 1).split('\n').length - 1;
      const r = parseCss(m[1], rel, off);
      decls.push(...r.decls); medias.push(...r.medias);
    }
    // style="" 속성
    const inlineRe = /<([a-zA-Z0-9-]+)([^>]*?)\sstyle\s*=\s*("([^"]*)"|'([^']*)')/g;
    while ((m = inlineRe.exec(src))) {
      const ln = src.slice(0, m.index).split('\n').length;
      const body = m[4] != null ? m[4] : m[5];
      const cls = (m[2].match(/class\s*=\s*["']([^"']+)["']/) || [])[1];
      const sel = `<${m[1]}${cls ? '.' + cls.trim().split(/\s+/).join('.') : ''} style>`;
      body.split(';').forEach((d) => {
        const mm = d.match(/^\s*([a-zA-Z-]+)\s*:\s*(.+?)\s*$/);
        if (mm) decls.push({ prop: mm[1].toLowerCase(), value: mm[2], line: ln, selector: sel, media: [], file: rel, inline: true });
      });
    }
    return { rel, decls, medias, html: true };
  }
  const r = parseCss(src, rel, 0);
  return { rel, decls: r.decls, medias: r.medias, html: false };
}

// ---------- 값 판별 ----------
const NAMED = ['black', 'white', 'red', 'blue', 'green', 'gray', 'grey', 'silver', 'yellow', 'orange', 'purple', 'pink', 'navy', 'teal', 'maroon', 'olive', 'lime', 'aqua', 'fuchsia', 'brown', 'beige', 'ivory', 'gold', 'skyblue', 'tomato', 'coral', 'crimson', 'darkgray', 'lightgray', 'whitesmoke'];
const stripTokens = (v) => v
  .replace(/var\((?:[^()]|\([^()]*\))*\)/g, 'TOKEN')
  .replace(/\$[\w-]+(\.[\w-]+)?/g, 'TOKEN')
  .replace(/map-get\([^)]*\)|theme\([^)]*\)|#\{[^}]*\}/g, 'TOKEN')
  .replace(/url\([^)]*\)/g, 'URL')
  .replace(/"[^"]*"|'[^']*'/g, 'STR');
const hasRawColor = (v) => {
  const s = stripTokens(v);
  if (/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/.test(s)) return true;
  return new RegExp('(^|[\\s,(])(' + NAMED.join('|') + ')($|[\\s,)])', 'i').test(s);
};
const lengths = (v) => {
  const s = stripTokens(v);
  const out = [];
  const re = /(-?\d*\.?\d+)(px|rem|em)\b/g;
  let m;
  while ((m = re.exec(s))) out.push({ n: parseFloat(m[1]), unit: m[2], px: m[2] === 'px' ? parseFloat(m[1]) : parseFloat(m[1]) * REM });
  return out;
};
const nonZero = (ls) => ls.filter((l) => l.n !== 0);

function hexOf(c) {
  c = c.trim();
  let m = c.match(/^#([0-9a-f]{3,8})$/i);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = h.split('').map((x) => x + x).join('');
    return '#' + h.toUpperCase();
  }
  m = c.match(/^rgba?\(([^)]+)\)$/i);
  if (m) {
    const p = m[1].split(/[\s,/]+/).filter(Boolean);
    const h = (n) => Math.max(0, Math.min(255, Math.round(Number(n)))).toString(16).padStart(2, '0');
    let hex = '#' + h(p[0]) + h(p[1]) + h(p[2]);
    if (p[3] != null) { const a = p[3].includes('%') ? parseFloat(p[3]) / 100 : parseFloat(p[3]); if (a < 1) hex += h(a * 255); }
    return hex.toUpperCase();
  }
  return c.toLowerCase();
}
const NAMED_RE = new RegExp('(?:^|[\\s,(])(' + NAMED.join('|') + ')(?=$|[\\s,)])', 'gi');
const colorsIn = (v) => {
  const s = stripTokens(v);
  const list = (s.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|hsla?\([^)]*\)/g) || []).map(hexOf);
  let m;
  NAMED_RE.lastIndex = 0;
  while ((m = NAMED_RE.exec(s))) list.push(m[1].toLowerCase());
  return list;
};

const SPACE = /^(margin|padding|gap|row-gap|column-gap|margin-(top|right|bottom|left|inline|block)(-start|-end)?|padding-(top|right|bottom|left|inline|block)(-start|-end)?)$/;
const COLOR = /^(color|background|background-color|border|border-(top|right|bottom|left)|border(-(top|right|bottom|left))?-color|outline|outline-color|fill|stroke|caret-color|text-decoration-color|column-rule|accent-color|text-shadow)$/;
const RADIUS = /^border(-(top|bottom)-(left|right))?-radius$|^border-(start|end)-(start|end)-radius$/;
const OFFSET = /^(top|right|bottom|left|inset|inset-(inline|block)(-start|-end)?)$/;
const SIZE = /^(width|height|min-width|min-height|max-width|max-height|inline-size|block-size|flex-basis)$/;

// ---------- lint ----------
function lint(parsed) {
  const out = [];
  const add = (rule, level, d, note) => out.push({ rule, level, file: d.file, line: d.line, selector: d.selector, code: `${d.prop}: ${d.value}`, note });
  for (const f of parsed) {
    const kind = kindOf(f.rel);
    const tokenFile = isTokenFile(f.rel);
    for (const d of f.decls) {
      if (d.prop.startsWith('$') || d.prop.startsWith('--')) {
        if (!tokenFile && !d.inMixin && (hasRawColor(d.value) || /\d(px|rem)/.test(d.value)) && kind === 'page') {
          add('R1', '확인', d, '토큰 파일 밖에서 새 토큰·변수를 정의함. 공통 토큰으로 옮길지 확인');
        }
        continue;
      }
      if (tokenFile || d.inMixin) continue;
      const v = d.value;
      const vl = v.toLowerCase();
      const ls = nonZero(lengths(v));
      let flagged = false;

      // R3: 2~4px 위치 보정
      if ((OFFSET.test(d.prop) || /^margin-(top|right|bottom|left)$/.test(d.prop)) && ls.length === 1 && ls[0].unit === 'px' && Math.abs(ls[0].n) <= 4) {
        add('R3', '중간', d, `${ls[0].n}px 위치 보정. 줄높이·정렬·박스 크기로 해결`); flagged = true;
      }
      if (d.prop === 'transform' || d.prop === 'translate') {
        const t = stripTokens(v).match(/translate[XY]?\(([^)]*)\)/i) || (d.prop === 'translate' ? [null, v] : null);
        if (t) {
          const tl = nonZero(lengths(t[1])).filter((l) => l.unit === 'px');
          if (tl.length && tl.every((l) => Math.abs(l.n) <= 4)) { add('R3', '중간', d, 'translate로 1~4px 위치 보정'); flagged = true; }
        }
      }
      if (flagged) continue;

      // R1: 토큰이 있어야 하는 값
      if (COLOR.test(d.prop) && hasRawColor(v)) { add('R1', '중간', d, '토큰 없는 색: ' + colorsIn(v).join(', ')); continue; }
      if (d.prop === 'box-shadow' && !/^(none|inherit|initial|unset|TOKEN)$/i.test(stripTokens(v).trim())) { add('R1', '중간', d, '그림자는 --shadow-* 토큰으로'); continue; }
      if (d.prop === 'z-index' && /^-?\d+$/.test(vl.trim()) && !['0', '-1', '1'].includes(vl.trim())) { add('R1', '중간', d, 'z-index는 --z-* 토큰으로'); continue; }
      if (d.prop === 'font-size' && ls.length) { add('R1', '중간', d, '글자 크기는 --font-size-* 토큰으로'); continue; }
      if (d.prop === 'font' && ls.length) { add('R1', '중간', d, 'font 단축 속성에 크기 직접 지정'); continue; }
      if (SPACE.test(d.prop) && ls.length) { add('R1', '중간', d, '간격은 --space-* 토큰으로'); continue; }
      if (RADIUS.test(d.prop) && ls.length && !ls.every((l) => l.px >= 999)) { add('R1', '중간', d, '반경은 --radius-* 토큰으로'); continue; }

      // R2: 정해진 단위 밖의 px
      if (d.prop === 'line-height' && ls.length) { add('R2', '중간', d, '줄높이는 단위 없는 배수로'); continue; }
      if (d.prop === 'letter-spacing' && ls.some((l) => l.unit === 'px')) { add('R2', '중간', d, '자간은 em으로'); continue; }
      if (OFFSET.test(d.prop) && ls.some((l) => l.unit === 'px')) { add('R2', '확인', d, '위치 px 고정. 의도한 고정값인지 확인'); continue; }
      if (SIZE.test(d.prop) && ls.some((l) => l.unit === 'px')) { add('R2', '확인', d, '크기 px 고정. 아이콘·썸네일이면 허용'); continue; }
      if (d.inline) { add('R4', '확인', d, '인라인 style. 클래스로 옮길지 확인'); continue; }
    }

    // R4: 페이지 파일에서 공통 클래스 덮어쓰기
    if (kind === 'page') {
      const seen = new Set();
      for (const d of f.decls) {
        if (d.inline || d.prop.startsWith('$') || d.prop.startsWith('--')) continue;
        const sel = d.selector || '';
        const hit = sel.match(/\.(l|c)-[A-Za-z0-9_-]+/);
        if (hit) {
          const key = sel + '|' + d.line;
          if (seen.has(key)) continue;
          seen.add(key);
          add('R4', '높음', d, `페이지 파일에서 공통 클래스 ${hit[0]} 재선언`);
        }
      }
    }

    // R5: 정해진 브레이크포인트 밖 미디어쿼리
    for (const m of f.medias) {
      const re = /(min|max)-width\s*:\s*(\d*\.?\d+)(px|em|rem)/gi;
      let x;
      while ((x = re.exec(m.raw))) {
        const px = x[3].toLowerCase() === 'px' ? parseFloat(x[2]) : parseFloat(x[2]) * REM;
        const ok = x[1].toLowerCase() === 'min'
          ? BP_STARTS.includes(px)
          : BP_STARTS.some((s) => Math.abs(px - (s - 1)) < 0.001 || Math.abs(px - (s - 0.02)) < 0.001);
        if (!ok) out.push({ rule: 'R5', level: '높음', file: m.file, line: m.line, selector: '', code: m.raw, note: `${x[1]}-width ${px}px는 정해진 브레이크포인트(${BP_STARTS.join(', ')})가 아님` });
        else if (x[1].toLowerCase() === 'max') out.push({ rule: 'R5', level: '확인', file: m.file, line: m.line, selector: '', code: m.raw, note: 'max-width 사용. 모바일 우선(min-width)으로 바꿀 수 있는지 확인' });
      }
    }
  }
  const order = { 높음: 0, 중간: 1, 확인: 2 };
  out.sort((a, b) => order[a.level] - order[b.level] || a.rule.localeCompare(b.rule) || a.file.localeCompare(b.file) || a.line - b.line);
  return out;
}

// ---------- inventory ----------
function inventory(parsed) {
  const buckets = {};
  const put = (cat, val, d) => {
    if (!val) return;
    buckets[cat] = buckets[cat] || {};
    const b = (buckets[cat][val] = buckets[cat][val] || { count: 0, where: [] });
    b.count++;
    if (b.where.length < 3) b.where.push(`${d.file}:${d.line}`);
  };
  const tokens = [];
  for (const f of parsed) {
    for (const d of f.decls) {
      if (d.prop.startsWith('--') || d.prop.startsWith('$')) { tokens.push({ name: d.prop, value: d.value, at: `${d.file}:${d.line}` }); continue; }
      const v = d.value;
      colorsIn(v).forEach((c) => put('색', c, d));
      if (d.prop === 'font-size') put('글자 크기', stripTokens(v).includes('TOKEN') ? null : v, d);
      if (d.prop === 'line-height') put('줄높이', stripTokens(v).includes('TOKEN') ? null : v, d);
      if (d.prop === 'letter-spacing') put('자간', stripTokens(v).includes('TOKEN') ? null : v, d);
      if (d.prop === 'font-weight') put('굵기', v, d);
      if (d.prop === 'font-family') put('글꼴', v.split(',')[0].replace(/["']/g, '').trim(), d);
      if (SPACE.test(d.prop)) nonZero(lengths(v)).forEach((l) => put('간격', l.n + l.unit, d));
      if (RADIUS.test(d.prop)) nonZero(lengths(v)).forEach((l) => put('반경', l.n + l.unit, d));
      if (d.prop === 'box-shadow' && !/TOKEN|none/.test(stripTokens(v))) put('그림자', v, d);
      if (d.prop === 'z-index') put('z-index', v, d);
      if (/^border(-(top|right|bottom|left))?(-width)?$/.test(d.prop)) lengths(v).filter((l) => l.unit === 'px').forEach((l) => put('테두리 두께', l.n + 'px', d));
    }
    for (const m of f.medias) {
      const re = /(min|max)-width\s*:\s*(\d*\.?\d+)(px|em|rem)/gi;
      let x;
      while ((x = re.exec(m.raw))) put('미디어쿼리', `${x[1]}-width ${x[2]}${x[3]}`, { file: m.file, line: m.line });
    }
  }
  const classes = {};
  for (const f of parsed) for (const d of f.decls) (d.selector.match(/\.[A-Za-z][\w-]*/g) || []).forEach((c) => {
    const pre = (c.match(/^\.([a-z]+)[-_]/) || [null, '(접두어 없음)'])[1];
    classes[pre] = classes[pre] || new Set();
    classes[pre].add(c);
  });
  const files = parsed.map((f) => ({ file: f.rel, kind: kindOf(f.rel), token: isTokenFile(f.rel), decls: f.decls.length }));
  return { buckets, tokens, classPrefixes: Object.fromEntries(Object.entries(classes).map(([k, v]) => [k, v.size])), files };
}

// ---------- dupes ----------
function dupes(parsed) {
  const rules = {};
  for (const f of parsed) {
    if (isTokenFile(f.rel)) continue;
    for (const d of f.decls) {
      if (d.inline || d.prop.startsWith('$') || d.prop.startsWith('--')) continue;
      const key = `${f.rel}|${d.selector}|${d.media.join(',')}`;
      (rules[key] = rules[key] || { file: f.rel, selector: d.selector, line: d.line, decls: [] }).decls.push(`${d.prop}: ${d.value}`);
    }
  }
  const groups = {};
  Object.values(rules).forEach((r) => {
    if (r.decls.length < 3) return;
    const sig = r.decls.slice().sort().join('; ');
    (groups[sig] = groups[sig] || []).push(r);
  });
  return Object.entries(groups)
    .filter(([, list]) => new Set(list.map((r) => r.selector)).size > 1)
    .map(([sig, list]) => ({ declarations: sig, count: list.length, places: list.map((r) => `${r.file}:${r.line} ${r.selector}`) }))
    .sort((a, b) => b.count - a.count);
}

// ---------- 출력 ----------
const esc = (s) => String(s).replace(/\|/g, '\\|').slice(0, 140);
const parsed = files.map((f) => { try { return parseFile(f); } catch (e) { return { rel: toPosix(path.relative(ROOT, f)), decls: [], medias: [], error: String(e) }; } });

if (mode === 'lint') {
  const r = lint(parsed);
  if (asJson) { console.log(JSON.stringify(r, null, 2)); process.exit(0); }
  const by = (lv) => r.filter((x) => x.level === lv).length;
  console.log(`# 규칙 검사 (kit-scan lint)\n\n파일 ${parsed.length}개 · 위반 ${r.length}건 (높음 ${by('높음')} · 중간 ${by('중간')} · 확인 ${by('확인')})${PATHS_PAGES.length ? '' : '\n\n> config.json에 paths.pages가 없어 R4(공통 클래스 덮어쓰기)는 검사하지 않았습니다.'}\n`);
  const count = {};
  r.forEach((x) => { count[x.rule] = (count[x.rule] || 0) + 1; });
  console.log('| 규칙 | 건수 |\n| --- | --- |\n' + ['R1', 'R2', 'R3', 'R4', 'R5'].map((k) => `| ${k} | ${count[k] || 0} |`).join('\n') + '\n');
  if (r.length) {
    console.log('| # | 수준 | 규칙 | 파일:줄 | 선택자 | 현재 코드 | 메모 |\n| --- | --- | --- | --- | --- | --- | --- |');
    r.forEach((x, i) => console.log(`| ${i + 1} | ${x.level} | ${x.rule} | ${x.file}:${x.line} | ${esc(x.selector)} | \`${esc(x.code)}\` | ${esc(x.note)} |`));
  }
} else if (mode === 'inventory') {
  const inv = inventory(parsed);
  if (asJson) { console.log(JSON.stringify(inv, null, 2)); process.exit(0); }
  console.log(`# 코드 현황 (kit-scan inventory)\n\n파일 ${inv.files.length}개 · 공통 ${inv.files.filter((f) => f.kind === 'common').length} · 페이지 ${inv.files.filter((f) => f.kind === 'page').length} · 토큰 파일 ${inv.files.filter((f) => f.token).map((f) => f.file).join(', ') || '없음'}\n`);
  console.log('## 이미 정의된 토큰·변수\n');
  if (inv.tokens.length) { console.log('| 이름 | 값 | 위치 |\n| --- | --- | --- |'); inv.tokens.slice(0, 300).forEach((t) => console.log(`| \`${t.name}\` | \`${esc(t.value)}\` | ${t.at} |`)); } else console.log('없음');
  for (const [cat, vals] of Object.entries(inv.buckets)) {
    const list = Object.entries(vals).sort((a, b) => b[1].count - a[1].count);
    console.log(`\n## ${cat} (직접 쓴 값 ${list.length}종)\n\n| 값 | 횟수 | 예시 위치 |\n| --- | --- | --- |`);
    list.slice(0, 60).forEach(([v, b]) => console.log(`| \`${esc(v)}\` | ${b.count} | ${b.where.join(', ')} |`));
  }
  console.log('\n## 클래스 접두어\n\n| 접두어 | 클래스 수 |\n| --- | --- |');
  Object.entries(inv.classPrefixes).sort((a, b) => b[1] - a[1]).forEach(([k, n]) => console.log(`| ${k} | ${n} |`));
} else if (mode === 'dupes') {
  const r = dupes(parsed);
  if (asJson) { console.log(JSON.stringify(r, null, 2)); process.exit(0); }
  console.log(`# 중복 선언 (공통 컴포넌트 후보)\n\n같은 선언 묶음(3개 이상)이 서로 다른 선택자에 반복된 곳 ${r.length}건\n`);
  r.slice(0, 50).forEach((g, i) => console.log(`${i + 1}. ${g.count}곳 — \`${esc(g.declarations)}\`\n   - ${g.places.join('\n   - ')}`));
} else {
  console.error('사용법: node kit-scan.js lint|inventory|dupes [파일…] [--json] [--config 경로]');
  process.exit(1);
}
