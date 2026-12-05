# مزامنة «نظام الأداء» → «الشامل»: طلبات الشهر الحالي لكل حساب (كيتا وهنجر)
# الاستخدام: python3 -I sync_perf_to_shamel.py perf.html shamel.html out.html [extract.json]
#   extract.json (من perf_extract.js) = طلبات كل حساب محسوبة بصفحة نظام الأداء نفسها، ومنها تقسيم الحسابات المزدوجة.
#   لو موجود: بيتاخد هو مصدر الطلبات للشهر الحالي وللشهر اللي فات (لحد قفل راتبه)، وبيتشال أي حساب قديم مش موجود فيه،
#   وفي الآخر بيطبع VERIFY OK أو VERIFY MISMATCH (مقارنة حساب حساب بين الشامل ونظام الأداء).
# بيحدّث perf.byIq (الطلبات، أيام الشغل، الساعات، المستوى، الكيلومترات، المحفظة) و perf.lastDate (وفي الشهر الجديد: perf.prev)،
# ومش بيلمس أي حاجة تانية في الشامل (القاعدة، السلف والمديونيات، التأمين...).
import sys, json, re, datetime

perf_html, shamel_html, out_path = sys.argv[1:4]
extract_path = sys.argv[4] if len(sys.argv) > 4 else None
import importlib.util, os

def load_perf(p):
    s = open(p, encoding='utf8').read()
    m = re.search(r'<script id="data" type="application/json">(.*?)</script>', s, re.S)
    if not m: sys.exit('ERROR: مش لاقي بيانات نظام الأداء')
    return json.loads(m.group(1))

def num(v):
    return v if isinstance(v, (int, float)) and not isinstance(v, bool) else None

def accounts(month):
    K, H = {}, {}
    for r in month.get('k', []):
        K[r[0]] = dict(p='k', id=r[0], iq=r[1], name=r[2], orders=num(r[3]), level=r[6], city=r[8], sup=r[9], days=[], ghost=False)
    for r in month.get('h', []):
        H[r[0]] = dict(p='h', id=r[0], iq=r[1], name=r[3], orders=num(r[4]), city=r[5], level=r[8], dist=num(r[9]), wallet=num(r[10]), sup=r[11], days=[], ghost=False)
    names = month.get('names', {}) or {}
    def ghost(M, p, i):
        if i not in M: M[i] = dict(p=p, id=i, iq='', name=names.get(p + i, ''), orders=None, level='', city='', sup='', days=[], ghost=True)
        return M[i]
    hacc = (month.get('hacc') or {}).get('rows', [])
    for r in hacc:
        x = ghost(H, 'h', r[0])
        if x['ghost']:
            x.update(ghost=False, iq=r[1] or r[2], name=r[4] or x['name'], orders=num(r[5]), city=r[6], sup=r[9])
        if not x.get('iq'): x['iq'] = r[1] or r[2]
    for r in (month.get('hq') or {}).get('rows', []):
        if r[0] in H and len(r) > 7 and r[7]: H[r[0]]['level'] = r[7]
    for r in month.get('kd', []):
        x = ghost(K, 'k', r[1])
        x['days'].append(dict(d=r[0], o=r[2] or 0, hr=num(r[4]), tot=num(r[9]) if len(r) > 9 else None, klv=r[10] if len(r) > 10 else None))
        if x['ghost'] and len(r) > 11 and r[11]:
            x['iq'] = x['iq'] or r[11]; x['city'] = x['city'] or (r[12] if len(r) > 12 else '') or ''; x['sup'] = x['sup'] or (r[13] if len(r) > 13 else '') or ''
    for r in month.get('hd', []):
        x = ghost(H, 'h', r[1])
        x['days'].append(dict(d=r[0], o=r[3] or 0, hr=num(r[4]), km=num(r[9]) if len(r) > 9 else None, wal=num(r[10]) if len(r) > 10 else None, tot=num(r[13]) if len(r) > 13 else None, tkm=num(r[14]) if len(r) > 14 else None))
    out = []
    for x in list(K.values()) + list(H.values()):
        ds = sorted(x['days'], key=lambda d: d['d'])
        dsum = sum(d['o'] for d in ds)
        if x['orders'] is None: x['orders'] = dsum
        lt = [d for d in ds if d.get('tot') is not None]
        if lt and lt[-1]['tot'] > (x['orders'] or 0): x['orders'] = lt[-1]['tot']
        lk = [d for d in ds if d.get('klv')]
        if lk: x['level'] = lk[-1]['klv']
        lw = [d for d in ds if d.get('wal') is not None]
        if lw: x['wallet'] = lw[-1]['wal']
        # المسافات = إجمالي كيلومترات الشهر من آخر يوم (Total KM)، ولو مش موجود: شيت الأداء
        tk = [d for d in ds if d.get('tkm') is not None]
        km = tk[-1]['tkm'] if tk else x.get('dist')
        x['km'] = km
        x['dayList'] = [d['d'] for d in ds if d['o'] > 0]
        x['hours'] = round(sum(d['hr'] or 0 for d in ds))
        if x.get('iq'): out.append(x)
    return out

