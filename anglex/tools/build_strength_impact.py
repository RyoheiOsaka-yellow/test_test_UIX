#!/usr/bin/env python3
"""強度の影響の一覧: dev/strength-impact.mjs の結果（JSON）→ Excel（docs/forms）と PDF のもとの HTML（docs/spec）。
使い方: python3 tools/build_strength_impact.py result.json → node dev/render-docs.mjs strength_impact.html"""
import json, sys, pathlib, collections, html
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.formatting.rule import CellIsRule
from openpyxl.utils import get_column_letter as CL
ROOT = pathlib.Path(__file__).resolve().parent.parent; D = json.loads(pathlib.Path(sys.argv[1]).read_text()); CLS = D['classes']; KH = {'B': '0.6', 'A': '1.0', 'S': '1.5'}
LAB = {'anchorM': 'アンカー', 'anchorN': 'アンカー本数', 'baseW': 'ベース板 mm', 'H': '高さ H', 'colSpec': '鋼材（柱・梁）', 'pipes': '配管', 'wallHoleD': 'アンカー', 'wallHoles': 'アンカー本数', 'A': '腕の長さ', 'spec': '鋼材', 'slotD': 'アンカー', 'L': '長さ', 'rodM': '吊ボルト', 'plateT': 'アンカー板の厚さ'}
HOLE = {12: 'M10', 15: 'M12', 19: 'M16'}
def val(k, v): return HOLE.get(v, v) if k in ('wallHoleD', 'slotD') else f'{v}×{v}' if k == 'baseW' else v
# 直し方の候補: 1 つだけ変えて OK になるもの（表の中の別の条件を引く）。順番 = 手を入れやすい順
UP = {'portal_frame': ['anchorM', 'anchorN', 'baseW', 'colSpec'], 'bracket_L': ['wallHoleD', 'wallHoles', 'spec'], 'bracket_tri': ['wallHoleD', 'wallHoles', 'spec']}
vary = {g['fam']: g['vary'] for g in D['grid']}; key = lambda fam, v: (fam, tuple(sorted((k, str(x)) for k, x in v.items()))); now = {key(r['fam'], r['v']): r for r in D['now']['rows']}
ok = lambda r: r[1]
def fixes(row, c):
    out = []; fam, v = row['fam'], row['v']; ks = UP.get(fam, [])
    def ups(k): L = vary[fam][k]; return L[L.index(v[k]) + 1:]
    def test(ch): r = now[key(fam, {**v, **ch})]; q = r['r'][c]; return (q[0], r.get('leg', {}).get(c, [None])[0]) if ok(q) else None
    name = lambda ch: ' ＋ '.join(f"{LAB[k]}を {val(k, x)}{' 本' if k in ('anchorN', 'wallHoles') else ''}" for k, x in ch.items())
    for k in ks:
        for x in ups(k):
            t = test({k: x})
            if t: out.append((name({k: x}), t)); break
    if not out:
        for i, a in enumerate(ks):
            for b in ks[i + 1:]:
                for x in ups(a):
                    hit = next(((name({a: x, b: y}), t) for y in ups(b) for t in [test({a: x, b: y})] if t), None)
                    if hit: out.append(hit); break
    return out
rows = []
for o, n in zip(D['old']['rows'], D['now']['rows']):
    assert o['v'] == n['v'] and o['fam'] == n['fam']
    for c in CLS: rows.append(dict(fam=n['fam'], name=n['name'], v=n['v'], c=c, o=o['r'][c], n=n['r'][c], leg=n.get('leg', {}).get(c)))
