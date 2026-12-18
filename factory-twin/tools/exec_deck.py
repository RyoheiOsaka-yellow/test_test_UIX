#!/usr/bin/env python3
"""役員ご説明資料（16:9 スライドPDF）を作る。
数値は src/data/analytics.json から取り、画面の画像は docs/deck_assets/ を使う。
実行: NODE_PATH=$(npm root -g) python3 tools/exec_deck.py  → docs/TWIN_LABO_役員ご説明資料_詳細版.pdf（詳細版。役員会用の簡潔版は exec_deck_simple.py）"""
import json, pathlib, subprocess, tempfile, html
ROOT = pathlib.Path(__file__).resolve().parent.parent
A = json.loads((ROOT / "src/data/analytics.json").read_text(encoding="utf-8"))
IMG = ROOT / "docs/deck_assets"
BLUE, ORANGE, NAVY, INK, SUB, LINE = "#257de0", "#f47230", "#12344d", "#1c2430", "#5d6b78", "#d5dde4"
# 建屋間の歩行時間（分/日）: 実測再生の試算値（位置データ×人員24名）。アプリの移設シナリオの表と同じ値。
WALK_NOW, WALK_MOVED, WALK_STORE = 1494, 1770, 1438
f = lambda v, d=0: f"{v:,.{d}f}"
e = html.escape

def hbars(rows, unit="", w=560, label_w=150, row_h=34, color=BLUE, max_v=None, dec=0):
    """横棒。rows: [(label, value, color?)]。値は必ず棒の先に書く（色だけに頼らない）。"""
    mx = max_v or max(r[1] for r in rows) or 1; h = len(rows) * row_h + 6; out = [f'<svg viewBox="0 0 {w} {h}" class="chart">']
    for i, r in enumerate(rows):
        y = i * row_h + 5; bw = (w - label_w - 90) * r[1] / mx; c = r[2] if len(r) > 2 else color; rr = min(4, bw)
        out.append(f'<text x="{label_w-10}" y="{y+16}" text-anchor="end" class="lb">{e(r[0])}</text>')
        out.append(f'<path d="M{label_w},{y}h{max(0,bw-rr)}q{rr},0 {rr},{rr}v{22-2*rr}q0,{rr} {-rr},{rr}h{-max(0,bw-rr)}z" fill="{c}"/>')
        out.append(f'<text x="{label_w+bw+8}" y="{y+16}" class="val">{f(r[1],dec)}{unit}</text>')
    return "".join(out) + "</svg>"

def cols(data, unit="", w=450, h=215, ref_name="計画", name="実績"):
    """縦棒（実績）＋横線（計画）。data: [(label, value, ref)]"""
    pl, pb, pt = 44, 30, 26; mx = max(max(d[1], d[2] or 0) for d in data) * 1.12; bw = (w - pl - 10) / len(data)
    y = lambda v: pt + (h - pt - pb) * (1 - v / mx); out = [f'<svg viewBox="0 0 {w} {h}" class="chart">']
    for t in (0, .5, 1):
        v = mx / 1.12 * t; out.append(f'<line x1="{pl}" x2="{w}" y1="{y(v)}" y2="{y(v)}" stroke="{LINE}"/><text x="{pl-6}" y="{y(v)+4}" text-anchor="end" class="ax">{f(v)}</text>')
    for i, (lb, v, ref) in enumerate(data):
        x = pl + i * bw + bw * .22; ww = bw * .56; yy = y(v)
        out.append(f'<path d="M{x},{h-pb}V{yy+4}q0,-4 4,-4h{ww-8}q4,0 4,4V{h-pb}z" fill="{BLUE}"/><text x="{x+ww/2}" y="{yy+16}" text-anchor="middle" class="valin">{f(v)}</text>')
        if ref: out.append(f'<line x1="{x-5}" x2="{x+ww+5}" y1="{y(ref)}" y2="{y(ref)}" stroke="{INK}" stroke-width="2.5"/>')
        out.append(f'<text x="{x+ww/2}" y="{h-9}" text-anchor="middle" class="ax">{e(lb)}</text>')
    lg = f'<div class="legend"><span><i style="background:{BLUE}"></i>{name}（{unit}）</span><span><i class="ln"></i>{ref_name}</span></div>'
    return lg + "".join(out) + "</svg>"

def pair_bars(rows, a_name, b_name, unit="", w=600, label_w=120, dec=0):
    """2系列の横棒（青=a, 橙=b）。rows: [(label, a, b)]"""
    mx = max(max(r[1], r[2]) for r in rows) or 1; rh = 40; h = len(rows) * rh + 4; out = [f'<svg viewBox="0 0 {w} {h}" class="chart">']
    for i, (lb, a, b) in enumerate(rows):
        y = i * rh + 6; out.append(f'<text x="{label_w-10}" y="{y+20}" text-anchor="end" class="lb">{e(lb)}</text>')
        for k, (v, c) in enumerate(((a, BLUE), (b, ORANGE))):
            bw = (w - label_w - 60) * v / mx; yy = y + k * 16; rr = min(4, bw)
            out.append(f'<path d="M{label_w},{yy}h{max(0,bw-rr)}q{rr},0 {rr},{rr}v{13-2*rr}q0,{rr} {-rr},{rr}h{-max(0,bw-rr)}z" fill="{c}"/><text x="{label_w+bw+6}" y="{yy+11.5}" class="val">{f(v,dec)}{unit}</text>')
    lg = f'<div class="legend"><span><i style="background:{BLUE}"></i>{a_name}</span><span><i style="background:{ORANGE}"></i>{b_name}</span></div>'
    return lg + "".join(out) + "</svg>"

