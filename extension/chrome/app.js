{
const J = window.JX, $ = s => document.querySelector(s), { isObj, isArr, isBox, size, typeOf, TYPE_KO, get, plain, pathText } = J;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cut = (s, n) => s.length > n ? s.slice(0, n) + '…' : s, num = n => n.toLocaleString('ko-KR');
const framed = (() => { try { return self.top !== self; } catch (_) { return true; } })();
const vTree = $('#vTree'), vTable = $('#vTable'), vText = $('#vText'), pad = vTree.firstElementChild, sub = $('#sub'), side = $('#side');
const RH = () => matchMedia('(pointer:coarse)').matches ? 44 : 32;
let docs = [], cur = null, seq = 1, open = new WeakSet(), editing = null, downloads = null;
self.claude?.use?.('downloads').then(d => downloads = d).catch(() => { });

/* ── 문서 ── */
const SAMPLE = `{
  "제목": "내가 만든 앱 목록 (견본 데이터)",
  "수정일": "2026-12-25",
  "대표색": "#ffd84a",
  "앱": [
    {"id": 1, "이름": "지원사업 달력", "분류": "업무", "버전": "1.4.0", "공개": true, "사용자수": 128, "주소": "https://example.com/calendar", "태그": ["공고", "마감일"]},
    {"id": 2, "이름": "동네 맛집 지도", "분류": "생활", "버전": "2.0.1", "공개": true, "사용자수": 342, "주소": "https://example.com/food", "태그": ["지도", "메모"]},
    {"id": 3, "이름": "수수료 계산기", "분류": "업무", "버전": "1.1.0", "공개": true, "사용자수": 75, "주소": "https://example.com/fee", "태그": ["계산"]},
    {"id": 4, "이름": "걷기 기록장", "분류": "생활", "버전": "0.9.2", "공개": false, "사용자수": 0, "주소": "", "태그": ["GPS", "사진"]},
    {"id": 5, "이름": "문서 변환기", "분류": "도구", "버전": "3.2.0", "공개": true, "사용자수": 519, "주소": "https://example.com/convert", "태그": ["PDF", "한글"]},
    {"id": 6, "이름": "환율 계산기", "분류": "도구", "버전": "1.0.3", "공개": true, "사용자수": 210, "주소": "https://example.com/fx", "태그": []}
  ],
  "설정": {
    "비밀번호": "sample-1234",
    "문의": "hello@example.com",
    "하루한도": 1000,
    "백업폴더": null
  }
}
`;
function newDoc(name, text, o = {}) {
  const d = { id: Date.now().toString(36) + seq++, name, enc: 'UTF-8', handle: null, mtime: 0, past: [], future: [], sel: [], mode: 'tree', tb: null, err: null, fixes: [], dups: [], root: null, ...J.detect(text), fmt: 'json', pre: '', post: '', ...o };
  load(d, text); d.savedRoot = o.unsaved ? null : d.root; d.savedInd = d.indent;
  return d;
}
function load(d, text) {
  d.src = text;
  try {
    const r = J.read(text.replace(/\r\n/g, '\n'), d.name);
    Object.assign(d, { root: r.value, fmt: r.fmt, pre: r.pre, post: r.post, dups: r.dups, fixes: r.fixes, err: null });
    openSome(d.root);
    if (isArr(d.root) && d.root.length > 3 && d.root.every(isObj)) d.mode = 'table';
  } catch (e) { d.err = asErr(e); d.mode = 'text'; d.root = null; }
}
const asErr = e => e instanceof J.JErr ? e : new J.JErr(e instanceof RangeError ? '너무 깊게 겹친 구조라 읽을 수 없습니다' : '읽는 중 문제가 생겼습니다: ' + e.message, 0);
function openSome(root) { // 첫 화면에 40줄쯤 보이도록 펼침
  if (!isBox(root)) return; open.add(root); let n = size(root), q = [root];
  while (q.length) { const v = q.shift(); for (const x of isObj(v) ? v.values() : v.slice(0, 50)) if (isBox(x) && size(x) && n + size(x) <= 40) { open.add(x); n += size(x); q.push(x); } if (n > 40) break; }
}
function carry(a, b) { // 텍스트로 고친 뒤에도 펼친 상태 유지
  if (!isBox(a) || !isBox(b) || !open.has(a)) return; open.add(b);
  if (isObj(a) && isObj(b)) { for (const [k, x] of a) carry(x, b.get(k)); } else if (isArr(a) && isArr(b)) a.forEach((x, i) => carry(x, b[i]));
}
const dirty = d => d.big || d.savedRoot === undefined ? false : d.root !== d.savedRoot || d.indent !== d.savedInd || !!d.textDirty;
function addDoc(d) { docs.push(d); show(d); persist(d); }
function show(d) { finishEdit(); cur = d; hideMenu(); if (!side.hidden) closeSide(); renderAll(); }

/* ── 고치기: 바뀐 길만 복사해 되돌리기를 가볍게 ── */
const copy = v => { const c = isObj(v) ? new Map(v) : v.slice(); if (open.has(v)) open.add(c); return c; };
function upd(root, path, fn, i = 0) {
  if (i === path.length) return fn(root);
  const c = copy(root), k = path[i], x = upd(isObj(c) ? c.get(k) : c[k], path, fn, i + 1);
  isObj(c) ? c.set(k, x) : c[k] = x; return c;
}
function commit(root, sel, keepView) {
  const d = cur; if (root === d.root) return; $('#toast').hidden = true;
  d.past.push({ root: d.root, sel: d.sel }); if (d.past.length > 300) d.past.shift();
  d.future = []; d.root = root; if (sel) d.sel = sel; if (d.tb && !keepView) d.tb.view = null;
  persist(d); renderAll();
  if (!side.hidden && side.dataset.p === 'rule' && d.mode !== 'text') { if (d.tb?.only && !keepView) d.tb.only = undefined; clearTimeout(chk); chk = setTimeout(() => { if (cur === d && !editing && !side.hidden && side.dataset.p === 'rule') rulePanel(); }, 250); }
}
let chk = 0;
const setVal = (p, v, keep) => commit(upd(cur.root, p, () => v), null, keep);
const par = p => p.slice(0, -1), last = p => p[p.length - 1];
const delAt = (root, p) => p.length ? upd(root, par(p), v => { const c = copy(v); isObj(c) ? c.delete(last(p)) : c.splice(last(p), 1); return c; }) : null;
function insAt(root, pp, at, key, val) {
  return upd(root, pp, v => {
    if (isArr(v)) { const c = copy(v); c.splice(at, 0, val); return c; }
    const e = [...v]; e.splice(at, 0, [key, val]); const c = new Map(e); if (open.has(v)) open.add(c); return c;
  });
}
const freeKey = (m, k) => { if (!m.has(k)) return k; let i = 2; while (m.has(k + i)) i++; return k + i; };
function renameAt(root, p, nk) { return upd(root, par(p), v => { const c = new Map([...v].map(([k, x]) => [k === last(p) ? nk : k, x])); if (open.has(v)) open.add(c); return c; }); }
const blank = v => isObj(v) ? new Map([...v].map(([k, x]) => [k, blank(x)])) : { string: '', number: 0, boolean: false, null: null, array: [] }[typeOf(v)];
const posIn = (v, k) => isArr(v) ? k : [...v.keys()].indexOf(k);
function undo(back) {
  if (!cur || cur.big) return;
  $('#toast').hidden = true;
  if (cur.mode === 'text') { back ? cur.cm.undo() : cur.cm.redo(); return; }
  const a = back ? cur.past : cur.future, b = back ? cur.future : cur.past; if (!a.length) return;
  finishEdit(); b.push({ root: cur.root, sel: cur.sel }); const s = a.pop(); cur.root = s.root; cur.sel = s.sel; if (cur.tb) cur.tb.view = null; persist(cur); renderAll();
}

/* ── 화면 전체 ── */
function renderAll() {
  if (!cur) { docs.length ? cur = docs[0] : cur = null; }
  const d = cur;
  $('#tabs').innerHTML = docs.map(x => `<div class="${x === d ? 'on' : ''}"><button role="tab" aria-selected="${x === d}" data-id="${x.id}" class="${dirty(x) ? 'dot' : ''}" title="${esc(x.name)}">${esc(x.name)}</button><button class="x" data-x="${x.id}" aria-label="${esc(x.name)} 닫기">×</button></div>`).join('');
  document.querySelectorAll('#modes button').forEach(b => { b.setAttribute('aria-pressed', !!d && b.dataset.m === d.mode); b.disabled = !d || !!d.big; });
  for (const id of ['bSave', 'bFind', 'bDiff', 'bScan', 'bSum', 'bTidy', 'bRule', 'fInd']) $('#' + id).disabled = !d || !!d.big; vBig.hidden = !d?.big; sub.onclick = null;
  vTree.hidden = d && d.mode !== 'tree'; vTable.hidden = !d || d.mode !== 'table'; vText.hidden = !d || d.mode !== 'text';
  if (!d) { sub.hidden = true; pad.style.height = 'auto'; pad.innerHTML = '<div class="empty"><b>열린 파일이 없습니다</b>파일을 끌어다 놓거나 위의 열기를 누르세요. 복사한 내용은 이 화면에 그대로 붙여넣어도 열립니다.</div>'; $('#fPath').textContent = ''; $('#fInfo').textContent = ''; $('#fEnc').textContent = ''; $('#bUndo').disabled = $('#bRedo').disabled = true; return; }
  if (d.big) { renderBig(); $('#bUndo').disabled = $('#bRedo').disabled = true; $('#fPath').textContent = ''; $('#fInd').hidden = true; $('#fInfo').textContent = `${mb(d.big.size)}, 보기 전용`; $('#fEnc').textContent = d.enc; return; }
  if (d.mode === 'tree') renderTree(true); else if (d.mode === 'table') renderTable(true); else renderText();
  renderSub(); status();
}
function status() {
  const d = cur; if (!d) return;
  $('#bUndo').disabled = d.mode === 'text' ? !d.cm?.historySize().undo : !d.past.length;
  $('#bRedo').disabled = d.mode === 'text' ? !d.cm?.historySize().redo : !d.future.length;
  $('#fPath').textContent = d.mode === 'text' ? '' : pathText(d.sel);
  $('#fInfo').textContent = d.err ? '오류 있음' : isBox(d.root) ? `${TYPE_KO[typeOf(d.root)]} ${num(size(d.root))}개` : TYPE_KO[typeOf(d.root)];
  $('#fInd').value = d.indent; $('#fInd').hidden = d.fmt === 'jsonl';
  $('#fEnc').textContent = [d.enc + (d.enc !== 'UTF-8' ? ' → 저장은 UTF-8' : ''), d.eol === '\r\n' ? '윈도우 줄바꿈' : '', d.fmt === 'js' ? 'JS 데이터 파일' : d.fmt === 'jsonl' ? 'JSON Lines' : '', d.gh ? `GitHub ${d.gh.repo}` : ''].filter(Boolean).join(' · ');
  const tab = $(`#tabs [data-id="${d.id}"]`); tab && tab.classList.toggle('dot', dirty(d));
}

/* ── 트리 ── */
let rows = [];
function flatten(root) {
  rows = [{ v: root, k: null, d: 0, up: null }];
  (function go(v, up, d) { if (!isBox(v) || !open.has(v)) return; if (isObj(v)) for (const [k, x] of v) { const r = { v: x, k, d, up }; rows.push(r); go(x, r, d + 1); } else for (let i = 0; i < v.length; i++) { const r = { v: v[i], k: i, d, up }; rows.push(r); go(v[i], r, d + 1); } })(root, rows[0], 1);
}
const pathOf = r => { const p = []; for (; r.up; r = r.up) p.unshift(r.k); return p; };
const samePath = (a, b) => a.length === b.length && a.every((k, i) => k === b[i]);
const rowIndex = path => { let i = 0; for (let depth = 0; depth < path.length; depth++) { const up = rows[i]; let j = i + 1; while (j < rows.length && !(rows[j].up === up && rows[j].k === path[depth])) { if (rows[j].d <= up.d) return -1; j++; } if (j >= rows.length) return -1; i = j; } return i; };
function peek(v) { // 접힌 객체의 한 줄 설명
  if (isArr(v)) return v.length && !v.some(isBox) ? cut(v.slice(0, 8).map(plain).join(', '), 80) : '';
  for (const k of ['name', 'title', '이름', '제목', '명칭', 'id']) { const x = v.get(k); if (x !== undefined && !isBox(x) && plain(x)) return cut(plain(x), 60); }
  for (const x of v.values()) if (typeof x === 'string' && x) return cut(x, 60); return '';
}
function valHTML(v) {
  if (isBox(v)) return `<span class="m">${isArr(v) ? `[${num(v.length)}]` : `{${num(v.size)}}`}${open.has(v) && size(v) ? '' : ' ' + esc(peek(v))}</span>`;
  const t = typeOf(v), s = plain(v);
  if (t === 'string') return `<span class="v string">${/^#([\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/i.test(s) ? `<span class="sw" style="background:${s}"></span>` : ''}${s === '' ? '<i style="opacity:.55">빈 문자</i>' : esc(cut(s.replace(/\n/g, ' ↵ '), 400))}</span>${/^https?:\/\/\S+$/.test(s) ? `<a class="go" href="${esc(s)}" target="_blank" rel="noopener">열기</a>` : ''}`;
  return `<span class="v ${t}">${v === null ? 'null' : esc(s)}</span>${t === 'number' && /^1[5-9]\d{8}(\d{3})?$/.test(s) ? `<span class="m">${new Date(s.length > 10 ? +s : s * 1000).toLocaleString('ko-KR')}</span>` : ''}`;
}
function renderTree(fresh) {
  if (editing && !fresh) return; const d = cur, h = RH(); if (!d || d.mode !== 'tree') return;
  if (fresh) { finishEdit(); flatten(d.root); pad.style.height = rows.length * h + 24 + 'px'; }
  const a = Math.max(0, Math.floor(vTree.scrollTop / h) - 8), b = Math.min(rows.length, a + Math.ceil((vTree.clientHeight || 600) / h) + 18), selI = selRow();
  let s = '';
  for (let i = a; i < b; i++) {
    const r = rows[i], box = isBox(r.v), o = box && open.has(r.v);
    s += `<div class="r${i === selI ? ' sel' : ''}" data-i="${i}" role="treeitem" aria-level="${r.d + 1}" ${box ? `aria-expanded="${o}"` : ''} style="top:${i * h}px;padding-inline-start:${6 + Math.min(r.d, 14) * 18}px">${box && size(r.v) ? `<button class="tg" tabindex="-1" aria-label="${o ? '접기' : '펼치기'}">${o ? '▼' : '▶'}</button>` : '<span class="tg"></span>'}${r.up ? `<span class="k${isArr(r.up.v) ? ' ix' : ''}">${esc(r.k)}</span>${isArr(r.up.v) ? '' : ':'}` : '<span class="k ix">전체</span>'}${valHTML(r.v)}<button class="mo" tabindex="-1">메뉴</button></div>`;
  }
  pad.innerHTML = s;
}
const selRow = () => { const i = rowIndex(cur.sel); if (i < 0 && cur.sel.length) { cur.sel = par(cur.sel); return selRow(); } return i; };
function reveal(path) { // 경로까지 펼치고 보여주기
  finishEdit(); while (path.length && get(cur.root, path) === undefined) path = par(path);
  let v = cur.root; for (const k of path) { open.add(v); v = isObj(v) ? v.get(k) : v[k]; }
  cur.sel = path; renderAll(); const y = rowIndex(path) * RH();
  if (y < vTree.scrollTop || y > vTree.scrollTop + vTree.clientHeight - RH() * 2) { vTree.scrollTop = y - vTree.clientHeight / 3; renderTree(); }
}
function jump(path) { if (cur.mode !== 'tree' && !setMode('tree')) return; reveal(path); }
function toggle(i, all) {
  const v = rows[i].v; if (!isBox(v)) return; const on = !open.has(v);
  const deep = (x, n = { c: 0 }) => { if (!isBox(x) || n.c++ > 50000) return; on ? open.add(x) : open.delete(x); for (const y of isObj(x) ? x.values() : x) deep(y, n); };
  all ? deep(v) : on ? open.add(v) : open.delete(v); renderTree(true); status();
}
/* 제자리 입력칸: 한글 조합 중 Enter 는 무시 */
function inlineEdit(cell, text, done, keys = {}) {
  finishEdit(); const inp = document.createElement('input'); inp.value = text; inp.setAttribute('aria-label', '값 고치기'); inp.spellcheck = false;
  const w = Math.max(cell.clientWidth, 160); cell.classList.add('ed'); cell.replaceChildren(inp); if (!cell.classList.contains('c')) { cell.style.flex = '1 1 auto'; inp.style.width = `min(100%, max(${w}px, ${Math.min(text.length + 4, 70)}ch))`; }
  let over = false;
  const end = (save, nav) => { if (over) return; over = true; editing = null; if (save && inp.value !== text) done(inp.value); else renderAll(); nav && nav(); };
  editing = { end, y: (cur.mode === 'tree' ? vTree : vTable).scrollTop };
  inp.onkeydown = e => {
    e.stopPropagation(); if (e.isComposing) return;
    if (e.key === 'Escape') end(false); else if (e.key === 'Enter') { e.preventDefault(); end(true, keys.enter || (() => vTree.focus())); } else if (e.key === 'Tab') { e.preventDefault(); end(true, e.shiftKey ? keys.back : keys.tab); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); end(true); save(); }
  };
  inp.onblur = () => end(true); inp.focus({ preventScroll: true }); inp.select();
}
const finishEdit = () => { if (editing) { const e = editing; e.end(true); } };
const typed = (old, s) => { const t = typeOf(old); return t === 'string' ? s : t === 'number' ? (J.isNumText(s.trim()) ? J.mkNum(s.trim()) : s) : J.guess(s); };
function editVal(i) {
  const r = rows[i], p = pathOf(r), v = r.v; if (isBox(v)) return toggle(i);
  if (typeof v === 'boolean') return setVal(p, !v);
  if (typeof v === 'string' && (v.length > 90 || v.includes('\n'))) return bigEdit(p, v);
  const el = pad.querySelector(`[data-i="${i}"] .v`); el && inlineEdit(el, v === null ? '' : plain(v), s => setVal(p, typed(v, s)));
}
function editKey(i) {
  const r = rows[i]; if (!r.up || isArr(r.up.v)) return; const p = pathOf(r), el = pad.querySelector(`[data-i="${i}"] .k`);
  el && inlineEdit(el, r.k, s => { if (get(cur.root, par(p)).has(s)) { toast(`'${s}' 키가 이미 있습니다`); renderAll(); return; } commit(renameAt(cur.root, p, s), [...par(p), s]); });
}
function bigEdit(p, v, keep) {
  const box = isBox(v);
  dlg(box ? '내용 고치기 (JSON)' : '긴 문자 고치기', `<p style="font-family:var(--mono);font-size:13px">${esc(pathText(p))}</p><textarea id="bigT" spellcheck="false"></textarea><p id="bigN" style="color:var(--sub);font-size:14px"></p>`, [['취소'], ['적용', () => {
    const s = $('#bigT').value; if (!box) { setVal(p, s, keep); return; }
    try { const nv = J.parse(s).value; carry(v, nv); setVal(p, nv, keep); } catch (e) { $('#bigN').textContent = e.message; return false; }
  }]]);
  const t = $('#bigT'), n = () => $('#bigN').textContent = `${num(t.value.length)}자`; t.value = box ? J.write(v) : v; t.oninput = n; n(); t.focus();
}
function addItem(pp, at) { // 상자 안 at 위치에 새 항목
  const v = get(cur.root, pp), o = isObj(v), k = o ? freeKey(v, '새 키') : at, nb = isArr(v) && v.length ? blank(v[Math.max(0, at - 1)]) : '';
  if (isBox(nb)) open.add(nb); open.add(v); commit(insAt(cur.root, pp, at, k, nb), [...pp, k]);
  reveal([...pp, k]); const i = rowIndex([...pp, k]); if (i >= 0) o ? editKey(i) : !isBox(nb) && typeof nb !== 'boolean' && editVal(i);
}
function move(p, by) {
  const v = get(cur.root, par(p)), i = posIn(v, last(p)), j = i + by; if (j < 0 || j >= size(v)) return;
  const e = [...v]; const [x] = e.splice(i, 1); e.splice(j, 0, x); const c = isObj(v) ? new Map(e) : e; if (open.has(v)) open.add(c);
  commit(upd(cur.root, par(p), () => c), isObj(v) ? p : [...par(p), j]);
}
function rowMenu(i, at) {
  const r = rows[i], p = pathOf(r), v = r.v, box = isBox(v), arr = isArr(r.up?.v), top = !r.up; cur.sel = p; renderTree(); status();
  const n = top ? 0 : posIn(r.up.v, r.k);
  menu(at, [
    box && ['안에 추가', () => addItem(p, size(v)), 'Insert'], !top && ['아래에 추가', () => addItem(par(p), n + 1), box ? '' : 'Insert'],
    !top && !arr && ['키 이름 바꾸기', () => { renderTree(true); editKey(rowIndex(p)); }, 'F2'], ['값 고치기', () => box ? bigEdit(p, v) : editVal(rowIndex(p)), box ? '' : 'Enter'],
    !top && ['복제', () => { const k = arr ? n + 1 : freeKey(r.up.v, r.k + ' 사본'); commit(insAt(cur.root, par(p), n + 1, k, J.clone(v)), [...par(p), k]); }, 'Ctrl+D'],
    !top && ['위로', () => move(p, -1), 'Alt+↑'], !top && ['아래로', () => move(p, 1), 'Alt+↓'], 0,
    ['값 복사', () => clip(typeof v === 'string' ? v : J.write(v)), 'Ctrl+C'], ['경로 복사', () => clip(pathText(p))],
    box && J.tables(v).some(t => !t.path.length) && ['표로 보기', () => { cur.tb = { path: p }; setMode('table'); }], box && ['모두 펼치기/접기', () => toggle(rowIndex(p), true)],
    isArr(v) && v.length > 1 && !v.some(isBox) && ['값 순서로 정렬', () => setVal(p, [...v].sort(J.cmp))], isObj(v) && ['키 이름순 정렬', () => { const s = J.sortKeys(v); carry(v, s); setVal(p, s); }],
    typeof v === 'string' && /^\s*[\[{]/.test(v) && ['문자 속 JSON 펼치기', () => { try { const x = J.parse(v).value; open.add(x); setVal(p, x); } catch (e) { toast('JSON이 아닙니다: ' + e.message); } }], 0,
    { cap: '형식 바꾸기' }, ...Object.entries(TYPE_KO).filter(([t]) => t !== typeOf(v)).map(([t, ko]) => [ko, () => setVal(p, J.convert(v, t)), t]), 0,
    !top && ['삭제', () => { commit(delAt(cur.root, p), par(p)); toast('삭제했습니다', ['되돌리기', () => undo(true)]); }, 'Delete', 'dg'],
  ]);
}
pad.addEventListener('click', e => {
  if (!cur) return; const el = e.target.closest('.r'); if (!el || e.target.closest('input,a')) return; const i = +el.dataset.i, t = e.target, p = pathOf(rows[i]);
  if (editing) { finishEdit(); const j = rowIndex(p); if (j < 0) return; cur.sel = p; renderTree(); status(); return; }
  cur.sel = p; if (t.closest('.tg')) return toggle(i, e.altKey); if (t.closest('.mo')) return rowMenu(i, t);
  renderTree(); status(); if (t.closest('.v')) editVal(i); else if (t.closest('.k:not(.ix)')) editKey(i); else if (isBox(rows[i].v)) toggle(i);
});
pad.addEventListener('contextmenu', e => { const el = e.target.closest('.r'); if (el && cur) { e.preventDefault(); finishEdit(); rowMenu(+el.dataset.i, e); } });
const onScroll = (el, f) => el.addEventListener('scroll', () => { if (editing && Math.abs(el.scrollTop - editing.y) > 260) finishEdit(); requestAnimationFrame(f); }, { passive: true });
onScroll(vTree, () => renderTree()); onScroll(vTable, () => renderTable());
vTree.addEventListener('keydown', e => {
  if (!cur || e.target !== vTree) return; const i = selRow(), r = rows[i], p = cur.sel, c = e.ctrlKey || e.metaKey, k = e.key;
  const go = j => { j = Math.max(0, Math.min(rows.length - 1, j)); reveal(pathOf(rows[j])); };
  if (e.altKey && (k === 'ArrowUp' || k === 'ArrowDown')) p.length && move(p, k === 'ArrowUp' ? -1 : 1);
  else if (k === 'ArrowDown') go(i + 1); else if (k === 'ArrowUp') go(i - 1); else if (k === 'PageDown') go(i + 20); else if (k === 'PageUp') go(i - 20); else if (k === 'Home') go(0); else if (k === 'End') go(rows.length - 1);
  else if (k === 'ArrowRight') isBox(r.v) && !open.has(r.v) ? toggle(i) : go(i + 1); else if (k === 'ArrowLeft') isBox(r.v) && open.has(r.v) ? toggle(i) : p.length && reveal(par(p));
  else if (k === 'Enter' || (k === ' ' && !c)) editVal(i); else if (k === 'F2') editKey(i);
  else if (k === 'Insert') isBox(r.v) ? addItem(p, size(r.v)) : p.length && addItem(par(p), posIn(r.up.v, r.k) + 1);
  else if (k === 'Delete' && p.length) { commit(delAt(cur.root, p), par(p)); toast('삭제했습니다', ['되돌리기', () => undo(true)]); }
  else if (c && k.toLowerCase() === 'd' && p.length) { const n = posIn(r.up.v, r.k), nk = isArr(r.up.v) ? n + 1 : freeKey(r.up.v, r.k + ' 사본'); commit(insAt(cur.root, par(p), n + 1, nk, J.clone(r.v)), [...par(p), nk]); }
  else if (c && k.toLowerCase() === 'c' && !String(getSelection())) clip(typeof r.v === 'string' ? r.v : J.write(r.v)); else return;
  e.preventDefault();
});

/* ── 표 ── */
function tableOf(d) {
  const L = J.tables(d.root); if (!L.length) return null;
  let t = d.tb && L.find(x => samePath(x.path, d.tb.path));
  if (!t) { t = J.bestTable(L); d.tb = { path: t.path }; }
  const tb = Object.assign(d.tb, { q: d.tb.q || '', sort: d.tb.sort || null, picked: d.tb.picked || new Set() }), node = get(d.root, t.path);
  tb.kind = t.kind; tb.list = L;
  if (tb.node !== node) { tb.cols = t.kind === 'list' ? [{ key: null, name: '값', fill: node.length, types: node.reduce((o, v) => (o[typeOf(v)] = (o[typeOf(v)] || 0) + 1, o), {}) }] : J.columns(node).map(c => ({ ...c, name: c.key })); tb.node = node; tb.wide = null; }
  if (!tb.view) {
    const f = J.query(tb.q), dup = tb.dup === undefined ? null : new Map(), all = isObj(node) ? [...node.keys()] : [...node.keys()];
    if (dup) for (const k of all) { const s = plain(cell(node, k, tb.dup)); if (s) dup.set(s, (dup.get(s) || 0) + 1); }
    let v = !tb.q.trim() && !dup && tb.empty === undefined && !tb.only ? all : all.filter(k => {
      const x = rowAt(node, k); if (tb.only && !tb.only.has(k)) return false; if (tb.empty !== undefined && plain(cell(node, k, tb.empty)) !== '') return false; if (dup && !(dup.get(plain(cell(node, k, tb.dup))) > 1)) return false;
      const cells = isObj(x) ? [...x] : [['값', x]]; if (typeof k === 'string') cells.unshift(['키', k]); return f({ cells, text: cells.map(c => plain(c[1])).join(' ').toLowerCase() });
    });
    if (tb.sort) { const { key, dir } = tb.sort; v = [...v].sort((a, b) => { const x = cell(node, a, key), y = cell(node, b, key), e = z => z === undefined || z === null || z === ''; return e(x) || e(y) ? J.cmp(x, y) : dir * J.cmp(x, y); }); }
    else if (dup) v = [...v].sort((a, b) => J.cmp(cell(node, a, tb.dup), cell(node, b, tb.dup)));
    tb.view = v; const has = new Set(v); for (const k of [...tb.picked]) if (!has.has(k)) tb.picked.delete(k);
  }
  return tb;
}
const rowAt = (n, k) => isObj(n) ? n.get(k) : n[k], cell = (n, k, c) => { const r = rowAt(n, k); return c === null ? r : isObj(r) ? r.get(c) : undefined; };
function widths(tb) {
  if (tb.wide) return tb.wide; const ks = isObj(tb.node) ? [...tb.node.keys()].slice(0, 60) : [...Array(Math.min(60, tb.node.length)).keys()];
  const w = s => { let n = 0; for (const c of s.slice(0, 40)) n += c.charCodeAt(0) > 255 ? 14 : 8; return n; };
  return tb.wide = tb.cols.map(c => Math.min(300, Math.max(84, w(c.name) + 40, ...ks.map(k => { const v = cell(tb.node, k, c.key); return (isBox(v) ? 90 : w(plain(v))) + 24; }))));
}
function renderTable(fresh) {
  if (editing && !fresh) return; const d = cur; if (!d || d.mode !== 'table') return; const tb = tableOf(d), h = RH();
  if (!tb) { vTable.innerHTML = '<div class="empty"><b>표로 볼 목록이 없습니다</b>같은 모양의 항목이 모인 배열이 있으면 표로 보여 줍니다. 트리에서 배열을 만들거나, 더보기의 붙여넣어 열기로 엑셀 표를 붙여 넣으세요.</div>'; return; }
  const W = widths(tb), nw = 78, dict = tb.kind === 'dict', kw = dict ? 170 : 0, tot = nw + kw + W.reduce((a, b) => a + b, 0) + 90;
  if (fresh || !vTable.querySelector('.th')) {
    finishEdit(); const all = tb.view.length && tb.picked.size === tb.view.length;
    vTable.innerHTML = `<div class="pad" style="width:${tot}px;height:${(tb.view.length + 1) * h + 40}px"><div class="th" style="width:${tot}px"><div class="c n" style="width:${nw}px"><input type="checkbox" id="pkAll" aria-label="모두 고르기" ${all ? 'checked' : ''}>${tb.picked.size || ''}</div>${dict ? `<div class="c" style="width:${kw}px"><button disabled style="opacity:1">키</button></div>` : ''}${tb.cols.map((c, i) => `<div class="c" style="width:${W[i]}px"><button data-col="${i}" title="${esc(c.name)}">${esc(c.name)}${tb.sort?.key === c.key ? tb.sort.dir > 0 ? ' ↑' : ' ↓' : ''}</button></div>`).join('')}${tb.kind === 'list' ? '' : '<div class="c" style="width:90px"><button id="addCol">+ 열</button></div>'}</div><div class="rows"></div></div>`;
  }
  const a = Math.max(0, Math.floor(vTable.scrollTop / h) - 6), b = Math.min(tb.view.length, a + Math.ceil((vTable.clientHeight || 600) / h) + 14); let s = '';
  for (let i = a; i < b; i++) {
    const k = tb.view[i], pk = tb.picked.has(k);
    s += `<div class="tr${pk ? ' pk' : ''}" data-r="${i}" style="top:${(i + 1) * h}px;width:${tot - 90}px"><div class="c n" style="width:${nw}px"><input type="checkbox" class="pk1" aria-label="행 고르기" ${pk ? 'checked' : ''}>${typeof k === 'number' ? num(k + 1) : num(i + 1)}</div>${dict ? `<div class="c k" style="width:${kw}px" data-c="k">${esc(k)}</div>` : ''}${tb.cols.map((c, j) => { const v = cell(tb.node, k, c.key), t = v === undefined ? 'none' : typeOf(v); const er = tb.bad?.size && tb.bad.get(JSON.stringify([k, c.key])); return `<div class="c ${isBox(v) ? 'box' : t}${er ? ' bad' : ''}" ${er ? `title="${esc(er)}"` : ''} data-c="${j}" style="width:${W[j]}px">${v === undefined ? '' : isBox(v) ? esc(isArr(v) ? (v.length ? peek(v) || `[${v.length}]` : '[]') : `{${v.size}} ${peek(v)}`) : v === null ? 'null' : esc(cut(plain(v), 200))}</div>`; }).join('')}</div>`;
  }
  vTable.querySelector('.rows').innerHTML = s;
}
function editCell(i, j) {
  const tb = cur.tb; if (i < 0 || j < 0 || i >= tb.view.length || j >= tb.cols.length) return;
  const h = RH(), y = (i + 1) * h, W = widths(tb), x = W.slice(0, j).reduce((a, b) => a + b, 0) + (tb.kind === 'dict' ? 170 : 0);
  if (y < vTable.scrollTop + h || y > vTable.scrollTop + vTable.clientHeight - h) vTable.scrollTop = y - vTable.clientHeight / 2;
  if (x < vTable.scrollLeft) vTable.scrollLeft = x; else if (x + W[j] + 78 > vTable.scrollLeft + vTable.clientWidth) vTable.scrollLeft = x + W[j] + 90 - vTable.clientWidth;
  renderTable(); const c = tb.cols[j], k = tb.view[i], v = cell(tb.node, k, c.key), p = c.key === null ? [...tb.path, k] : [...tb.path, k, c.key];
  cur.sel = p; status(); if (isBox(v)) return bigEdit(p, v, true); if (typeof v === 'boolean') return setVal(p, !v, true);
  if (typeof v === 'string' && v.includes('\n')) return bigEdit(p, v, true);
  const el = vTable.querySelector(`[data-r="${i}"] [data-c="${j}"]`);
  el && inlineEdit(el, plain(v), s => setVal(p, v === undefined || v === null ? (c.types.string >= (c.types.number || 0) ? s : J.guess(s)) : typed(v, s), true),
    { enter: () => editNext(i + 1, j), tab: () => j + 1 < tb.cols.length ? editNext(i, j + 1) : editNext(i + 1, 0), back: () => j ? editNext(i, j - 1) : 0 });
}
const editNext = (i, j) => { const tb = cur.tb; if (i < tb.view.length && !isBox(cell(tb.node, tb.view[i], tb.cols[j]?.key)) && typeof cell(tb.node, tb.view[i], tb.cols[j]?.key) !== 'boolean') editCell(i, j); };
/* 여러 행을 한 번에: 고른 행이 있으면 고른 행, 없으면 지금 보이는 행 */
const target = tb => tb.picked.size ? tb.view.filter(k => tb.picked.has(k)) : tb.view;
function mapRows(tb, keys, fn) { const S = new Set(keys); commit(upd(cur.root, tb.path, n => { const c = copy(n); for (const k of S) { const v = fn(rowAt(c, k)); isObj(c) ? c.set(k, v) : c[k] = v; } return c; })); }
const setIn = (r, k, v) => { if (k === null) return v; if (!isObj(r)) return r; const c = copy(r); c.set(k, v); return c; };
function colMenu(i, at) {
  const tb = cur.tb, c = tb.cols[i], list = c.key === null, T = target(tb), who = tb.picked.size ? `고른 ${num(T.length)}행` : T.length < size(tb.node) ? `보이는 ${num(T.length)}행` : `전체 ${num(T.length)}행`;
  const re = o => { Object.assign(tb, o, { view: null }); renderAll(); };
  menu(at, [
    { cap: `${Object.keys(c.types).map(t => TYPE_KO[t]).join('·')}, 채워진 칸 ${num(c.fill)}/${num(size(tb.node))}` },
    ['오름차순 보기', () => re({ sort: { key: c.key, dir: 1 }, dup: undefined }), '작은 값부터'], ['내림차순 보기', () => re({ sort: { key: c.key, dir: -1 }, dup: undefined }), '큰 값부터'], ['중복된 값만 보기', () => re({ dup: c.key, empty: undefined, sort: null, q: '' })],
    !list && ['빈 칸만 보기', () => re({ empty: c.key, dup: undefined, q: '' })], 0,
    { cap: who + '에 적용' }, ['값 채우기', () => ask('값 채우기', `${c.name} 열, ${who}`, '', s => mapRows(tb, T, r => setIn(r, c.key, c.types.string && !c.types.number ? s : J.guess(s))))],
    ['찾아 바꾸기', () => dlg('열에서 찾아 바꾸기', `<p>${esc(c.name)} 열, ${who}</p><label>찾을 글자<input id="ra"></label><label>바꿀 글자<input id="rb"></label>`, [['취소'], ['바꾸기', () => { const a = $('#ra').value, b = $('#rb').value; if (!a) return false; mapRows(tb, T, r => { const v = c.key === null ? r : isObj(r) ? r.get(c.key) : r; return v === undefined || isBox(v) || v === null || !plain(v).includes(a) ? r : setIn(r, c.key, typed(v, plain(v).split(a).join(b))); }); }]])],
    ['숫자로 바꾸기', () => mapRows(tb, T, r => { const v = c.key === null ? r : isObj(r) ? r.get(c.key) : undefined; const s = plain(v).replace(/[,\s원₩]/g, ''); return typeof v === 'string' && J.isNumText(s) ? setIn(r, c.key, J.mkNum(s)) : r; }), '숫자 모양만'],
    ['문자로 바꾸기', () => mapRows(tb, T, r => { const v = c.key === null ? r : isObj(r) ? r.get(c.key) : undefined; return v === undefined || isBox(v) || v === null ? r : setIn(r, c.key, plain(v)); })], 0,
    !list && ['열 이름 바꾸기', () => ask('열 이름 바꾸기', '모든 행의 키가 함께 바뀝니다', c.key, s => { if (!s || s === c.key) return; if (tb.cols.some(x => x.key === s)) { toast(`'${s}' 열이 이미 있습니다`); return; } tb.sort = null; tb.q = ''; mapRows(tb, [...tb.node.keys()], r => isObj(r) && r.has(c.key) ? new Map([...r].map(([k, v]) => [k === c.key ? s : k, v])) : r); })],
    !list && ['열 삭제', () => { tb.sort = null; mapRows(tb, [...tb.node.keys()], r => { if (!isObj(r) || !r.has(c.key)) return r; const m = copy(r); m.delete(c.key); return m; }); toast(`${c.name} 열을 지웠습니다`, ['되돌리기', () => undo(true)]); }, '', 'dg'],
  ]);
}
function addRow() {
  const tb = cur.tb, n = tb.node, tpl = isArr(n) ? n[n.length - 1] : [...n.values()].pop();
  const nv = tb.kind === 'list' ? (tpl === undefined ? '' : blank(tpl)) : new Map(tb.cols.map(c => [c.key, blank(isObj(tpl) && tpl.has(c.key) ? tpl.get(c.key) : '')]));
  const k = isArr(n) ? n.length : freeKey(n, '새 키'); Object.assign(tb, { q: '', dup: undefined, empty: undefined, only: undefined, sort: null }); commit(insAt(cur.root, tb.path, size(n), k, nv)); editCell(cur.tb.view.length - 1, 0);
}
vTable.addEventListener('click', e => {
  const t = e.target; if (!cur?.tb || t.tagName === 'INPUT' && !t.type.startsWith('check')) return; const tb = cur.tb;
  if (t.id === 'pkAll') { tb.picked = t.checked ? new Set(tb.view) : new Set(); renderAll(); return; }
  const col = t.closest('[data-col]'); if (col) { finishEdit(); return colMenu(+col.dataset.col, vTable.querySelector(`[data-col="${col.dataset.col}"]`)); }
  if (t.id === 'addCol') return ask('열 추가', '모든 행에 새 키가 생깁니다', '', s => { if (!s) return; if (tb.cols.some(c => c.key === s)) return toast('같은 이름의 열이 있습니다'); mapRows(tb, [...tb.node.keys()], r => isObj(r) ? setIn(r, s, '') : r); });
  const tr = t.closest('.tr'); if (!tr) return; const i = +tr.dataset.r, k = tb.view[i];
  if (t.classList.contains('pk1') || t.closest('.n')) {
    const on = !tb.picked.has(k); if (e.shiftKey && tb.lastPk !== undefined) for (let x = Math.min(i, tb.lastPk); x <= Math.max(i, tb.lastPk); x++) on ? tb.picked.add(tb.view[x]) : tb.picked.delete(tb.view[x]); else on ? tb.picked.add(k) : tb.picked.delete(k);
    tb.lastPk = i; renderAll(); return;
  }
  const c = t.closest('[data-c]'); if (!c) return;
  if (c.dataset.c === 'k') { finishEdit(); return inlineEdit(vTable.querySelector(`[data-r="${i}"] [data-c="k"]`), k, s => tb.node.has(s) ? (toast('같은 키가 있습니다'), renderAll()) : commit(renameAt(cur.root, [...tb.path, k], s))); }
  finishEdit(); editCell(i, +c.dataset.c);
});

/* ── 텍스트 ── */
let cmv = null, tmr = 0;
function renderText() {
  const d = cur; if (!window.CodeMirror) { vText.textContent = '텍스트 편집기를 불러오지 못했습니다.'; return; }
  if (!cmv) {
    cmv = CodeMirror(vText, { lineNumbers: true, matchBrackets: true, autoCloseBrackets: true, foldGutter: true, gutters: ['CodeMirror-linenumbers', 'CodeMirror-foldgutter'], styleActiveLine: true, mode: { name: 'javascript', json: true } });
    cmv.on('changes', (_, c) => { if (!cur || cur.mode !== 'text' || c[0].origin === 'setValue') return; cur.stale = true; cur.textDirty = true; status(); clearTimeout(tmr); tmr = setTimeout(() => { syncText(cur); renderSub(); status(); persist(cur); }, cur.cm.getValue().length > 2e6 ? 1200 : 350); });
  }
  if (!d.cm || d.cmRoot !== d.root || (d.cmInd !== d.indent && !d.err)) {
    const text = d.err && !d.cm ? d.src.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n') : J.dump(d.root, { ...d, eol: '\n', bom: false });
    d.cm = CodeMirror.Doc(text, text.length > 3e6 ? null : { name: 'javascript', json: d.fmt !== 'js' }); d.cmRoot = d.root; d.cmInd = d.indent; d.base = d.root;
  }
  if (cmv.getDoc() !== d.cm) { cmv.swapDoc(d.cm); cmv.setOption('indentUnit', d.indent === '\t' ? 4 : d.indent.length || 2); cmv.setOption('indentWithTabs', d.indent === '\t'); }
  markErr(); setTimeout(() => cmv.refresh(), 0);
}
function syncText(d) { // 텍스트 → 데이터
  if (d.mode !== 'text' || !d.stale) return !d.err; d.stale = false; clearTimeout(tmr);
  try { const r = J.read(d.cm.getValue(), d.name); carry(d.root, r.value); Object.assign(d, { root: r.value, fmt: r.fmt, pre: r.pre, post: r.post, dups: r.dups, err: null, cmRoot: r.value }); if (isBox(d.root)) open.add(d.root); if (d.tb) d.tb.view = null; }
  catch (e) { d.err = asErr(e); }
  if (d === cur) markErr(); return !d.err;
}
let eln = null;
function markErr() { if (eln) { eln.doc.removeLineClass(eln.h, 'background', 'eline'); eln = null; } if (cur.err && cur.cm) { const p = cur.cm.posFromIndex(cur.err.pos); eln = { doc: cur.cm, h: cur.cm.addLineClass(p.line, 'background', 'eline') }; } }
function goErr() { const p = cur.cm.posFromIndex(cur.err.pos); cmv.focus(); cur.cm.setCursor(p); cmv.scrollIntoView(p, 120); }
function repair() {
  const d = cur; if (d.mode !== 'text') return toast('고칠 오류가 없습니다'); syncText(d); if (!d.err) return toast('이미 올바른 JSON입니다');
  let r; try { r = J.parse(d.cm.getValue(), 'repair'); } catch (e) { return toast('자동으로 고치지 못했습니다. 표시된 줄을 직접 확인해 주세요'); }
  if (!isBox(r.value) && !d.cm.getValue().trim().startsWith('"')) return toast('JSON으로 볼 만한 구조를 찾지 못했습니다');
  const text = J.write(r.value, d.indent || '  ') + (d.tail ? '\n' : ''); $('#toast').hidden = true; d.cm.setValue(text); d.stale = true; d.textDirty = true; syncText(d); openSome(d.root); renderAll(); persist(d);
  openSide('자동 복구 결과', `<p>${r.fixes.reduce((a, f) => a + f[1], 0)}곳을 고쳤습니다. 빠진 따옴표나 괄호는 추측해서 넣은 것이니 값이 맞는지 확인하세요. 되돌리기로 취소할 수 있습니다.</p>${r.fixes.map(([m, n]) => `<div class="it"><div class="row"><span>${esc(m)}</span><b>${num(n)}곳</b></div></div>`).join('')}`);
}
function setMode(m) {
  finishEdit(); const d = cur; if (d.big) return false; if (d.mode === m) return true;
  if (d.mode === 'text') {
    if (!syncText(d)) { goErr(); renderSub(); toast('오류를 고쳐야 트리와 표로 볼 수 있습니다', ['자동 복구', repair]); return false; }
    if (d.base !== undefined && d.root !== d.base) { if (d.base !== null || d.past.length) d.past.push({ root: d.base, sel: d.sel }); d.future = []; if (d.textDirty && !d.savedRaw) d.textDirty = false; }
  }
  d.mode = m; closeFind(); renderAll(); persist(d); if (m === 'tree') { reveal(d.sel); vTree.focus({ preventScroll: true }); } else if (m === 'text') cmv.focus(); return true;
}

/* ── 보조 줄: 오류 / 찾기 / 표 도구 ── */
let find = null;
function renderSub() {
  const d = cur; if (!d) return; sub.className = '';
  if (d.mode === 'text' && d.err) { const p = d.cm.posFromIndex(d.err.pos); sub.hidden = false; sub.className = 'err'; sub.innerHTML = `<span><b>${p.line + 1}번째 줄 ${p.ch + 1}번째 글자</b> ${esc(d.err.message)}</span><button class="btn" id="eGo">위치로</button><button class="btn pri" id="eFix">자동 복구</button>`; $('#eGo').onclick = goErr; $('#eFix').onclick = repair; return; }
  if (find) return;
  if (d.mode === 'table' && d.tb?.view && d.tb.list) {
    const tb = d.tb, f = document.activeElement?.id === 'tq'; sub.hidden = false;
    if (!f || !$('#tq')) {
      sub.innerHTML = `<select id="tSel" aria-label="표로 볼 목록">${tb.list.map((t, i) => `<option value="${i}" ${samePath(t.path, tb.path) ? 'selected' : ''}>${esc(t.path.length ? t.path.join(' › ') : '전체')} (${num(t.count)})</option>`).join('')}</select><input class="q" id="tq" type="search" placeholder="검색식 예: 업무 AND 공개:true, 사용자수>100" aria-label="검색식"><span class="cnt" id="tc"></span><button class="btn" id="tClr">조건 풀기</button><button class="btn" id="tAdd">행 추가</button><button class="btn" id="tDel">고른 행 삭제</button><button class="btn" id="tKeep">이 순서로 저장</button>`;
      const q = $('#tq'); q.value = tb.q; $('#tSel').onchange = e => { d.tb = { path: tb.list[e.target.value].path }; vTable.scrollTop = 0; renderAll(); };
      q.oninput = e => { if (e.isComposing) return; run(); }; q.addEventListener('compositionend', () => run()); const run = () => { const t = cur.tb; t.q = q.value; t.view = null; renderTable(true); info(); };
      $('#tClr').onclick = () => { Object.assign(cur.tb, { q: '', sort: null, dup: undefined, empty: undefined, only: undefined, view: null }); renderAll(); }; $('#tAdd').onclick = addRow;
      $('#tDel').onclick = () => { const t = cur.tb, S = t.picked, n = S.size; t.picked = new Set(); commit(upd(cur.root, t.path, v => isObj(v) ? new Map([...v].filter(([k]) => !S.has(k))) : v.filter((_, i) => !S.has(i)))); toast(`${num(n)}행을 지웠습니다`, ['되돌리기', () => undo(true)]); };
      $('#tKeep').onclick = () => { const t = cur.tb, o = t.view; t.sort = null; t.picked = new Set(); commit(upd(cur.root, t.path, v => isObj(v) ? new Map(o.map(k => [k, v.get(k)])) : o.map(i => v[i]))); toast('파일 안의 순서를 바꿨습니다', ['되돌리기', () => undo(true)]); };
    }
    const info = () => { const t = cur.tb, n = size(t.node), flt = t.view.length < n; $('#tc').textContent = t.dup !== undefined ? `중복 ${num(t.view.length)}행` : flt ? `${num(t.view.length)} / ${num(n)}행` : `${num(n)}행`; $('#tClr').hidden = !(t.q || t.sort || t.dup !== undefined || t.empty !== undefined || t.only); $('#tDel').hidden = !t.picked.size; $('#tKeep').hidden = !t.sort || flt; };
    info(); return;
  }
  sub.hidden = true;
}
function openFind() {
  if (!cur) return; if (cur.big) { $('#bQ')?.focus(); return; } if (cur.mode === 'table') { const q = $('#tq'); q && (q.focus(), q.select()); return; }
  finishEdit(); find = { hits: [], i: -1 }; sub.hidden = false; sub.className = '';
  sub.innerHTML = `<input class="q" id="fq" type="search" placeholder="키와 값에서 찾기" aria-label="찾을 글자"><span class="cnt" id="fc"></span><button class="btn" id="fP">이전</button><button class="btn" id="fN">다음</button><input class="q" id="fr" placeholder="바꿀 글자" aria-label="바꿀 글자"><button class="btn" id="fA">값 모두 바꾸기</button><button id="fX">닫기</button>`;
  const q = $('#fq'); let t; q.oninput = () => { clearTimeout(t); t = setTimeout(() => runFind(), 160); }; q.onkeydown = e => { if (e.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); clearTimeout(t); if (find.q !== q.value) runFind(); else step(e.shiftKey ? -1 : 1); } else if (e.key === 'Escape') closeFind(true); };
  $('#fP').onclick = () => step(-1); $('#fN').onclick = () => step(1); $('#fX').onclick = () => closeFind(true); $('#fA').onclick = replaceAll; q.focus();
}
function closeFind(r) { if (!find) return; find.marks?.forEach(m => m.clear()); find = null; sub.hidden = true; if (r) { renderSub(); cur.mode === 'text' ? cmv.focus() : vTree.focus(); } }
function runFind(keep) {
  const q = $('#fq').value, l = q.toLowerCase(), hits = []; find.marks?.forEach(m => m.clear()); find.marks = []; find.q = q;
  if (q && cur.mode === 'text') { const c = cur.cm.getSearchCursor(q, CodeMirror.Pos(0, 0), { caseFold: true }); while (hits.length < 5000 && c.findNext()) { hits.push([c.from(), c.to()]); if (hits.length <= 800) find.marks.push(cur.cm.markText(c.from(), c.to(), { className: 'hit' })); } }
  else if (q) (function go(v, p) { if (hits.length >= 5000) return; const k = last(p); if ((typeof k === 'string' && k.toLowerCase().includes(l)) || (!isBox(v) && plain(v).toLowerCase().includes(l))) hits.push(p); if (isObj(v)) for (const [k, x] of v) go(x, [...p, k]); else if (isArr(v)) v.forEach((x, i) => go(x, [...p, i])); })(cur.root, []);
  find.hits = hits; find.i = -1; if (hits.length && !keep) step(1); else count();
}
const count = () => { $('#fc').textContent = !find.q ? '' : find.hits.length ? `${num(Math.max(0, find.i) + 1)} / ${num(find.hits.length)}${find.hits.length >= 5000 ? '+' : ''}` : '없음'; };
function step(n) { const H = find.hits; if (!H.length) return count(); find.i = (find.i + n + H.length) % H.length; const h = H[find.i]; if (cur.mode === 'text') { cur.cm.setSelection(h[0], h[1]); cmv.scrollIntoView({ from: h[0], to: h[1] }, 100); } else { const f = document.activeElement; reveal(h); f?.isConnected && f.focus(); } count(); }
function replaceAll() {
  const q = $('#fq').value, r = $('#fr').value; if (!q) return; let n = 0; const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
  if (cur.mode === 'text') { const s = cur.cm.getValue().replace(re, () => (n++, r)); if (n) { cur.cm.setValue(s); cur.stale = cur.textDirty = true; syncText(cur); persist(cur); status(); } }
  else { const go = v => { if (isBox(v)) { let c = null; for (const [k, x] of v.entries()) { const y = go(x); if (y !== x) { c = c || copy(v); isObj(c) ? c.set(k, y) : c[k] = y; } } return c || v; } if (typeof v !== 'string') return v; const s = v.replace(re, () => (n++, r)); return s === v ? v : s; }; const root = go(cur.root); if (n) commit(root); }
  toast(n ? `${num(n)}곳을 바꿨습니다` : '바꿀 값이 없습니다'); if (find) runFind(true);
}

/* ── 옆 창 ── */
function openSide(t, h) { side.hidden = false; side.dataset.p = ''; side.querySelector('h2').textContent = t; const b = side.querySelector('.bd'); b.onclick = b.onchange = b.oninput = null; b.innerHTML = h; b.scrollTop = 0; cmv?.refresh(); renderTree(); renderTable(); return b; }
function closeSide() { side.hidden = true; if (cur?.tb?.bad) cur.tb.bad = null; cmv?.refresh(); cur && !cur.big && cur.mode !== 'text' && (renderTree(), renderTable()); }
$('#sideX').onclick = closeSide;
const ready = () => { if (!cur || cur.big) return false; finishEdit(); if (cur.mode === 'text' && !syncText(cur) || cur.err) { cur.err && renderSub(); toast('먼저 오류를 고쳐 주세요', ['자동 복구', repair]); return false; } return true; };

function scanPanel() {
  if (!ready()) return; const L = J.scan(cur.root), M = J.manifest(cur.root), n = l => L.filter(x => x.level === l).length;
  const b = openSide('공개 전 점검', `<div class="big"><div><b>${n('high')}</b>위험</div><div><b>${n('mid')}</b>개인정보</div><div><b>${n('low')}</b>참고</div></div><p>GitHub 공개 저장소에 올리기 전에 확인하세요. 모양으로 찾는 것이라 놓치거나 잘못 짚을 수 있습니다.</p>${L.length ? '<div class="act"><button class="btn pri" id="mAll">위험·개인정보 모두 가리기</button></div>' : '<p><b>걸린 값이 없습니다.</b></p>'}${cur.dups.length ? `<div class="it"><span class="tag mid">겹친 키 ${cur.dups.length}개</span><div>${cur.dups.slice(0, 20).map(d => esc(d.key)).join(', ')}</div><small>같은 자리에 같은 키가 두 번 있어 마지막 값만 남았습니다.</small></div>` : ''}${M ? `<div class="it"><b>${M.kind} 설정 점검</b></div>${M.list.length ? M.list.map((m, i) => `<div class="it"><span class="tag ${m.level}">${{ high: '고쳐야 함', mid: '권장', low: '참고' }[m.level]}</span><div>${esc(m.msg)}</div>${m.path.length ? `<button class="pt" data-m="${i}">${esc(pathText(m.path))}</button>` : ''}</div>`).join('') : '<p>문제가 없습니다.</p>'}` : ''}${L.slice(0, 300).map((x, i) => `<div class="it"><div class="row"><span class="tag ${x.level}">${x.label}</span><button class="btn" data-k="${i}">가리기</button></div><button class="pt" data-g="${i}">${esc(pathText(x.path))}</button><div class="new">${esc(cut(x.level === 'high' ? J.mask(x.v) : plain(x.v), 160))}</div></div>`).join('')}`);
  const hide = l => { const r = l.reduce((a, x) => upd(a, x.path, () => J.mask(x.v)), cur.root); const m = cur.mode; if (m === 'text') setMode('tree'); commit(r); scanPanel(); toast(`${l.length}곳을 가렸습니다`, ['되돌리기', () => { undo(true); scanPanel(); }]); };
  b.onclick = e => { const t = e.target.dataset; if (e.target.id === 'mAll') hide(L.filter(x => x.level !== 'low')); else if (t.k) hide([L[t.k]]); else if (t.g) jump(L[t.g].path); else if (t.m) jump(M.list[t.m].path); };
}
function sumPanel() {
  if (!ready()) return; const s = J.stats(cur.root), T = J.tables(cur.root), t = cur.mode === 'table' && cur.tb ? cur.tb.path : T.length ? J.bestTable(T).path : null;
  const node = t && get(cur.root, t), cols = node && (isObj(node) || node.some(isObj)) ? J.columns(node) : [], tot = node ? size(node) : 0;
  const b = openSide('구조 요약', `<div class="big"><div><b>${num(s.total)}</b>전체 항목</div><div><b>${s.depth}</b>단계 깊이</div><div><b>${T.length}</b>목록</div></div><p>${Object.entries(s.types).filter(x => x[1]).map(([k, n]) => `${TYPE_KO[k]} ${num(n)}`).join(', ')}</p>${cols.length ? `<div class="it"><b>${esc(t.length ? t.join(' › ') : '전체')}</b> ${num(tot)}행의 키와 채움률</div>${cols.map(c => `<div class="fr"><span>${esc(c.key)}</span><small>${Object.keys(c.types).map(x => TYPE_KO[x]).join('·')}, ${num(c.fill)}/${num(tot)}</small><i style="--w:${c.fill / tot * 100}%"></i></div>`).join('')}<div class="act"><button class="btn" id="cpS">표로 복사 (마크다운)</button></div>` : ''}${T.length ? `<div class="it"><b>파일 속 목록</b></div>${T.slice(0, 40).map((x, i) => `<div class="it"><div class="row"><button class="pt" data-t="${i}">${esc(pathText(x.path))}</button><small>${num(x.count)}개</small></div></div>`).join('')}` : ''}`);
  b.onclick = e => { const i = e.target.dataset.t; if (i) { cur.tb = { path: T[i].path }; cur.mode === 'table' ? renderAll() : setMode('table'); } if (e.target.id === 'cpS') clip(J.toMD(['키', '형식', '채워진 행', '예시'], cols.map(c => [c.key, Object.keys(c.types).map(x => TYPE_KO[x]).join('·'), `${c.fill}/${tot}`, cut(plain([...node.values()].map(r => isObj(r) ? r.get(c.key) : null).find(v => v !== null && v !== undefined && v !== '')), 40)]))); };
}
let baseOf = null;
function diffPanel(ref) {
  if (!ready()) return; const others = docs.filter(d => d !== cur && !d.err && !d.big), d = cur;
  const saved = d.savedRoot && d.savedRoot !== d.root;
  if (!ref) ref = baseOf && baseOf.for === d && (baseOf.doc ? docs.includes(baseOf.doc) : true) ? baseOf : saved ? { saved: 1 } : others.length ? { doc: others[0] } : null;
  const opts = [...(saved ? [['saved', '마지막으로 저장한 상태']] : []), ...others.map(x => [x.id, x.name]), ...(ref?.paste ? [['paste', ref.name]] : []), ['file', '다른 파일 고르기…'], ['text', '붙여넣기…']];
  const val = !ref ? '' : ref.saved ? 'saved' : ref.doc ? ref.doc.id : 'paste', root = !ref ? undefined : ref.saved ? d.savedRoot : ref.doc ? ref.doc.root : ref.paste;
  const L = root === undefined ? null : J.diff(root, d.root), n = t => L.filter(x => x.type === t).length, KO = { add: '추가', del: '삭제', chg: '변경' }; if (ref) baseOf = { ...ref, for: d };
  const sh = v => esc(cut(isBox(v) ? J.write(v, '') : typeof v === 'string' ? v || '(빈 문자)' : plain(v) || 'null', 300));
  const b = openSide('비교', `<label>기준(이전)<select id="dSel">${ref ? '' : '<option value="">고르세요</option>'}${opts.map(([v, t]) => `<option value="${v}" ${v === val ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label><p>현재: <b>${esc(d.name)}</b></p>${!L ? '<p>기준이 될 파일을 고르면 추가·삭제·변경된 값을 찾아 줍니다. 목록은 id·번호·이름이 같은 행끼리 맞춰 보므로 순서가 바뀌어도 괜찮습니다.</p>' : `<div class="big">${['add', 'del', 'chg'].map(t => `<div><b>${num(n(t))}</b>${KO[t]}</div>`).join('')}</div>${L.length ? '<div class="act"><button class="btn" id="dCp">변경 목록 복사</button></div>' : J.equal(root, d.root) ? '<p><b>내용이 같습니다.</b> 키 순서와 줄바꿈 차이는 세지 않습니다.</p>' : '<p><b>값은 모두 같고 목록의 순서만 다릅니다.</b></p>'}${L.cut ? '<p>차이가 많아 5,000건까지만 셌습니다.</p>' : ''}${L.slice(0, 400).map((x, i) => `<div class="it"><div class="row"><span class="tag ${x.type === 'del' ? 'high' : 'low'}">${KO[x.type]}</span><button class="btn" data-r="${i}">이전 값으로</button></div><button class="pt" data-g="${i}">${esc(pathText(x.type === 'del' ? x.p : x.q))}</button>${x.type !== 'add' ? `<div class="old">${sh(x.a)}</div>` : ''}${x.type !== 'del' ? `<div class="new">${sh(x.b)}</div>` : ''}</div>`).join('')}${L.length > 400 ? `<p>처음 400건만 보여 줍니다. 전체 ${num(L.length)}건은 변경 목록 복사로 받으세요.</p>` : ''}`}`);
  $('#dSel').onchange = e => { const v = e.target.value; if (v === 'saved') diffPanel({ saved: 1 }); else if (v === 'file') pickFile(async f => { try { const t = J.decode(await f.arrayBuffer()).text; diffPanel({ paste: J.read(t.replace(/\r\n/g, '\n'), f.name).value, name: f.name }); } catch (er) { toast('기준 파일에 오류가 있습니다: ' + er.message); } }); else if (v === 'text') pasteDlg('비교할 이전 내용 붙여넣기', t => { diffPanel({ paste: J.read(t).value, name: '붙여넣은 내용' }); }); else diffPanel({ doc: docs.find(x => x.id === v) }); };
  b.onclick = e => {
    const t = e.target.dataset; if (e.target.id === 'dCp') return clip(J.toMD(['구분', '위치', '이전', '현재'], L.map(x => [KO[x.type], pathText(x.type === 'del' ? x.p : x.q), x.type === 'add' ? '' : cut(plain(x.a), 200), x.type === 'del' ? '' : cut(plain(x.b), 200)])));
    if (t.g) jump(L[t.g].q); if (!t.r) return; const x = L[t.r]; if (cur.mode === 'text') setMode('tree');
    if (x.type === 'chg') commit(upd(cur.root, x.q, () => J.clone(x.a))); else if (x.type === 'add') commit(delAt(cur.root, x.q)); else { const P = get(cur.root, x.q), old = get(root, par(x.p)); commit(insAt(cur.root, x.q, Math.min(posIn(old, last(x.p)), size(P)), last(x.p), J.clone(x.a))); } diffPanel(ref);
  };
}

/* ── 파일 ── */
const JT = [{ description: 'JSON', accept: { 'application/json': ['.json', '.jsonl', '.ndjson', '.webmanifest', '.geojson', '.map'], 'text/javascript': ['.js'], 'text/csv': ['.csv', '.tsv'], 'text/plain': ['.txt'] } }];
function openText(name, text, o = {}) {
  if (/\.(csv|tsv)$/i.test(name)) { const v = J.fromCSV(text); addDoc(newDoc(name.replace(/\.\w+$/, '.json'), J.write(v), { unsaved: 1 })); toast(`CSV ${num(v.length)}행을 JSON으로 바꿨습니다`); return; }
  const d = newDoc(name, text, o); addDoc(d);
  if (d.fmt === 'js') toast(d.fixes.some(f => f[0].startsWith('주석')) ? 'JS 데이터 파일로 열었습니다. 데이터 안의 주석은 저장하면 사라집니다' : 'JS 데이터 파일로 열었습니다. 앞뒤 코드는 그대로 둡니다');
  else if (d.dups.length) toast(`같은 키가 겹친 곳이 ${d.dups.length}군데 있습니다`, ['보기', scanPanel]); else if (d.enc === 'CP949') toast('옛 한글 인코딩(CP949) 파일입니다. 저장하면 UTF-8로 바뀝니다');
}
async function openFile(f, handle) {
  try {
    if (f.size > limitBig()) return openBig(f); if (handle) for (const d of docs) if (d.handle && await d.handle.isSameEntry(handle).catch(() => 0)) return show(d);
    const { text, enc } = J.decode(await f.arrayBuffer()); if (docs.length === 1 && docs[0].sample && !dirty(docs[0])) { drop(docs[0]); docs = []; }
    openText(f.name, text, { enc, handle: handle || null, mtime: f.lastModified }); if (handle) recent(f.name, handle);
  } catch (e) { toast(`${f.name}을(를) 열지 못했습니다: ${e.message}`); }
}
function pickFile(fn, many) { const p = $('#pick'); p.value = ''; p.multiple = !fn; p.onchange = () => { if (many) { p.files.length && many([...p.files]); return; } for (const f of p.files) fn ? fn(f) : openFile(f); }; p.click(); }
async function openDlg() {
  if (!framed && window.showOpenFilePicker) try { for (const h of await showOpenFilePicker({ multiple: true, types: JT })) await openFile(await h.getFile(), h); return; } catch (e) { if (e.name === 'AbortError') return; }
  pickFile();
}
const outText = d => d.mode === 'text' && d.err ? (d.bom ? '\uFEFF' : '') + d.cm.getValue().replace(/\n/g, d.eol) : d.mode === 'text' && d.textDirty ? (d.bom ? '\uFEFF' : '') + d.cm.getValue().replace(/\n/g, d.eol) : J.dump(d.root, d);
async function save(as) {
  const d = cur; if (!d || d.big) return; if (d.gh && !d.handle && as === undefined) return ghCommit(); finishEdit(); if (d.mode === 'text') syncText(d);
  if (d.err && !as?.force) { renderSub(); return dlg('오류가 있는 채로 저장할까요?', `<p>${esc(d.err.message)}</p><p>이대로 저장하면 이 파일을 쓰는 앱이 읽지 못할 수 있습니다.</p>`, [['취소'], ['그대로 저장', () => { save({ force: 1 }); }], ['자동 복구', repair]]); }
  const text = outText(d);
  try {
    if (!framed && window.showSaveFilePicker) {
      if (!d.handle || as === true) d.handle = await showSaveFilePicker({ suggestedName: d.name, types: d.fmt === 'js' ? [{ description: 'JavaScript', accept: { 'text/javascript': ['.js'] } }] : [JT[0]] }); 
      else { const f = await d.handle.getFile().catch(() => null); if (f && d.mtime && f.lastModified !== d.mtime && !as?.over) return dlg('다른 곳에서 바뀐 파일입니다', `<p>${esc(d.name)}이(가) 연 뒤에 다른 프로그램에서 수정됐습니다. 덮어쓰면 그 수정 내용이 사라집니다.</p>`, [['취소'], ['디스크 내용 다시 읽기', () => reload(d)], ['덮어쓰기', () => { save({ over: 1, force: as?.force }); }]]); }
      const w = await d.handle.createWritable(); await w.write(text); await w.close(); const f = await d.handle.getFile(); d.name = f.name; d.mtime = f.lastModified; recent(d.name, d.handle); toast(`${d.name} 저장했습니다`);
    } else { if (!await download(d.name, text)) return; }
    d.savedRoot = d.root; d.savedInd = d.indent; d.textDirty = false; d.enc = 'UTF-8'; d.sample = false; persist(d); renderAll();
  } catch (e) { if (e.name !== 'AbortError') toast('저장하지 못했습니다: ' + e.message); }
}
async function download(name, text) {
  if (framed) { if (!downloads) { toast('이 화면에서는 내려받기를 쓸 수 없어 내용을 복사했습니다'); await clip(text, 1); return false; } if (!/\.(json|csv|txt|md|zip|html|svg)$/i.test(name) && typeof text === 'string') { text = new Blob(J.zipText([{ name, text }])); name = name.replace(/\.[^.]*$/, '') + '.zip'; } try { await downloads.save({ filename: name, data: text }); toast(`${name} 내려받았습니다`); return true; } catch (e) { toast('내려받기를 취소했거나 막혔습니다'); return false; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text])); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); toast(`${name} 내려받았습니다`); return true;
}
async function reload(d) { try { const f = await d.handle.getFile(), r = J.decode(await f.arrayBuffer()); const o = d.root, m = d.mode; if (o) d.past.push({ root: o, sel: d.sel }); d.cm = null; d.textDirty = d.stale = false; Object.assign(d, J.detect(r.text)); load(d, r.text); if (!d.err) { d.mode = m; carry(o, d.root); } if (d.tb) d.tb.view = null; d.savedRoot = d.root; d.savedInd = d.indent; d.mtime = f.lastModified; persist(d); renderAll(); toast('다시 읽었습니다'); } catch (e) { toast('다시 읽지 못했습니다: ' + e.message); } }
addEventListener('focus', async () => { const d = cur; if (!d?.handle || !d.mtime || d.asked) return; try { if (await d.handle.queryPermission({ mode: 'read' }) !== 'granted') return; const f = await d.handle.getFile(); if (f.lastModified !== d.mtime && f.lastModified !== d.told) { d.told = f.lastModified; toast(`${d.name}이(가) 다른 곳에서 바뀌었습니다`, ['다시 읽기', () => reload(d)]); } } catch (_) { } });
function closeDoc(d) { const go = () => { d.big?.w.end(); const i = docs.indexOf(d); docs.splice(i, 1); drop(d); if (cur === d) { cur = docs[Math.min(i, docs.length - 1)] || null; editing = null; closeFind(); closeSide(); } renderAll(); }; finishEdit(); dirty(d) && !d.sample ? dlg('저장하지 않고 닫을까요?', `<p>${esc(d.name)}에 저장하지 않은 내용이 있습니다.</p>`, [['취소'], ['저장 안 함', go], ['저장', async () => { show(d); await save(); if (!dirty(d)) go(); }]]) : go(); }

/* 자동 보관 (이 브라우저 안에만) */
let db = null; const later = new Map();
const idb = (st, m, f) => new Promise((ok, no) => { if (!db) return ok(); try { const t = db.transaction(st, m), r = f(t.objectStore(st)); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); } catch (e) { no(e); } });
function persist(d) { if (d.big) return; clearTimeout(later.get(d.id)); later.set(d.id, setTimeout(() => { if (!docs.includes(d)) return; if (d.mode === 'text') syncText(d); let text; try { text = outText(d); } catch (_) { return; } if (text.length > 2e7) return; const rec = { id: d.id, name: d.name, text, saved: d.savedRoot ? J.dump(d.savedRoot, { ...d, indent: d.savedInd }) : null, dirty: dirty(d), gh: d.gh || null, mode: d.mode, enc: d.enc, mtime: d.mtime, sample: !!d.sample, at: docs.indexOf(d), handle: d.handle }; idb('docs', 'readwrite', s => s.put(rec)).catch(() => idb('docs', 'readwrite', s => s.put({ ...rec, handle: null })).catch(() => { })); }, 700)); }
const drop = d => idb('docs', 'readwrite', s => s.delete(d.id)).catch(() => { }), recent = (name, handle) => idb('recent', 'readwrite', s => s.put({ name, handle, at: Date.now() })).catch(() => { });

/* ── 메뉴·대화상자 ── */
function menu(at, items) {
  const m = $('#menu'); items = items.filter(x => x || x === 0).filter((x, i, a) => x !== 0 || (i && i < a.length - 1 && a[i - 1] !== 0));
  m.innerHTML = items.map((x, i) => x === 0 ? '<hr>' : x.cap ? `<div class="cap">${esc(x.cap)}</div>` : `<button role="menuitem" data-i="${i}" class="${x[3] || ''}"><span>${esc(x[0])}</span>${x[2] ? `<small>${esc(x[2])}</small>` : ''}</button>`).join('');
  m.hidden = false; const r = at.getBoundingClientRect ? at.getBoundingClientRect() : { left: at.clientX, bottom: at.clientY, top: at.clientY }, w = m.offsetWidth, h = m.offsetHeight;
  m.style.left = Math.max(6, Math.min(r.left, innerWidth - w - 6)) + 'px'; m.style.top = Math.max(6, r.bottom + h + 8 > innerHeight ? (r.top - h > 6 ? r.top - h - 4 : innerHeight - h - 6) : r.bottom + 4) + 'px';
  m.onclick = e => { const b = e.target.closest('button'); if (b) { hideMenu(); items[b.dataset.i][1](); } }; m.querySelector('button')?.focus({ preventScroll: true });
}
const hideMenu = () => { $('#menu').hidden = true; };
addEventListener('pointerdown', e => { if (!e.target.closest('#menu')) hideMenu(); }, true);
$('#menu').addEventListener('keydown', e => { const b = [...$('#menu').querySelectorAll('button')], i = b.indexOf(document.activeElement); if (e.key === 'ArrowDown') b[(i + 1) % b.length].focus(); else if (e.key === 'ArrowUp') b[(i - 1 + b.length) % b.length].focus(); else if (e.key === 'Escape') { hideMenu(); vTree.focus(); } else return; e.preventDefault(); e.stopPropagation(); });
function dlg(title, html, acts) {
  const D = $('#dlg'); if (D.open) D.close(); D.innerHTML = `<h2>${esc(title)}</h2>${html}<div class="act">${acts.map((a, i) => `<button class="btn ${i === acts.length - 1 ? 'pri' : ''}" data-a="${i}">${esc(a[0])}</button>`).join('')}</div>`;
  D.onclick = async e => { const i = e.target.dataset?.a; if (i === undefined) return; if (!acts[i][1]) return D.close(); const f = acts[i][1], sync = /bigT|pasteT|id="r[ab]"|askI|id="kM"/.test(html); if (sync) { if (D.busy) return; D.busy = true; e.target.disabled = true; try { if (await f() !== false) D.close(); } finally { D.busy = false; e.target.disabled = false; } } else { D.close(); f(); } }; D.showModal();
}
function ask(t, note, v, fn) { dlg(t, `<p>${esc(note)}</p><input id="askI">`, [['취소'], ['확인', () => { fn($('#askI').value); }]]); const i = $('#askI'); i.value = v; i.focus(); i.select(); i.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); $('#dlg .pri').click(); } }; }
function pasteDlg(t, fn) { dlg(t, '<p>JSON, 깨진 JSON, 엑셀·한셀에서 복사한 표, CSV를 붙여 넣을 수 있습니다.</p><textarea id="pasteT" spellcheck="false"></textarea><p id="pE" style="color:var(--bad)"></p>', [['취소'], ['확인', () => { const s = $('#pasteT').value; if (!s.trim()) return false; try { fn(s); } catch (e) { $('#pE').textContent = e.message; return false; } }]]); $('#pasteT').focus(); }
function openPasted(s) { const l = s.trim(), lines = l.split('\n'); if (!/^[\[{"']|^(const|let|var|window|export|\/[/*]|```)/.test(l) && lines.length > 1 && /[\t,;]/.test(lines[0])) { const v = J.fromCSV(s); addDoc(newDoc('붙여넣은 표.json', J.write(v) + '\n', { unsaved: 1 })); toast(`표 ${num(v.length)}행을 JSON으로 바꿨습니다`); } else openText('붙여넣은 내용.json', s, { unsaved: 1 }); }
let tt; function toast(t, act) { const el = $('#toast'); el.innerHTML = `<span>${esc(t)}</span>${act ? `<button>${esc(act[0])}</button>` : ''}`; el.hidden = false; if (act) el.querySelector('button').onclick = () => { el.hidden = true; act[1](); }; clearTimeout(tt); tt = setTimeout(() => el.hidden = true, act ? 7000 : 3600); }
async function clip(s, quiet) { try { await navigator.clipboard.writeText(s); } catch (_) { const a = document.createElement('textarea'); a.value = s; document.body.append(a); a.select(); const ok = document.execCommand('copy'); a.remove(); if (!ok) return toast('복사가 막혀 있습니다'); } quiet || toast('복사했습니다'); }

const TPL = { '빈 객체': ['새 파일.json', '{}\n'], '빈 목록(표)': ['새 목록.json', '[\n  {"이름": "", "값": ""}\n]\n'],
  '크롬·웨일 확장앱 manifest': ['manifest.json', '{\n  "manifest_version": 3,\n  "name": "앱 이름",\n  "version": "1.0.0",\n  "description": "한 줄 설명",\n  "action": {\n    "default_popup": "popup.html",\n    "default_title": "앱 이름"\n  },\n  "icons": {\n    "16": "icons/icon16.png",\n    "48": "icons/icon48.png",\n    "128": "icons/icon128.png"\n  },\n  "permissions": [\n    "storage"\n  ]\n}\n'],
  '설치형 웹앱 manifest': ['manifest.webmanifest', '{\n  "name": "앱 이름",\n  "short_name": "앱",\n  "start_url": "./",\n  "scope": "./",\n  "display": "standalone",\n  "lang": "ko",\n  "background_color": "#ffffff",\n  "theme_color": "#ffd84a",\n  "icons": [\n    {\n      "src": "icons/icon-192.png",\n      "sizes": "192x192",\n      "type": "image/png"\n    },\n    {\n      "src": "icons/icon-512.png",\n      "sizes": "512x512",\n      "type": "image/png"\n    }\n  ]\n}\n'] };
$('#bNew').onclick = e => menu(e.currentTarget, Object.entries(TPL).map(([k, [n, t]]) => [k, () => addDoc(newDoc(n, t, { unsaved: 1 }))]));
$('#bOpen').onclick = openDlg; $('#bSave').onclick = () => save();
const tableData = () => { if (!ready()) return null; const d = cur; let tb = d.tb && d.mode === 'table' ? tableOf(d) : null; if (!tb) { const o = d.tb; tb = tableOf(d); if (!o && d.mode !== 'table') { } } if (!tb) { toast('표로 내보낼 목록이 없습니다'); return null; } const dict = tb.kind === 'dict', K = target(tb); return { head: [...(dict ? ['키'] : []), ...tb.cols.map(c => c.name)], rows: K.map(k => [...(dict ? [k] : []), ...tb.cols.map(c => cell(tb.node, k, c.key))]) }; };
const stem = () => cur.name.replace(/\.\w+$/, '');
$('#bMore').onclick = async e => {
  const at = e.currentTarget, R = framed ? [] : (await idb('recent', 'readonly', s => s.getAll()).catch(() => []) || []).sort((a, b) => b.at - a.at).slice(0, 6), c = !!cur && !cur.big;
  menu(at, [['붙여넣어 열기', () => pasteDlg('붙여넣어 열기', openPasted)], !framed && ['인터넷 주소로 열기', () => ask('인터넷 주소로 열기', 'GitHub 파일 주소도 됩니다. 사이트가 외부 접근을 막아 두면 열리지 않습니다.', 'https://', fromUrl)],
    ['큰 파일 보기 전용으로 열기', () => pickFile(openBig)], 0, { cap: 'GitHub' }, ['GitHub에서 열기', () => ghPanel()], c && cur.gh && ['GitHub에 커밋', () => ghCommit(), 'Ctrl+S'], c && ['GitHub에 새로 올리기', () => ghCommit(true)], 0, { cap: '여러 파일' }, ['합치기', mergePanel], ['일괄 변환', batchPanel], c && 0,
    c && cur.gh && ['PC로 내려받기', async () => { if (ready() && await download(cur.name, outText(cur))) { } }], c && !framed && window.showSaveFilePicker && ['다른 이름으로 저장', () => save(true), 'Ctrl+Shift+S'], c && ['파일 이름 바꾸기', () => ask('파일 이름 바꾸기', '저장할 때 쓸 이름입니다', cur.name, s => { if (s.trim()) { cur.name = s.trim(); cur.handle = null; cur.gh = null; persist(cur); renderAll(); } })],
    ...(R.length ? [0, { cap: '최근 파일' }, ...R.map(r => [r.name, async () => { try { if (await r.handle.requestPermission({ mode: 'readwrite' }) === 'granted') openFile(await r.handle.getFile(), r.handle); } catch (_) { toast('파일이 옮겨졌거나 지워졌습니다'); } }])] : []),
    ...(c ? [0, { cap: '내보내기' }, ['엑셀·한셀용 CSV', () => { const t = tableData(); t && download(stem() + '.csv', '\uFEFF' + J.toCSV(t.head, t.rows)); }], ['표 복사 (엑셀에 붙여넣기)', () => { const t = tableData(); t && clip(J.toCSV(t.head, t.rows, '\t')); }], ['마크다운 표 복사', () => { const t = tableData(); t && clip(J.toMD(t.head, t.rows)); }],
      ['JS 데이터 파일 (const DATA)', () => ready() && download(stem() + '.js', `const DATA = ${J.write(cur.root, cur.indent)};\n`)], isArr(cur.root) && ['JSON Lines', () => ready() && download(stem() + '.jsonl', cur.root.map(x => J.write(x, '')).join('\n') + '\n')], ['전체 복사', () => ready() && clip(J.write(cur.root, cur.indent))], ['한 줄로 압축해 복사', () => ready() && clip(J.write(cur.root, ''))]] : [])]);
};
$('#bTidy').onclick = e => menu(e.currentTarget, [['자동 복구', repair, '깨진 JSON'], ['모든 키 이름순 정렬', () => { if (!ready()) return; const m = cur.mode; if (m === 'text') setMode('tree'); const s = J.sortKeys(cur.root); carry(cur.root, s); commit(s); if (m === 'text') setMode('text'); }], ['빈 값 항목 지우기', () => { if (!ready()) return; let n = 0; const go = v => isObj(v) ? (m => { if (open.has(v)) open.add(m); return m; })(new Map([...v].map(([k, x]) => [k, go(x)]).filter(([, x]) => !(x === null || x === '') || (n++, false)))) : isArr(v) ? (a => { if (open.has(v)) open.add(a); return a; })(v.map(go)) : v; const r = go(cur.root), m = cur.mode; if (!n) return toast('빈 값이 없습니다'); if (m === 'text') setMode('tree'); commit(r); if (m === 'text') setMode('text'); toast(`빈 값 ${num(n)}개를 지웠습니다`, m === 'text' ? undefined : ['되돌리기', () => undo(true)]); }, 'null, 빈 문자'],
  ['모두 펼치기', () => { if (!ready()) return; if (cur.mode !== 'tree') setMode('tree'); open.delete(cur.root); toggle(0, true); }], ['모두 접기', () => { if (!ready()) return; if (cur.mode !== 'tree') setMode('tree'); open.add(cur.root); toggle(0, true); toggle(0); }]]);
$('#bUndo').onclick = () => undo(true); $('#bRedo').onclick = () => undo(false); $('#bFind').onclick = openFind; $('#bDiff').onclick = () => diffPanel(); $('#bScan').onclick = scanPanel; $('#bRule').onclick = () => { if (ready()) { if (cur.mode !== 'table' && J.tables(cur.root).some(t => t.kind !== 'list')) setMode('table'); rulePanel(); } }; $('#bSum').onclick = sumPanel;
$('#modes').onclick = e => { const m = e.target.dataset.m; m && cur && setMode(m); };
$('#tabs').onclick = e => { const t = e.target.dataset; if (t.x) closeDoc(docs.find(d => d.id === t.x)); else if (t.id && t.id !== cur?.id) { if (cur.mode === 'text') syncText(cur); closeFind(); show(docs.find(d => d.id === t.id)); } };
$('#fInd').onchange = e => { const d = cur, m = d.mode; if (m === 'text' && !ready()) return status(); d.indent = e.target.value; if (m === 'text') { const t = d.textDirty || d.base !== d.root; if (d.base !== d.root && d.base) d.past.push({ root: d.base, sel: d.sel }); d.cm = null; d.textDirty = false; if (t) { /* 바뀐 내용은 root 에 남아 있음 */ } } persist(d); renderAll(); };
$('#fPath').onclick = () => cur && !cur.big && cur.mode !== 'text' && clip(pathText(cur.sel));
addEventListener('keydown', e => {
  const c = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), inp = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName), cmf = e.target.closest?.('.CodeMirror'); if ($('#dlg').open) return;
  if (c && k === 's') save(e.shiftKey ? true : undefined); else if (c && k === 'o') openDlg(); else if (c && k === 'f') openFind(); else if (c && !inp && !cmf && k === 'z') undo(!e.shiftKey); else if (c && !inp && !cmf && k === 'y') undo(false);
  else if (e.altKey && cur && '123'.includes(e.key)) setMode(['tree', 'table', 'text'][e.key - 1]); else if (k === 'escape' && find) closeFind(true); else if (k === 'escape' && !side.hidden) closeSide(); else return; e.preventDefault();
});
addEventListener('paste', e => { if (/INPUT|TEXTAREA/.test(e.target.tagName) || e.target.closest?.('.CodeMirror') || $('#dlg').open) return; const s = e.clipboardData.getData('text'); if (e.clipboardData.files.length) { for (const f of e.clipboardData.files) openFile(f); e.preventDefault(); } else if (s.trim()) { e.preventDefault(); openPasted(s); } });
let dn = 0; addEventListener('dragenter', e => { if (e.dataTransfer?.types.includes('Files')) { dn++; $('#drop').hidden = false; } }); addEventListener('dragleave', () => { if (dn && !--dn) $('#drop').hidden = true; }); addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); }, true);
addEventListener('drop', async e => { if (!e.dataTransfer?.files.length) return; e.preventDefault(); e.stopPropagation(); dn = 0; $('#drop').hidden = true; const L = [...e.dataTransfer.items].filter(i => i.kind === 'file').map(i => ({ f: i.getAsFile(), h: !framed && i.getAsFileSystemHandle ? i.getAsFileSystemHandle().catch(() => null) : null })); for (const { f, h } of L) { const hh = await h; if (hh?.kind === 'directory') continue; if (f) await openFile(f, hh || null); } }, true);
const ro = new ResizeObserver(() => { if (editing) return; renderTree(); renderTable(); cmv?.refresh(); }); ro.observe($('#main'));