turned = [r for r in rows if ok(r['o']) and not ok(r['n'])]; legs = [r for r in turned if r['leg'] and ok(r['leg'])] # 腕を 40 mm と見ていたときは OK だったもの
cond = lambda r: '、'.join(f"{LAB[k]} {val(k, x)}" + (' 本' if k in ('anchorN', 'wallHoles') else '') for k, x in r['v'].items())
# ================= Excel =================
wb = Workbook(); F = 'Yu Gothic'; f = lambda **k: Font(name=F, size=k.pop('size', 10), **k); HEAD = PatternFill('solid', fgColor='2F3B4A'); LINE = Side(style='thin', color='D9D5C8'); BOX = Border(top=LINE, bottom=LINE, left=LINE, right=LINE); RED, YEL, GRN = [PatternFill('solid', bgColor=x) for x in ('F6CFCB', 'FCE9B8', 'D5EBDC')]
def sheet(t, title, note, heads, widths, first=False):
    w = wb.active if first else wb.create_sheet(); w.title = t; w['A1'] = title; w['A1'].font = f(size=14, bold=True); w['A2'] = note; w['A2'].font = f(size=9, color='666666')
    for i, (hh, wd) in enumerate(zip(heads, widths), 1): q = w.cell(4, i, hh); q.font = f(bold=True, color='FFFFFF'); q.fill = HEAD; q.alignment = Alignment(wrap_text=True, vertical='center', horizontal='center'); q.border = BOX; w.column_dimensions[CL(i)].width = wd
    w.row_dimensions[4].height = 34; w.freeze_panes = 'A5'; w.sheet_view.showGridLines = False; w.page_setup.orientation = 'landscape'; w.page_setup.fitToWidth = 1; w.page_setup.fitToHeight = 0; w.sheet_properties.pageSetUpPr.fitToPage = True; w.print_title_rows = '4:4'; return w
def put(w, r, vals, ratio=()):
    for i, x in enumerate(vals, 1): q = w.cell(r, i, x); q.font = f(); q.border = BOX; q.alignment = Alignment(vertical='center', wrap_text=isinstance(x, str) and not x.startswith('=') and len(x) > 18); q.number_format = '0.00' if i in ratio else 'General'
def shade(w, cols, last):
    for c in cols: rg = f'{c}5:{c}{last}'; w.conditional_formatting.add(rg, CellIsRule(operator='greaterThan', formula=['1'], fill=RED)); w.conditional_formatting.add(rg, CellIsRule(operator='between', formula=['0.8', '1'], fill=YEL))
A = '全条件'; N = len(rows) + 4
w1 = sheet('まとめ', '強度の影響の一覧（標準の金具）', '見直し前（2026-12-22 の朝の版）と今の版を、同じ条件で計算して比べた。検定比 1.00 以下で OK。結果は参考値で、設計者の確認が必要です。', ['金具', '耐震クラス（中間階）', '計算した条件', 'OK のまま', 'OK から NG', '前から NG', 'NG から OK', 'そのうち、腕を縦材の実寸にして NG になった分'], [30, 20, 14, 14, 14, 14, 14, 24], True)
r = 5; fams = list(dict.fromkeys((q['fam'], q['name']) for q in rows))
for fam, name in fams:
    for c in CLS:
        cnt = lambda o, n: f"=COUNTIFS('{A}'!$A$5:$A${N},$A{r},'{A}'!$C$5:$C${N},\"{c}\",'{A}'!$F$5:$F${N},\"{o}\",'{A}'!$H$5:$H${N},\"{n}\")"
        put(w1, r, [name, f'{c}（KH {KH[c]}）', f"=SUM(D{r}:G{r})", cnt('OK', 'OK'), cnt('OK', 'NG'), cnt('NG', 'NG'), cnt('NG', 'OK'), f"=COUNTIFS('{A}'!$A$5:$A${N},$A{r},'{A}'!$C$5:$C${N},\"{c}\",'{A}'!$F$5:$F${N},\"OK\",'{A}'!$H$5:$H${N},\"NG\",'{A}'!$K$5:$K${N},\"OK\")" if fam.startswith('bracket') else '—']); r += 1