# ---------- 数値 ----------
LT = {l["line"]: l for l in A["line_total"]}; ST = {s["dept"]: s for s in A["staffing"]}; PO = A["pooled"]; DN = A["data_needs"]
prod = [m for m in A["monthly"] if m["metric"] == "生産トン数" and m["category"] == "合計"]
tot_a, tot_p = sum(m["actual"] for m in prod), sum(m["plan"] for m in prod)
n20 = [x["n20"] for x in DN["labor"]]; n10 = [x["n10"] for x in DN["labor"]]
img = lambda n: (IMG / n).as_uri()

S = []
def slide(sec, msg, body, src="生産データ・日報（2025年9月〜2026年3月）、位置データ（2026年7〜8月）、レイアウト図面より作成"):
    """コンサル資料の型: 章の帯 → メッセージ（結論の一文）→ 本文 → 出所"""
    S.append(f'<section class="slide"><div class="band"><span>{sec}</span></div><h2 class="msg">{msg}</h2><div class="body"><div class="fit">{body}</div></div>'
             f'<footer><span class="src">出所：{src}</span><span class="conf">Confidential</span><span class="pg"></span></footer></section>')
bul = lambda items: '<ul class="sq">' + "".join(f"<li>{x}</li>" for x in items) + "</ul>"

# 0 表紙
S.append(f"""<section class="slide cover"><div class="cband"></div><div class="ct"><div class="tag">役員ご説明資料</div>
<h1>加須工場 設備移設の検討</h1><div class="sub1">デジタルツイン「TWIN LABO」による効果検証と今後の進め方</div>
<div class="sub2">ワニス工場・調色工場の第二工場への移設、および生産人員の見直しに向けて</div></div>
<img class="cimg" src="{img("s_site.jpg")}"><footer><span class="src">アトミクス株式会社 加須工場 向け</span><span class="conf">Confidential</span><span></span></footer></section>""")

# 1 エグゼクティブサマリー
slide("エグゼクティブサマリー", "移設は人員の融通の面で有効である。ただし「資材置場の同時移設」と「工程横断の担当」が成立の条件となる",
f"""<table class="sum"><tr><th style="width:17%">論点</th><th style="width:43%">分かったこと（データによる検証結果）</th><th>示唆</th></tr>
<tr><td class="q"><b>論点1</b>移設で人の動きは良くなるか</td><td>{bul([f"建屋間の歩行は 1日 <b>{f(WALK_NOW)}分 → {f(WALK_MOVED)}分</b>（＋{f(WALK_MOVED-WALK_NOW)}分）に増える", "主因は、調色が研究棟へ資材を取りに行く往復（1人1日 約20往復）が遠くなること", f"資材置場も移せば <b>{f(WALK_STORE)}分</b>（−{f(WALK_NOW-WALK_STORE)}分）まで下がる"])}</td><td class="imp">移設単独では動線は改善しない。<b>調色の資材置場を同時に移す</b>ことが条件</td></tr>
<tr><td class="q"><b>論点2</b>2名削減は成り立つか</td><td>{bul([f"工程ごとに1名減らすと、<b>{f(ST['ワニス']['over_p90_minus1'])}〜{f(ST['2B']['over_p90_minus1'])}%</b>の日で人が不足する", f"4工程で人を融通できれば、2名減でも不足は <b>{f(PO[2]['short_minus2'])}%</b>の日にとどまる", f"2Bとワニスは繁忙日が重ならず、集約で不足日は {f(ST['2B']['over_p90_minus1'])}% → <b>{f(PO[0]['short_minus1'])}%</b>"])}</td><td class="imp">原資は移動時間ではなく<b>人の融通</b>。第二工場への集約はその手段として有効</td></tr>
<tr><td class="q"><b>論点3</b>何を決め、何を集めるか</td><td>{bul(["日報・生産記録は7か月分あり、追加は不要", "位置データは各工程2名のみで不足。図面は第二工場のみ", "D-108・タンクT-101〜104の移設先が未定"])}</td><td class="imp"><b>位置データ2週間・3建屋の図面</b>の取得と、未決事項の決定により判断精度が上がる</td></tr></table>
<div class="ask"><b>本日ご判断いただきたいこと</b>追加データの取得（位置データの計測2週間、第一ペイント・ワニス・調色の図面のご提供）に進んでよいか</div>""")

# 2 背景と論点
slide("1. 検討の背景と論点", "移設計画の是非を、3つの論点に分解し、工場の実データで検証した",
f"""<div class="tree">
<div class="tcol"><div class="thd g">ご計画</div><div class="tbox">{bul(["ワニス工場・調色工場を<b>第二工場へ移設</b>", "生産人員を <b>24名 → 22名</b>（2名削減）", "フォークリフトは2名で運用（生産人員も必要に応じて運転）"])}</div>
<div class="tnote">人員内訳：ワニス2／仕込み3／調合3／充填10／2B 3／調色3</div></div>
<div class="tarrow">▶</div>
<div class="tcol w"><div class="thd o">検証すべき論点</div>
<div class="iss"><b>論点1</b><span>移設すると、人と物の動きは良くなるのか</span><i>建屋間の歩行時間、第二工場内の動線・床の使用率</i></div>
<div class="iss"><b>論点2</b><span>2名の削減は、どんな条件なら成り立つのか</span><i>日ごとの仕事量と出勤人数、工程間の人の融通</i></div>
<div class="iss"><b>論点3</b><span>判断のために、何を決め、何を集めるべきか</span><i>データの充足度、未決事項</i></div></div>
<div class="tarrow">▶</div>
<div class="tcol"><div class="thd b">検証の方法</div><div class="tbox">{bul(["工場を3Dで再現（TWIN LABO）", "生産・人員・設備・位置のデータを<b>設備番号で結合</b>", "設備を移して、<b>移設前後を比較</b>", "データの過不足を定量的に診断"])}</div></div>
</div>""", src="共有いただいたご計画、および弊社作成")

