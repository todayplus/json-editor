const J = require('../core.js'), A = require('assert'); let n = 0;
const t = (name, f) => { try { f(); n++; } catch (e) { console.log('FAIL', name, '\n ', e.message.slice(0, 500)); process.exitCode = 1; } };
const rep = s => J.write(J.parse(s, 'repair').value, '');
const rt = s => t('원문 유지 ' + s.slice(0, 30), () => A.equal(J.write(J.read(s).value, ''), s));
rt('{"10":1,"2":2,"a":[1.0,12345678901234567890,-0,1e5,0.1],"__proto__":{"x":null}}'); rt('"한글"'); rt('[]'); rt('[{},[],"",true]');
for (const bad of ['{"a":1,}', '[1,]', "{'a':1}", '{"a" 1}', '{"a":1 "b":2}', '[1,2', '{"a":"x\ny"}', '01', '[1]x', '', '{"a":tru}', '"\\x"', '[1.]', '{,}', '[-]'])
  t('오류여야 함 ' + bad, () => A.throws(() => J.parse(bad), J.JErr));
// 표준 파서와 같은 판정인지 무작위 비교
t('JSON.parse와 판정 일치', () => {
  let s = 7; const r = k => (s = (s * 1103515245 + 12345) & 0x7fffffff) % k; const al = ['{', '}', '[', ']', ',', ':', '"a"', '"b\\n"', '1', '-2.5e3', '0', 'true', 'null', ' ', '\n', '"', '\\', '.', '-', 'x'];
  let ok = 0; for (let i = 0; i < 300000; i++) {
    let x = ''; for (let k = r(9) + 1; k--;) x += al[r(al.length)]; let std, me; try { std = JSON.stringify(JSON.parse(x)); } catch (_) { } try { me = J.parse(x).value; } catch (e) { if (!(e instanceof J.JErr)) throw e; }
    if ((std === undefined) !== (me === undefined)) throw Error(JSON.stringify(x) + ' std=' + std); if (std !== undefined) { ok++; A.equal(JSON.stringify(JSON.parse(J.write(me, ''))), std); }
  } A.ok(ok > 1000);
});
const R = [["{a:1,'b':'x',}", '{"a":1,"b":"x"}'], ['[1 2 3]', '[1,2,3]'], ['{"a":[1,2', '{"a":[1,2]}'], ['{"a":True,"b":None}', '{"a":true,"b":null}'], ['// c\n{"a":1 /* x */}', '{"a":1}'],
['{“이름”: “홍길동”}', '{"이름":"홍길동"}'], ['{"p":"D:\\특허\\a"}', '{"p":"D:\\\\특허\\\\a"}'], ['{"a":"x\n"b":2}', '{"a":"x","b":2}'], ['{"tel":010}', '{"tel":"010"}'], ['```json\n{"a":1}\n```', '{"a":1}'],
['{"a":1,,"b":2}', '{"a":1,"b":2}'], ['{"a":"1줄\n2줄"}', '{"a":"1줄\\n2줄"}'], ['{"a":,"b":1}', '{"a":null,"b":1}'], ['{"u":"https://a.kr/x"}', '{"u":"https://a.kr/x"}'], ['{상태: 진행 중, b: 2}', '{"상태":"진행 중","b":2}'], ['[{"a":1},{"a":2}', '[{"a":1},{"a":2}]'], ['{"a":[1,2}', '{"a":[1,2]}']];
for (const [a, b] of R) t('복구 ' + a, () => A.equal(rep(a), b));
t('복구 무작위: 멈추거나 터지지 않음', () => { let s = 3; const r = k => (s = (s * 1103515245 + 12345) & 0x7fffffff) % k; const al = '{}[],:"\'“”`a1 \n\\/#*-.한=u'.split(''); for (let i = 0; i < 200000; i++) { let x = ''; for (let k = r(14); k--;) x += al[r(al.length)]; for (const m of ['repair', 'js']) try { const v = J.parse(x, m).value; JSON.parse(J.write(v)); } catch (e) { if (!(e instanceof J.JErr)) throw Error(m + JSON.stringify(x) + e.message); } } });
t('JS 데이터 파일', () => { const s = '// 앱 목록\nconst APPS = [\n  {name: "가", v: 1},\n];\nexport { APPS };\n', d = J.read(s); A.equal(d.fmt, 'js'); d.value[0].set('v', 2); const o = J.dump(d.value, { ...d, ...J.detect(s) }); A.ok(o.startsWith('// 앱 목록\nconst APPS = [')); A.ok(o.endsWith('];\nexport { APPS };\n')); A.ok(o.includes('"v": 2')); });
t('JS 코드 섞임은 거부', () => A.throws(() => J.read('const a = [{x: foo(1)}];'), J.JErr));
t('JSONL', () => { const d = J.read('{"a":1}\n{"a":2}\n'); A.equal(d.fmt, 'jsonl'); A.equal(J.dump(d.value, { ...d, tail: true }), '{"a":1}\n{"a":2}\n'); });
t('형식 유지', () => { for (const s of ['{\r\n\t"a": 1\r\n}\r\n', '{\n    "a": {\n        "b": 1\n    }\n}', '\uFEFF{\n  "a": [\n    1\n  ]\n}\n']) { const d = J.read(s); A.equal(J.dump(d.value, { ...d, ...J.detect(s) }), s); } });
t('CP949', () => { const b = Uint8Array.from([0x7b, 0x22, 0xc7, 0xd1, 0x22, 0x3a, 0x31, 0x7d]); A.deepEqual(J.decode(b.buffer), { text: '{"한":1}', enc: 'CP949' }); });
t('중복 키', () => A.equal(J.parse('{"a":1,"a":2}').dups.length, 1));
t('CSV 왕복', () => { const s = '이름,값,번호\r\n"가,나",1,010\r\n"다""라\n마",2.5,20', v = J.fromCSV(s); A.equal(v[0].get('번호'), '010'); A.equal(v[1].get('이름'), '다"라\n마'); A.equal(J.toCSV(['이름', '값', '번호'], v.map(r => [...r.values()])), s); });
const row = o => { const m = J.from(o); return { cells: [...m], text: [...m.values()].map(J.plain).join(' ').toLowerCase() }; }, r1 = row({ 이름: '특허 검색', 지역: '서울', 수: 12, 공개: true }), r2 = row({ 이름: '맛집 지도', 지역: '대전', 수: 3, 메모: '' });
for (const [q, a, b] of [['특허', 1, 0], ['특허 OR 맛집', 1, 1], ['(특허 OR 맛집) AND 대전', 0, 1], ['지도 NOT 서울', 0, 1], ['지역:서울', 1, 0], ['수>5', 1, 0], ['수<=3', 0, 1], ['"맛집 지도"', 0, 1], ['-특허', 0, 1], ['이름:"특허 검색"', 1, 0], ['공개=true', 1, 0], ['', 1, 1], ['((', 1, 1], ['지역!=서울', 0, 1], ['메모:', 1, 1], ['AND', 1, 1]])
  t('검색식 ' + q, () => { const f = J.query(q); A.equal(!!f(r1), !!a); A.equal(!!f(r2), !!b); });