/* ── 규칙 검사 ── */
const PRE = 'json-editor:', TK = PRE + 'gh-token', ghio = /\.github\.io$/.test(location.hostname); // github.io 에서는 여러 앱이 저장소를 함께 쓰므로 이름을 구분한다
const store = { get(k) { try { return JSON.parse(localStorage.getItem(PRE + k) ?? (ghio ? null : localStorage.getItem(k))); } catch (_) { return null; } }, set(k, v) { k = PRE + k; try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (_) { } } };
const RT = [['', '아무거나'], ['string', '문자'], ['number', '숫자'], ['integer', '정수'], ['boolean', '참/거짓'], ['array', '배열'], ['object', '객체']];
const ruleKey = d => 'rules|' + d.name + '|' + pathText(d.tb.path);
function gotoCell(p) { // [..표 경로, 행, 열] 칸으로
  const d = cur, tb = d.tb; if (d.mode !== 'table' && !setMode('table')) return; const k = p[tb.path.length], c = p[tb.path.length + 1]; let i = d.tb.view.indexOf(k);
  if (i < 0) { Object.assign(d.tb, { q: '', only: undefined, dup: undefined, empty: undefined, view: null }); renderAll(); i = d.tb.view.indexOf(k); }
  vTable.scrollTop = Math.max(0, i * RH() - vTable.clientHeight / 3); const j = tb.cols.findIndex(x => x.key === c); if (j < 0 || i < 0) { renderTable(); return; } editCell(i, j);
}
function rulePanel(run) {
  if (!ready()) return; const d = cur, tb = tableOf(d);
  if (!tb || tb.kind === 'list') { const b = openSide('규칙 검사', `<p>${tb ? '열이 있는 목록에서만 열 규칙을 정할 수 있습니다.' : '표로 볼 목록이 없습니다.'} 스키마 파일로는 검사할 수 있습니다.</p><div class="act"><button class="btn" id="rF">스키마 파일로 검사</button></div>`); b.onclick = e => { if (e.target.id === 'rF') schemaFile(); }; return; }
  const was = !side.hidden && side.dataset.p === 'rule', top = was ? side.querySelector('.bd').scrollTop : 0, rk = ruleKey(d);
  let R = tb.rules || (tb.rules = store.get(rk)); const saved = !!R; if (!R) R = tb.rules = J.inferRules(tb.node);
  const have = new Set(R.map(r => r.key)); for (const c of tb.cols) if (!have.has(c.key)) R.push({ key: c.key });
  const L = J.checkRules(tb.node, R), badRows = new Set(L.map(x => x.path[0])); tb.bad = new Map(L.map(x => [JSON.stringify(x.path), x.msg]));
  if (d.mode === 'table') renderTable(true);
  const opened = was ? new Set([...side.querySelectorAll('details[open]')].map(x => x.dataset.k)) : new Set();
  const say = r => [r.req && '필수', r.type && RT.find(x => x[0] === r.type)[1], r.fmt && J.FORMAT[r.fmt][0], r.uniq && '중복 금지', r.list?.length && `${r.list.length}가지 값만`, (r.min ?? r.max) !== undefined && `${r.min ?? ''}~${r.max ?? ''}`, r.pat && '정규식'].filter(Boolean).join(', ') || '규칙 없음';
  const b = openSide('규칙 검사', `<div class="big"><div><b>${num(L.length + L.more)}</b>어긋난 칸</div><div><b>${num(badRows.size)}</b>어긋난 행</div><div><b>${num(size(tb.node))}</b>전체 행</div></div>
  <p>${saved ? '저장해 둔 규칙으로 검사했습니다.' : '지금 데이터를 보고 규칙을 추천했습니다. 아래에서 고치면 바로 다시 검사합니다.'}</p>
  <div class="act">${L.length ? `<button class="btn pri" id="rOnly">${tb.only ? '모든 행 보기' : '어긋난 행만 보기'}</button>` : ''}<button class="btn" id="rAuto">규칙 다시 추천</button><button class="btn" id="rOut">스키마로 내보내기</button><button class="btn" id="rF">스키마 파일로 검사</button></div>
  ${L.slice(0, 100).map((x, i) => `<div class="it"><button class="pt" data-g="${i}">${esc(typeof x.path[0] === 'number' ? x.path[0] + 1 + '행' : x.path[0])}${x.path[1] !== undefined ? ' › ' + esc(x.path[1]) : ''}</button><div>${esc(x.msg)}</div></div>`).join('')}${L.length > 100 ? `<p>처음 100건만 보여 줍니다. 표에서는 모두 붉은 테두리로 표시됩니다.</p>` : ''}
  <div class="it"><b>열마다 정한 규칙</b></div>${R.map((r, i) => `<details class="rl" data-k="${esc(r.key)}" ${opened.has(r.key) ? 'open' : ''}><summary><b>${esc(r.key)}</b> <small>${esc(say(r))}</small></summary><div class="rg" data-r="${i}">
  <label class="ck"><input type="checkbox" data-f="req" ${r.req ? 'checked' : ''}>꼭 채워야 함</label><label class="ck"><input type="checkbox" data-f="uniq" ${r.uniq ? 'checked' : ''}>중복 금지</label>
  <label>형식<select data-f="type">${RT.map(([v, t]) => `<option value="${v}" ${v === (r.type || '') ? 'selected' : ''}>${t}</option>`).join('')}</select></label><label>글자 모양<select data-f="fmt"><option value="">아무거나</option>${Object.entries(J.FORMAT).map(([v, [t]]) => `<option value="${v}" ${v === r.fmt ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
  <label>최소 (값·글자 수·개수)<input data-f="min" inputmode="decimal" value="${r.min ?? ''}"></label><label>최대<input data-f="max" inputmode="decimal" value="${r.max ?? ''}"></label>
  <label class="w">허용할 값 (쉼표로 구분)<input data-f="list" value="${esc((r.list || []).join(', '))}"></label><label class="w">정규식<input data-f="pat" value="${esc(r.pat || '')}" spellcheck="false"></label></div></details>`).join('')}`);
  side.dataset.p = 'rule'; b.scrollTop = top; const keep = () => store.set(rk, R);
  b.onchange = e => {
    const f = e.target.dataset.f; if (!f) return; const r = R[e.target.closest('[data-r]').dataset.r], v = e.target.value.trim();
    if (f === 'req' || f === 'uniq') r[f] = e.target.checked; else if (f === 'min' || f === 'max') { if (v === '' || isNaN(v)) delete r[f]; else r[f] = Number(v); } else if (f === 'list') r.list = v ? v.split(/\s*,\s*/).filter(Boolean) : undefined;
    else if (f === 'pat') { try { new RegExp(v); r.pat = v || undefined; } catch (_) { toast('정규식이 올바르지 않습니다'); return; } } else r[f] = v || undefined;
    if (tb.only) { tb.only = undefined; tb.view = null; } keep(); rulePanel();
  };
  b.onclick = e => {
    const id = e.target.id, g = e.target.dataset.g; if (g) return gotoCell([...tb.path, ...L[g].path]);
    if (id === 'rOnly') { if (d.mode !== 'table') setMode('table'); const t = d.tb; t.only = t.only ? undefined : badRows; t.view = null; renderAll(); rulePanel(); } else if (id === 'rF') schemaFile();
    else if (id === 'rAuto') { tb.rules = J.inferRules(tb.node); store.set(rk, null); tb.only = undefined; tb.view = null; renderAll(); rulePanel(); toast('지금 데이터에 맞춰 규칙을 새로 만들었습니다'); }
    else if (id === 'rOut') { keep(); download(stem() + '.schema.json', J.write(J.rulesToSchema(R, tb.kind, tb.path)) + '\n'); }
  };
}
function schemaFile() {
  pickFile(async f => {
    try {
      const S = J.read(J.decode(await f.arrayBuffer()).text.replace(/\r\n/g, '\n'), f.name).value, L = J.validate(cur.root, S);
      const b = openSide('스키마 검사', `<div class="big"><div><b>${num(L.length + L.more)}</b>어긋난 곳</div></div><p>기준: <b>${esc(f.name)}</b></p>${L.skipped.length ? `<p>이 앱이 다루지 않아 건너뛴 조건: ${esc(L.skipped.join(', '))}</p>` : ''}${L.length ? '<div class="act"><button class="btn" id="vC">목록 복사</button></div>' : '<p><b>스키마에 모두 맞습니다.</b></p>'}${L.slice(0, 300).map((x, i) => `<div class="it"><button class="pt" data-g="${i}">${esc(pathText(x.path))}</button><div>${esc(x.msg)}</div></div>`).join('')}`);
      b.onclick = e => { if (e.target.dataset.g) jump(L[e.target.dataset.g].path); else if (e.target.id === 'vC') clip(J.toMD(['위치', '문제'], L.map(x => [pathText(x.path), x.msg]))); };
    } catch (e) { toast('스키마 파일을 쓰지 못했습니다: ' + e.message); }
  });
}

/* ── 여러 파일 합치기 ── */
let pool = [], mOpt = { mode: 'list', src: true, dedupe: false, off: new Set() };
function mergePanel() {
  finishEdit(); if (cur?.mode === 'text') syncText(cur);
  const all = [...docs.filter(d => !d.big && !d.err && isBox(d.root)).map(d => ({ id: d.id, name: d.name, value: d.root })), ...pool], use = all.filter(x => !mOpt.off.has(x.id)), keys = J.commonKeys(use), M = [['list', '목록 이어 붙이기'], ['by', '같은 행끼리 합치기'], ['deep', '설정 파일처럼 겹쳐 합치기'], ['named', '파일 이름별로 묶기']];
  if (!keys.includes(mOpt.key)) mOpt.key = keys[0];
  const b = openSide('여러 파일 합치기', `<p>위에 있는 파일부터 차례로 합칩니다. 원본은 그대로 두고 새 탭에 결과를 만듭니다.</p>${all.map((x, i) => `<div class="it"><div class="row"><label class="ck"><input type="checkbox" data-u="${i}" ${mOpt.off.has(x.id) ? '' : 'checked'}>${esc(x.name)}</label><small>${TYPE_KO[typeOf(x.value)]} ${num(size(x.value))}개</small></div></div>`).join('') || '<p>합칠 파일이 없습니다.</p>'}
  <div class="act"><button class="btn" id="mAdd">파일 더 고르기</button>${pool.length ? '<button class="btn" id="mClr">고른 파일 비우기</button>' : ''}</div>
  <div class="rg"><label class="w">방식<select id="mMode">${M.map(([v, t]) => `<option value="${v}" ${v === mOpt.mode ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
  ${mOpt.mode === 'list' ? `<label class="ck w"><input type="checkbox" id="mSrc" ${mOpt.src ? 'checked' : ''}>어느 파일에서 왔는지 '출처' 열 넣기</label><label class="ck w"><input type="checkbox" id="mDed" ${mOpt.dedupe ? 'checked' : ''}>똑같은 항목은 한 번만</label>` : ''}
  ${mOpt.mode === 'by' ? (keys.length ? `<label class="w">무엇이 같으면 같은 행인가<select id="mKey">${keys.map(k => `<option ${k === mOpt.key ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select></label><label class="ck w"><input type="checkbox" id="mFill" ${mOpt.fill ? 'checked' : ''}>값이 다르면 앞 파일 것을 남기기 (빈 칸만 채움)</label>` : '<p class="w">모든 파일에 함께 있는 키가 없습니다.</p>') : ''}</div>
  <p>${{ list: '목록은 이어 붙이고, 목록이 아닌 파일은 한 항목으로 넣습니다.', by: '번호나 id가 같은 행을 한 행으로 모읍니다. 값이 다르면 뒤 파일 것을 씁니다.', deep: '같은 키 안쪽까지 겹쳐 합칩니다. 값이 다르면 뒤 파일 것을 씁니다.', named: '{"파일이름": 내용} 모양의 객체 하나로 묶습니다.' }[mOpt.mode]}</p>
  <div class="act"><button class="btn pri" id="mGo" ${use.length < 2 || (mOpt.mode === 'by' && !keys.length) ? 'disabled' : ''}>${num(use.length)}개 파일 합치기</button></div>`);
  b.onchange = e => { const t = e.target; if (t.dataset.u) { const id = all[t.dataset.u].id; t.checked ? mOpt.off.delete(id) : mOpt.off.add(id); } else if (t.id === 'mMode') mOpt.mode = t.value; else if (t.id === 'mKey') mOpt.key = t.value; else if (t.id === 'mSrc') mOpt.src = t.checked; else if (t.id === 'mDed') mOpt.dedupe = t.checked; else if (t.id === 'mFill') mOpt.fill = t.checked; mergePanel(); };
  b.onclick = e => {
    const id = e.target.id; if (id === 'mClr') { pool = []; mergePanel(); }
    if (id === 'mAdd') pickFile(null, async fs => { for (const f of fs) try { const t = J.decode(await f.arrayBuffer()).text.replace(/\r\n/g, '\n'), v = /\.(csv|tsv)$/i.test(f.name) ? J.fromCSV(t) : J.read(t, f.name).value; if (isBox(v)) pool.push({ id: 'p' + seq++, name: f.name, value: v }); } catch (er) { toast(`${f.name}: ${er.message}`); } mergePanel(); });
    if (id === 'mGo') {
      const P = use.map(x => ({ name: x.name, value: x.value })); let src = '출처'; while (P.some(p => (isArr(p.value) ? p.value : [p.value]).some(r => isObj(r) && r.has(src)))) src += '_';
      const r = mOpt.mode === 'list' ? J.mergeList(P, { src: mOpt.src && src, dedupe: mOpt.dedupe }) : mOpt.mode === 'by' ? J.mergeBy(P, mOpt.key, mOpt.fill) : mOpt.mode === 'deep' ? { value: P.map(p => p.value).reduce(J.mergeDeep), note: '' } : (() => { const m = new Map(); for (const p of P) m.set(freeKey(m, p.name.replace(/\.\w+$/, '')), p.value); return { value: m, note: '' }; })();
      pool = []; closeSide(); addDoc(newDoc('합친 파일.json', J.write(r.value) + '\n', { unsaved: 1 })); toast(`${P.length}개 파일을 합쳤습니다${r.note ? '. ' + r.note : ''}`);
    }
  };
}

/* ── 여러 파일 일괄 변환 ── */
let cOpt = store.get('batch') || { to: 'keep', indent: 'keep', repair: true };
function batchPanel() {
  const canDir = !framed && window.showDirectoryPicker, sel = (id, L, v) => `<select id="${id}">${L.map(([a, t]) => `<option value="${esc(a)}" ${a === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`, ck = (id, t) => `<label class="ck w"><input type="checkbox" id="${id}" ${cOpt[id.slice(2)] ? 'checked' : ''}>${t}</label>`;
  const b = openSide('여러 파일 일괄 변환', `<div class="rg"><label class="w">바꿀 형식${sel('c_to', [['keep', '원래 형식 그대로 (CSV는 JSON으로)'], ['json', 'JSON'], ['csv', '엑셀·한셀용 CSV'], ['jsonl', 'JSON Lines'], ['js', 'JS 데이터 파일']], cOpt.to)}</label><label class="w">들여쓰기${sel('c_indent', [['keep', '파일마다 원래대로'], ['  ', '2칸'], ['    ', '4칸'], ['\t', '탭'], ['', '한 줄로 압축']], cOpt.indent)}</label>${ck('c_repair', '깨진 JSON은 자동 복구')}${ck('c_sort', '키를 이름순으로 정렬')}${ck('c_prune', '빈 값(null, 빈 문자) 지우기')}</div>
  <p>옛 한글 인코딩(CP949) 파일은 UTF-8로 바뀝니다. 원본은 건드리지 않습니다.</p><div class="act"><button class="btn pri" id="cF">파일 고르기</button>${canDir ? '<button class="btn" id="cD">폴더 고르기</button>' : ''}</div>${canDir ? '<p>폴더를 고르면 하위 폴더까지 찾아 그 안의 <b>변환결과</b> 폴더에 저장합니다.</p>' : ''}`);
  b.onchange = e => { const t = e.target; if (!t.id.startsWith('c_')) return; cOpt[t.id.slice(2)] = t.type === 'checkbox' ? t.checked : t.value; store.set('batch', cOpt); };
  b.onclick = async e => {
    if (e.target.id === 'cF') pickFile(null, fs => runBatch([...fs].map(f => ({ name: f.name, get: async () => f }))));
    if (e.target.id === 'cD') try {
      const dir = await showDirectoryPicker({ mode: 'readwrite' }), L = [];
      await (async function walk(h, pre) { for await (const [n, x] of h.entries()) { if (x.kind === 'directory') { if (!/^(변환결과|node_modules|\.git)$/.test(n)) await walk(x, pre + n + '/'); } else if (/\.(json|jsonl|ndjson|geojson|webmanifest|csv|tsv)$/i.test(n)) L.push({ name: pre + n, get: () => x.getFile() }); } })(dir, '');
      if (!L.length) return toast('이 폴더에 바꿀 파일이 없습니다'); runBatch(L, dir);
    } catch (er) { if (er.name !== 'AbortError') toast('폴더를 읽지 못했습니다: ' + er.message); }
  };
}
async function runBatch(L, dir) {
  const ok = [], log = []; let t = Date.now();
  for (const [i, x] of L.entries()) {
    try { const f = await x.get(); if (f.size > 100e6) throw Error('100MB가 넘습니다'); const sl = x.name.lastIndexOf('/') + 1, r = J.convertFile(x.name.slice(sl), await f.arrayBuffer(), cOpt); r.name = x.name.slice(0, sl) + r.name; ok.push(r); log.push({ n: x.name, m: r.notes.join(', ') || '그대로 변환' }); }
    catch (e) { log.push({ n: x.name, e: e.message }); }
    if (Date.now() - t > 200) { t = Date.now(); toast(`${num(i + 1)} / ${num(L.length)}개 처리 중`); await new Promise(r => setTimeout(r)); }
  }
  if (dir && ok.length) { const used = new Set(); for (const r of ok) { let nm = r.name; for (let i = 2; used.has(nm); i++) nm = r.name.replace(/(\.[^./]*)$/, `_${i}$1`); used.add(nm); try { let h = await dir.getDirectoryHandle('변환결과', { create: true }); const ps = nm.split('/'), n = ps.pop(); for (const p of ps) h = await h.getDirectoryHandle(p, { create: true }); const w = await (await h.getFileHandle(n, { create: true })).createWritable(); await w.write(r.text); await w.close(); } catch (e) { log.push({ n: nm, e: '저장 실패: ' + e.message }); } } }
  $('#toast').hidden = true; const bad = log.filter(x => x.e);
  const b = openSide('일괄 변환 결과', `<div class="big"><div><b>${num(ok.length)}</b>성공</div><div><b>${num(bad.length)}</b>실패</div></div>${dir ? `<p>고른 폴더의 <b>변환결과</b> 폴더에 저장했습니다.</p>` : ok.length ? `<div class="act"><button class="btn pri" id="zGo">${ok.length > 1 ? 'ZIP으로 받기' : '파일 받기'}</button></div>` : ''}${[...bad, ...log.filter(x => !x.e)].slice(0, 500).map(x => `<div class="it"><b>${esc(x.n)}</b><div class="tag ${x.e ? 'high' : 'low'}" style="font-weight:400">${esc(x.e || x.m)}</div></div>`).join('')}<div class="act"><button class="btn" id="zBack">다른 파일 변환</button></div>`);
  b.onclick = e => { if (e.target.id === 'zGo') ok.length > 1 ? download('변환결과.zip', new Blob(J.zipText(ok))) : download(ok[0].name, ok[0].text); if (e.target.id === 'zBack') batchPanel(); };
}

/* ── 대용량 보기 ── */
const vBig = $('#vBig'), BIGMAX = 60e6, mb = n => n >= 1e9 ? (n / 1e9).toFixed(2) + 'GB' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'MB' : n >= 1e3 ? Math.round(n / 1e3) + 'KB' : n + 'B';
const limitBig = () => matchMedia('(pointer:coarse)').matches ? 30e6 : 100e6;
function bigWorker() {
  const src = $('#bigsrc'), w = src ? new Worker(URL.createObjectURL(new Blob([$('#coresrc').textContent, '\n', src.textContent], { type: 'text/javascript' }))) : new Worker('big.js'); let n = 0; const wait = new Map();
  w.onmessage = ({ data: m }) => { const x = wait.get(m.id); if (!x) return; if (m.p !== undefined) return x.tick && x.tick(m.p, m.n); wait.delete(m.id); m.e ? x.no(Error(m.e)) : x.ok(m.r); };
  w.onerror = e => { for (const x of wait.values()) x.no(Error(e.message || '읽기 도구를 시작하지 못했습니다')); wait.clear(); };
  return { call: (op, a, tick) => new Promise((ok, no) => { const id = ++n; wait.set(id, { ok, no, tick }); w.postMessage({ id, op, ...a }); }), stop: () => w.postMessage({ op: 'stop' }), end: () => w.terminate() };
}
async function openBig(f) {
  const d = { id: 'b' + Date.now().toString(36) + seq++, name: f.name, mode: 'big', big: { w: bigWorker(), size: f.size, stack: [], busy: '여는 중' }, past: [], future: [], sel: [], root: null, savedRoot: undefined, indent: '', enc: '' };
  docs.push(d); show(d);
  try { const r = await d.big.w.call('open', { file: f, lines: /\.(jsonl|ndjson)$/i.test(f.name) }); d.enc = r.enc; d.big.stack = [{ name: '전체', start: r.start, type: r.type, from: 0 }]; await bigLoad(d); }
  catch (e) { d.big.busy = ''; d.big.err = e.message; cur === d && renderBig(); }
}
async function bigLoad(d) {
  const B = d.big, L = B.stack[B.stack.length - 1], tick = (p, n) => { B.busy = `훑는 중 ${Math.round(p * 100)}%${n ? `, ${num(n)}개` : ''}`; cur === d && $('#bB') && ($('#bB').textContent = B.busy); };
  B.busy = '읽는 중'; B.err = ''; if (cur === d) renderBig();
  try {
    await B.w.call('index', { start: L.start, type: L.type }, tick);
    if (L.q && !L.only) { const r = await B.w.call('filter', { start: L.start, type: L.type, q: L.q }, tick); L.only = r.only; L.bad = r.bad; }
    L.page = await B.w.call('page', { start: L.start, type: L.type, from: L.from, count: 200, only: L.only });
  } catch (e) { B.err = e.message; if (L.q && !L.only) L.q = ''; }
  B.busy = ''; if (cur === d) { renderBig(); vBig.scrollTop = 0; }
}
function renderBig() {
  const d = cur, B = d.big, L = B.stack[B.stack.length - 1], P = L?.page; sub.hidden = false; sub.className = '';
  sub.innerHTML = `${B.stack.map((s, i) => `<button class="btn" data-s="${i}" ${i === B.stack.length - 1 ? 'disabled style="opacity:1;font-weight:600"' : ''}>${esc(cut(String(s.name), 30))}</button>`).join('')}<input class="q" id="bQ" type="search" placeholder="검색식을 적고 Enter. 예: 업무 AND 금액>100" aria-label="검색식" value="${esc(L?.q || '')}"><span class="cnt" id="bB">${esc(B.busy || (P ? L.only ? `${num(P.n)} / ${num(P.total)}개` : `${num(P.total)}개` : ''))}</span>${B.busy ? '<button class="btn" id="bS">멈추기</button>' : P ? `<button class="btn" id="bE">${L.only ? '결과를 편집기로' : '이 목록을 편집기로'}</button>${B.stack.length && !L.only && P.total > 1 ? '<button class="btn" id="bK">나눠 저장</button>' : ''}` : ''}`;
  const q = $('#bQ'); q.disabled = !!B.busy || !P; q.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { L.q = q.value.trim(); L.only = undefined; L.from = 0; bigLoad(d); } }; q.onsearch = () => { if (!q.value && L.q) { L.q = ''; L.only = undefined; L.from = 0; bigLoad(d); } };
  if (B.busy) { const s = $('#bS'); s.onclick = () => B.w.stop(); if (!P) { vBig.innerHTML = `<div class="empty"><b>${esc(d.name)}</b>${mb(B.size)} 파일의 항목 위치를 찾고 있습니다. 파일 전체를 메모리에 올리지 않습니다.</div>`; return; } }
  if (!P) { vBig.innerHTML = `<div class="empty"><b>열지 못했습니다</b>${esc(B.err)}</div>`; return; }
  const V = P.items.map(x => { if (x.text === null) return undefined; try { return J.parse(x.text).value; } catch (_) { return undefined; } }), O = V.filter(isObj), tbl = O.length > V.length / 2 && L.type !== 'object', C = tbl ? J.columns(O).slice(0, 40) : [];
  const show1 = v => v === undefined ? '' : isBox(v) ? esc(isArr(v) ? peek(v) || `[${v.length}]` : `{${v.size}} ${peek(v)}`) : esc(cut(plain(v), 120));
  const last = Math.max(0, Math.ceil(P.n / 200) - 1), pg = L.from / 200;
  vBig.innerHTML = `${B.err ? `<p class="tag high" style="padding:0 14px">${esc(B.err)}</p>` : ''}${P.cut ? '<p class="tag high" style="padding:0 14px">파일이 닫는 괄호 없이 끝났습니다. 내려받다 끊긴 파일일 수 있습니다.</p>' : ''}${L.bad ? `<p class="tag mid" style="padding:0 14px">형식이 잘못된 항목 ${num(L.bad)}개는 검색에서 뺐습니다.</p>` : ''}
  <table class="bt"><thead><tr><th>${L.type === 'object' ? '키' : '번호'}</th>${tbl ? C.map(c => `<th>${esc(c.key)}</th>`).join('') : '<th>내용</th><th>크기</th>'}</tr></thead><tbody>${P.items.map((x, i) => `<tr data-i="${i}"><th scope="row"><button class="pt">${typeof x.k === 'number' ? num(x.k + 1) : esc(cut(x.k, 60))}</button></th>${tbl ? isObj(V[i]) ? C.map(c => { const v = V[i].get(c.key); return `<td class="${v === undefined ? '' : typeOf(v)}">${show1(v)}</td>`; }).join('') : `<td colspan="${C.length}">${esc(cut(x.head || x.text || '', 200))}</td>` : `<td class="${x.type}">${x.type === 'array' || x.type === 'object' ? `<b>${TYPE_KO[x.type]}</b> ` : ''}${V[i] !== undefined ? show1(V[i]) : esc(cut(x.head || x.text || '', 200))}</td><td>${mb(x.len)}</td>`}</tr>`).join('')}</tbody></table>${P.n ? '' : '<div class="empty"><b>맞는 항목이 없습니다</b></div>'}
  ${last ? `<div class="act" style="padding:0 14px"><button class="btn" id="pP" ${pg ? '' : 'disabled'}>이전 200개</button><label>쪽 <input id="pN" inputmode="numeric" style="width:90px" value="${pg + 1}"> / ${num(last + 1)}</label><button class="btn" id="pX" ${pg < last ? '' : 'disabled'}>다음 200개</button></div>` : ''}`;
  const go = p => { L.from = Math.max(0, Math.min(last, p)) * 200; bigLoad(d); };
  if (last) { $('#pP').onclick = () => go(pg - 1); $('#pX').onclick = () => go(pg + 1); $('#pN').onchange = e => go((parseInt(e.target.value) || 1) - 1); }
  sub.onclick = async e => {
    if (cur !== d) return; const t = e.target; if (t.dataset.s !== undefined) { if (B.busy) return; B.stack.length = +t.dataset.s + 1; return renderBig(); }
    if (t.id === 'bE') try { toast('옮기는 중입니다'); const s = await B.w.call('gather', { start: L.start, type: L.type, only: L.only, max: BIGMAX }); openText(stem() + (L.only ? ' 검색 결과' : B.stack.length > 1 ? ' ' + L.name : ' 일부') + (L.type === 'lines' && !L.only ? '.jsonl' : '.json'), s, { unsaved: 1 }); } catch (er) { toast(er.message); }
    if (t.id === 'bK') ask('나눠 저장', `한 파일에 몇 개씩 담을까요? 전체 ${num(P.total)}개를 여러 JSON으로 나눠 ZIP 하나로 받습니다.`, String(Math.max(1, Math.ceil(P.total / 10))), async s => { const per = parseInt(s.replace(/,/g, '')); if (!(per > 0)) return toast('숫자를 적어 주세요'); if (P.total / per > 5000) return toast('파일이 5,000개를 넘습니다. 더 크게 나눠 주세요'); try { const r = await B.w.call('split', { start: L.start, type: L.type, per, stem: stem() }, (p, k) => toast(`${num(k)}번째 파일 만드는 중 (${Math.round(p * 100)}%)`)); await download(stem() + ' 나눔.zip', r.blob); } catch (er) { toast(er.message); } });
  };
  vBig.onclick = e => { const tr = e.target.closest('tr[data-i]'); if (tr && !B.busy) bigItem(d, L, P.items[tr.dataset.i]); };
}
async function bigItem(d, L, x) {
  const B = d.big, box = x.type === 'object' || x.type === 'array', into = () => { B.stack.push({ name: typeof x.k === 'number' ? `${num(x.k + 1)}번` : x.k, start: x.start, type: x.type, from: 0 }); closeSide(); bigLoad(d); };
  if (box && x.len > 2e6) return into();
  let s; try { s = x.text ?? await B.w.call('text', { a: x.start, b: x.start + x.len }); } catch (e) { return toast(e.message); }
  let v, bad; try { v = J.parse(s).value; } catch (e) { bad = e.message; }
  const b = openSide(typeof x.k === 'number' ? `${num(x.k + 1)}번 항목` : cut(x.k, 24), `<div class="act"><button class="btn pri" id="iE">편집기로 열기</button><button class="btn" id="iC">복사</button>${box ? '<button class="btn" id="iN">안으로 들어가기</button>' : ''}</div><p>${mb(x.len)}${bad ? `, <span class="tag high">${esc(bad)}</span>` : ''}</p><pre class="js">${esc(cut(v === undefined ? s : J.write(v), 60000))}</pre>`);
  b.onclick = e => { const id = e.target.id; if (id === 'iC') clip(v === undefined ? s : J.write(v)); else if (id === 'iN') into(); else if (id === 'iE') openText(`${stem()} ${typeof x.k === 'number' ? x.k + 1 : x.k}.json`, v === undefined ? s : J.write(v), { unsaved: 1 }); };
}

/* ── GitHub ── */
const GH = { repos: null, repo: null, tree: null };
const ghTok = () => { try { return sessionStorage.getItem(TK) || localStorage.getItem(TK) || ''; } catch (_) { return ''; } };
async function ghApi(path, o = {}) {
  const t = ghTok(), r = await fetch('https://api.github.com' + path, { method: o.method || 'GET', cache: 'no-store', headers: { Accept: o.raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(t ? { Authorization: 'Bearer ' + t } : {}), ...(o.body ? { 'Content-Type': 'application/json' } : {}) }, body: o.body && JSON.stringify(o.body) }).catch(() => { throw Error('GitHub에 연결하지 못했습니다. 인터넷 연결을 확인하세요'); });
  if (r.ok) return o.raw ? r.arrayBuffer() : r.json(); const m = (await r.json().catch(() => ({}))).message || '', lim = r.headers.get('x-ratelimit-remaining') === '0';
  const e = Error(r.status === 401 ? '토큰이 맞지 않거나 기한이 지났습니다' : lim ? 'GitHub 이용 횟수를 다 썼습니다. 토큰을 넣거나 한 시간 뒤에 다시 하세요' : r.status === 403 ? '이 저장소에 쓸 권한이 없습니다. 토큰의 Contents 권한을 확인하세요' : r.status === 404 ? '찾을 수 없습니다. 이름이 틀렸거나 토큰에 이 저장소 권한이 없습니다' : `GitHub 응답 ${r.status}: ${m}`); e.status = r.status; e.gh = m; throw e;
}
const enc = p => p.split('/').map(encodeURIComponent).join('/');
const b64 = s => { const u = new TextEncoder().encode(s); let o = ''; for (let i = 0; i < u.length; i += 32768) o += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(o); };
function ghPanel(msg) {
  if (framed) { openSide('GitHub', '<p>이 화면에서는 보안상 GitHub에 직접 연결할 수 없습니다. 인터넷 주소로 설치한 앱, 확장앱, PC용 파일에서 쓸 수 있습니다.</p>'); return; }
  const t = ghTok(), owner = store.get('gh-owner') || (/^([\w-]+)\.github\.io$/.exec(location.hostname) || [])[1] || '', R = GH.repos;
  const b = openSide('GitHub', `${msg ? `<p class="tag high">${esc(msg)}</p>` : ''}<div class="rg"><label class="w">계정 이름<input id="gO" value="${esc(owner)}" autocapitalize="off" spellcheck="false"></label></div><div class="act"><button class="btn pri" id="gL">저장소 불러오기</button></div>
  <details class="rl" ${(t || R) && !msg ? '' : 'open'}><summary><b>토큰</b> <small>${t ? '넣어 둠. 커밋할 수 있습니다' : '없음. 공개 저장소를 읽기만 합니다'}</small></summary><p>커밋하려면 GitHub에서 만든 토큰이 필요합니다. <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">토큰 만들기</a>에서 쓸 저장소만 고르고, 권한은 <b>Contents: Read and write</b> 하나만 주세요.</p><div class="rg"><label class="w">토큰<input id="gT" type="password" autocomplete="off" placeholder="${t ? '새 토큰으로 바꾸려면 입력' : 'github_pat_…'}"></label><label class="ck w"><input type="checkbox" id="gM">이 브라우저에 계속 보관</label></div><p><small>보관하지 않으면 창을 닫을 때 지워집니다. 함께 쓰는 PC에서는 보관하지 마세요. 토큰은 GitHub로만 보냅니다.${ghio ? ` 다만 ${esc(location.hostname)}에 올린 다른 앱도 같은 저장 공간을 쓰니, 오래 보관하려면 확장앱에서 쓰는 편이 안전합니다.` : ''}</small></p><div class="act"><button class="btn" id="gS">넣기</button>${t ? '<button class="btn" id="gX">토큰 지우기</button>' : ''}</div></details>
  ${R ? `<div class="rg"><label class="w">저장소 (${num(R.length)}개)<select id="gR"><option value="">고르세요</option>${R.map(r => `<option ${r.full_name === GH.repo?.full_name ? 'selected' : ''} value="${esc(r.full_name)}">${esc(r.name)}${r.private ? ' (비공개)' : ''}</option>`).join('')}</select></label></div>` : ''}<div id="gF">${GH.tree ? ghFiles('') : ''}</div>`);
  b.onclick = async e => {
    const x = e.target; if (x.id === 'gS') { const v = $('#gT').value.trim(); if (!v) return; try { sessionStorage.removeItem(TK); localStorage.removeItem(TK); ($('#gM').checked ? localStorage : sessionStorage).setItem(TK, v); } catch (_) { return toast('이 브라우저에서는 보관할 수 없습니다'); } GH.repos = null; GH.tree = null; GH.repo = null; ghRepos(); }
    else if (x.id === 'gX') { try { sessionStorage.removeItem(TK); localStorage.removeItem(TK); } catch (_) { } GH.repos = GH.tree = GH.repo = null; ghPanel(); toast('토큰을 지웠습니다'); } else if (x.id === 'gL') ghRepos(); else if (x.dataset.f !== undefined) ghOpen(GH.tree[x.dataset.f]);
  };
  b.onchange = e => { if (e.target.id === 'gR' && e.target.value) ghTree(e.target.value); }; b.oninput = e => { if (e.target.id === 'gQ') { const l = $('#gI'); l.innerHTML = ghItems(e.target.value); } };
}
const ghItems = q => { const w = q.toLowerCase(), L = GH.tree.map((f, i) => [f, i]).filter(([f]) => f.path.toLowerCase().includes(w)); return L.slice(0, 300).map(([f, i]) => `<div class="it"><div class="row"><button class="pt" data-f="${i}">${esc(f.path)}</button><small>${mb(f.size || 0)}</small></div></div>`).join('') || '<p>맞는 파일이 없습니다.</p>'; };
const ghFiles = () => `<input id="gQ" type="search" placeholder="파일 이름으로 찾기" aria-label="파일 이름으로 찾기" style="width:100%;margin:8px 0">${GH.cut ? '<p>파일이 너무 많아 일부만 보여 줍니다.</p>' : ''}<div id="gI">${ghItems('')}</div>`;
async function ghRepos() {
  const o = $('#gO')?.value.trim() || store.get('gh-owner') || ''; if (!o && !ghTok()) return toast('계정 이름을 적어 주세요'); store.set('gh-owner', o); toast('저장소를 불러오는 중입니다');
  try { let L = []; for (let p = 1; p <= 5; p++) { const r = await ghApi((ghTok() ? '/user/repos?affiliation=owner,collaborator,organization_member&' : `/users/${encodeURIComponent(o)}/repos?`) + `per_page=100&sort=pushed&page=${p}`); L.push(...r); if (r.length < 100) break; } if (ghTok() && o) { const m = L.filter(r => r.full_name.toLowerCase().startsWith(o.toLowerCase() + '/')); if (m.length) L = m; } GH.repos = L; GH.repo = GH.tree = null; $('#toast').hidden = true; ghPanel(L.length ? '' : '저장소가 없습니다'); } catch (e) { GH.repos = null; $('#toast').hidden = true; ghPanel(e.message); }
}
async function ghTree(full) {
  GH.repo = GH.repos.find(r => r.full_name === full); GH.tree = null; $('#gF').innerHTML = '<p>파일 목록을 읽는 중입니다.</p>'; const br = GH.repo.default_branch;
  try { const t = await ghApi(`/repos/${full}/git/trees/${encodeURIComponent(br)}?recursive=1`); if (GH.repo.full_name !== full) return; GH.cut = t.truncated; GH.tree = t.tree.filter(f => f.type === 'blob' && /\.(json|jsonl|ndjson|geojson|webmanifest|csv|tsv|js)$/i.test(f.path) && !/(^|\/)(node_modules|vendor)\/|\.min\.js$/.test(f.path)).sort((a, b) => /\.js$/.test(a.path) - /\.js$/.test(b.path) || a.path.localeCompare(b.path)); $('#gF') && ($('#gF').innerHTML = ghFiles()); }
  catch (e) { $('#gF') && ($('#gF').innerHTML = `<p class="tag high">${esc(e.status === 409 ? '빈 저장소입니다' : e.message)}</p>`); }
}
async function ghOpen(f) {
  const R = GH.repo, same = docs.find(d => d.gh && d.gh.repo === R.full_name && d.gh.path === f.path); if (same) return show(same);
  try { toast('여는 중입니다'); const buf = await ghApi(`/repos/${R.full_name}/git/blobs/${f.sha}`, { raw: 1 }), { text, enc: en } = J.decode(buf); $('#toast').hidden = true; openText(f.path.split('/').pop(), text, { enc: en, gh: { repo: R.full_name, branch: R.default_branch, path: f.path, sha: f.sha, open: !R.private } }); } catch (e) { toast(e.message); }
}
async function ghCommit(anew) {
  if (framed) return ghPanel(); if (!ready()) return; const d = cur; if (!ghTok()) return ghPanel('커밋하려면 토큰을 먼저 넣어 주세요');
  const g = anew ? null : d.gh, risk = !g || g.open !== false ? J.scan(d.root).filter(x => x.level !== 'low') : [], L = g && d.savedRoot ? J.diff(d.savedRoot, d.root) : null, c = t => L.filter(x => x.type === t).length;
  dlg(g ? 'GitHub에 커밋' : 'GitHub에 새로 올리기', `${g ? `<p><b>${esc(g.repo)}</b> › ${esc(g.path)} (${esc(g.branch)})</p>${L ? `<p>${L.length ? `추가 ${num(c('add'))}, 삭제 ${num(c('del'))}, 변경 ${num(c('chg'))}` : '값은 그대로이고 모양이나 순서만 바뀌었습니다'}</p>` : ''}` : `<label>저장소<input id="kR" list="kL" placeholder="계정/저장소" value="${esc(GH.repo?.full_name || (store.get('gh-owner') ? store.get('gh-owner') + '/' : ''))}" spellcheck="false" autocapitalize="off"></label><datalist id="kL">${(GH.repos || []).map(r => `<option value="${esc(r.full_name)}">`).join('')}</datalist><label>저장할 경로<input id="kP" value="${esc(d.name)}" spellcheck="false"></label>`}
  <label>커밋 메시지<input id="kM" value="${esc(g ? `${g.path.split('/').pop()} 수정` : `${d.name} 추가`)}"></label>${risk.length ? `<div class="it"><span class="tag high">공개되면 곤란할 수 있는 값 ${risk.length}곳</span><div>${risk.slice(0, 5).map(x => `${esc(x.label)} (${esc(pathText(x.path))})`).join('<br>')}</div><label class="ck"><input type="checkbox" id="kOk">확인했고 그대로 올립니다</label></div>` : ''}<p id="kE" class="tag high"></p>`, [['취소'], ['커밋', async () => {
    const say = m => { $('#kE').textContent = m; return false; }; if (risk.length && !$('#kOk').checked) return say('위 값들을 확인했다고 표시해 주세요'); const msg = $('#kM').value.trim(); if (!msg) return say('커밋 메시지를 적어 주세요');
    let t = g; $('#kE').textContent = '';
    try {
      if (!g) { const repo = $('#kR').value.trim(), path = $('#kP').value.trim().replace(/^\/+/, ''); if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !path) return say('저장소는 계정/이름 모양으로, 경로는 빠짐없이 적어 주세요'); const r = await ghApi('/repos/' + repo); t = { repo: r.full_name, branch: r.default_branch, path, open: !r.private }; const old = await ghApi(`/repos/${repo}/contents/${enc(path)}?ref=${encodeURIComponent(r.default_branch)}`).catch(e => { if (e.status === 404) return null; throw e; }); if (old) return say('같은 경로에 파일이 이미 있습니다. 그 파일을 GitHub에서 열어 고치거나 경로를 바꿔 주세요'); }
      await ghPut(d, t, msg); return true;
    } catch (e) { if (e.status === 409 || (e.status === 422 && /sha/i.test(e.gh))) { setTimeout(() => ghClash(d, t, msg)); return true; } return say(e.message); }
  }]]);
}
async function ghPut(d, g, message) {
  const root = d.root, r = await ghApi(`/repos/${g.repo}/contents/${enc(g.path)}`, { method: 'PUT', body: { message, content: b64(outText(d)), branch: g.branch, ...(g.sha ? { sha: g.sha } : {}) } });
  d.gh = { ...g, sha: r.content.sha }; d.name = g.path.split('/').pop(); if (d.root === root) { d.savedRoot = root; d.savedInd = d.indent; d.textDirty = false; } d.enc = 'UTF-8'; d.sample = false; GH.tree = GH.repo?.full_name === g.repo ? null : GH.tree; if (!GH.tree) GH.repo = null; persist(d); renderAll(); toast(`${g.repo}에 커밋했습니다`);
}
function ghClash(d, g, msg) {
  const latest = async () => { const o = await ghApi(`/repos/${g.repo}/contents/${enc(g.path)}?ref=${encodeURIComponent(g.branch)}`); return o.sha; };
  dlg('GitHub에서 먼저 바뀐 파일입니다', '<p>파일을 연 뒤에 다른 곳에서 커밋이 있었습니다. 덮어쓰면 최신 파일에서 그 변경 내용이 빠집니다. 이전 커밋 기록은 GitHub에 남습니다.</p>', [['취소'], ['덮어쓰기', async () => { try { await ghPut(d, { ...g, sha: await latest() }, msg); } catch (e) { toast(e.message); } }], ['최신본과 비교', async () => { try { const sha = await latest(), t = J.decode(await ghApi(`/repos/${g.repo}/git/blobs/${sha}`, { raw: 1 })).text; d.gh = { ...g, sha }; persist(d); show(d); diffPanel({ paste: J.read(t.replace(/\r\n/g, '\n'), d.name).value, name: 'GitHub 최신본' }); toast('비교한 뒤 필요한 값을 되살리고 다시 커밋하세요'); } catch (e) { toast(e.message); } }]]);
}

/* ── 확장앱: 보고 있던 탭의 JSON 가져오기 ── */
const inExt = self.chrome?.runtime?.id && location.protocol === 'chrome-extension:';
async function fromUrl(u) {
  u = u.trim().replace(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/blob\//, 'https://raw.githubusercontent.com/$1/');
  const get = async () => { const r = await fetch(u); if (!r.ok) throw Error('응답 ' + r.status); let n = u.split(/[?#]/)[0].split('/').pop(); try { n = decodeURIComponent(n); } catch (_) { } const { text, enc: en } = J.decode(await r.arrayBuffer()); openText(/\.\w{2,11}$/.test(n) ? n : (n || '웹') + '.json', text, { unsaved: 1, enc: en }); };
  try { await get(); } catch (e) { let o; try { o = new URL(u).origin + '/*'; } catch (_) { return toast('주소가 올바르지 않습니다'); } if (inExt && /^http/.test(u) && !/^응답/.test(e.message) && !await chrome.permissions.contains({ origins: [o] })) return dlg('이 사이트를 읽도록 허용할까요?', `<p><b>${esc(new URL(u).host)}</b>의 데이터를 읽으려면 한 번 허용해야 합니다.</p>`, [['취소'], ['허용하고 열기', async () => { if (await chrome.permissions.request({ origins: [o] })) get().catch(er => toast('주소를 열지 못했습니다: ' + er.message)); }]]); toast('주소를 열지 못했습니다: ' + e.message); }
}
async function fromTab() {
  const h = new URLSearchParams(location.hash.slice(1)); history.replaceState(null, '', location.pathname); if (h.get('url')) return fromUrl(h.get('url')); const id = +h.get('tab'); if (!id) return;
  try {
    const [{ result: r }] = await chrome.scripting.executeScript({ target: { tabId: id }, func: () => { const s = String(getSelection()), p = document.querySelector('body > pre'), j = /json|javascript|text\/plain|csv/.test(document.contentType); return { url: location.href, text: s.trim() ? s : p && (j || /^\s*[\[{]/.test(p.textContent)) ? p.textContent : j ? document.body.innerText : null, sel: !!s.trim() }; } });
    if (r?.text == null) return toast('그 화면에서 JSON을 찾지 못했습니다. JSON 주소를 열거나 글자를 선택한 뒤 누르세요'); if (r.sel) return openPasted(r.text); let n = r.url.split(/[?#]/)[0].split('/').pop(); try { n = decodeURIComponent(n); } catch (_) { } openText(/\.\w{2,11}$/.test(n) ? n : (n || '웹') + '.json', r.text, { unsaved: 1 });
  } catch (e) { if (!/chrome:|whale:|edge:|extension|gallery|webstore/i.test(e.message)) toast('그 탭의 내용을 읽지 못했습니다. PC에 있는 파일이라면 열기 단추로 여세요'); }
}

/* ── 시작 ── */
(async () => {
  db = await new Promise(ok => { try { const r = indexedDB.open('json-editor', 1); r.onupgradeneeded = () => { r.result.createObjectStore('docs', { keyPath: 'id' }); r.result.createObjectStore('recent', { keyPath: 'name' }); }; r.onsuccess = () => ok(r.result); r.onerror = r.onblocked = () => ok(null); setTimeout(() => ok(null), 2500); } catch (_) { ok(null); } });
  const L = (await idb('docs', 'readonly', s => s.getAll()).catch(() => []) || []).sort((a, b) => a.at - b.at);
  for (const r of L) { const d = newDoc(r.name, r.text, { enc: r.enc, handle: r.handle || null, mtime: r.mtime, sample: r.sample, gh: r.gh || null }); d.id = r.id; if (!d.err) d.mode = r.mode; if (r.dirty) { d.savedRoot = null; if (r.saved) try { d.savedRoot = J.read(r.saved, r.name).value; } catch (_) { } } docs.push(d); }
  if (!docs.length) { const d = newDoc('앱 목록 견본.json', SAMPLE, { sample: true }); d.sel = ['앱', 0]; docs.push(d); }
  cur = docs[docs.length - 1]; renderAll(); if (L.some(r => r.dirty)) toast('지난번 작업을 이어서 엽니다');
  if (inExt && location.hash.length > 1) fromTab();
  if (self.launchQueue) launchQueue.setConsumer(async p => { for (const h of p.files || []) await openFile(await h.getFile(), h); });
  if (!framed && location.protocol === 'https:' && 'serviceWorker' in navigator && document.querySelector('link[rel=manifest]')) navigator.serviceWorker.register('sw.js').catch(() => { });
})();
}