# 3 全体像
slide("2. TWIN LABO の全体像", "いただいたデータを設備番号で結合し、3Dと分析を連動させて、移設を試してから決められる",
f"""<div class="sys">
<div class="lane"><div class="lhd">データ（ご提供）</div>
<div class="dbox">生産データ<small>{f(A["counts"]["batches"])}バッチ・7か月</small></div><div class="dbox">作業日報<small>5部門・{f(A["counts"]["labor_days"])}日分</small></div>
<div class="dbox">設備台帳<small>{f(A["counts"]["equipment"])}件</small></div><div class="dbox">位置データ<small>803,503件（トラッキングNavi）</small></div>
<div class="dbox">レイアウト図面<small>第二工場 現状・変更案</small></div><div class="dbox dash">月次実績・現地写真<small>生産/出荷/在庫、161枚</small></div></div>
<div class="sarrow"><span>取込</span>▶</div>
<div class="lane core"><div class="lhd">TWIN LABO</div>
<div class="cbox"><div class="ctt">データ基盤</div><div class="crow"><span>正規化・匿名化</span><span>設備番号で結合</span><span>日別に突合</span></div></div>
<div class="updown">▲▼ 連動</div>
<div class="cgrid"><div class="cbox"><div class="ctt">3Dビュー</div><div class="ccol"><span>工場の全景</span><span>建屋の内部</span><span>設備1台</span></div></div>
<div class="cbox"><div class="ctt">分析・シミュレーション</div><div class="ccol"><span>生産・人員の実績分析</span><span>移設シナリオ（前後比較）</span><span>人員削減の試算</span><span>データ診断</span></div></div></div></div>
<div class="sarrow"><span>活用</span>▶</div>
<div class="lane"><div class="lhd">ご利用の場面</div>
<div class="ubox"><b>経営判断</b>移設の効果と条件を確認</div><div class="ubox"><b>生産管理</b>人員配置・移設案の比較検討</div><div class="ubox"><b>現場</b>設備の置き場所・動線の確認</div>
<div class="legend2"><div><i class="l1"></i>実データと連動済み</div><div><i class="l2"></i>仮定を含む（図面未入手の建屋 等）</div></div></div>
</div>""", src="弊社作成")

# 4 3階層
slide("2. TWIN LABO の全体像", "工場全体から建屋、設備1台まで掘り下げ、その場で実績を確認できる",
f"""<div class="shots3">
<figure><div class="fh">① 工場の全景</div><img src="{img("s_site.jpg")}"><figcaption>{bul(["建屋の配置を配置図から再現", "人とフォークリフトの動きを表示", "移設した建屋と移設先を矢印で表示"])}</figcaption></figure>
<figure><div class="fh">② 建屋の内部</div><img src="{img("s_paint1.jpg")}"><figcaption>{bul(["設備・原料・製品の配置", "工程ごとの人数で作業者を配置", "そのラインの生産実績を同時に表示"])}</figcaption></figure>
<figure><div class="fh">③ 設備1台</div><img src="{img("s_equip.jpg")}"><figcaption>{bul(["設備台帳の仕様・導入年", "7か月の使用回数・通過量・主な製品", "その設備を通る人の動きと距離"])}</figcaption></figure>
</div>
<div class="flowbar"><b>操作の流れ</b><span>全景で建屋を選ぶ</span><span>ダブルクリックで内部へ</span><span>設備を選ぶと実績を表示</span><span>設備を移すと分析が再計算</span></div>""", src="TWIN LABO の画面")

# 5 現状分析
kg = [(l["line"] + "ライン", l["kg_per_labor_hour"]) for l in A["line_total"]]
slide("3. 現状分析", f"生産は計画比{f(tot_a/tot_p*100,0)}%で推移する一方、1人1時間あたりの生産量はライン間で約3倍の差がある",
f"""<div class="g3">
<div class="panel"><h4>月ごとの生産量（トン）</h4>{cols([(m["month"][5:].lstrip("0")+"月", m["actual"], m["plan"]) for m in prod], unit="トン", w=400, h=270)}</div>
<div class="panel"><h4>1人1時間あたりの生産量（kg）</h4>{hbars(kg, unit=" kg", w=300, label_w=84, row_h=40)}
<div class="mini"><div><b>{f(LT["2B"]["avg_batch_kg"])}kg</b>2Bの平均バッチ</div><div><b>{f(LT["1B"]["avg_batch_kg"])}kg</b>1Bの平均バッチ</div></div></div>
<div class="side"><div class="shd">読み取れること</div>{bul([f"7か月の生産量は <b>{f(tot_a)}トン</b>（計画 {f(tot_p)}トン）", f"月間の生産量は {f(DN['month_min'])}〜{f(DN['month_max'])}トンと<b>繁閑の差が大きい</b>", "2Bは小ロット多品種のため、手間のわりに量が出ない", "記録されている作業時間は就業時間の<b>3〜8割</b>。残りは段取り・運搬・待ちなど"])}
<div class="so">段取りと移動の効率化、および繁閑に応じた人の融通に改善余地がある</div></div>
</div>""", src="生産データ、日報、生産出荷在庫トン数（2025年9月〜2026年3月）")

