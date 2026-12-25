/* JSON 핵심 엔진: 화면과 무관한 순수 함수만 둔다. (브라우저: window.JX, Node: require)
   객체는 Map 으로 다뤄 키 순서·숫자 키를 그대로 지키고,
   자바스크립트 숫자로 옮기면 값이 바뀌는 수(20자리 정수, 1.0 등)는 Num 으로 원문을 보관한다. */
(function (root) {
  class Num { constructor(raw) { this.raw = raw; } }
  class JErr extends Error { constructor(msg, pos) { super(msg); this.pos = pos; } }

  const isObj = v => v instanceof Map, isArr = Array.isArray, isBox = v => isObj(v) || isArr(v);
  const size = v => isObj(v) ? v.size : v.length;
  const typeOf = v => v === null ? 'null' : isArr(v) ? 'array' : isObj(v) ? 'object' : v instanceof Num ? 'number' : typeof v;
  const TYPE_KO = { string: '문자', number: '숫자', boolean: '참/거짓', null: '없음', object: '객체', array: '배열' };
  const NUM = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
  const mkNum = raw => { const n = Number(raw); return String(n) === raw ? n : new Num(raw); };
  const isNumText = s => { NUM.lastIndex = 0; const m = NUM.exec(s); return !!m && m[0] === s; };

  /* ── 읽기 ── mode: 'strict' | 'repair' | 'js' */
  function parse(text, mode = 'strict', start = 0) {
    const fix = mode !== 'strict', js = mode === 'js', fixes = new Map(), dups = [];
    let i = start; const n = text.length;
    const note = m => fixes.set(m, (fixes.get(m) || 0) + 1);
    const err = (m, p = i) => { throw new JErr(m, Math.min(p, n)); };
    const show = () => i >= n ? '파일 끝' : `'${text[i]}'`;

    function ws() {
      for (;;) {
        const c = text.charCodeAt(i);
        if (c === 32 || c === 10 || c === 13 || c === 9) { i++; continue; }
        if (c === 0xFEFF && i === 0) { i++; continue; }
        if (fix) {
          if (c === 0xA0 || c === 0x3000 || c === 0x200B || c === 0xFEFF) { i++; note('특수 공백 제거'); continue; }
          if (c === 47 && text[i + 1] === '/') { const e = text.indexOf('\n', i); i = e < 0 ? n : e; note('주석 제거'); continue; }
          if (c === 47 && text[i + 1] === '*') { const e = text.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; note('주석 제거'); continue; }
          if (!js && c === 35) { const e = text.indexOf('\n', i); i = e < 0 ? n : e; note('주석 제거'); continue; }
          if (!js && text.startsWith('```', i)) { const e = text.indexOf('\n', i); i = e < 0 ? n : e; note('코드 블록 표시 제거'); continue; }
        }
        return;
      }
    }
    const CLOSE = { '"': '"', "'": "'", '`': '`', '“': '”"“', '”': '”"', '‘': '’\'‘', '’': '’\'' };
    function str() {
      const q = text[i], p0 = i, ends = CLOSE[q]; i++;
      let out = '', s = i;
      if (q !== '"') note(q === '`' || q === "'" ? '작은따옴표를 큰따옴표로' : '둥근 따옴표를 큰따옴표로');
      for (;;) {
        if (i >= n) { if (fix && !js) { note('닫는 따옴표 추가'); return out + text.slice(s, i).trimEnd(); } err('문자열을 닫는 따옴표(")가 없습니다', p0); }
        const ch = text[i], c = text.charCodeAt(i);
        if (ends.includes(ch)) { out += text.slice(s, i); i++; return out; }
        if (c === 92) {
          out += text.slice(s, i); i++; const e = text[i]; i++;
          const m = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' }[e];
          if (m !== undefined) out += m;
          else if (e === 'u') {
            const h = text.substr(i, 4);
            if (/^[0-9a-fA-F]{4}$/.test(h)) { out += String.fromCharCode(parseInt(h, 16)); i += 4; }
            else if (fix && !js) { note('역슬래시(\\) 바로잡기'); out += '\\u'; } else err('\\u 뒤에는 16진수 4자리가 와야 합니다', i - 2);
          } else if (fix) {
            if (e === "'" || e === '`') out += e;
            else if (e === '\n') { /* 줄 이음 */ }
            else { note('역슬래시(\\) 바로잡기'); out += '\\' + (e ?? ''); }
          } else err(`문자열 안의 역슬래시는 \\\\ 로 두 번 적어야 합니다 (\\${e ?? ''})`, i - 2);
          s = i; continue;
        }
        if (c === 36 && js && q === '`' && text[i + 1] === '{') err('계산식이 든 문자열은 데이터로 읽을 수 없습니다');
        if (c < 32) {
          if (!fix) err(c === 10 || c === 13 ? '문자열 안에서 줄이 바뀌었습니다. 닫는 따옴표가 빠졌거나 줄바꿈을 \\n 으로 적어야 합니다' : '문자열 안에 탭 같은 제어 문자가 있습니다', c === 10 || c === 13 ? p0 : i);
          if ((c === 10 || c === 13) && !js && q !== '`') {
            const rest = text.slice(i, i + 200).trimStart();
            if (/^(?:["'“][^"'”\n]*["'”]\s*:|[\w$가-힣]+\s*:|[}\]])/.test(rest)) {
              out += text.slice(s, i); note('닫는 따옴표 추가');
              return out.trimEnd().replace(/,$/, '');
            }
          }
          if (q !== '`') note('문자열 속 줄바꿈·탭 처리');
        }
        i++;
      }
    }
    const isQ = ch => ch === '"' || (fix && ch !== undefined && CLOSE[ch] !== undefined);
    function key() {
      if (isQ(text[i])) return str();
      if (fix) {
        const m = /[^\s:,{}\[\]"'：]+/y; m.lastIndex = i; const r = m.exec(text);
        if (r) { i += r[0].length; note('키에 따옴표 추가'); return r[0]; }
      }
      err(text[i] === "'" ? '작은따옴표 대신 큰따옴표(")를 써야 합니다' : text[i] === '}' ? '마지막 항목 뒤의 쉼표(,)를 지워야 합니다' : `키는 큰따옴표로 감싸야 합니다 (여기: ${show()})`);
    }
    function sep(close) { // 항목 뒤: 닫힘이면 true
      ws();
      const c = text[i];
      if (c === close) { i++; return true; }
      if (c === ',' || (fix && c === '，')) {
        i++; ws();
        while (fix && !js && text[i] === ',') { i++; ws(); note('겹친 쉼표 정리'); }
        if (fix && text[i] === close) { note('마지막 쉼표 제거'); i++; return true; }
        if (fix && !js && i >= n) { note('닫는 괄호 추가'); return true; }
        return false;
      }
      if (fix && !js) {
        if (i >= n) { note('닫는 괄호 추가'); return true; }
        if (c === '}' || c === ']') { note('짝이 다른 괄호 정리'); if (depth === 1) i++; return true; }
        note('빠진 쉼표 추가'); return false;
      }
      err(i >= n ? `닫는 괄호 ${close} 가 없습니다` : `항목 사이에 쉼표(,)가 빠졌거나 ${close} 로 닫혀야 합니다 (여기: ${show()})`);
    }
    let depth = 0;
    function value() {
      ws();
      const c = text[i];
      if (c === '{') {
        const m = new Map(), p0 = i; i++; depth++; ws();
        if (text[i] === '}') { i++; depth--; return m; }
        for (;;) {
          ws();
          if (fix && !js && i >= n) { note('닫는 괄호 추가'); break; }
          const kp = i, k = key(); ws();
          if (text[i] === ':' || (fix && (text[i] === '：' || (!js && text[i] === '=')))) i++;
          else if (fix && !js) note('빠진 콜론 추가');
          else err(`키 뒤에 콜론(:)이 필요합니다 (여기: ${show()})`);
          if (m.has(k)) dups.push({ key: k, pos: kp });
          m.set(k, value());
          if (sep('}')) break;
        }
        depth--; return m;
      }
      if (c === '[') {
        const a = []; i++; depth++; ws();
        if (text[i] === ']') { i++; depth--; return a; }
        for (;;) {
          ws();
          if (fix && !js && i >= n) { note('닫는 괄호 추가'); break; }
          if (!fix && text[i] === ']') err('마지막 항목 뒤의 쉼표(,)를 지워야 합니다');
          a.push(value());
          if (sep(']')) break;
        }
        depth--; return a;
      }
      if (isQ(c)) return str();
      if (c === '-' || (c >= '0' && c <= '9')) {
        NUM.lastIndex = i; const m = NUM.exec(text);
        if (m && !/[\w.가-힣-]/.test(text[i + m[0].length] || '')) { i += m[0].length; return mkNum(m[0]); }
        if (!fix) err(/^-?0\d/.test(text.substr(i, 3)) ? '0으로 시작하는 숫자는 쓸 수 없습니다. 문자라면 큰따옴표로 감싸세요' : '숫자 형식이 올바르지 않습니다');
      }
      if (text.startsWith('true', i) && !/\w/.test(text[i + 4] || '')) { i += 4; return true; }
      if (text.startsWith('false', i) && !/\w/.test(text[i + 5] || '')) { i += 5; return false; }
      if (text.startsWith('null', i) && !/\w/.test(text[i + 4] || '')) { i += 4; return null; }
      if (fix) {
        const m = /[^,}\]\n\r]+/y; m.lastIndex = i; const r = m.exec(text);
        if (r) {
          const w = r[0].replace(/\s*\/\/.*$/, '').trim();
          const lit = { True: true, False: false, None: null, undefined: null, NaN: null, Infinity: null, '-Infinity': null, TRUE: true, FALSE: false, NULL: null };
          if (w in lit) { i += w.length; note('True/None 같은 표기 바꾸기'); return lit[w]; }
          if (/^[+]?(\d+\.?\d*|\.\d+)$/.test(w) && !/^\+?0\d/.test(w)) { i += w.length; note('숫자 표기 바로잡기'); return Number(w); }
          if (/^-\.\d+$/.test(w)) { i += w.length; note('숫자 표기 바로잡기'); return Number(w); }
          if (/^0x[\da-f]+$/i.test(w)) { i += w.length; note('숫자 표기 바로잡기'); return Number(w); }
          if (!js && w) { i += w.length; note('값에 따옴표 추가'); return w; }
        }
        if (!js && (c === ',' || c === '}' || c === ']' || i >= n)) { note('빈 값을 null로'); return null; }
        err('데이터가 아닌 코드가 들어 있습니다');
      }
      err(i >= n ? (depth ? '파일이 중간에 끝났습니다. 닫는 괄호를 확인하세요' : '내용이 없습니다')
        : c === "'" ? '작은따옴표 대신 큰따옴표(")를 써야 합니다'
        : c === '/' ? 'JSON에는 주석을 쓸 수 없습니다'
        : c === ',' ? '쉼표가 겹쳤거나 값이 빠졌습니다'
        : `값이 올 자리에 알 수 없는 글자가 있습니다 (여기: ${show()})`);
    }
    const v = value(); ws();
    const end = i;
    if (!js && i < n) {
      if (fix) note('뒤에 남은 글자 제거'); else err(`JSON이 끝난 뒤에 글자가 더 있습니다 (여기: ${show()})`);
    }
    return { value: v, fixes: [...fixes], dups, end };
  }

  const WRAP = /^\uFEFF?(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/|(['"])use strict\1;?)*(?:(?:export\s+)?(?:const|let|var)\s+[\w$가-힣]+\s*=|(?:window|self|globalThis)\s*\.\s*[\w$.]+\s*=|export\s+default\b|module\.exports\s*=)\s*(?=[\[{])/;

  /* 파일 내용 → {value, fmt:'json'|'jsonl'|'js', pre, post, fixes, dups} / 실패 시 JErr */
  function read(text, name = '') {
    const lines = /\.(jsonl|ndjson)$/i.test(name);
    if (!lines) {
      try { return { fmt: 'json', pre: '', post: '', ...parse(text) }; }
      catch (e) {
        if (!(e instanceof JErr)) throw e;
        const m = WRAP.exec(text);
        if (m) try { const r = parse(text, 'js', m[0].length); return { ...r, fmt: 'js', pre: m[0], post: text.slice(r.end) }; } catch (_) { }
        const L = tryLines(text); if (L && L.value.length > 1) return L;
        throw e;
      }
    }
    const L = tryLines(text, true); return L;
  }
  function tryLines(text, must) {
    const out = [], dups = []; let pos = 0;
    for (const ln of text.replace(/^\uFEFF/, '').split('\n')) {
      if (ln.trim()) try { const r = parse(ln); out.push(r.value); dups.push(...r.dups.map(d => ({ key: d.key, pos: d.pos + pos }))); }
        catch (e) { if (must) throw new JErr(e.message, pos + (e.pos || 0)); return null; }
      pos += ln.length + 1;
    }
    return { value: out, fmt: 'jsonl', pre: '', post: '', fixes: [], dups };
  }

  /* ── 쓰기 ── indent: '' 이면 한 줄 */
  const prim = v => v === null ? 'null' : typeof v === 'string' ? JSON.stringify(v) : v instanceof Num ? v.raw : String(v);
  function write(v, indent = '  ') {
    const out = [], col = indent ? ': ' : ':';
    (function go(v, pad) {
      if (!isBox(v)) { out.push(prim(v)); return; }
      const o = isObj(v), len = size(v);
      if (!len) { out.push(o ? '{}' : '[]'); return; }
      const p2 = indent ? pad + indent : ''; let first = true;
      out.push(o ? '{' : '[');
      const item = (k, x) => { out.push(first ? '' : ',', indent ? '\n' + p2 : ''); first = false; if (o) out.push(JSON.stringify(k), col); go(x, p2); };
      if (o) for (const [k, x] of v) item(k, x); else for (const x of v) item(0, x);
      out.push(indent ? '\n' + pad : '', o ? '}' : ']');
    })(v, '');
    return out.join('');
  }
  function dump(v, d) { // d: {fmt, pre, post, indent, eol, bom, tail}
    let s = d.fmt === 'jsonl' && isArr(v) ? v.map(x => write(x, '')).join('\n') : (d.pre || '') + write(v, d.indent) + (d.post || '');
    if (d.tail && !s.endsWith('\n')) s += '\n';
    if (d.eol === '\r\n') s = s.replace(/\r?\n/g, '\r\n');
    return (d.bom ? '\uFEFF' : '') + s;
  }
  function detect(text) {
    const m = /[\[{,]\r?\n([ \t]+)\S/.exec(text.slice(0, 20000));
    const ind = m ? (m[1][0] === '\t' ? '\t' : m[1].length >= 4 && m[1].length % 4 === 0 && !/\n {2}\S/.test(text.slice(0, 20000)) ? '    ' : m[1].length <= 8 ? '  ' : '  ') : (text.trim().length > 60 && !/\n/.test(text.trim()) ? '' : '  ');
    return { indent: ind, eol: text.includes('\r\n') ? '\r\n' : '\n', bom: text.charCodeAt(0) === 0xFEFF, tail: /\n$/.test(text) };
  }
  function decode(buf) { // UTF-8 → 아니면 한국어 윈도우(CP949) → UTF-16
    const u = new Uint8Array(buf);
    if (u[0] === 0xFF && u[1] === 0xFE) return { text: new TextDecoder('utf-16le', { ignoreBOM: true }).decode(u).replace(/^\uFEFF/, ''), enc: 'UTF-16' };
    if (u[0] === 0xFE && u[1] === 0xFF) return { text: new TextDecoder('utf-16be', { ignoreBOM: true }).decode(u).replace(/^\uFEFF/, ''), enc: 'UTF-16' };
    try { return { text: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(u), enc: 'UTF-8' }; }
    catch (_) { return { text: new TextDecoder('euc-kr').decode(u), enc: 'CP949' }; }
  }

  /* ── 값 다루기 ── */
  const clone = v => isObj(v) ? new Map([...v].map(([k, x]) => [k, clone(x)])) : isArr(v) ? v.map(clone) : v;
  const from = v => v === undefined ? null : isBox(v) || v === null || typeof v !== 'object' ? (isArr(v) ? v.map(from) : v) : new Map(Object.entries(v).map(([k, x]) => [k, from(x)]));
  const canon = v => isObj(v) ? '{' + [...v].map(([k, x]) => JSON.stringify(k) + ':' + canon(x)).sort().join(',') + '}' : isArr(v) ? '[' + v.map(canon).join(',') + ']' : prim(v);
  const equal = (a, b) => a === b || (typeOf(a) === typeOf(b) && canon(a) === canon(b));
  const get = (r, path) => { for (const k of path) { r = isObj(r) ? r.get(k) : isArr(r) ? r[k] : undefined; if (r === undefined) return; } return r; };
  const plain = v => v === undefined || v === null ? '' : typeof v === 'string' ? v : write(v, '');
  const guess = s => s === 'true' ? true : s === 'false' ? false : s === 'null' ? null : isNumText(s) ? mkNum(s) : s;
  function convert(v, t) {
    if (typeOf(v) === t) return v;
    const s = plain(v);
    switch (t) {
      case 'string': return s;
      case 'number': { const c = s.replace(/[,\s원₩]/g, ''); return isNumText(c) ? mkNum(c) : v === true ? 1 : 0; }
      case 'boolean': return !/^(|0|false|null|n|no|아니오|거짓|비공개|x)$/i.test(s.trim());
      case 'null': return null;
      case 'object': if (isArr(v)) return new Map(v.map((x, i) => [String(i), x])); return new Map();
      case 'array': if (isObj(v)) return [...v.values()]; return s === '' ? [] : s.split(/\s*,\s*/);
    }
  }
  const pathText = p => '$' + p.map(k => typeof k === 'number' ? `[${k}]` : /^[A-Za-z_$가-힣][\w$가-힣]*$/.test(k) ? '.' + k : `[${JSON.stringify(k)}]`).join('');
  const cmp = (a, b) => {
    const n = x => x === undefined || x === null || x === '' ? 2 : 0;
    if (n(a) || n(b)) return n(a) - n(b);
    const x = a instanceof Num ? Number(a.raw) : a, y = b instanceof Num ? Number(b.raw) : b;
    return typeof x === 'number' && typeof y === 'number' ? x - y : plain(a).localeCompare(plain(b), 'ko', { numeric: true });
  };
  const sortKeys = v => isObj(v) ? new Map([...v].sort((a, b) => a[0].localeCompare(b[0], 'ko', { numeric: true })).map(([k, x]) => [k, sortKeys(x)])) : isArr(v) ? v.map(sortKeys) : v;

  /* ── 표 ── */
  function tables(rootV) {
    const out = []; let seen = 0;
    (function go(v, path) {
      if (seen++ > 200000 || out.length > 80) return;
      if (isArr(v) && v.length) {
        const boxes = v.filter(isObj).length;
        if (boxes > v.length / 2 || !v.some(isBox)) out.push({ path, count: v.length, kind: boxes ? 'rows' : 'list' });
      } else if (isObj(v) && v.size > 1 && [...v.values()].every(isObj)) out.push({ path, count: v.size, kind: 'dict' });
      if (isObj(v)) for (const [k, x] of v) isBox(x) && go(x, [...path, k]);
      else for (let i = 0; i < Math.min(v.length, 300); i++) isBox(v[i]) && go(v[i], [...path, i]);
    })(rootV, []);
    return out;
  }
  const bestTable = L => [...L].sort((a, b) => (b.kind === 'rows') * 1e6 - (a.kind === 'rows') * 1e6 + (b.kind === 'dict') * 5e5 - (a.kind === 'dict') * 5e5 + (b.count - a.count) - (b.path.length - a.path.length) * 50)[0];
  function columns(node) {
    const cols = new Map();
    const each = isObj(node) ? node.values() : node;
    for (const r of each) if (isObj(r)) for (const [k, v] of r) {
      let c = cols.get(k); if (!c) cols.set(k, c = { key: k, fill: 0, types: {} });
      if (v !== null && v !== '') c.fill++;
      const t = typeOf(v); c.types[t] = (c.types[t] || 0) + 1;
    }
    return [...cols.values()];
  }

  /* ── CSV ── */
  const csvCell = (s, sep) => sep === '\t' ? s.replace(/[\t\r\n]+/g, ' ') : /["\r\n]|^\s|\s$/.test(s) || s.includes(sep) ? '"' + s.replace(/"/g, '""') + '"' : s;
  const toCSV = (head, rows, sep = ',') => [head, ...rows].map(r => r.map(c => csvCell(plain(c), sep)).join(sep)).join('\r\n');
  const toMD = (head, rows) => { const e = c => plain(c).replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>'); return [head, head.map(() => '---'), ...rows].map(r => '| ' + r.map(e).join(' | ') + ' |').join('\n'); };
  function splitCSV(text) {
    text = text.replace(/^\uFEFF/, '');
    const l0 = text.split('\n')[0], cnt = c => l0.split(c).length;
    const sep = cnt('\t') > 1 && cnt('\t') >= cnt(',') ? '\t' : cnt(';') > cnt(',') ? ';' : ',';
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
      else if (c === '"' && cur === '') q = true;
      else if (c === sep) { row.push(cur); cur = ''; }
      else if (c === '\n') { row.push(cur.replace(/\r$/, '')); rows.push(row); row = []; cur = ''; }
      else cur += c;
    }
    if (cur !== '' || row.length) { row.push(cur.replace(/\r$/, '')); rows.push(row); }
    return rows.filter(r => r.some(c => c !== ''));
  }
  function fromCSV(text) {
    const [h, ...rows] = splitCSV(text); if (!h) return [];
    const seen = {}, head = h.map((k, i) => { k = k.trim() || `열${i + 1}`; seen[k] = (seen[k] || 0) + 1; return seen[k] > 1 ? `${k}_${seen[k]}` : k; });
    return rows.map(r => new Map(head.map((k, i) => [k, guess(r[i] ?? '')])));
  }

  /* ── 검색식 ── 특허 AND (서울 OR 대전) NOT 마감, 열이름:값, 열이름>10, "정확한 문구" */
  function query(src) {
    const tk = []; const re = /\s*(\(|\)|(?:[^\s()":<>=!]+(?::|>=|<=|!=|=|>|<))?"[^"]*"|[^\s()]+)/g; let m;
    while ((m = re.exec(src))) tk.push(m[1]);
    let i = 0;
    const kw = t => /^(AND|&&?|\+)$/i.test(t) ? 'A' : /^(OR|\|\|?)$/i.test(t) ? 'O' : /^(NOT|!)$/i.test(t) ? 'N' : t === '(' || t === ')' ? t : 0;
    const or = () => { let l = and(); while (i < tk.length && kw(tk[i]) === 'O') { i++; const a = l, b = and(); l = r => a(r) || b(r); } return l; };
    const and = () => { let l = not(); while (i < tk.length && kw(tk[i]) !== 'O' && tk[i] !== ')') { if (kw(tk[i]) === 'A') i++; if (i >= tk.length) break; const a = l, b = not(); l = r => a(r) && b(r); } return l; };
    const not = () => { if (i < tk.length && kw(tk[i]) === 'N') { i++; const a = not(); return r => !a(r); } return atom(); };
    const atom = () => {
      let t = tk[i++]; if (t === undefined || t === ')') return () => true;
      if (t === '(') { const e = or(); if (tk[i] === ')') i++; return e; }
      if (kw(t)) return () => true;
      let neg = false; if (t.length > 1 && t[0] === '-' && !/^-[\d.]/.test(t)) { neg = true; t = t.slice(1); }
      const c = /^([^:<>=!"]+)(:|>=|<=|!=|=|>|<)(.*)$/.exec(t); let f;
      if (c && !/^https?$/.test(c[1])) {
        const col = c[1].toLowerCase(), op = c[2], val = c[3].replace(/^"|"$/g, '').toLowerCase(), num = Number(val);
        f = r => {
          for (const [k, v] of r.cells) if (k.toLowerCase() === col) {
            const s = plain(v).toLowerCase(), x = Number(s);
            if (op === ':' ? (val === '' ? s === '' : s.includes(val)) : op === '=' ? s === val : op === '!=' ? s !== val
              : s !== '' && (val !== '' && !isNaN(num) && !isNaN(x) ? (op === '>' ? x > num : op === '<' ? x < num : op === '>=' ? x >= num : x <= num)
                : (op === '>' ? s > val : op === '<' ? s < val : op === '>=' ? s >= val : s <= val))) return true;
            return false;
          }
          return op === '!=' || (val === '' && op !== '>' && op !== '<');
        };
      } else { const w = t.replace(/^"|"$/g, '').toLowerCase(); f = r => r.text.includes(w); }
      return neg ? r => !f(r) : f;
    };
    if (!tk.length) return () => true;
    let e = or(); while (i < tk.length) { i++; if (i < tk.length) { const a = e, b = or(); e = r => a(r) && b(r); } }
    return e;
  }

  /* ── 비교 ── */
  const IDS = ['id', 'ID', 'key', 'code', 'slug', '번호', '관리번호', '출원번호', '코드', 'no', 'name', '이름', '명칭', 'title', '제목', 'url'];
  function idKey(a, b) {
    if (!a.length || !b.length || !a.every(isObj) || !b.every(isObj)) return null;
    const uniq = (l, k) => { const s = new Set(); for (const r of l) { const v = r.get(k); if (v === undefined || v === null || v === '' || isBox(v)) return false; s.add(plain(v)); } return s.size === l.length; };
    const pick = IDS.concat([...a[0].keys()].filter(k => !IDS.includes(k) && /id$|번호$|코드$|_no$/i.test(k)));
    return pick.find(k => a[0].has(k) && uniq(a, k) && uniq(b, k)) || null;
  }
  function diff(a, b, limit = 5000) {
    const out = []; let cut = false;
    const push = d => { if (out.length < limit) out.push(d); else cut = true; };
    (function go(a, b, p, q) { // p: 왼쪽 경로, q: 오른쪽 경로
      if (a === b) return;
      const ta = typeOf(a), tb = typeOf(b);
      if (ta !== tb || !isBox(a)) { if (!equal(a, b)) push({ type: 'chg', p, q, a, b }); return; }
      if (isObj(a)) {
        for (const [k, x] of a) b.has(k) ? go(x, b.get(k), [...p, k], [...q, k]) : push({ type: 'del', p: [...p, k], q, a: x });
        for (const [k, x] of b) if (!a.has(k)) push({ type: 'add', p, q: [...q, k], b: x });
        return;
      }
      const id = idKey(a, b);
      if (id) {
        const ia = new Map(a.map((r, i) => [plain(r.get(id)), i])), ib = new Map(b.map((r, i) => [plain(r.get(id)), i]));
        for (const [k, i] of ia) ib.has(k) ? go(a[i], b[ib.get(k)], [...p, i], [...q, ib.get(k)]) : push({ type: 'del', p: [...p, i], q, a: a[i] });
        for (const [k, i] of ib) if (!ia.has(k)) push({ type: 'add', p, q: [...q, i], b: b[i] });
        return;
      }
      const A = a.map(canon), B = b.map(canon); let s = 0, ea = A.length, eb = B.length;
      while (s < ea && s < eb && A[s] === B[s]) s++;
      while (ea > s && eb > s && A[ea - 1] === B[eb - 1]) { ea--; eb--; }
      const n = ea - s, m = eb - s, pairs = [];
      if (n && m && n * m <= 4e6) {
        const w = m + 1, L = new Uint32Array((n + 1) * w);
        for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i * w + j] = A[s + i] === B[s + j] ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1]);
        let i = 0, j = 0; while (i < n && j < m) if (A[s + i] === B[s + j]) pairs.push([s + i++, s + j++]); else if (L[(i + 1) * w + j] >= L[i * w + j + 1]) i++; else j++;
      }
      pairs.push([ea, eb]); let x = s, y = s;
      for (const [i, j] of pairs) {
        while (x < i && y < j) { go(a[x], b[y], [...p, x], [...q, y]); x++; y++; }
        while (x < i) { push({ type: 'del', p: [...p, x], q, a: a[x] }); x++; }
        while (y < j) { push({ type: 'add', p, q: [...q, y], b: b[y] }); y++; }
        x = i + 1; y = j + 1;
      }
    })(a, b, [], []);
    out.cut = cut; return out;
  }

  /* ── 공개 전 점검 ── */
  const RULES = [
    ['high', 'API 키·토큰', /\b(?:sk-[A-Za-z0-9_-]{16,}|AIza[\w-]{30,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_\w{20,}|AKIA[0-9A-Z]{16}|xox[abprs]-[\w-]{10,}|GOCSPX-[\w-]{10,}|eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]+)/],
    ['high', '비밀 키 파일 내용', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
    ['high', '주민등록번호 형태', /(?<!\d)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])-[1-8]\d{6}(?!\d)/],
    ['high', '카드번호 형태', /(?<!\d)\d{4}-\d{4}-\d{4}-\d{4}(?!\d)/],
    ['mid', '휴대전화 번호', /(?<![\d-])01[016789][- .]?\d{3,4}[- .]?\d{4}(?![\d-])/],
    ['mid', '이메일 주소', /[\w.+-]+@[\w-]+\.[\w.-]*[A-Za-z]/],
    ['low', '내 PC 폴더 경로', /(?:^|[\s"'(])(?:[A-Za-z]:[\\/](?![\\/])|\/Users\/|\\\\[\w가-힣.-]+\\)/],
    ['low', '내부 주소', /\b(?:localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)\b/],
  ];
  const SECRET_KEY = /pass(?:word|wd)?$|^pwd$|secret|token$|api_?key|service_?key|access_?key|private_?key|auth_?key|비밀번호|암호$|인증키|서비스키/i;
  function scan(rootV) {
    const out = [];
    (function go(v, path) {
      if (out.length >= 2000) return;
      if (isObj(v)) { for (const [k, x] of v) go(x, [...path, k]); return; }
      if (isArr(v)) { v.forEach((x, i) => go(x, [...path, i])); return; }
      const s = plain(v), k = path[path.length - 1];
      if (!s) return;
      for (const [level, label, re] of RULES) if (re.test(s)) { out.push({ level, label, path, v }); return; }
      if (typeof k === 'string' && SECRET_KEY.test(k) && typeof v === 'string' && v.length >= 4) out.push({ level: 'high', label: '비밀값으로 보이는 키 이름', path, v });
    })(rootV, []);
    const o = { high: 0, mid: 1, low: 2 }; return out.sort((a, b) => o[a.level] - o[b.level]);
  }
  const mask = s => { s = plain(s); return s.length <= 4 ? '****' : s.slice(0, 2) + '*'.repeat(Math.min(s.length - 4, 12)) + s.slice(-2); };

  /* ── manifest.json 점검 (확장앱 V3 / 웹앱 PWA) ── */
  function manifest(v) {
    if (!isObj(v)) return null;
    const out = [], add = (level, msg, path = []) => out.push({ level, msg, path }), g = (...p) => get(v, p);
    if (v.has('manifest_version')) {
      if (g('manifest_version') !== 3) add('high', 'manifest_version은 3이어야 합니다. 크롬은 V2 확장앱을 더는 지원하지 않습니다', ['manifest_version']);
      const nm = g('name'), ver = g('version'), ds = g('description');
      if (!nm) add('high', 'name(이름)이 없습니다'); else if (nm.length > 75) add('mid', `이름이 ${nm.length}자입니다. 75자까지입니다`, ['name']);
      if (typeof ver !== 'string') add('high', 'version은 "1.0.0"처럼 문자로 적어야 합니다', v.has('version') ? ['version'] : []);
      else if (!/^\d+(\.\d+){0,3}$/.test(ver) || ver.split('.').some(x => +x > 65535 || /^0\d/.test(x))) add('high', `version "${ver}" 형식이 맞지 않습니다. 숫자와 점으로 4마디까지 쓸 수 있습니다`, ['version']);
      if (!ds) add('low', 'description(설명)이 없습니다. 스토어 등록 때 필요합니다'); else if (ds.length > 132) add('high', `설명이 ${ds.length}자입니다. 132자까지입니다`, ['description']);
      if (!g('icons')) add('mid', 'icons가 없습니다. 16·48·128 크기를 넣으세요'); else if (isObj(g('icons')) && !g('icons', '128')) add('mid', '128 크기 아이콘이 없습니다. 설치와 스토어에 쓰입니다', ['icons']);
      if (v.has('browser_action') || v.has('page_action')) add('high', 'browser_action·page_action은 action으로 바꿔야 합니다', [v.has('browser_action') ? 'browser_action' : 'page_action']);
      if (isObj(g('background')) && (g('background').has('scripts') || g('background').has('page'))) add('high', 'background는 service_worker 방식으로 바꿔야 합니다', ['background']);
      if (typeof g('content_security_policy') === 'string') add('high', 'content_security_policy는 객체(extension_pages)로 적어야 합니다', ['content_security_policy']);
      const pm = isArr(g('permissions')) ? g('permissions') : [], hp = isArr(g('host_permissions')) ? g('host_permissions') : [];
      pm.forEach((p, i) => typeof p === 'string' && /:\/\/|<all_urls>/.test(p) && add('high', `주소 권한 ${p}은 host_permissions로 옮겨야 합니다`, ['permissions', i]));
      hp.forEach((p, i) => /^(<all_urls>|\*:\/\/\*\/\*|https?:\/\/\*\/\*)$/.test(plain(p)) && add('mid', '모든 사이트 권한입니다. 스토어 심사가 길어질 수 있으니 필요한 주소만 적으세요', ['host_permissions', i]));
      return { kind: '크롬·웨일 확장앱', list: out };
    }
    if (v.has('start_url') || (v.has('display') && v.has('icons'))) {
      if (!g('name') && !g('short_name')) add('high', 'name이나 short_name이 필요합니다');
      if (!v.has('start_url')) add('mid', 'start_url이 없습니다');
      if (!['standalone', 'fullscreen', 'minimal-ui', 'window-controls-overlay'].includes(g('display'))) add('mid', 'display를 standalone으로 두어야 앱처럼 설치됩니다', v.has('display') ? ['display'] : []);
      const ic = isArr(g('icons')) ? g('icons') : [], has = s => ic.some(x => isObj(x) && plain(x.get('sizes')).split(' ').some(z => z === s || z === 'any'));
      if (!has('192x192')) add('mid', '192x192 아이콘이 없습니다', v.has('icons') ? ['icons'] : []);
      if (!has('512x512')) add('mid', '512x512 아이콘이 없습니다', v.has('icons') ? ['icons'] : []);
      if (!v.has('theme_color')) add('low', 'theme_color를 넣으면 창 색이 앱과 맞습니다');
      return { kind: '설치형 웹앱(PWA)', list: out };
    }
    return null;
  }

  /* ── 형식 규칙 ── */
  const okDate = s => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s); if (!m) return false; const d = new Date(Date.UTC(+m[1], m[2] - 1, +m[3])); d.setUTCFullYear(+m[1]); return d.getUTCMonth() === m[2] - 1 && d.getUTCDate() === +m[3]; };
  const FORMAT = {
    date: ['날짜 (2026-12-25)', okDate],
    'date-time': ['날짜와 시각', s => /^\d{4}-\d\d-\d\d[Tt ]([01]\d|2[0-3]):[0-5]\d:([0-5]\d|60)(\.\d+)?([Zz]|[+-]([01]\d|2[0-3]):?[0-5]\d)$/.test(s) && okDate(s.slice(0, 10))],
    email: ['이메일', s => /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(s)],
    uri: ['인터넷 주소', s => /^[a-z][a-z\d+.-]*:[^\s<>"{}|\\^`]+$/i.test(s) && (!/^https?:/i.test(s) || /^https?:\/\/[^\s/]+/i.test(s))],
    version: ['버전 (1.2.0)', s => /^\d+(\.\d+){1,3}$/.test(s)],
    phone: ['전화번호', s => /^(\+82[- ]?|0)\d{1,3}[- ]?\d{3,4}[- ]?\d{4}$/.test(s)],
  };
  const VER = '^\\d+(\\.\\d+){1,3}$', TEL = '^(\\+82[- ]?|0)\\d{1,3}[- ]?\\d{3,4}[- ]?\\d{4}$';
  const toN = v => v instanceof Num ? Number(v.raw) : v, isNum = v => typeof v === 'number' || v instanceof Num;
  const isInt = v => isNum(v) && Number.isInteger(toN(v)), chars = s => { let n = 0; for (const _ of s) n++; return n; };
  const rx = p => { try { return new RegExp(p, 'u'); } catch (_) { try { return new RegExp(p); } catch (e) { return null; } } };
  const noVal = v => v === undefined || v === null || v === '';

  /* 표의 열 규칙: {key, req, type:'string|number|integer|boolean|array|object', fmt, uniq, list:[], min, max, pat} */
  function inferRules(node) {
    const rowsV = [...node.values()].filter(isObj), tot = rowsV.length;
    return columns(node).map(c => {
      const vals = rowsV.map(r => r.get(c.key)).filter(v => !noVal(v)), ts = new Set(vals.map(typeOf)), r = { key: c.key, req: vals.length === tot };
      if (ts.size === 1) r.type = [...ts][0] === 'number' && vals.every(isInt) ? 'integer' : [...ts][0];
      if (r.type === 'string') r.fmt = Object.keys(FORMAT).find(f => vals.every(v => FORMAT[f][1](v))) || undefined;
      const set = new Set(vals.map(canon));
      if (vals.length > 1 && set.size === vals.length && r.type !== 'boolean' && !vals.some(isBox) && (IDS.slice(0, 10).includes(c.key) || /id$|번호$|코드$|_no$/i.test(c.key))) r.uniq = true;
      else if (r.type === 'string' && !r.fmt && set.size <= 12 && vals.length >= 6 && set.size * 2 <= vals.length && vals.every(v => v.length <= 40)) r.list = [...new Set(vals)];
      return r;
    });
  }
  function checkRules(node, rules, limit = 5000) {
    const out = [], uniq = rules.filter(r => r.uniq).map(r => [r, new Map()]), pats = new Map(rules.filter(r => r.pat).map(r => [r, rx(r.pat)]));
    let more = 0; const add = (k, key, msg) => { if (out.length < limit) out.push({ path: key === null ? [k] : [k, key], msg }); else more++; };
    for (const [k, row] of node.entries()) {
      if (!isObj(row)) { add(k, null, '객체가 아닌 행입니다'); continue; }
      for (const r of rules) {
        const v = row.get(r.key); if (noVal(v)) { if (r.req) add(k, r.key, '비어 있습니다'); continue; }
        const t = typeOf(v);
        if (r.type && (r.type === 'integer' ? !isInt(v) : t !== r.type)) { add(k, r.key, r.type === 'integer' ? `정수여야 합니다 (지금: ${t === 'number' ? '소수' : TYPE_KO[t]})` : `${TYPE_KO[r.type]} 형식이어야 합니다 (지금: ${TYPE_KO[t]})`); continue; }
        if (t === 'string') {
          if (r.fmt && FORMAT[r.fmt] && !FORMAT[r.fmt][1](v)) add(k, r.key, `${FORMAT[r.fmt][0]} 모양이 아닙니다`);
          if (r.pat && pats.get(r) && !pats.get(r).test(v)) add(k, r.key, '정한 글자 모양(정규식)과 다릅니다');
        }
        if (r.list && r.list.length && !r.list.includes(plain(v))) add(k, r.key, `허용한 값이 아닙니다 (${r.list.slice(0, 6).join(', ')}${r.list.length > 6 ? ' 등' : ''})`);
        const n = t === 'number' ? toN(v) : t === 'string' ? chars(v) : t === 'array' ? v.length : null, u = t === 'number' ? '' : t === 'string' ? '자' : '개';
        if (n !== null) { if (typeof r.min === 'number' && n < r.min) add(k, r.key, `${r.min}${u}보다 작습니다`); if (typeof r.max === 'number' && n > r.max) add(k, r.key, `${r.max}${u}보다 큽니다`); }
      }
      for (const [r, seen] of uniq) { const v = row.get(r.key); if (noVal(v)) continue; const s = canon(v); if (seen.has(s)) add(k, r.key, `${typeof seen.get(s) === 'number' ? seen.get(s) + 1 + '번째 행' : `'${seen.get(s)}'`}과 값이 겹칩니다`); else seen.set(s, k); }
    }
    out.more = more; return out;
  }
  function rulesToSchema(rules, kind, path) {
    const props = {};
    for (const r of rules) {
      const s = {}; if (r.type) s.type = r.type;
      if (r.fmt === 'version') s.pattern = VER; else if (r.fmt === 'phone') s.pattern = TEL; else if (r.fmt) s.format = r.fmt;
      if (r.pat) s.pattern ? s.allOf = [{ pattern: r.pat }] : s.pattern = r.pat;
      if (r.list && r.list.length) s.enum = r.type === 'number' || r.type === 'integer' ? r.list.map(guess) : r.type === 'boolean' ? r.list.map(guess) : r.list;
      const [a, b] = r.type === 'number' || r.type === 'integer' ? ['minimum', 'maximum'] : r.type === 'array' ? ['minItems', 'maxItems'] : ['minLength', 'maxLength'];
      if (typeof r.min === 'number') s[a] = r.min; if (typeof r.max === 'number') s[b] = r.max;
      if (r.req) { if (!r.type || r.type === 'string') s.not = { enum: ['', null] }; }
      props[r.key] = r.req || !Object.keys(s).length ? s : { anyOf: [{ enum: ['', null] }, s] };
    }
    const row = { type: 'object', properties: props, required: rules.filter(r => r.req).map(r => r.key) }, uq = rules.filter(r => r.uniq).map(r => r.key);
    let s = kind === 'dict' ? { type: 'object', additionalProperties: row } : { type: 'array', items: row };
    if (uq.length) s['x-unique'] = uq;
    if (path.every(k => typeof k === 'string')) for (const k of [...path].reverse()) s = { type: 'object', properties: { [k]: s }, required: [k] };
    return from({ $schema: 'https://json-schema.org/draft/2020-12/schema', ...s });
  }

  /* ── JSON Schema 검사 (2020-12 / draft-07 의 자주 쓰는 부분) ── */
  const SKIP = ['$dynamicRef', '$recursiveRef', 'unevaluatedProperties', 'unevaluatedItems', 'dependentSchemas'];
  function validate(rootV, schema, limit = 2000) {
    const out = [], skipped = new Set(); let more = 0;
    const KO = t => t === 'integer' ? '정수' : TYPE_KO[t] || t, is = (v, t) => t === 'integer' ? isInt(v) : typeOf(v) === t;
    const ref = r => {
      if (r === '#') return schema; if (!r.startsWith('#')) { skipped.add('바깥 스키마 ' + r); return true; }
      let s = schema; if (!r.startsWith('#/')) { let f; (function find(x) { if (f || !isBox(x)) return; if (isObj(x) && x.get('$anchor') === r.slice(1)) { f = x; return; } for (const y of x.values()) find(y); })(schema); if (f === undefined) throw Error('스키마 안에 ' + r + ' 가 없습니다'); return f; }
      for (let k of r.slice(2).split('/')) { try { k = decodeURIComponent(k); } catch (_) { } k = k.replace(/~1/g, '/').replace(/~0/g, '~'); s = isObj(s) ? s.get(k) : isArr(s) ? s[k] : undefined; }
      if (s === undefined) throw Error('스키마 안에 ' + r + ' 가 없습니다'); return s;
    };
    const test = (v, s, p, d) => { let bad = false; go(v, s, p, () => { bad = true; }, d); return !bad; };
    function go(v, s, p, say, d) {
      if (d > 300) throw Error('스키마가 끝없이 자기 자신을 가리킵니다');
      if (s === true) return; if (s === false) { say(p, '여기에 있으면 안 되는 값입니다'); return; } if (!isObj(s)) return;
      const g = k => s.get(k), n = k => isNum(g(k)) ? toN(g(k)) : undefined, t = typeOf(v); d++;
      for (const k of SKIP) if (s.has(k)) skipped.add(k);
      if (typeof g('$ref') === 'string') go(v, ref(g('$ref')), p, say, d);
      if (s.has('type')) { const L = [].concat(g('type')); if (!L.some(x => is(v, x))) { say(p, `${L.map(KO).join(' 또는 ')} 형식이어야 합니다 (지금: ${TYPE_KO[t]})`); return; } }
      if (isArr(g('enum')) && !g('enum').some(x => same(x, v))) say(p, `허용한 값이 아닙니다 (${g('enum').slice(0, 6).map(plain).join(', ')})`);
      if (s.has('const') && !same(g('const'), v)) say(p, `값이 ${plain(g('const'))} 이어야 합니다`);
      if (t === 'number') {
        const x = toN(v), m = n('multipleOf');
        if (x < n('minimum')) say(p, `${n('minimum')} 이상이어야 합니다`); if (x > n('maximum')) say(p, `${n('maximum')} 이하여야 합니다`);
        if (x <= n('exclusiveMinimum')) say(p, `${n('exclusiveMinimum')}보다 커야 합니다`); if (x >= n('exclusiveMaximum')) say(p, `${n('exclusiveMaximum')}보다 작아야 합니다`);
        if (m) { const q = x / m; if (Math.abs(q - Math.round(q)) > 1e-9 * Math.max(1, Math.abs(q))) say(p, `${m}의 배수여야 합니다`); }
      } else if (t === 'string') {
        const x = chars(v); if (x < n('minLength')) say(p, `${n('minLength')}자 이상이어야 합니다`); if (x > n('maxLength')) say(p, `${n('maxLength')}자 이하여야 합니다`);
        if (typeof g('pattern') === 'string') { const r = rx(g('pattern')); if (!r) skipped.add('잘못된 정규식'); else if (!r.test(v)) say(p, `정한 글자 모양과 다릅니다 (${g('pattern')})`); }
        const f = g('format'); if (f === 'uri' || f === 'date' || f === 'date-time' || f === 'email') { if (!FORMAT[f][1](v)) say(p, `${FORMAT[f][0]} 모양이 아닙니다`); } else if (f) skipped.add('format: ' + f);
      } else if (t === 'array') {
        if (v.length < n('minItems')) say(p, `${n('minItems')}개 이상 있어야 합니다`); if (v.length > n('maxItems')) say(p, `${n('maxItems')}개까지만 있어야 합니다`);
        if (g('uniqueItems') === true && new Set(v.map(normal)).size < v.length) say(p, '겹치는 항목이 있습니다');
        const pre = isArr(g('prefixItems')) ? g('prefixItems') : isArr(g('items')) ? g('items') : [], rest = isArr(g('items')) ? g('additionalItems') : g('items');
        v.forEach((x, i) => { if (i < pre.length) go(x, pre[i], [...p, i], say, d); else if (rest !== undefined) go(x, rest, [...p, i], say, d); });
        if (s.has('contains')) { const c = v.filter((x, i) => test(x, g('contains'), [...p, i], d)).length, a = n('minContains') ?? 1; if (c < a) say(p, `조건에 맞는 항목이 ${a}개 이상 있어야 합니다`); if (c > n('maxContains')) say(p, `조건에 맞는 항목이 ${n('maxContains')}개를 넘습니다`); }
      } else if (t === 'object') {
        if (isArr(g('required'))) for (const k of g('required')) if (!v.has(k)) say(p, `필수 항목 '${k}'이(가) 없습니다`);
        if (v.size < n('minProperties')) say(p, `항목이 ${n('minProperties')}개 이상이어야 합니다`); if (v.size > n('maxProperties')) say(p, `항목이 ${n('maxProperties')}개까지여야 합니다`);
        if (isObj(g('dependentRequired'))) for (const [k, L] of g('dependentRequired')) if (v.has(k)) for (const q of L) if (!v.has(q)) say(p, `'${k}'이(가) 있으면 '${q}'도 있어야 합니다`);
        const pr = isObj(g('properties')) ? g('properties') : null, pp = isObj(g('patternProperties')) ? [...g('patternProperties')].map(([k, x]) => [rx(k), x]) : [];
        for (const [k, x] of v) { let hit = false; if (pr && pr.has(k)) { hit = true; go(x, pr.get(k), [...p, k], say, d); } for (const [r, y] of pp) if (r && r.test(k)) { hit = true; go(x, y, [...p, k], say, d); } if (!hit && s.has('additionalProperties')) { if (g('additionalProperties') === false) say([...p, k], '정하지 않은 항목입니다'); else go(x, g('additionalProperties'), [...p, k], say, d); } if (s.has('propertyNames') && !test(k, g('propertyNames'), p, d)) say([...p, k], '키 이름이 규칙과 다릅니다'); }
      }
      if (isArr(g('x-unique')) && isBox(v)) for (const key of g('x-unique')) { const seen = new Set(); for (const [k, r] of v.entries()) if (isObj(r) && !noVal(r.get(key))) { const c = canon(r.get(key)); if (seen.has(c)) say([...p, k, key], '값이 겹칩니다'); seen.add(c); } }
      if (isArr(g('allOf'))) for (const x of g('allOf')) go(v, x, p, say, d);
      if (isArr(g('anyOf')) && !g('anyOf').some(x => test(v, x, p, d))) { let best = null; for (const x of g('anyOf')) { const e = []; go(v, x, p, (a, b) => e.push([a, b]), d); if (!best || e.length < best.length || (e.length === best.length && e[0][0].length > best[0][0].length)) best = e; } const real = g('anyOf').length === 2 && isObj(g('anyOf')[0]) && isArr(g('anyOf')[0].get('enum')) ? (() => { const e = []; go(v, g('anyOf')[1], p, (a, b) => e.push([a, b]), d); return e; })() : null; if (real) real.forEach(e => say(...e)); else say(p, `허용한 모양 중 어느 것에도 맞지 않습니다${best ? ` (가장 가까운 것: ${best[0][1]})` : ''}`); }
      if (isArr(g('oneOf'))) { const c = g('oneOf').filter(x => test(v, x, p, d)).length; if (c !== 1) say(p, c ? '여러 모양에 동시에 맞습니다. 하나에만 맞아야 합니다' : '허용한 모양 중 어느 것에도 맞지 않습니다'); }
      if (s.has('not') && test(v, g('not'), p, d)) say(p, noVal(v) ? '비어 있습니다' : '금지한 모양의 값입니다');
      if (s.has('if')) { const b = test(v, g('if'), p, d) ? 'then' : 'else'; if (s.has(b)) go(v, g(b), p, say, d); }
    }
    go(rootV, schema, [], (path, msg) => { if (out.length < limit) out.push({ path, msg }); else more++; }, 0);
    out.more = more; out.skipped = [...skipped]; return out;
  }
  const normal = v => isObj(v) ? '{' + [...v].map(([k, x]) => JSON.stringify(k) + ':' + normal(x)).sort().join(',') + '}' : isArr(v) ? '[' + v.map(normal).join(',') + ']' : v instanceof Num && /[.eE]/.test(v.raw) ? String(Number(v.raw)) : v instanceof Num && v.raw === '-0' ? '0' : prim(v);
  const same = (a, b) => normal(a) === normal(b);

  /* ── 합치기 ── parts: [{name, value}] */
  const listOf = v => isArr(v) ? v : [v];
  function mergeList(parts, o = {}) {
    let L = []; for (const p of parts) for (const r of listOf(p.value)) L.push(o.src && isObj(r) ? new Map([...r, [o.src, p.name]]) : r);
    let dup = 0; if (o.dedupe) { const seen = new Set(); L = L.filter(r => { const c = canon(isObj(r) && o.src ? new Map([...r].filter(([k]) => k !== o.src)) : r); if (seen.has(c)) { dup++; return false; } seen.add(c); return true; }); }
    return { value: L, note: dup ? `똑같은 항목 ${dup}개를 뺐습니다` : '' };
  }
  function mergeBy(parts, key, fill) {
    const out = [], at = new Map(); let upd = 0, conf = 0;
    parts.forEach(p => { for (const r of listOf(p.value)) {
      const id = isObj(r) && !noVal(r.get(key)) ? canon(r.get(key)) : null;
      if (id === null || !at.has(id)) { if (id !== null) at.set(id, out.length); out.push(r); continue; }
      const o = out[at.get(id)], m = new Map(o); let ch = false;
      for (const [k, v] of r) { if (m.has(k) && canon(m.get(k)) === canon(v)) continue; if (noVal(m.get(k))) { if (!noVal(v) || !m.has(k)) { m.set(k, v); ch = true; } } else if (!noVal(v)) { conf++; if (!fill) { m.set(k, v); ch = true; } } }
      if (ch) { out[at.get(id)] = m; upd++; }
    } });
    return { value: out, note: `같은 ${key}끼리 합쳐 ${upd}개 행을 채웠습니다${conf ? `. 서로 다른 값 ${conf}곳은 ${fill ? '앞' : '뒤'} 파일 것을 썼습니다` : ''}` };
  }
  function mergeDeep(a, b) {
    if (isObj(a) && isObj(b)) { const m = new Map(a); for (const [k, v] of b) m.set(k, m.has(k) ? mergeDeep(m.get(k), v) : v); return m; }
    if (isArr(a) && isArr(b)) { const id = idKey(a, b); if (id) { const m = new Map(a.map(r => [canon(r.get(id)), r])); for (const r of b) { const k = canon(r.get(id)); m.set(k, m.has(k) ? mergeDeep(m.get(k), r) : r); } return [...m.values()]; } const s = new Set(a.map(canon)); return [...a, ...b.filter(x => !s.has(canon(x)))]; }
    return b;
  }
  const commonKeys = parts => { const L = parts.map(p => { const r = listOf(p.value).filter(isObj); const s = new Set(); r.slice(0, 200).forEach(x => { for (const [k, v] of x) if (!isBox(v)) s.add(k); }); return s; }); return L.length ? [...L[0]].filter(k => L.every(s => s.has(k))).sort((a, b) => (IDS.indexOf(a) + 1 || 99) - (IDS.indexOf(b) + 1 || 99)) : []; };

  /* ── 일괄 변환 ── */
  const prune = v => { let n = 0; const go = v => isObj(v) ? new Map([...v].map(([k, x]) => [k, go(x)]).filter(([, x]) => !(x === null || x === '') || (n++, false))) : isArr(v) ? v.map(go) : v; return { value: go(v), n }; };
  function convertFile(name, buf, o) { // o: {to, indent:'keep'|문자, repair, sort, prune}
    const { text, enc } = decode(buf), notes = []; if (enc !== 'UTF-8') notes.push(`${enc}를 UTF-8로`);
    let d = { ...detect(text), fmt: 'json', pre: '', post: '' };
    if (/\.(csv|tsv)$/i.test(name)) { d.value = fromCSV(text); d.indent = '  '; d.eol = '\n'; d.bom = false; notes.push(`표 ${d.value.length}행`); }
    else { const t = text.replace(/\r\n/g, '\n'); try { Object.assign(d, read(t, name)); } catch (e) { if (!o.repair || !(e instanceof JErr)) throw e; const r = parse(t, 'repair'); if (!isBox(r.value)) throw e; d.value = r.value; d.indent = d.indent || '  '; notes.push(`${r.fixes.reduce((a, f) => a + f[1], 0)}곳 복구`); } }
    if (o.prune) { const r = prune(d.value); d.value = r.value; if (r.n) notes.push(`빈 값 ${r.n}개 제거`); } if (o.sort) { d.value = sortKeys(d.value); notes.push('키 정렬'); }
    if (o.indent !== 'keep') d.indent = o.indent; const stem = name.replace(/\.[^./]+$/, '');
    if (o.to === 'csv') { const L = tables(d.value), T = L.length && bestTable(L); if (!T) throw Error('표로 바꿀 목록이 없습니다'); const N = get(d.value, T.path), c = T.kind === 'list' ? null : columns(N).map(x => x.key), dict = T.kind === 'dict'; if (T.path.length) notes.push(`${T.path.join(' › ')} 목록`); return { name: stem + '.csv', text: '\uFEFF' + toCSV([...(dict ? ['키'] : []), ...(c || ['값'])], [...N.entries()].map(([k, r]) => [...(dict ? [k] : []), ...(c ? c.map(x => isObj(r) ? r.get(x) : undefined) : [r])])), notes }; }
    if (o.to === 'jsonl') { const L = isArr(d.value) ? d.value : (() => { const T = bestTable(tables(d.value).filter(t => t.kind !== 'dict')); if (!T) throw Error('한 줄씩 나눌 목록이 없습니다'); return get(d.value, T.path); })(); return { name: stem + '.jsonl', text: L.map(x => write(x, '')).join('\n') + '\n', notes }; }
    if (o.to === 'js') return { name: stem + '.js', text: `const DATA = ${write(d.value, d.indent)};\n`, notes };
    if (o.to === 'json') { d.fmt = 'json'; d.pre = d.post = ''; return { name: stem + '.json', text: dump(d.value, d), notes }; }
    return { name: /\.(csv|tsv)$/i.test(name) ? stem + '.json' : name, text: dump(d.value, d), notes };
  }

  /* ── ZIP (압축 없이 묶기) ── files: [{name, parts:[Uint8Array|Blob], size, crc}] */
  const CRC = (() => { const t = new Int32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 8; k--;) c = c & 1 ? c >>> 1 ^ 0xEDB88320 : c >>> 1; t[i] = c; } return t; })();
  const crc = (u, c = -1) => { for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ c >>> 8; return c; };
  function zipParts(files, now = new Date()) {
    const E = new TextEncoder(), out = [], cen = []; let off = 0; const dt = (now.getFullYear() - 1980) << 9 | (now.getMonth() + 1) << 5 | now.getDate(), tm = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1;
    const used = new Set();
    for (const f of files) {
      let nm = f.name; for (let i = 2; used.has(nm); i++) nm = f.name.replace(/(\.[^./]*)?$/, `_${i}$1`); used.add(nm);
      const n = E.encode(nm), h = (sig, extra) => { const b = new DataView(new ArrayBuffer(sig === 0x04034b50 ? 30 : 46)); let o = 0; const w2 = x => { b.setUint16(o, x, true); o += 2; }, w4 = x => { b.setUint32(o, x >>> 0, true); o += 4; }; w4(sig); if (extra !== undefined) w2(20); w2(20); w2(0x800); w2(0); w2(tm); w2(dt); w4(f.crc); w4(f.size); w4(f.size); w2(n.length); w2(0); if (extra !== undefined) { w2(0); w2(0); w2(0); w4(0); w4(extra); } return new Uint8Array(b.buffer); };
      cen.push(h(0x02014b50, off), n); out.push(h(0x04034b50), n, ...f.parts); off += 30 + n.length + f.size;
    }
    const cs = cen.reduce((a, x) => a + x.length, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cs, true); e.setUint32(16, off, true);
    if (off + cs > 4294967295) throw Error('ZIP은 4GB까지만 만들 수 있습니다');
    return [...out, ...cen, new Uint8Array(e.buffer)];
  }
  const zipText = files => zipParts(files.map(f => { const u = new TextEncoder().encode(f.text); return { name: f.name, parts: [u], size: u.length, crc: ~crc(u) }; }));

  function stats(v) {
    const t = { string: 0, number: 0, boolean: 0, null: 0, object: 0, array: 0 }; let depth = 0;
    (function go(v, d) { t[typeOf(v)]++; if (d > depth) depth = d; if (isObj(v)) for (const x of v.values()) go(x, d + 1); else if (isArr(v)) for (const x of v) go(x, d + 1); })(v, 0);
    return { types: t, depth, total: Object.values(t).reduce((a, b) => a + b) };
  }

  const JX = { Num, JErr, isObj, isArr, isBox, size, typeOf, TYPE_KO, mkNum, isNumText, parse, read, write, dump, detect, decode, clone, from, canon, equal, get, plain, guess, convert, pathText, cmp, sortKeys, tables, bestTable, columns, toCSV, toMD, fromCSV, query, diff, scan, mask, manifest, stats, FORMAT, inferRules, checkRules, rulesToSchema, validate, idKey, mergeList, mergeBy, mergeDeep, commonKeys, prune, convertFile, crc, zipParts, zipText };
  if (typeof module !== 'undefined' && module.exports) module.exports = JX; else root.JX = JX;
})(typeof self !== 'undefined' ? self : this);
