const X = require('xlsx'), fs = require('fs'), crypto = require('crypto'); const { webcrypto: C } = crypto; const enc = new TextEncoder(), dec = new TextDecoder();
const rows = []; for (const f of ['r1', 'r2']) { const a = X.utils.sheet_to_json(X.readFile('res/' + f + '.xlsx').Sheets['المقيمين النشطين'], { header: 1, defval: '' }); for (const r of a.slice(1)) if (/^[12]\d{9}$/.test(String(r[0]).trim())) rows.push({ iq: String(r[0]).trim(), n: String(r[1]).trim(), bd: String(r[9]).trim() }); }
const H = iq => crypto.createHash('sha256').update('req:' + iq).digest('hex').slice(0, 24);
const data = JSON.parse(fs.readFileSync('/home/claude/sayarti/mandoob/data.json'));
const perf = JSON.parse(fs.readFileSync('live33_data.json')), PH = JSON.parse(fs.readFileSync('live33_phones.json'));
// حسابات كل مندوب ومشرفه: من شيتات الحسابات بتاعة ديسمبر (الأحدث)، ولو مش موجود فيها من أداء نوفمبر
const ACC = {}, CITY = {}; const push = (iq, a, c) => { if (!iq) return; if (a.s === 'محمد حبيب') a.s = 'حبيب'; const L = ACC[iq] = ACC[iq] || []; if (!L.some(x => x.p === a.p && x.id === a.id)) L.push(a); if (c && !CITY[iq]) CITY[iq] = c; };
const D = perf.months['2026-12'], N = perf.months['2026-11'];
for (const r of D.kacc.rows) push(r[1] || r[2], { p: 'كيتا', id: r[0], s: r[9] || '' }, r[6]);
for (const r of D.hacc.rows) push(r[1] || r[2], { p: 'هنقرستيشن', id: r[0], s: /^ش+$/.test(r[9]) ? '' : r[9] || '' }, r[6]);
const inDec = new Set(Object.keys(ACC));
for (const r of N.k) if (!inDec.has(r[1])) push(r[1], { p: 'كيتا', id: r[0], s: r[9] || '' }, r[8]);
for (const r of N.h) if (!inDec.has(r[1])) push(r[1], { p: 'هنقرستيشن', id: r[0], s: r[11] || '' }, r[5]);
async function key(secret, use) { const b = await C.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveKey']); return C.subtle.deriveKey({ name: 'PBKDF2', salt: enc.encode('drivers-requests-v1'), iterations: 120000, hash: 'SHA-256' }, b, { name: 'AES-GCM', length: 256 }, false, [use]); }
(async () => {
  const d = Object.assign({}, data.d), rep = []; let upd = 0, same = 0, fail = 0;
  for (const r of rows) { const k = H(r.iq), v = d[k]; if (!v || v[0] !== 'b') continue;
    const raw = Buffer.from(v.slice(2), 'base64'); let obj, secret = r.iq + '|' + r.bd;
    try { obj = JSON.parse(dec.decode(await C.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, await key(secret, 'decrypt'), raw.slice(12)))); } catch (e) { fail++; rep.push({ iq: r.iq, n: r.n, st: 'ماتحدثش (تاريخ الميلاد مختلف عن اللي متسجل)', old: '', nw: '' }); continue; }
    const oldS = (obj.acc || []).map(a => a.p + ' ' + a.id + (a.s ? ' (' + a.s + ')' : '')).join(' + ');
    const acc = ACC[r.iq] || obj.acc || [], nw = { n: obj.n || r.n, ph: PH[r.iq] || obj.ph || '', c: CITY[r.iq] || obj.c || '', ib: obj.ib || '', acc };
    const newS = acc.map(a => a.p + ' ' + a.id + (a.s ? ' (' + a.s + ')' : '')).join(' + ');
    if (JSON.stringify(nw) === JSON.stringify(obj)) { same++; continue; }
    const iv = C.getRandomValues(new Uint8Array(12)), ct = new Uint8Array(await C.subtle.encrypt({ name: 'AES-GCM', iv }, await key(secret, 'encrypt'), enc.encode(JSON.stringify(nw))));
    d[k] = 'b:' + Buffer.concat([Buffer.from(iv), Buffer.from(ct)]).toString('base64'); upd++;
    if (oldS !== newS) rep.push({ iq: r.iq, n: r.n, st: !acc.length ? 'مالوش حساب في ديسمبر ولا نوفمبر' : 'اتحدث', old: oldS, nw: newS });
  }
  fs.writeFileSync('act/sup_data.json', JSON.stringify({ v: 2, asOf: new Date().toISOString().slice(0, 10), n: Object.keys(d).length, d }));
  fs.writeFileSync('act/sup_rep.json', JSON.stringify(rep));
  const sup = {}; for (const r of rows) for (const a of ACC[r.iq] || []) { const s = a.s || '(بدون مشرف)'; sup[s] = (sup[s] || 0) + 1; }
  console.log({ updated: upd, unchanged: same, failedBd: fail, changedAcc: rep.filter(x => x.st === 'اتحدث').length, noAcc: rep.filter(x => x.st.startsWith('مالوش')).length }, sup);
})();