# 6 歩行時間
slide("4. 移設の効果検証", f"移設のみでは建屋間の歩行は1日{f(WALK_MOVED-WALK_NOW)}分増える。主因は調色の資材往復であり、資材置場の同時移設で解消できる",
f"""<div class="g3">
<div class="panel"><h4>建屋間の歩行時間（分/日）</h4>
{hbars([("現状", WALK_NOW, "#8fa3b3"), ("移設のみ", WALK_MOVED, ORANGE), ("資材置場も移設", WALK_STORE, BLUE)], unit=" 分", w=320, label_w=112, row_h=44, max_v=2000)}
<div class="delta"><span class="bad">移設のみ ＋{f(WALK_MOVED-WALK_NOW)}分</span><span class="good">資材置場も −{f(WALK_NOW-WALK_STORE)}分</span></div></div>
<div class="panel"><h4>増加の要因</h4>
<div class="why"><div class="node">調色工場</div><div class="link"><span>1日 約20往復/人</span><i></i><small>資材を取りに行く</small></div><div class="node">研究棟</div></div>
<table class="mt"><tr><th>工程</th><th>現状</th><th>移設後</th></tr><tr><td>調色</td><td>163分</td><td class="bad">405分</td></tr><tr><td>ワニス</td><td>87分</td><td class="bad">118分</td></tr><tr><td>その他4工程</td><td colspan="2" style="text-align:center">ほぼ変化なし</td></tr></table></div>
<div class="side"><div class="shd">読み取れること</div>{bul(["いまは調色工場と研究棟が隣接。移設でこの往復が遠くなる", "ワニスも微増。ほかの工程はほぼ変わらない", "第二工場内の設備の並べ方を変えても、歩く距離はほぼ同じ（約337m → 約332m/日）"])}
<div class="so">効くのは建屋間の移動。<b>調色の資材置場を第二工場へ同時に移す</b>ことが条件（危険物の保管条件の確認が必要）</div></div>
</div>""", src="位置データ（トラッキングNavi、2026年7〜8月）の建屋間移動回数×人員数×建屋間距離による試算")

# 7 移設を試す
slide("4. 移設の効果検証", "移設は画面上で試行でき、設備の置き場所を変えながら前後の効果を即時に比較できる",
f"""<div class="reloc">
<figure><div class="fh">全景：移した建屋と移設先</div><img src="{img("s_reloc_site.jpg")}"><figcaption>{bul(["空いた建屋と移設先を矢印で表示", "人とフォークリフトの動きも移設後に更新"])}</figcaption></figure>
<figure><div class="fh">第二工場：受け入れた設備</div><img src="{img("s_reloc_in.jpg")}"><figcaption>{bul(["ワニス8台・調色16台を空き床に配置", "ドラッグで置き直すと効果を再計算"])}</figcaption></figure>
<div class="eff"><div class="shd">両方を移した場合の効果（現段階の試算）</div>
<table><tr><th>項目</th><th>現状</th><th>移設後</th><th>評価</th></tr>
<tr><td>建屋間の歩行時間</td><td>{f(WALK_NOW)}分</td><td>{f(WALK_MOVED)}分</td><td class="bad">△</td></tr>
<tr><td>1名減で人が不足する日</td><td>2B {f(ST["2B"]["over_p90_minus1"])}%</td><td>{f(PO[0]["short_minus1"])}%</td><td class="good">◎</td></tr>
<tr><td>第二工場の床の使用率</td><td>10%</td><td>19%</td><td>○</td></tr>
<tr><td>第二工場の生産人員</td><td>3名</td><td>8名</td><td>—</td></tr>
<tr><td>空く建屋の床面積</td><td>—</td><td>約1,390㎡</td><td class="good">○</td></tr></table>
{bul(["工場単位の一括移動、設備1台ずつの移動、元に戻す操作が可能", "移した設備はドラッグで置き直せ、使用率と通れない経路を再計算"])}</div>
</div>""", src="TWIN LABO の画面。ワニス・調色工場は図面未入手のため、移す設備の数と大きさは仮定")

# 8 人員
solo = [(d["dept"], d["over_p90_minus1"], ORANGE) for d in sorted(A["staffing"], key=lambda x: -x["over_p90_minus1"])]
pool = [("第二工場で1名減", PO[0]["short_minus1"], BLUE), ("第一ペイントで1名減", PO[1]["short_minus1"], BLUE), ("4工程で融通し2名減", PO[2]["short_minus2"], BLUE)]
slide("5. 人員削減の成立条件", "2名削減は工程単独では成立しない。工程をまたいだ人の融通が前提条件であり、第二工場への集約はその手段となる",
f"""<div class="g3">
<div class="panel"><h4>工程ごとに1名減：人が不足する日の割合</h4>{hbars(solo, unit="%", w=300, label_w=110, row_h=38, max_v=50)}<p class="pn bad">単独では5日に1日〜2日に1日は不足</p></div>
<div class="panel"><h4>工程をまたいで融通：人が不足する日の割合</h4>{hbars(pool, unit="%", w=320, label_w=150, row_h=38, max_v=50)}<p class="pn">第二工場＝2B＋ワニス、第一ペイント＝3工程</p><p class="pn good">4工程で融通すれば、2名減でも不足は{f(PO[2]["short_minus2"])}%の日</p></div>
<div class="side"><div class="shd">読み取れること</div>{bul(["日ごとの仕事量は30〜53%ばらつく。原資はこの<b>ばらつき</b>にある", f"2Bとワニスは繁忙日が重ならない（相関 {PO[0]['correlation']}）。集約の効果が大きい", f"仕込み・調合と充填は連動する（相関 {PO[1]['correlation']}）ため、効果は限定的", "応援の入れ替わりは現在も1日 約1.5人。融通はすでに一部で行われている"])}
<div class="so">第二工場側で1名、第一ペイント側で1名が現実的。<b>誰がどの工程を担当できるか</b>の確認が次の一手</div></div>
</div>""", src=f"日報×生産データの日別突合（{DN['labor'][3]['have_days']}〜{DN['labor'][2]['have_days']}日）。不足日＝各工程の繁忙日ペース（上位10%日）でも人数が足りない日。調色は日別記録がなく対象外")