put(w1, r, ['合計', ''] + [f'=SUM({x}5:{x}{r-1})' for x in 'CDEFGH']); [setattr(w1.cell(r, i), 'font', f(bold=True)) for i in range(1, 9)]
w1.conditional_formatting.add(f'E5:E{r-1}', CellIsRule(operator='greaterThan', formula=['0'], fill=RED)); w1.conditional_formatting.add(f'H5:H{r-1}', CellIsRule(operator='greaterThan', formula=['0'], fill=YEL))
w2 = sheet('NGに変わる条件', f'OK から NG に変わる条件 {len(turned)} 件と、直し方', '直し方は、1 か所だけ変えて OK になるもの（なければ 2 か所）。かっこの中は、変えたあとの検定比。', ['金具', '耐震クラス', '条件', '前の検定比', '今の検定比', '今の決め手', '直し方 1', '直し方 2', '直し方 3', '（参考）腕 40 mm のときの検定比'], [22, 10, 52, 10, 10, 28, 30, 30, 30, 18])
for i, q in enumerate(sorted(turned, key=lambda q: ([x[0] for x in fams].index(q['fam']), 'BAS'.index(q['c']), q['n'][0])), 5):
    fx = [f'{a}（{t[0]:.2f}）' for a, t in fixes(q, q['c'])][:3]; put(w2, i, [q['name'], q['c'], cond(q), q['o'][0], q['n'][0], q['n'][2]] + (fx + [''] * 3 if fx else ['この表の範囲では OK にならない', '', ''])[:3] + [q['leg'][0] if q['leg'] else None], (4, 5, 10))
w2.auto_filter.ref = f'A4:J{len(turned)+4}'; shade(w2, 'DEJ', len(turned) + 4)
w3 = sheet(A, f'全条件 {len(rows):,} 件', '判定は検定比から式で出している。しぼり込みは見出しの ▼ から。', ['金具', '条件', '耐震クラス', '前の決め手', '前の検定比', '前の判定', '今の検定比', '今の判定', '今の決め手', '（参考）腕 40 mm のとき', '（参考）判定'], [22, 60, 10, 28, 10, 9, 10, 9, 28, 12, 10])
for i, q in enumerate(rows, 5): put(w3, i, [q['name'], cond(q), q['c'], q['o'][2], q['o'][0], f'=IF(E{i}<=1,"OK","NG")', q['n'][0], f'=IF(G{i}<=1,"OK","NG")', q['n'][2], q['leg'][0] if q['leg'] else None, f'=IF(J{i}<=1,"OK","NG")' if q['leg'] else None], (5, 7, 10))
w3.auto_filter.ref = f'A4:K{N}'; shade(w3, 'EGJ', N)
w4 = sheet('初期値の全種類', f"初期値のまま置いたとき（{len(D['now']['defaults'])} 種類。耐震クラス A・中間階）", '購入品や計算の対象にならない金具は 0 になる。', ['金具', '前の検定比', '今の検定比', '今の判定', '今の決め手'], [38, 12, 12, 10, 40])
odef = {x['fam']: x['r'] for x in D['old']['defaults']}
for i, x in enumerate(D['now']['defaults'], 5): put(w4, i, [x['name'], odef.get(x['fam'], [None])[0], x['r'][0], f'=IF(C{i}<=1,"OK","NG")', x['r'][2]], (2, 3))
shade(w4, 'BC', len(D['now']['defaults']) + 4)
PRE = ['耐震クラスは中間階の値（B: KH 0.6、A: KH 1.0、S: KH 1.5）。鉛直は水平の 1/2。', '配管は SGP・満水・保温なし。1 台が負担する長さは、呼び径ごとの支持間隔の目安。', 'アンカーの許容引抜は、あと施工の金属拡張（おねじ形）の目安（短期 M10 3.8・M12 6.7・M16 9.2 kN）。お使いの製品の値に替えると結果が変わる。', '変えていない寸法は型の初期値（門型架台は内寸 500・ベース板 t9、ブラケットは斜材つき など）。', '直した点: アンカーが一直線に並ぶとき、並びと直角の向きの曲げによる引抜を数える。腕は、アンカーから板の端までの 0.8 倍（最小 40 mm）。', '壁付けのブラケットは板がなく、縦材に直接アンカーを打つ。腕は、縦材の実寸（穴から縁までの近い方の 0.8 倍。L-50 の中央の穴なら 20 mm）とする（12/23 に決定。それまでは 40 mm と仮定）。', 'L 型ブラケットの腕 500 は、斜材（FB-6×50）の細長比が制限を超えるため、前の版でもすべて NG。斜材を太くすれば直る（今回の見直しとは別の理由）。', '前の版は 2026-12-22 の全体レビュー 2 回目の直前（3475bcb）。形の直し（部品の位置など）の影響も含む。']
w5 = sheet('前提', '計算の前提', '', ['#', '内容'], [6, 130]); [put(w5, i + 4, [i, t]) for i, t in enumerate(PRE, 1)]
if D['now']['proj']:
    w6 = sheet('案件', '案件の金具', '案件の JSON から計算（条件は案件の設定）。', ['ファイル', '符号', '金具', '前の検定比', '今の検定比', '今の判定', '今の決め手'], [30, 10, 26, 12, 12, 10, 40])
    for i, (o, n) in enumerate(zip(D['old']['proj'], D['now']['proj']), 5): put(w6, i, [n['file'], n.get('mark'), n.get('name') or n.get('error'), o.get('r', [None])[0], n.get('r', [None])[0], f'=IF(E{i}<=1,"OK","NG")', n.get('r', ['', '', ''])[2]], (4, 5))