t('비교', () => {
  const d = (a, b) => J.diff(J.from(a), J.from(b)).map(x => x.type + J.pathText(x.type === 'add' ? x.q : x.p));
  A.deepEqual(d({ a: 1, b: 2 }, { b: 3, c: 1 }), ['del$.a', 'chg$.b', 'add$.c']); A.deepEqual(d([{ id: 1, v: 1 }, { id: 2, v: 2 }], [{ id: 2, v: 9 }, { id: 3 }]), ['del$[0]', 'chg$[1].v', 'add$[1]']);
  A.deepEqual(d(['a', 'b', 'c'], ['a', 'x', 'b', 'c']), ['add$[1]']); A.deepEqual(d({ a: 1, b: 2 }, { b: 2, a: 1 }), []); A.deepEqual(d([1, 2, 3], [1, 5, 3]), ['chg$[1]']);
});
t('점검', () => {
  const L = J.scan(J.from({ mail: 'a@b.com', key: 'sk-' + 'abcdefghijklmnopqrstuv', serviceKey: 'abcd1234', tel: '010-1234-5678', app: '10-2024-0141750', p: 'D:\\특허\\a', u: 'https://x.kr/a:/b', jumin: '900101-1234567', n: 1020240141750 })).map(x => x.path[0]).sort();
  A.deepEqual(L, ['jumin', 'key', 'mail', 'p', 'serviceKey', 'tel']);
});
t('manifest', () => { const ok = J.from({ manifest_version: 3, name: 'a', version: '1.0', description: 'd', icons: { 128: 'x' } }); A.equal(J.manifest(ok).list.length, 0); ok.set('version', '1.0-b'); ok.set('permissions', ['https://*/*']); A.equal(J.manifest(ok).list.length, 2); A.equal(J.manifest(J.from({ a: 1 })), null); });
t('속도 20MB', () => { const big = '[' + Array.from({ length: 150000 }, (_, i) => `{"id":${i},"이름":"항목 ${i}","tags":["가","나"],"url":"https://example.com/${i}","v":${i}.5}`).join(',') + ']'; let s = Date.now(); const v = J.read(big).value; const p = Date.now() - s; s = Date.now(); A.equal(J.write(v, ''), big); console.log(`  ${(big.length / 1e6).toFixed(1)}M자 읽기 ${p}ms, 쓰기 ${Date.now() - s}ms`); });
console.log(n + '개 통과');