# 9 結論
slide("6. 結論と残る論点", "移設は「人の融通」の面で有効である。成立には2つの条件があり、決定すべき論点が2つ残る",
f"""<div class="concl">
<div class="cbox good"><div class="chd">移設で得られる効果</div><table class="ev">
<tr><td class="mk">◎</td><td><b>人の融通がしやすくなる</b><small>2B＋ワニスの集約で、1名減時の不足日が {f(ST["2B"]["over_p90_minus1"])}% → {f(PO[0]["short_minus1"])}%</small></td></tr>
<tr><td class="mk">○</td><td><b>応援の行き来が建屋内の移動になる</b><small>現在の入れ替わりは1日 約1.5人</small></td></tr>
<tr><td class="mk">○</td><td><b>建屋の床が空く</b><small>ワニス・調色工場で約1,390㎡（配置図の外形より）</small></td></tr></table></div>
<div class="cbox cond"><div class="chd">成立させるための条件</div><table class="ev">
<tr><td class="mk n">1</td><td><b>調色の資材置場を同時に移す</b><small>移さない場合、歩行が1日 {f(WALK_MOVED-WALK_NOW)}分増加。危険物の保管条件の確認が必要</small></td></tr>
<tr><td class="mk n">2</td><td><b>工程をまたいで担当できる人を増やす</b><small>2名削減の原資は移動時間ではなく、人の融通</small></td></tr></table></div>
<div class="cbox open"><div class="chd">決定が必要な論点</div><table class="ev">
<tr><td class="mk q">A</td><td><b>D-108・タンクT-101〜104の移設先</b><small>2Bで最も稼働（7か月で69バッチ）。変更図面ではワニスのエリアに置き換わっている</small></td></tr>
<tr><td class="mk q">B</td><td><b>生産人員の内訳の確定</b><small>日報の在籍は22名、伺った人数は24名</small></td></tr></table></div>
</div>""", src="本資料の検証結果より弊社作成")

# 10 データ
tr = [(x["name"], x["have_id_days"], x["n20_trips"]) for x in DN["tracking"]]
have = lambda ok: '<span class="hb full">●</span>' if ok == 2 else '<span class="hb half">◐</span>' if ok == 1 else '<span class="hb none">○</span>'
slide("7. データの充足度と取得計画", "日報・生産記録は充足している。位置データと図面を追加すれば、試算の確度と連動範囲が大きく上がる",
f"""<div class="g2">
<div><table class="dt"><tr><th>データ</th><th>いまある量</th><th>必要な量の目安</th><th>充足</th><th>追加の期間</th></tr>
<tr><td><b>日報・生産記録</b></td><td>7か月（約130稼働日）</td><td>平均の把握：約1か月（{min(n20)}〜{max(n20)}日）<br>繁忙日の把握：約5か月</td><td>{have(2)}</td><td>不要</td></tr>
<tr><td><b>位置データ</b></td><td>各工程2名・4〜7人日</td><td>工程ごとに16〜55人日</td><td>{have(0)}</td><td><b>全員・連続2週間</b></td></tr>
<tr><td><b>レイアウト図面</b></td><td>第二工場のみ</td><td>第一ペイント・ワニス・調色</td><td>{have(1)}</td><td>1回</td></tr>
<tr><td><b>調色の作業記録</b></td><td>色補正7日分のみ</td><td>製品・数量・作業時間</td><td>{have(0)}</td><td>1か月</td></tr>
<tr><td><b>フォークリフトの運搬記録</b></td><td>なし</td><td>行き先・回数</td><td>{have(0)}</td><td>2〜3週間</td></tr>
<tr><td><b>担当できる工程・人員内訳</b></td><td>なし</td><td>一覧</td><td>{have(0)}</td><td>1回</td></tr></table>
<div class="lg3">● 充足　◐ 一部あり　○ 不足</div></div>
<div class="side"><div class="shd">位置データの過不足（人日）</div>{pair_bars(tr, "いまある", "必要な目安", w=400, label_w=70)}
<div class="so">期間の目安は、いただいたデータの日ごとのばらつきから算出。<b>日報は1か月で平均は分かるが、人員の判断には約5か月が必要</b>（すでに充足）</div></div>
</div>""", src="必要量＝平均を±20%で把握するのに要する標本数（1.96×変動係数÷0.2）²。位置データは標本が少なく推定に幅がある")

# 11 ロードマップ
slide("8. 今後の進め方（ご提案）", "追加データの取得から始め、全建屋の連動、移設案の確定、移設後の効果検証へと段階的に進める",
f"""<table class="rm"><tr><th></th><th class="now">現在</th><th>ステップ1：データ取得</th><th>ステップ2：全建屋の連動と移設案の確定</th><th>ステップ3：移設後の検証</th></tr>
<tr><td class="rh">実施内容</td><td class="now">{bul(["全景・建屋内部の3D", "第二工場は設備単位で連動", "移設の試算（現段階の情報）"])}</td><td>{bul(["位置データの追加計測", "3建屋の図面・設備一覧の反映", "調色の作業記録の取込"])}</td><td>{bul(["移す設備を実物の数・大きさで配置", "移設案を複数作成し比較", "人員配置案の試算"])}</td><td>{bul(["移設後3か月のデータで前後比較", "人員配置の見直しに活用", "ほかの改善テーマへ展開"])}</td></tr>
<tr><td class="rh">成果物</td><td class="now">TWIN LABO（現行版）<br>本資料</td><td>確度を上げた移動時間の試算<br>全工程の人の動きの実測</td><td>移設案の比較表<br>推奨案と人員配置案</td><td>効果検証レポート</td></tr>
<tr><td class="rh">貴社へのお願い</td><td class="now">—</td><td><b>位置データの計測（全員・2週間）</b><br><b>図面のご提供</b><br>調色の作業記録（1か月）</td><td>D-108等の移設先のご検討<br>担当できる工程の一覧</td><td>移設後の日報・生産記録（3か月）</td></tr></table>
<div class="ask"><b>本日ご判断いただきたいこと</b>ステップ1（位置データの追加計測、図面のご提供）に進んでよいか</div>""", src="弊社作成。時期は別途ご相談")