P = load_perf(perf_html)
months = sorted(k for k, m in P.get('months', {}).items() if m.get('kd') or m.get('hd') or m.get('k') or m.get('h'))
if not months: sys.exit('ERROR: نظام الأداء فاضي')
ym = months[-1]; M = P['months'][ym]
y, mo = map(int, ym.split('-'))
last = max([r[0] for r in M.get('kd', [])] + [r[0] for r in M.get('hd', [])] + [0])
EX = json.load(open(extract_path)) if extract_path else None
def from_extract(e):
    return [dict(p=a['p'], id=a['id'], iq=a['iq'], name=a['name'], orders=a['orders'], level=a['level'], city=a['city'], sup=a['sup'],
                 dayList=a['dayList'], hours=a['hours'], km=a['dist'], wallet=a['wallet']) for a in e['accounts']]
if EX is not None:
    if ym not in EX['months']: sys.exit('ERROR: ملف الاستخراج مافيهوش آخر شهر في نظام الأداء')
    accs = from_extract(EX['months'][ym])
else:
    accs = accounts(M)

s = open(shamel_html, encoding='utf8').read()
m = re.search(r'window\.__EMBED_JSON__=("(?:[^"\\]|\\.)*");', s)
if not m: sys.exit('ERROR: مش لاقي بيانات الشامل')
D = json.loads(json.loads(m.group(1)))
perf = D.get('perf') or {}
mym = y * 12 + mo - 1
if perf.get('monthYm') and perf['monthYm'] > mym:
    print('UNCHANGED (الشامل على شهر أحدث من نظام الأداء)'); sys.exit(0)
newMonth = perf.get('monthYm') != mym
# شهر جديد: الطلبات والتقييم تبدأ من الأول، لكن الشهر اللي فات يتحفظ (prev) عشان راتبه ومديونيته
# (ومنها البنزين) يفضلوا ظاهرين لحد يوم قفل الراتب (الشامل بيحسبها من prev لحد اليوم ده)
if newMonth and perf.get('monthYm') is not None and perf.get('byIq'):
    perf['prev'] = {'byIq': perf['byIq'], 'monthYm': perf['monthYm'], 'lastDate': perf.get('lastDate'), 'dates': perf.get('dates'), 'count': perf.get('count'), 'archive': perf.pop('archive', None) or {}}
    if perf.get('debtYm') is None: perf['debtYm'] = perf['monthYm']
    perf.pop('src', None); perf['dates'] = {'H': None, 'K': None}
CO = {'k': 'كيتا', 'h': 'هنجر'}
base = lambda i: re.sub(r'[a-z]+$', '', str(i), flags=re.I)