xl = ROOT / 'docs/forms/ANGLEX_強度の影響一覧.xlsx'; wb.save(xl)
# ================= PDF のもと =================
e = html.escape; cls = lambda x: 'ng' if x > 1 else 'wn' if x >= 0.8 else 'ok'
def pick(fam, c, **v): return next(q for q in rows if q['fam'] == fam and q['c'] == c and all(q['v'][k] == x for k, x in v.items()))
def cell(q, leg=False):
    a, b = q['o'][0], q['n'][0]; s = f"<td class=\"m {cls(b)}{' turn' if a <= 1 < b else ''}\"><span class=o>{a:.2f}</span> <b>{b:.2f}</b>"; return s + '</td>'
P = vary['portal_frame']['pipes']; tb1 = '<table class=mx><tr><th rowspan=2>配管</th><th colspan=3>アンカー 2 本</th><th colspan=3>アンカー 4 本</th></tr><tr>' + '<th>M10</th><th>M12</th><th>M16</th>' * 2 + '</tr>' + ''.join(f'<tr><th>{e(p)}</th>' + ''.join(cell(pick('portal_frame', 'A', pipes=p, H=600, colSpec='L-50x50x6', baseW=150, anchorN=n, anchorM=m)) for n in (2, 4) for m in ('M10', 'M12', 'M16')) + '</tr>' for p in P) + '</table>'
def br(fam, spec, A, H): return '<table class=mx><tr><th rowspan=2>配管</th><th colspan=3>アンカー 2 本</th><th colspan=3>アンカー 3 本</th><th colspan=3>アンカー 4 本</th></tr><tr>' + '<th>M10</th><th>M12</th><th>M16</th>' * 3 + '</tr>' + ''.join(f'<tr><th>{p}</th>' + ''.join(cell(pick(fam, 'A', pipes=p, A=A, H=H, spec=spec, wallHoles=n, wallHoleD=d), True) for n in (2, 3, 4) for d in (12, 15, 19)) + '</tr>' for p in vary[fam]['pipes']) + '</table>'
C = collections.Counter((q['fam'], q['c']) for q in turned); CLg = collections.Counter((q['fam'], q['c']) for q in legs); tot = collections.Counter((q['fam'], q['c']) for q in rows); big = collections.Counter(q['n'][2].split(' ')[0] + ' ' + q['n'][2].split(' ')[-1] for q in turned); fixed1 = [q for q in turned if fixes(q, q['c'])]
sm = '<table><tr><th>金具</th>' + ''.join(f'<th>クラス {c}（KH {KH[c]}）</th>' for c in CLS) + '</tr>' + ''.join(f'<tr><td>{e(n)}</td>' + ''.join(f"<td>{'<b class=r>' + str(C[(fam, c)]) + ' 件</b>' if C[(fam, c)] else '0 件'}<span class=s> / {tot[(fam, c)]} 条件</span></td>" for c in CLS) + '</tr>' for fam, n in fams) + '</table>'
way = collections.Counter(); base = collections.Counter()
for q in turned:
    base[q['fam']] += 1
    for a, _ in fixes(q, q['c']): way[(q['fam'], '＋'.join(x.split('を')[0] for x in a.split(' ＋ ')))] += 1