# 12 付録
slide("付録：試算の前提", "本資料は現段階の情報による試算であり、実データに基づく部分と仮定を置いた部分を区別している",
f"""<div class="g2e">
<div class="cbox good"><div class="chd">実データに基づくもの</div>{bul([f"生産量・生産性・収率：生産データ {f(A['counts']['batches'])}バッチ（2025年9月〜2026年3月）", f"出勤人数・残業・応援：日報 {f(A['counts']['labor_days'])}日分", "建屋間の移動回数：位置データ（2026年7〜8月、各工程2名）", "第二工場の設備の位置：レイアウト図面（現状・変更案）", f"設備の仕様・導入年：設備台帳 {f(A['counts']['equipment'])}件"])}</div>
<div class="cbox open"><div class="chd">仮定を置いているもの</div>{bul(["ワニス・調色・第一ペイント・倉庫の内部（図面がないため仮の配置）", "移設で移す設備の数と大きさ、床の使用率、空く床面積", "フォークリフトの行き先と回数（記録がないため）", "建屋間の距離（建屋の代表点間の直線×迂回係数1.35、歩行60m/分）", "記録されていない作業は、記録のある作業時間に比例するとみなす", "建屋の高さ・出入口の位置（平面の位置と外形は配置図から読み取り）"])}</div>
</div><p class="foot2">個人名は取り込んでいない（担当者は番号に置換）。生産・日報／位置データ／色補正は時期が重なっていない。</p>""", src="弊社作成")

