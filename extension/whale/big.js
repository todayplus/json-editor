/* 대용량 JSON 읽기: 파일을 메모리에 올리지 않고 조각으로 훑어 항목 위치만 기억한다. (웹 워커) */
{
if (typeof importScripts === 'function' && !self.JX) importScripts('core.js');
const J = typeof self !== 'undefined' && self.JX || require('./core.js'), CH = 8 << 20, TYPE = c => c === 123 ? 'object' : c === 91 ? 'array' : c === 34 ? 'string' : c === 116 || c === 102 ? 'boolean' : c === 110 ? 'null' : 'number';
let file, enc = 'utf-8', stop = 0; const idx = new Map();
class Nums { constructor() { this.a = new Float64Array(1024); this.n = 0; } push(x) { if (this.n === this.a.length) { const b = new Float64Array(this.n * 2); b.set(this.a); this.a = b; } this.a[this.n++] = x; } }
const bytes = async (a, b) => new Uint8Array(await file.slice(a, b).arrayBuffer());
const text = async (a, b) => new TextDecoder(enc).decode(await bytes(a, b));

async function open(f, lines) {
  file = f; idx.clear(); const h = await bytes(0, Math.min(f.size, 1 << 20)); let s = 0;
  if ((h[0] === 0xFF && h[1] === 0xFE) || (h[0] === 0xFE && h[1] === 0xFF)) throw Error('UTF-16 파일은 대용량 보기로 열 수 없습니다');
  if (h[0] === 0xEF && h[1] === 0xBB) s = 3; enc = 'utf-8';
  try { new TextDecoder('utf-8', { fatal: true }).decode(h, { stream: true }); } catch (_) { enc = 'euc-kr'; }
  while (s < h.length && h[s] <= 32) s++;
  if (s >= h.length) throw Error('내용이 없습니다');
  if (!lines && h[s] !== 123 && h[s] !== 91) throw Error('JSON 목록이나 객체로 시작하는 파일이 아닙니다');
  return { start: lines ? -1 : s, type: lines ? 'lines' : TYPE(h[s]), enc: enc === 'utf-8' ? 'UTF-8' : 'CP949' };
}
/* 상자 하나의 바로 아래 항목 위치를 찾는다. type 'lines' 는 한 줄에 하나씩인 JSON Lines */
async function index(start, type, tick) {
  if (idx.has(start)) return idx.get(start); const my = stop;
  const obj = type === 'object', lines = type === 'lines', vs = new Nums(), ks = obj ? new Nums() : null, ke = obj ? new Nums() : null;
  let p = start + 1, depth = 0, ph = 0, str = false, esc = false, end = -1; if (lines) { const h = await bytes(0, 3); p = h[0] === 0xEF ? 3 : 0; }
  for (; p < file.size && end < 0; p += CH) {
    const b = await bytes(p, p + CH), n = b.length; if (my !== stop) throw Error('멈췄습니다'); tick && tick(p / file.size, vs.n);
    for (let i = 0; i < n; i++) {
      let c = b[i];
      if (str) { if (esc) { esc = false; continue; } while (c !== 34 && c !== 92 && ++i < n) c = b[i]; if (i >= n) break; if (c === 92) esc = true; else { str = false; if (ph === 1) { ke.push(p + i + 1); ph = 2; } } continue; }
      if (c <= 32) { if (lines && c === 10 && !depth) ph = 0; continue; }
      if (depth) { if (c === 34) str = true; else if (c === 123 || c === 91) depth++; else if (c === 125 || c === 93) depth--; continue; }
      if (c === 125 || c === 93) { if (lines) throw Error('줄마다 하나씩인 JSON이 아닙니다'); end = p + i; break; }
      if (c === 44) { ph = 0; continue; } if (c === 58 && ph === 2) { ph = 3; continue; }
      if (obj && ph === 0) { if (c !== 34) throw Error('키가 큰따옴표로 시작하지 않습니다'); ks.push(p + i); ph = 1; str = true; continue; }
      if (ph === 0 || ph === 3) { vs.push(p + i); ph = 4; }
      if (c === 34) str = true; else if (c === 123 || c === 91) depth++;
    }
  }
  const x = { vs: vs.a, ks: ks && ks.a, ke: ke && ke.a, n: vs.n, end: end < 0 ? file.size : end, cut: end < 0 && !lines, type }; idx.set(start, x); if (idx.size > 12) idx.delete(idx.keys().next().value); return x;
}
const stopAt = (x, i) => i + 1 < x.n ? (x.ks ? x.ks[i + 1] : x.vs[i + 1]) : x.end;
const trim = s => s.replace(/[\s,]+$/, '');
async function page(start, type, from, count, only) {
  const x = await index(start, type), out = [], N = only ? only.length : x.n;
  for (let q = from; q < Math.min(N, from + count); q++) {
    const i = only ? only[q] : q, a = x.vs[i], b = stopAt(x, i), len = b - a, t = TYPE((await bytes(a, a + 1))[0]);
    out.push({ i, k: x.ks ? JSON.parse(await text(x.ks[i], x.ke[i])) : i, type: t, start: a, len, text: len <= 65536 ? trim(await text(a, b)) : null, head: len > 65536 ? (await text(a, a + 400)).replace(/\uFFFD+$/, '').replace(/\s+/g, ' ') : null });
  }
  return { items: out, n: N, total: x.n, cut: x.cut, size: x.end - Math.max(start, 0) };
}
/* 항목을 8MB 묶음으로 읽어 한 건씩 글자로 넘긴다 */
async function each(x, fn, tick) {
  const my = stop, D = new TextDecoder(enc); let i = 0;
  while (i < x.n) {
    const a = x.vs[i]; let j = i; while (j + 1 < x.n && stopAt(x, j + 1) - a < CH) j++;
    const b = await bytes(a, stopAt(x, j)); if (my !== stop) throw Error('멈췄습니다'); tick && tick(i / x.n);
    for (let k = i; k <= j; k++) if (fn(k, trim(D.decode(b.subarray(x.vs[k] - a, (x.ks ? stopAt(x, k) : stopAt(x, k)) - a)))) === false) return;
    i = j + 1;
  }
}
async function filter(start, type, q, tick) {
  const x = await index(start, type), f = J.query(q), hit = new Nums(), word = /^[^\s():<>=!"-]+$/.test(q.trim()) && !/^(and|or|not)$/i.test(q.trim()) ? q.trim().toLowerCase() : null; let bad = 0;
  const keys = x.ks && x.n <= 200000 ? await (async () => { const L = []; for (let i = 0; i < x.n; i++) L.push(JSON.parse(await text(x.ks[i], x.ke[i]))); return L; })() : null;
  await each(x, (i, s) => {
    if (word && !keys && !s.includes('\\u') && !s.toLowerCase().includes(word)) return;
    let v; try { v = J.parse(s).value; } catch (_) { bad++; return; }
    const cells = J.isObj(v) ? [...v] : [['값', v]]; if (keys) cells.unshift(['키', keys[i]]);
    if (f({ cells, text: cells.map(c => J.plain(c[1])).join(' ').toLowerCase() })) hit.push(i);
  }, t => tick && tick(t, hit.n));
  return { only: hit.a.slice(0, hit.n), bad };
}
async function gather(start, type, only, max) { // 고른 항목만 모아 JSON 하나로
  const x = await index(start, type), out = []; let size = 0; const L = only || { length: x.n };
  for (let q = 0; q < L.length; q++) { const i = only ? only[q] : q, b = stopAt(x, i); size += b - x.vs[i]; if (size > max) throw Error(`편집기로는 ${Math.round(max / 1e6)}MB까지만 옮길 수 있습니다. 검색식으로 줄여 주세요`); if (only || x.ks) out.push((x.ks ? await text(x.ks[i], x.ke[i]) + ':' : '') + trim(await text(x.vs[i], b))); }
  if (!only && !x.ks) { const a = x.vs[0] || 0; const s = trim(await text(a, x.end)); return type === 'lines' ? s : '[' + s + ']'; }
  return x.ks ? '{' + out.join(',\n') + '}' : '[' + out.join(',\n') + ']';
}
async function split(start, type, per, stem, tick) {
  const x = await index(start, type), files = [], pad = String(Math.ceil(x.n / per)).length, E = new TextEncoder(), [L, R] = type === 'lines' ? ['', '\n'] : type === 'object' ? ['{\n', '\n}\n'] : ['[\n', '\n]\n'];
  for (let i = 0, k = 1; i < x.n; i += per, k++) {
    const a = x.ks ? x.ks[i] : x.vs[i], last = Math.min(x.n, i + per) - 1; let b = stopAt(x, last); const tail = await bytes(Math.max(a, b - 65536), b); let z = tail.length; while (z && (tail[z - 1] <= 32 || tail[z - 1] === 44)) z--; b -= tail.length - z;
    let c = J.crc(E.encode(L)); const parts = [E.encode(L)]; for (let p = a; p < b; p += CH) { const u = await bytes(p, Math.min(b, p + CH)); c = J.crc(u, c); parts.push(file.slice(p, Math.min(b, p + CH))); }
    c = J.crc(E.encode(R), c); parts.push(E.encode(R)); files.push({ name: `${stem}_${String(k).padStart(pad, '0')}${type === 'lines' ? '.jsonl' : '.json'}`, parts, size: b - a + E.encode(L + R).length, crc: ~c }); tick && tick(i / x.n, k);
  }
  return { blob: new Blob(J.zipParts(files)), n: files.length };
}
if (typeof importScripts === 'function') self.onmessage = async e => {
  const m = e.data; if (m.op === 'stop') { stop++; return; } let t0 = 0;
  const tick = (p, n) => { const t = Date.now(); if (t - t0 > 120) { t0 = t; postMessage({ id: m.id, p, n }); } };
  try {
    const r = m.op === 'open' ? await open(m.file, m.lines) : m.op === 'index' ? await index(m.start, m.type, tick).then(x => ({ n: x.n, cut: x.cut })) : m.op === 'page' ? await page(m.start, m.type, m.from, m.count, m.only)
      : m.op === 'filter' ? await filter(m.start, m.type, m.q, tick) : m.op === 'gather' ? await gather(m.start, m.type, m.only, m.max) : m.op === 'split' ? await split(m.start, m.type, m.per, m.stem, tick) : trim(await text(m.a, m.b));
    postMessage({ id: m.id, r });
  } catch (err) { postMessage({ id: m.id, e: err.message }); }
};
if (typeof module !== 'undefined' && module.exports) module.exports = { open, index, page, filter, gather, split };
}