def merge(by, accs, sysLast, archive=None):
    upd = add = rem = 0
    for x in accs:
        lst = by.setdefault(x['iq'], [])
        e = next((a for a in lst if str(a.get('id')) == str(x['id'])), None)
        if e is None:  # نفس الحساب متسجل برقم من غير حرف الجزء (1445353 بدل 1445353a)
            e = next((a for a in lst if a.get('company') == CO[x['p']] and base(a.get('id')) == base(x['id']) and not any(str(z['id']) == str(a.get('id')) and z['iq'] == x['iq'] for z in accs)), None)
            if e is not None: e['id'] = x['id']
        rec = dict(company=CO[x['p']], orders=x['orders'], level=x['level'] or '', id=x['id'], name=x['name'], city=x['city'] or '', supervisor=x['sup'] or '',
                   days=len(x['dayList']), dayList=x['dayList'], km=x['km'] if x['p'] == 'h' else None, hours=x['hours'], wallet=x.get('wallet') if x['p'] == 'h' else None)
        if e is None:
            lst.append(rec); add += 1
        else:
            before = json.dumps(e, sort_keys=True, ensure_ascii=False)
            # حساب اتحدّث يدوي بأرقام أحدث (asOf بعد آخر يوم في نظام الأداء، زي شيت رواتب آخر الشهر) → مانرجّعش طلباته لورا
            if (e.get('asOf') or {}).get('__d', '')[:10] > sysLast and x['orders'] <= (e.get('orders') or 0):
                continue
            for k in ('orders', 'level', 'days', 'dayList', 'hours', 'km', 'wallet'):
                if rec[k] is not None and rec[k] != '': e[k] = rec[k]
            for k in ('city', 'supervisor', 'name'):
                if not e.get(k) and rec[k]: e[k] = rec[k]
            if json.dumps(e, sort_keys=True, ensure_ascii=False) != before: upd += 1
    if archive is not None:  # أي حساب كيتا/هنجر مش موجود في نظام الأداء (زي حساب اتقسم على أكتر من مندوب) مابيتمسحش:
        # بيتنقل للأرشيف (archive) كتوثيق للماضي، ومابيدخلش في الإجماليات ولا الرواتب — إلا لو متحدّث يدوي بعد آخر يوم فيفضل زي ما هو
        keep = {(x['iq'], str(x['id'])) for x in accs}
        now = datetime.date.today().isoformat()
        for iq in list(by):
            stay = []
            for a in by[iq]:
                if a.get('company') not in ('كيتا', 'هنجر') or (iq, str(a.get('id'))) in keep or (a.get('asOf') or {}).get('__d', '')[:10] > sysLast: stay.append(a)
                else: archive.setdefault(iq, []).append(dict(a, archivedAt=now)); rem += 1
            by[iq] = stay
            if not by[iq]: del by[iq]
    return upd, add, rem

sysLast = datetime.date(y, mo, last).isoformat() if last else ''
by = {} if newMonth else perf.get('byIq', {})
upd, add, rem = merge(by, accs, sysLast, perf.setdefault('archive', {}) if EX is not None else None)
pupd = padd = prem = 0
pv = perf.get('prev') or {}
if EX is not None and pv.get('byIq') and pv.get('monthYm') is not None and not pv.get('closed'):
    pym = f"{pv['monthYm'] // 12}-{pv['monthYm'] % 12 + 1:02d}"
    if pym in EX['months']:
        pl = EX['months'][pym].get('lastDay') or 31
        pupd, padd, prem = merge(pv['byIq'], from_extract(EX['months'][pym]), f"{pym}-{int(pl):02d}", pv.setdefault('archive', {}))
        pv['count'] = sum(len(v) for v in pv['byIq'].values())

def verify(D):
    if EX is None: return
    spec = importlib.util.spec_from_file_location('cmp', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'compare_perf_shamel.py'))
    tmp = out_path + '.verify.json'; json.dump(D, open(tmp + '.in.json', 'w'), ensure_ascii=False)
    sys.argv = ['cmp', extract_path, tmp + '.in.json', tmp]
    spec.loader.exec_module(importlib.util.module_from_spec(spec))
oldLast = (perf.get('lastDate') or {}).get('__d', '')
newLast = datetime.date(y, mo, last).isoformat() + 'T00:00:00.000Z' if last else oldLast
if not newMonth and upd == 0 and add == 0 and rem == 0 and pupd + padd + prem == 0 and newLast <= oldLast:
    print('UNCHANGED'); verify(D); sys.exit(0)
perf['byIq'] = by; perf['monthYm'] = mym
if newLast > oldLast or newMonth: perf['lastDate'] = {'__d': newLast}
perf['count'] = sum(len(v) for v in by.values())
# المديونية مابتتمسحش مع الشهر الجديد: بتفضل لحد قفل الراتب، وبعده الشامل بيخفيها لوحده (debtYm أقدم من الشهر الحالي)
D['perf'] = perf
D.setdefault('info', {})['perfSyncAt'] = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.000Z')
inner = json.dumps(D, ensure_ascii=False, separators=(',', ':'))
js = json.dumps(inner, ensure_ascii=False).replace('</', '<\\/').replace('<!--', '<\\!--')
s2 = s[:m.start(1)] + js + s[m.end(1):]
open(out_path, 'w', encoding='utf8').write(s2)
print(f'SYNCED month={ym} lastDay={last} updated={upd} added={add} archived={rem} prevUpdated={pupd + padd + prem} accounts={perf["count"]}')
verify(D)
