# مقارنة طلبات «الشامل» بـ«نظام الأداء» حساب حساب (ومنها الحسابات المزدوجة) للشهر الحالي والشهر اللي فات
# الاستخدام: python3 -I compare_perf_shamel.py extract.json shamel.html|embed.json [out.json]
import sys, json, re
ext = json.load(open(sys.argv[1]))
src = sys.argv[2]; s = open(src, encoding='utf8').read()
if src.endswith('.json'): D = json.loads(s)
else:
    m = re.search(r'window\.__EMBED_JSON__=("(?:[^"\\]|\\.)*");', s); D = json.loads(json.loads(m.group(1)))
P = D.get('perf') or {}
CO = {'k': 'كيتا', 'h': 'هنجر'}
def ymkey(n): return f'{n // 12}-{n % 12 + 1:02d}'
sets = []
if P.get('monthYm') is not None: sets.append((ymkey(P['monthYm']), P.get('byIq') or {}, 'الشهر الحالي'))
pv = P.get('prev') or {}
if pv.get('monthYm') is not None and pv.get('byIq'): sets.append((ymkey(pv['monthYm']), pv['byIq'], 'الشهر اللي فات'))
report = {'ok': True, 'months': []}
for ym, by, lab in sets:
    E = (ext.get('months') or {}).get(ym)
    if not E: report['months'].append({'ym': ym, 'label': lab, 'skipped': 'الشهر مش موجود في نظام الأداء'}); continue
    want = {}
    base = lambda i: re.sub(r'[a-z]+$', '', str(i), flags=re.I)  # 1445353a = الجزء التاني من نفس الحساب
    for a in E['accounts']:
        k = (a['iq'], base(a['id']), CO[a['p']])
        if k in want: want[k] = dict(want[k], orders=want[k]['orders'] + a['orders'], part=(want[k].get('part') or '') + '+' + (a.get('part') or ''))
        else: want[k] = a
    have = {}
    for iq, lst in by.items():
        for r in lst:
            if r.get('company') not in ('كيتا', 'هنجر'): continue
            k = (iq, base(r.get('id')), r['company']); have[k] = have.get(k, 0) + (r.get('orders') or 0)
    rows = []
    for k in sorted(set(want) | set(have)):
        w = want[k]['orders'] if k in want else None; h = have.get(k)
        if (w or 0) != (h or 0):
            a = want.get(k) or {}
            rows.append({'iq': k[0], 'id': k[1], 'company': k[2], 'name': a.get('name', ''), 'part': a.get('part', ''), 'perf': w, 'shamel': h})
    tw = {c: sum(a['orders'] for a in E['accounts'] if CO[a['p']] == c) for c in ('كيتا', 'هنجر')}
    th = {c: sum(v for (q, i, cc), v in have.items() if cc == c) for c in ('كيتا', 'هنجر')}
    report['months'].append({'ym': ym, 'label': lab, 'perfTotals': tw, 'shamelTotals': th, 'mismatches': rows, 'dblParts': sum(1 for a in E['accounts'] if a.get('part'))})
    if rows: report['ok'] = False
if len(sys.argv) > 3: json.dump(report, open(sys.argv[3], 'w'), ensure_ascii=False)
for m in report['months']:
    if m.get('skipped'): print(f"SKIP {m['ym']}: {m['skipped']}"); continue
    print(f"{'OK' if not m['mismatches'] else 'MISMATCH'} {m['ym']} ({m['label']}): نظام الأداء كيتا {m['perfTotals']['كيتا']} هنجر {m['perfTotals']['هنجر']} | الشامل كيتا {m['shamelTotals']['كيتا']} هنجر {m['shamelTotals']['هنجر']} | فروق {len(m['mismatches'])} | أجزاء مزدوجة {m['dblParts']}")
print('VERIFY OK' if report['ok'] else 'VERIFY MISMATCH')
