// يستخرج طلبات كل حساب من «نظام الأداء» بنفس حسابات الصفحة نفسها (monthData) — ومنها تقسيم الحسابات المزدوجة
// الاستخدام: node perf_extract.js perf.html out.json [xlsx.full.min.js]
// الناتج: {months: {"2026-12": {lastDay, accounts:[{p,id,acc,iq,name,orders,level,city,sup,worked,hours,dist,wallet,dayList,part}]}}}
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const [perfHtml, outPath, xlsxPath] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch(); const pg = await b.newPage();
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.route(/^https?:\/\/(?!localhost)/, r => {
    const u = r.request().url();
    if (/xlsx(\.full)?\.min\.js/.test(u) && xlsxPath && fs.existsSync(xlsxPath)) return r.fulfill({ path: xlsxPath, contentType: 'application/javascript' });
    return r.fulfill({ body: '', contentType: /\.css/.test(u) || /fonts/.test(u) ? 'text/css' : 'application/javascript' });
  });
  await pg.addInitScript(() => { window.claude = { use: async () => null }; });
  await pg.goto('file://' + path.resolve(perfHtml));
  await pg.waitForFunction(() => typeof STATE !== 'undefined' && STATE && STATE.months && typeof monthData === 'function', null, { timeout: 90000 });
  const res = await pg.evaluate(() => {
    const out = { months: {} };
    const yms = Object.keys(STATE.months).filter(k => { const m = STATE.months[k]; return m && ((m.k && m.k.length) || (m.h && m.h.length) || (m.kd && m.kd.length) || (m.hd && m.hd.length)); }).sort().slice(-2);
    for (const ym of yms) {
      if (typeof CACHE !== 'undefined') CACHE = {};
      const d = monthData(ym); const acc = [];
      const nm = (p, x) => x.ghost ? (((STATE.months[ym] || {}).names || {})[p + x.id] || '') : x.name;
      for (const [p, M] of [['k', d.K], ['h', d.H]]) for (const x of M.values()) {
        if (!x.iq) continue;
        acc.push({ p, id: String(x.id), acc: String(x.acc || x.id), iq: String(x.iq), name: nm(p, x) || '', orders: x.orders || 0, level: x.level || '', city: x.city || '', sup: x.sup || '',
          worked: x.worked || 0, hours: Math.round(x.hours || 0), dist: p === 'h' && x.dist != null && x.dist !== '' ? +x.dist : null, wallet: p === 'h' && x.wallet != null && x.wallet !== '' ? +x.wallet : null,
          dayList: (x.days || []).filter(dd => dd.o > 0).map(dd => dd.d).sort((a, c) => a - c), part: x.part ? x.part.i + '/' + x.part.n : '' });
      }
      out.months[ym] = { lastDay: d.lastDay || null, accounts: acc };
    }
    return out;
  });
  if (!Object.keys(res.months).length) { console.log('ERROR: مافيش شهور في نظام الأداء'); process.exit(2); }
  fs.writeFileSync(outPath, JSON.stringify(res));
  for (const [ym, m] of Object.entries(res.months)) { const t = { k: 0, h: 0 }; m.accounts.forEach(a => t[a.p] += a.orders); console.log(`EXTRACTED ${ym} lastDay=${m.lastDay} accounts=${m.accounts.length} keeta=${t.k} hunger=${t.h}`); }
  if (errs.length) console.log('PAGEERR ' + errs.slice(0, 3).join(' | '));
  await b.close();
})().catch(e => { console.log('ERROR: ' + e.message); process.exit(1); });
