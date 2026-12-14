/* ديكور المناسبات: بيتغير لوحده حسب التاريخ (الهجري أم القرى للمناسبات الإسلامية، والميلادي للأيام الوطنية والسنة الجديدة) */
(function () {
  var SEL = '.hero', EDGE = true; // نظام طلبات المناديب: الزينة على الجناب والتهنئة جوه الهيدر
  function hijri(d) { try { var p = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'Asia/Riyadh' }).formatToParts(d), g = function (t) { return +p.filter(function (x) { return x.type === t; })[0].value; }; return { d: g('day'), m: g('month'), y: g('year') }; } catch (e) { return null; } }
  function pick(d) {
    var h = hijri(d), md = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh', month: '2-digit', day: '2-digit' }).format(d), y = +new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh', year: 'numeric' }).format(d);
    if (h && h.m === 10 && h.d <= 4) return 'fitr'; if (h && h.m === 12 && h.d >= 9 && h.d <= 13) return 'adha';
    if (md >= '12-31' || md <= '01-02') return 'ny'; if (md >= '09-20' && md <= '09-24') return 'nat'; if (md >= '02-21' && md <= '02-23') return 'found'; if (md === '03-11') return 'flag';
    if (h && h.m === 9) return 'ram'; if (h && h.m === 1 && h.d <= 2) return 'hijri';
    if (h && h.m === 8 && h.d >= 15) { var n = 30 - h.d; return 'pre:' + (n < 1 ? 1 : n); }
    return '';
  }
  var LAN = function (c) { return '<svg width="22" height="50" viewBox="0 0 26 58"><line x1="13" y1="0" x2="13" y2="14" stroke="' + c + '" stroke-width="1.5"/><path d="M7 14h12l-2 4H9z" fill="' + c + '"/><path d="M8 18h10l3 10-3 14H8L5 28z" fill="' + c + '"/><path d="M10 21h6l2 7-2 11h-6l-2-11z" fill="#fff7c2"/><path d="M8 42h10l-2 5H10z" fill="' + c + '"/><circle cx="13" cy="51" r="2.2" fill="' + c + '"/></svg>'; };
  var PALM = function (c) { return '<svg width="40" height="52" viewBox="0 0 46 60"><path d="M22 58c1-14 1-26 1-34" stroke="' + c + '" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M23 24c-6-8-14-9-21-6 7-1 13 1 18 7M23 24c6-8 14-9 21-6-7-1-13 1-18 7M23 24c-3-9-1-16 4-21-3 6-3 12-2 20M23 24c-8-3-15 1-19 8 5-5 11-7 17-6M23 24c8-3 15 1 19 8-5-5-11-7-17-6" fill="' + c + '" opacity=".9"/></svg>'; };
  var R = Math.random, stars = function (n, c) { var h = ''; for (var i = 0; i < n; i++) h += '<span class="occ-st" style="' + (c ? 'color:' + c + ';' : '') + 'top:' + (8 + R() * 80) + '%;inset-inline-end:' + (R() * 96) + '%;animation-delay:' + (R() * 2) + 's">✦</span>'; return h; };
  var conf = function (n, C) { var h = ''; for (var i = 0; i < n; i++) h += '<i class="occ-cf" style="inset-inline-start:' + (R() * 100) + '%;background:' + C[i % C.length] + ';animation-duration:' + (2.6 + R() * 2.4) + 's;animation-delay:' + (-R() * 4) + 's"></i>'; return h; };
  var at = function (xs, f) { if (EDGE) xs = [3, 12, 85, 94].slice(0, Math.max(2, Math.min(4, xs.length))); return xs.map(function (x, i) { return '<div class="occ-hang" style="inset-inline-start:' + x + '%;animation-delay:' + (i * .4) + 's">' + f(i) + '</div>'; }).join(''); };
  var cy = function () { var d = new Date(); return d.getMonth() === 11 ? d.getFullYear() + 1 : d.getFullYear(); };
  var T = {
    ram: { bg: 'linear-gradient(120deg,#101c3a,#2a1f5c)', a: '#ffd35c', g: '🌙 رمضان كريم', d: function () { return '<div class="occ-pt"></div>' + at([46, 52, 58, 64], function (i) { return LAN(i % 2 ? '#ffd35c' : '#e8a93a'); }) + stars(14); } },
    fitr: { bg: 'linear-gradient(120deg,#0d4d43,#1b7f6b)', a: '#ffe27a', g: '🎉 عيد فطر مبارك — كل عام وأنتم بخير', d: function () { return '<div class="occ-pt"></div>' + conf(22, ['#ffe27a', '#fff', '#ff9bb3', '#9ee6ff']) + stars(8); } },
    adha: { bg: 'linear-gradient(120deg,#3a2410,#7a4a14)', a: '#ffd98a', g: '🕋 عيد أضحى مبارك — كل عام وأنتم بخير', d: function () { return '<div class="occ-pt"></div>' + at([50, 57, 64], function () { return LAN('#ffd98a'); }) + stars(16); } },
    hijri: { bg: 'linear-gradient(120deg,#1b2a3a,#22465e)', a: '#bfe3ff', g: '✨ عام هجري سعيد', d: function () { return '<div class="occ-pt"></div>' + stars(18); } },
    ny: { bg: 'linear-gradient(120deg,#0b1230,#2a1a4a)', a: '#ffd35c', g: function () { return '🎆 سنة سعيدة ' + cy(); }, d: function () { var h = '', C = ['#ffd35c', '#ff7eb6', '#7fd6ff', '#9dff9d', '#fff']; for (var i = 0; i < 5; i++) for (var k = 0; k < 12; k++) h += '<i class="occ-fw" style="inset-inline-start:' + [6, 16, 50, 82, 92][i] + '%;top:' + (25 + (i % 2) * 35) + '%;background:' + C[i] + ';--a:' + (k * 30) + 'deg;animation-delay:' + (i * .55) + 's"></i>'; return h + stars(12); } },
    found: { bg: 'linear-gradient(120deg,#4a2e17,#8a5a2b)', a: '#f3d9a4', g: '🏰 يوم التأسيس — يوم بدينا', d: function () { return '<div class="occ-pt"></div>' + '<div class="occ-palm" style="inset-inline-start:3%">' + PALM('#f3d9a4') + '</div><div class="occ-palm" style="inset-inline-start:86%">' + PALM('#f3d9a4') + '</div>' + stars(10); } },
    flag: { bg: 'linear-gradient(120deg,#00543a,#007a4d)', a: '#ffffff', g: '💚 يوم العلم', d: function () { return '<div class="occ-pt"></div>' + stars(10, '#fff'); } },
    nat: { bg: 'linear-gradient(120deg,#00543a,#0a8a55)', a: '#ffffff', g: function () { return '💚 اليوم الوطني ' + (new Date().getFullYear() - 1930) + ' — دام عزك يا وطن'; }, d: function () { return '<div class="occ-pt"></div><div class="occ-palm" style="inset-inline-start:86%">' + PALM('#fff') + '</div>' + conf(20, ['#fff', '#b9f5d0', '#7be0a6']); } }
  };
  var CSS = '.occ-on{position:relative;overflow:hidden}.occ-on>*:not(.occ-deco){position:relative;z-index:1}.occ-deco{position:absolute;inset:0;pointer-events:none;z-index:0}' +
    '.occ-pt{position:absolute;inset:0;opacity:.12;background-image:radial-gradient(circle at 10px 10px,var(--occ-a) 2px,transparent 3px);background-size:28px 28px}' +
    '.occ-hang{position:absolute;top:0;transform-origin:top center;animation:occSw 3.2s ease-in-out infinite}.occ-hang svg{display:block;filter:drop-shadow(0 0 8px rgb(255 196 20/.7))}@keyframes occSw{0%,100%{transform:rotate(-6deg)}50%{transform:rotate(6deg)}}' +
    '.occ-st{position:absolute;color:var(--occ-a);font-size:12px;animation:occTw 2.4s ease-in-out infinite}@keyframes occTw{0%,100%{opacity:.25;transform:scale(.8)}50%{opacity:1;transform:scale(1.15)}}' +
    '.occ-cf{position:absolute;top:-12px;width:7px;height:12px;border-radius:2px;animation:occFa linear infinite}@keyframes occFa{to{transform:translateY(180px) rotate(540deg)}}' +
    '.occ-fw{position:absolute;width:4px;height:4px;border-radius:50%;opacity:0;animation:occFw 2.2s ease-out infinite}@keyframes occFw{0%{opacity:1;transform:rotate(var(--a)) translateY(0)}70%{opacity:1}100%{opacity:0;transform:rotate(var(--a)) translateY(-30px)}}' +
    '.occ-palm{position:absolute;bottom:-4px;opacity:.85}' +
    '.occ-on~.wrap{position:relative;z-index:2}.occ-g{margin:10px 0 0;font-weight:800;font-size:18px;color:var(--occ-a);text-shadow:0 0 12px rgb(0 0 0/.25)}.occ-rib{display:flex;justify-content:center;align-items:center;gap:8px;padding:5px max(16px,env(safe-area-inset-right,0px)) 5px max(16px,env(safe-area-inset-left,0px));font-weight:800;font-size:15px;color:var(--occ-a);background:var(--occ-bg);text-align:center;letter-spacing:.2px;text-shadow:0 0 10px rgb(0 0 0/.25)}' +
    '@media (prefers-reduced-motion:reduce){.occ-hang,.occ-st,.occ-cf,.occ-fw{animation:none}}@media print{.occ-deco,.occ-rib{display:none!important}}';
  function run() {
    var k = window.OCC_FORCE || pick(new Date()); if (!k) return;
    if (!document.getElementById('occ-css')) { var st = document.createElement('style'); st.id = 'occ-css'; st.textContent = CSS; document.head.appendChild(st); }
    var el = document.querySelector(SEL); if (!el || el.querySelector(':scope>.occ-deco')) return;
    if (k.indexOf('pre:') === 0) { // آخر شعبان: سطر عدّ تنازلي بس
      if (el.querySelector('.occ-g')) return; var pg = document.createElement('p'); pg.className = 'occ-g'; pg.style.setProperty('--occ-a', '#ffe8a3'); pg.style.fontSize = '15px';
      pg.textContent = '🌙 بقي على رمضان ' + k.slice(4) + ' يومًا تقريبًا'; el.appendChild(pg); return; }
    var t = T[k]; el.classList.add('occ-on'); el.style.setProperty('--occ-a', t.a); el.style.background = t.bg;
    var dc = document.createElement('div'); dc.className = 'occ-deco'; dc.setAttribute('aria-hidden', 'true'); dc.innerHTML = t.d(); el.insertBefore(dc, el.firstChild);
    var g = document.createElement('p'); g.className = 'occ-g'; g.textContent = typeof t.g === 'function' ? t.g() : t.g; el.appendChild(g);
  }
  run(); new MutationObserver(function () { run(); }).observe(document.documentElement, { childList: true, subtree: true });
})();