wt = '<table><tr><th>金具（NG に変わる件数）</th><th>変える所</th><th>それで OK に戻る件数</th></tr>' + ''.join(f"<tr><td>{e(dict(fams)[fam])}（{base[fam]} 件）</td><td>{e(k.replace('アンカー＋', 'アンカーの径＋') if '＋' in k else {'アンカー': 'アンカーの径（1〜2 段上げる）', 'アンカー本数': 'アンカーの本数（門型 2 → 4、ブラケット 2 → 3・4）', 'ベース板 mm': 'ベース板（150 → 200 角）'}.get(k, k))}</td><td>{n} 件（{n * 100 // base[fam]} %）</td></tr>" for (fam, k), n in sorted(way.items(), key=lambda t: ([x[0] for x in fams].index(t[0][0]), -t[1])) if n * 10 >= base[fam]) + '</table>'
def least(fam, c, pipe, **v):
    for n in (2, 3, 4):
        for d in (12, 15, 19):
            if ok(pick(fam, c, pipes=pipe, wallHoles=n, wallHoleD=d, **v)['n']): yield n, HOLE[d]
def lt(fam, c, pipe, **v): L = list(least(fam, c, pipe, **v)); return '<td class="m ng">なし</td>' if not L else '<td class="m">' + '<br>'.join(f'{m} × {n} 本' for n, m in sorted({n: m for n, m in reversed(L)}.items())) + '</td>'
STD = [('L 型ブラケット（L-50、腕 400、縦材 300）', 'bracket_L', dict(spec='L-50x50x6', A=400, H=300)), ('L 型ブラケット（L-65、腕 400、縦材 300）', 'bracket_L', dict(spec='L-65x65x6', A=400, H=300)), ('三角ブラケット（L-50×6、腕 400、縦材 350）', 'bracket_tri', dict(spec='L-50x50x6', A=400, H=350))]
std = '<div class=sect><h2>4. ブラケットのアンカーの目安（耐震クラス A）</h2><p>OK になる、いちばん細い径です（本数ごと）。「なし」は、アンカーを太くしても OK にならないもの（鋼材か配管の間隔を変える）。</p><table class=mx><tr><th style="width:64mm">金具</th>' + ''.join(f'<th>{p}</th>' for p in vary['bracket_L']['pipes']) + '</tr>' + ''.join(f'<tr><td>{e(t)}</td>' + ''.join(lt(fam, 'A', p, **v) for p in vary[fam]['pipes']) + '</tr>' for t, fam, v in STD) + '</table></div>'
doc = f'''<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>強度の影響の一覧</title><link rel="stylesheet" href="doc.css"><style>
.hd{{border-bottom:3px solid var(--accent);padding-bottom:6pt;margin-bottom:8pt}}.hd .b{{font-size:9pt;letter-spacing:.2em;color:var(--ink3)}}.hd h1{{font-size:19pt;margin-top:2pt}}.hd .w{{font-size:9pt;color:var(--ink3);margin-top:2pt}}
table{{font-size:9pt;width:calc(100% - 2px)}}.mx th{{text-align:center;vertical-align:middle}}th,td{{padding:3pt 6pt}}tr{{break-inside:avoid}}h2{{margin-top:13pt;break-after:avoid}}h3{{margin-top:9pt;break-after:avoid}}.s{{color:var(--ink3);font-size:.86em}}b.r{{color:#b3261e}}
.mx{{table-layout:fixed;break-inside:avoid}}.mx th:first-child{{width:27mm}}.m{{text-align:center;font-variant-numeric:tabular-nums}}.m .o{{color:#6b6b63;font-size:.86em}}.m b{{font-size:1.06em}}.m .l{{display:block;font-size:7.4pt;color:#55554d}}.m .l.x{{color:#b3261e;font-weight:700}}
.m.ok{{background:#eaf4ed}}.m.wn{{background:#fdf1d2}}.m.ng{{background:#f8dcd9}}.m.turn{{outline:1.6pt solid #b3261e;outline-offset:-1.6pt}}.key{{display:flex;gap:12pt;font-size:8.4pt;margin:3pt 0}}.key i{{display:inline-block;width:10pt;height:8pt;margin-right:3pt;vertical-align:-1pt}}
.sect{{break-inside:avoid}}</style></head><body>
<div class="hd"><div class="b">ANGLEX ／ ワールド化成</div><h1>強度の影響の一覧（標準の金具）</h1><div class="w">2026-12-23　見直し前の版と今の版を、同じ条件で計算して比較</div></div>
<h2>1. 結論</h2><ul><li><b>NG に変わるのは、アンカーが一直線に並ぶ門型架台・L 型ブラケット・三角ブラケットの 3 種類だけです。</b>{len(rows):,} 件（{len(D['now']['rows']):,} 条件 × 耐震 3 クラス）のうち {len(turned)} 件が OK から NG に変わります。</li>
<li>決め手は {'、'.join(f'{k} {v} 件' for k, v in big.most_common(3))} です。</li><li>{len(fixed1)} 件は、アンカーの径・本数・板・鋼材のどれかを変えると OK に戻ります（個別の直し方は Excel の「NGに変わる条件」）。</li>
<li>ブラケットは、アンカーの腕を縦材の実寸で見ることにしました（12/23）。それまでの 40 mm の仮定なら OK だった {len(legs)} 件も、NG に含みます。</li></ul>
{sm}
<h2>2. 早見表（耐震クラス A・中間階、KH 1.0）</h2><div class=key><span>左の小さい数字 = 前の検定比、太字 = 今の検定比</span><span><i style="background:#eaf4ed"></i>0.80 未満</span><span><i style="background:#fdf1d2"></i>0.80〜1.00</span><span><i style="background:#f8dcd9"></i>NG</span><span><i style="outline:1.6pt solid #b3261e;outline-offset:-1.6pt"></i>OK から NG</span></div>
<div class=sect><h3>門型架台（L-50×50×6、内寸 500、高さ 600、ベース板 150×150×9）</h3>{tb1}</div>
<div class=sect><h3>L 型ブラケット（L-50×50×6、腕 400、縦材 300、斜材つき）</h3>{br('bracket_L', 'L-50x50x6', 400, 300)}</div>
<div class=sect><h3>三角ブラケット（L-50×50×6、腕 400、縦材 350）</h3>{br('bracket_tri', 'L-50x50x6', 400, 350)}</div>
<div class=sect><h2>3. 直し方の効き目</h2><p>1 か所だけ変えたとき（それで足りないものは 2 か所）、OK に戻る件数です。1 割に届かないものは省きました。</p>{wt}</div>
{std}
<div class=sect><h2>5. 前提</h2><ul>{''.join(f'<li>{e(t)}</li>' for t in PRE)}<li>結果は参考値です。設計者の確認が必要です。</li></ul></div>
</body></html>'''
(ROOT / 'docs/spec/strength_impact.html').write_text(doc); print('wrote', xl.name, 'rows', len(rows), 'turned', len(turned), 'fixable', len(fixed1), 'leg', len(legs)); print(big.most_common(5)); print(way.most_common(12)); bad = [q for q in rows for k in 'on' if (q[k][0] <= 1) != q[k][1]]; print('判定と検定比が食い違う行', len(bad))