CSS = f"""
@page{{size:1280px 720px;margin:0}}*{{box-sizing:border-box}}
body{{margin:0;font-family:"IPAPGothic","IPA Pゴシック","Hiragino Kaku Gothic ProN","Yu Gothic","Meiryo",sans-serif;color:{INK};counter-reset:pg;font-size:14.5px;line-height:1.6}}
.slide{{width:1280px;height:720px;position:relative;overflow:hidden;page-break-after:always;background:#fff;padding:0 40px 40px;display:flex;flex-direction:column;counter-increment:pg}}
.band{{margin:0 -40px;height:34px;background:linear-gradient(90deg,#0b4a8f 0%,#1f76c8 62%,#0b2f5c 100%);color:#fff;font-weight:bold;font-size:15px;display:flex;align-items:center;padding:0 40px;letter-spacing:.04em}}
.msg{{margin:14px 0 14px;font-size:21.5px;line-height:1.5;color:{NAVY};border-bottom:2px solid {NAVY};padding-bottom:10px;min-height:76px;display:flex;align-items:center}}
.body{{flex:1;min-height:0;display:flex;flex-direction:column;justify-content:flex-start}}
footer{{position:absolute;left:40px;right:40px;bottom:12px;display:grid;grid-template-columns:1fr auto 60px;gap:16px;font-size:10.5px;color:#7b8794;border-top:1px solid {LINE};padding-top:5px;align-items:center}}.conf{{letter-spacing:.08em}}.pg{{text-align:right}}.pg::after{{content:counter(pg)}}.src{{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}}
b{{color:{NAVY}}}small{{display:block;color:{SUB};font-size:12px;line-height:1.5;font-weight:normal}}
ul.sq{{margin:0;padding:0;list-style:none}}ul.sq li{{position:relative;padding-left:16px;margin:4px 0;line-height:1.6}}ul.sq li::before{{content:"";position:absolute;left:0;top:.52em;width:8px;height:8px;background:{NAVY}}}
td.good,span.good,p.good{{color:#0b7a36!important;font-weight:bold}}td.bad,span.bad,p.bad{{color:#c4421a!important;font-weight:bold}}.foot2{{font-size:12px;color:{SUB};margin:10px 0 0}}
.ask{{margin-top:12px;background:{NAVY};color:#fff;padding:11px 18px;font-size:15.5px;display:flex;gap:16px;align-items:center}}.ask b{{color:#ffd76a;white-space:nowrap;border-right:1px solid #ffffff66;padding-right:16px}}
.cover{{padding:0}}.cband{{position:absolute;left:0;top:0;bottom:0;width:26px;background:linear-gradient(180deg,#1f76c8,#0b2f5c)}}
.cover .ct{{position:absolute;left:80px;top:150px;width:600px}}.cover .tag{{display:inline-block;background:{NAVY};color:#fff;padding:5px 16px;font-size:14px;letter-spacing:.12em}}
.cover h1{{font-size:42px;margin:26px 0 14px;color:{NAVY};line-height:1.35}}.cover .sub1{{font-size:20px;font-weight:bold;color:#1f76c8;line-height:1.6;border-top:2px solid {NAVY};padding-top:14px}}.cover .sub2{{font-size:14.5px;margin-top:12px;color:{SUB}}}
.cimg{{position:absolute;right:50px;top:150px;width:500px;height:300px;object-fit:cover;border:1px solid {LINE};box-shadow:0 8px 24px #0002}}.cover footer{{left:80px}}
table{{border-collapse:collapse;width:100%}}.sum th{{background:{NAVY};color:#fff;font-size:14px;padding:7px 12px;text-align:left;border:1px solid {NAVY}}}.sum td{{border:1px solid #b9c4ce;padding:9px 12px;vertical-align:top;font-size:14px}}
.sum td.q{{background:#eaf2fb;font-weight:bold;color:{NAVY};font-size:15px}}.sum td.q b{{display:block;font-size:12px;color:#1f76c8;margin-bottom:2px}}.sum td.imp{{background:#fff8e6;font-size:14.5px;line-height:1.7}}
.tree{{display:flex;gap:8px;align-items:stretch;margin-top:10px}}.tcol{{flex:1;display:flex;flex-direction:column;gap:8px}}.tcol.w{{flex:1.35}}.thd{{color:#fff;font-weight:bold;padding:7px 14px;font-size:15px}}.thd.g{{background:{SUB}}}.thd.o{{background:#c4571a}}.thd.b{{background:#1f76c8}}
.tbox{{border:1px solid #b9c4ce;padding:14px 16px;flex:1;font-size:15.5px;background:#f8fafc}}.tbox li{{margin:9px 0!important}}.tnote{{font-size:12px;color:{SUB};border:1px dashed #b9c4ce;padding:6px 10px}}
.iss{{border:1px solid #e0a57f;background:#fff7f1;padding:11px 14px;flex:1;display:grid;grid-template-columns:62px 1fr;column-gap:10px;align-items:center}}.iss b{{grid-row:span 2;background:#c4571a;color:#fff;text-align:center;padding:8px 0;font-size:13.5px}}.iss span{{font-size:16.5px;font-weight:bold;color:{NAVY}}}.iss i{{font-style:normal;font-size:12.5px;color:{SUB}}}
.tarrow{{display:flex;align-items:center;color:#1f76c8;font-size:22px}}
.sys{{display:flex;gap:6px;align-items:stretch;margin-top:6px}}.lane{{flex:1;background:#eef3f7;padding:10px 12px 12px;display:flex;flex-direction:column;gap:7px}}.lane.core{{flex:1.9;background:#dcebf8}}.lhd{{font-weight:bold;color:{NAVY};font-size:15px;border-bottom:2px solid {NAVY};padding-bottom:4px;margin-bottom:2px}}
.dbox{{background:#fff;border:1px solid {NAVY};padding:6px 10px;font-weight:bold;font-size:14px;color:{NAVY}}}.dbox.dash{{border-style:dashed}}.sarrow{{display:flex;flex-direction:column;justify-content:center;align-items:center;color:#1f76c8;font-size:20px;width:44px}}.sarrow span{{font-size:11.5px;color:{SUB}}}
.cbox{{background:#fff;border:1px solid {NAVY}}}.ctt{{background:#9cc3e8;color:{NAVY};font-weight:bold;text-align:center;padding:5px;font-size:14.5px}}.crow{{display:flex;gap:6px;padding:8px}}.crow span,.ccol span{{flex:1;border:1px solid #8aa0b4;text-align:center;padding:6px 4px;font-size:13.5px;background:#f8fbfe}}.ccol{{display:flex;flex-direction:column;gap:6px;padding:8px}}
.cgrid{{display:grid;grid-template-columns:1fr 1.25fr;gap:8px;flex:1}}.updown{{text-align:center;color:#1f76c8;font-size:12.5px;font-weight:bold}}
.ubox{{background:#fff;border:1px solid {NAVY};padding:8px 10px;font-size:13.5px}}.ubox b{{display:block;font-size:14.5px}}.legend2{{margin-top:auto;font-size:12px;color:{SUB};border:1px solid #b9c4ce;background:#fff;padding:6px 8px}}.legend2 i{{display:inline-block;width:22px;height:10px;margin-right:6px;border:1px solid {NAVY};vertical-align:-1px}}.legend2 i.l2{{border-style:dashed}}
.shots3{{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-top:4px}}figure{{margin:0}}.fh{{background:#dcebf8;color:{NAVY};font-weight:bold;padding:5px 12px;font-size:15px;border-left:5px solid #1f76c8}}figure img{{width:100%;display:block;border:1px solid #b9c4ce}}figcaption{{font-size:14px;margin-top:8px}}
.g3{{display:grid;grid-template-columns:1fr 1fr .82fr;gap:14px;align-items:stretch;margin-top:4px}}.g2{{display:grid;grid-template-columns:1.6fr 1fr;gap:16px;margin-top:4px}}.g2e{{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:8px}}
.panel{{border:1px solid #b9c4ce;padding:12px 14px}}.panel h4{{margin:0 0 8px;font-size:14.5px;color:{NAVY};border-left:4px solid #1f76c8;padding-left:8px}}.pn{{margin:8px 0 0;font-size:14px}}
.side{{background:#f3f6f9;padding:12px 14px;display:flex;flex-direction:column}}.shd{{font-weight:bold;color:#fff;background:{NAVY};padding:4px 10px;font-size:13.5px;margin-bottom:8px;align-self:flex-start}}.side li{{font-size:13.8px}}
.so{{background:#fff8e6;border:1px solid #e6b84d;padding:9px 11px;font-size:14px;line-height:1.65;margin-top:auto}}.so::before{{content:"示唆";display:inline-block;background:#e6a700;color:#fff;font-size:11.5px;font-weight:bold;padding:1px 8px;margin-right:8px}}.side ul+.so,.side svg+.so{{margin-top:12px}}
.chart{{width:100%;height:auto;display:block}}.chart .lb{{font-size:14px;fill:{INK}}}.chart .val{{font-size:14px;font-weight:bold;fill:{NAVY}}}.chart .ax{{font-size:11.5px;fill:{SUB}}}.chart .valin{{font-size:12.5px;font-weight:bold;fill:#fff}}
.legend{{display:flex;gap:16px;font-size:12px;color:{SUB};margin-bottom:4px}}.legend i{{display:inline-block;width:11px;height:11px;margin-right:5px;vertical-align:-1px}}.legend i.ln{{height:3px;width:16px;background:{INK};vertical-align:4px}}
.mini{{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px}}.mini div{{background:#eaf2fb;padding:8px;font-size:12px;color:{SUB};text-align:center}}.mini b{{display:block;font-size:19px}}
.delta{{display:flex;gap:8px;margin-top:8px}}.delta span{{flex:1;text-align:center;padding:7px 2px;font-size:13px;white-space:nowrap;background:#f3f6f9;border:1px solid #b9c4ce}}
.why{{display:flex;align-items:center;gap:6px;margin:4px 0 10px}}.node{{background:{NAVY};color:#fff;padding:12px 12px;font-size:15px;font-weight:bold;white-space:nowrap}}.link{{flex:1;text-align:center;font-size:13px;color:{NAVY};font-weight:bold}}.link i{{display:block;border-top:3px dashed {ORANGE};margin:5px 0}}
.mt th{{background:#eaf2fb;color:{NAVY};font-size:12.5px;padding:5px 8px;border:1px solid #b9c4ce;text-align:left}}.mt td{{border:1px solid #b9c4ce;padding:6px 8px;font-size:14px}}.mt td:nth-child(n+2){{text-align:right}}
.reloc{{display:grid;grid-template-columns:1fr 1fr 1.02fr;gap:12px;align-items:start;margin-top:4px}}.eff{{background:#f3f6f9;padding:12px 14px}}.eff table{{background:#fff;margin-bottom:10px}}.flowbar{{display:flex;gap:4px;margin-top:14px;align-items:stretch}}.flowbar b{{background:{NAVY};color:#fff;padding:8px 14px;font-size:13.5px;white-space:nowrap}}.flowbar span{{flex:1;background:#dcebf8;color:{NAVY};font-weight:bold;font-size:13.5px;padding:8px 8px 8px 22px;clip-path:polygon(0 0,calc(100% - 12px) 0,100% 50%,calc(100% - 12px) 100%,0 100%,12px 50%)}}.eff th{{white-space:nowrap;background:#eaf2fb;color:{NAVY};font-size:12px;padding:5px 6px;border:1px solid #b9c4ce;text-align:left}}.eff td{{border:1px solid #b9c4ce;padding:6px;font-size:13.5px}}.eff td:nth-child(n+2){{text-align:right;white-space:nowrap}}.eff td:last-child{{text-align:center;font-size:16px}}.eff li{{font-size:13px}}
.concl{{display:grid;grid-template-columns:1fr 1fr 1fr;gap:14px;margin-top:8px}}.cbox.good,.cbox.cond,.cbox.open{{border:1px solid #b9c4ce;padding:0 0 10px}}.chd{{color:#fff;font-weight:bold;padding:7px 14px;font-size:15.5px;margin-bottom:8px}}.cbox.good .chd{{background:#1e8a4c}}.cbox.cond .chd{{background:#1f76c8}}.cbox.open .chd{{background:#c4571a}}
.ev td{{padding:10px 12px;vertical-align:top;border-bottom:1px solid #e3e8ed;font-size:15px}}.ev td b{{display:block;font-size:15.5px;margin-bottom:3px}}.mk{{width:44px;text-align:center;font-size:24px;font-weight:bold;color:#1e8a4c}}.mk.n,.mk.q{{font-size:17px;color:#fff}}.mk.n{{background:#1f76c8}}.mk.q{{background:#c4571a}}
.g2e .cbox{{padding-bottom:12px}}.g2e ul.sq{{padding:4px 16px}}.g2e li{{font-size:15px;margin:8px 0!important}}
.dt th{{background:{NAVY};color:#fff;font-size:13px;padding:7px 10px;text-align:left;border:1px solid {NAVY}}}.dt td{{border:1px solid #b9c4ce;padding:8px 10px;font-size:14px;vertical-align:middle}}.dt td:nth-child(4){{text-align:center}}.hb{{font-size:22px}}.hb.full{{color:#1e8a4c}}.hb.half{{color:#e6a700}}.hb.none{{color:#c4421a}}.lg3{{font-size:12px;color:{SUB};margin-top:6px;text-align:right}}
.rm th{{background:#1f76c8;color:#fff;padding:8px 10px;font-size:14.5px;border:1px solid #fff;text-align:left;clip-path:polygon(0 0,calc(100% - 14px) 0,100% 50%,calc(100% - 14px) 100%,0 100%)}}.rm th:first-child{{background:none;clip-path:none;width:92px}}.rm th.now{{background:{NAVY}}}
.rm td{{border:1px solid #b9c4ce;padding:9px 11px;font-size:14px;vertical-align:top;line-height:1.7}}.rm td.rh{{background:#eaf2fb;font-weight:bold;color:{NAVY};vertical-align:middle}}.rm td.now{{background:#f3f6f9}}
"""
doc = f'<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>TWIN LABO 役員ご説明資料</title><style>{CSS}</style></head><body>{"".join(S)}</body></html>'
out = ROOT / "docs" / "TWIN_LABO_役員ご説明資料_詳細版.pdf"
with tempfile.TemporaryDirectory() as d:
    h = pathlib.Path(d) / "deck.html"; h.write_text(doc, encoding="utf-8"); js = pathlib.Path(d) / "pdf.js"
    js.write_text("const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1280,height:720}});await p.goto('file://'+process.argv[2],{waitUntil:'load'});await p.waitForTimeout(800);await p.evaluate(()=>{document.querySelectorAll('.body').forEach(b=>{const f=b.querySelector('.fit');if(!f)return;const H=b.clientHeight-6;let lo=1,hi=1.5;for(let i=0;i<9;i++){const z=(lo+hi)/2;f.style.zoom=z;if(f.getBoundingClientRect().height<=H)lo=z;else hi=z;}f.style.zoom=lo;});});await p.pdf({path:process.argv[3],width:'1280px',height:'720px',printBackground:true,preferCSSPageSize:true});await b.close();})();", encoding="utf-8")
    subprocess.run(["node", str(js), str(h), str(out)], check=True, cwd=d)
print("wrote", out, f"{out.stat().st_size/1e6:.1f} MB", len(S), "slides")
