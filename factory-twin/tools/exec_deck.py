#!/usr/bin/env python3
"""役員ご説明資料（16:9 スライドPDF）を作る。
数値は src/data/analytics.json から取り、画面の画像は docs/deck_assets/ を使う。
実行: NODE_PATH=$(npm root -g) python3 tools/exec_deck.py  → docs/TWIN_LABO_役員ご説明資料.pdf"""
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
def slide(title, lead, body, cls=""):
    S.append(f'<section class="slide {cls}"><header><h2>{title}</h2><p class="lead">{lead}</p></header><div class="body">{body}</div><footer><span>TWIN LABO ｜ アトミクス 加須工場</span><span class="pg"></span></footer></section>')

# 1 表紙
S.append(f'''<section class="slide cover"><img class="bg" src="{img("s_site.jpg")}"><div class="veil"></div>
<div class="ct"><div class="tag">役員ご説明資料</div><h1>TWIN LABO</h1><div class="sub1">加須工場 設備移設の検討を、3Dとデータで見える形に</div>
<div class="sub2">ワニス工場・調色工場の第二工場への移設と、生産人員の見直しに向けて</div></div><footer><span>アトミクス 加須工場 向け</span><span></span></footer></section>''')

# 2 要旨
slide("本日お伝えしたいこと", "いただいたデータで、移設の効果と課題がここまで見えました。",
f'''<div class="three">
<div class="card k1"><div class="no">1</div><h3>移設だけでは、歩く時間は減りません</h3><p>建屋の間を歩く時間は 1日 <b>{f(WALK_NOW)}分 → {f(WALK_MOVED)}分</b>に増えます。調色の資材置場も一緒に移せば <b>{f(WALK_STORE)}分</b>まで下がります。</p></div>
<div class="card k2"><div class="no">2</div><h3>2名削減の鍵は「人の融通」です</h3><p>工程ごとに1名減らすと、<b>{f(ST["ワニス"]["over_p90_minus1"])}〜{f(ST["2B"]["over_p90_minus1"])}%</b>の日で人が足りません。工程をまたいで融通できれば、2名減らしても不足は<b>{f(PO[2]["short_minus2"])}%</b>の日にとどまります。</p></div>
<div class="card k3"><div class="no">3</div><h3>第二工場への集約には意味があります</h3><p>2Bとワニスは忙しい日が重なりません。同じ建屋にまとめると、1名減でも不足する日は <b>{f(ST["2B"]["over_p90_minus1"])}% → {f(PO[0]["short_minus1"])}%</b>に下がります。</p></div>
</div>
<div class="ask"><b>ご相談したいこと</b>　判断の精度を上げるため、位置データの追加計測（2週間）と、第一ペイント・ワニス・調色の図面のご提供をお願いできないでしょうか。</div>''')

# 3 背景
slide("検討の背景と、確かめたかった3つの問い", "計画の良し悪しを、感覚ではなく工場のデータで確かめます。",
f'''<div class="flow">
<div class="fbox plan"><div class="ft">ご計画</div><ul><li>ワニス工場・調色工場を<b>第二工場へ移設</b></li><li>生産人員を <b>24名 → 22名</b></li><li>フォークリフトは2名で運用</li></ul></div>
<div class="arrow">▶</div>
<div class="fbox q"><div class="ft">確かめたかった問い</div><ol><li>移設すると、人と物の動きは<b>良くなるのか</b></li><li>2名の削減は、<b>どんな条件なら成り立つ</b>のか</li><li>判断のために、<b>何を決め、何を集める</b>べきか</li></ol></div>
<div class="arrow">▶</div>
<div class="fbox ans"><div class="ft">TWIN LABO で確認</div><ul><li>工場を3Dで再現</li><li>生産・人員・設備・位置のデータを連動</li><li>設備を動かして、その場で効果を試算</li></ul></div>
</div>''')

# 4 TWIN LABOとは
slide("TWIN LABO とは", "工場の「いま」をデータで再現し、移設を試してから決められる道具です。",
f'''<div class="what">
<div class="col data"><h4>いただいたデータ</h4>
<div class="chip">生産データ<small>{f(A["counts"]["batches"])}バッチ</small></div><div class="chip">作業日報<small>{f(A["counts"]["labor_days"])}日分</small></div>
<div class="chip">設備台帳<small>{f(A["counts"]["equipment"])}件</small></div><div class="chip">位置データ<small>803,503件</small></div>
<div class="chip">レイアウト図面<small>第二工場 現状・変更案</small></div><div class="chip">現地写真・月次実績<small>161枚・7か月</small></div></div>
<div class="arrow big">▶</div>
<div class="col twin"><img src="{img("s_paint1.jpg")}"><div class="cap">工場の全景・建屋の内部・設備を3Dで再現</div></div>
<div class="arrow big">▶</div>
<div class="col out"><h4>できること</h4>
<div class="do"><b>見る</b>工場全体 → 建屋 → 設備1台まで、実績と一緒に確認</div>
<div class="do"><b>試す</b>設備を移す・動かすと、歩く時間や床の使用率をその場で計算</div>
<div class="do"><b>確かめる</b>何が分かっていて、何のデータが足りないかを一覧で把握</div></div>
</div>''')

# 5 画面
slide("3つの階層で、工場を掘り下げて見られます", "全体を見て、気になる建屋に入り、設備1台の実績まで確認できます。",
f'''<div class="shots3">
<figure><img src="{img("s_site.jpg")}"><figcaption><b>① 工場の全景</b>建屋の配置と、人・フォークリフトの動き</figcaption></figure>
<figure><img src="{img("s_paint1.jpg")}"><figcaption><b>② 建屋の内部</b>設備・原料・製品の配置と、工程ごとの人数</figcaption></figure>
<figure><img src="{img("s_equip.jpg")}"><figcaption><b>③ 設備1台</b>クリックすると、台帳の仕様・使用回数・人の動きを表示</figcaption></figure>
</div>''')

# 6 実力
kg = [(l["line"] + "ライン", l["kg_per_labor_hour"]) for l in A["line_total"]]
slide("分かったこと ①　工場の実力", f"7か月の生産は計画比 {f(tot_a/tot_p*100,1)}%。ラインによって生産性に3倍の差があります。",
f'''<div class="two">
<div class="panel"><h4>月ごとの生産量（トン）</h4>{cols([(m["month"][5:].lstrip("0")+"月", m["actual"], m["plan"]) for m in prod], unit="トン")}
<p class="note">7か月の合計は {f(tot_a)}トン（計画 {f(tot_p)}トン）。月によって {f(DN["month_min"])}〜{f(DN["month_max"])}トンの幅があります。</p></div>
<div class="panel"><h4>1人1時間あたりの生産量（kg）</h4>{hbars(kg, unit=" kg", w=420, label_w=92, row_h=40)}
<p class="note">2Bは小ロット（平均 {f(LT["2B"]["avg_batch_kg"])}kg/バッチ）のため、手間のわりに量が出ません。段取りと移動の効率化が効きやすいラインです。</p>
<div class="mini"><div><b>{f(A["counts"]["batches"])}</b>製造バッチを分析</div><div><b>{f(LT["1B"]["yield_pct"],1)}%</b>収率（1B）</div><div><b>3〜8割</b>記録されている作業時間の割合</div></div></div>
</div>''')

# 7 歩く時間
slide("分かったこと ②　移設すると、歩く時間はどう変わるか", "移設だけでは増えます。調色の資材置場を一緒に移すことが条件です。",
f'''<div class="two">
<div class="panel"><h4>建屋の間を歩く時間（1日あたり・生産人員24名の合計）</h4>
{hbars([("現状", WALK_NOW, "#8fa3b3"), ("ワニス・調色を移設", WALK_MOVED, ORANGE), ("資材置場も一緒に移設", WALK_STORE, BLUE)], unit=" 分", w=440, label_w=168, row_h=44, max_v=2000)}
<div class="delta"><span class="bad">移設のみ　＋{f(WALK_MOVED-WALK_NOW)}分</span><span class="good">資材置場も移設　−{f(WALK_NOW-WALK_STORE)}分</span></div>
<p class="note">位置データ（トラッキングNavi）の建屋間の移動回数に、人員数と建屋間の距離を掛けた試算です。</p></div>
<div class="panel"><h4>なぜ増えるのか</h4>
<div class="why"><div class="node">調色工場</div><div class="link"><span>1人が1日 約20往復</span><i></i><small>資材を取りに行く</small></div><div class="node">研究棟</div></div>
<p>いまは隣どうしですが、調色を第二工場へ移すと、この往復が遠くなります。調色だけで 1日 <b>163分 → 405分</b>に増えます。</p>
<div class="tip"><b>打ち手</b>　移設と同時に、調色の資材置場も第二工場へ。危険物の保管条件に合うかの確認が必要です。</div>
<p class="note">なお、第二工場の中で設備の並べ方を変えても、歩く距離はほとんど変わりません（約337m → 約332m/日）。効くのは建屋の間の移動です。</p></div>
</div>''')

# 8 移設を試す
slide("移設を、画面の上で試せます", "チェックを入れると設備が第二工場へ移り、前後の比較が出ます。置き場所はドラッグで変えられます。",
f'''<div class="reloc">
<figure><img src="{img("s_reloc_site.jpg")}"><figcaption><b>全景</b>移した建屋に印と矢印。右に移設前後の比較表</figcaption></figure>
<figure><img src="{img("s_reloc_in.jpg")}"><figcaption><b>第二工場の内部</b>ワニス（北東）と調色（南側）の設備を受け入れ</figcaption></figure>
<div class="eff"><h4>両方を移した場合（現段階の試算）</h4>
<table><tr><th></th><th>現状</th><th>移設後</th></tr>
<tr><td>建屋間を歩く時間</td><td>{f(WALK_NOW)}分</td><td class="bad">{f(WALK_MOVED)}分</td></tr>
<tr><td>1名減で人が足りない日</td><td>2B {f(ST["2B"]["over_p90_minus1"])}%</td><td class="good">{f(PO[0]["short_minus1"])}%</td></tr>
<tr><td>第二工場の床の使用率</td><td>10%</td><td>19%</td></tr>
<tr><td>第二工場の生産人員</td><td>3名</td><td>8名</td></tr>
<tr><td>空く建屋の床面積</td><td>—</td><td class="good">約920㎡</td></tr></table>
<p class="note">ワニス・調色工場は図面がないため、移す設備の数と大きさは仮定です。</p></div>
</div>''')

# 9 2名削減
solo = [(d["dept"], d["over_p90_minus1"], ORANGE) for d in sorted(A["staffing"], key=lambda x: -x["over_p90_minus1"])]
pool = [("第二工場で1名減（2B＋ワニス）", PO[0]["short_minus1"], BLUE), ("第一ペイントで1名減（3工程）", PO[1]["short_minus1"], BLUE), ("4工程で融通して2名減", PO[2]["short_minus2"], BLUE)]
slide("分かったこと ③　2名削減は、どんな条件なら成り立つか", "原資は、日ごとの仕事量のばらつきにあります。人を融通できる範囲を広げるほど現実的になります。",
f'''<div class="two">
<div class="panel"><h4>工程ごとに1名減らした場合：人が足りない日の割合</h4>{hbars(solo, unit="%", w=430, label_w=128, row_h=36, max_v=50)}
<p class="note bad2">どの工程も、単独で減らすと5日に1日〜2日に1日は人が足りなくなります。</p></div>
<div class="panel"><h4>工程をまたいで人を融通した場合</h4>{hbars(pool, unit="%", w=440, label_w=228, row_h=36, max_v=50)}
<p class="note good2">4つの工程で融通できれば、2名減らしても不足は {f(PO[2]["short_minus2"])}%の日（残業で吸収できる水準）です。</p>
<div class="tip"><b>すでに始まっています</b>　同じ日に応援の出入りが重なる入れ替わりが、1日あたり約1.5人。ワニスの1名は、ほぼ毎日ほかの工程を応援しています。</div></div>
</div>
<p class="foot2">「人が足りない日」＝その日の作業を、各工程の忙しい日のペース（上位10%の日）でこなしても人数が足りない日。日報と生産データ {f(DN["labor"][0]["have_days"])}日分から算出。調色は日ごとの記録がないため含めていません。</p>''')

# 10 まとめ
slide("現時点の結論", "移設は「人のやりくり」の面で意味があります。ただし、条件が2つあります。",
f'''<div class="concl">
<div class="cbox good"><h3>移設で得られること</h3><ul><li>2Bとワニスを同じ建屋にまとめ、<b>人を融通しやすくなる</b></li><li>いまの応援の行き来が、<b>建屋の中の移動</b>に変わる</li><li>ワニス工場・調色工場の<b>床 約920㎡が空く</b></li></ul></div>
<div class="cbox cond"><h3>成り立たせる条件</h3><ol><li><b>調色の資材置場を一緒に移す</b><br><small>移さないと、歩く時間が1日 {f(WALK_MOVED-WALK_NOW)}分増えます</small></li><li><b>工程をまたいで担当できる人を増やす</b><br><small>2名削減の原資は、移動時間ではなく人の融通です</small></li></ol></div>
<div class="cbox open"><h3>まだ決まっていないこと</h3><ul><li>D-108 と調合タンク T-101〜104 の移設後の置き場所<br><small>2Bで最も使われる設備（7か月で69バッチ）ですが、変更図面ではワニスのエリアになっています</small></li><li>生産人員の正しい内訳<br><small>日報では22名、伺った人数は24名です</small></li></ul></div>
</div>''')

# 11 データ
tr = [(x["name"], x["have_id_days"], x["n20_trips"]) for x in DN["tracking"]]
slide("判断の精度を上げるために、お願いしたいデータ", "日報と生産記録は足りています。足りないのは、位置データと図面です。",
f'''<div class="two">
<div class="panel"><h4>位置データ：いまある量と、必要な量（人日）</h4>{pair_bars(tr, "いまある", "必要な目安", w=430, label_w=72)}
<p class="note">各工程2名・4〜7人日の計測です。建屋間の行き来は人と日で大きく違うため、調色を除いて足りていません。</p></div>
<div class="panel"><h4>お願いしたいものと、期間の目安</h4>
<table class="req"><tr><th>お願いしたいもの</th><th>期間・量</th></tr>
<tr><td><b>位置データの追加計測</b>（全工程・全員）</td><td>連続2週間</td></tr>
<tr><td><b>第一ペイント・ワニス・調色の図面</b>と設備一覧</td><td>1回</td></tr>
<tr><td><b>調色工場の日ごとの作業記録</b></td><td>1か月</td></tr>
<tr><td>フォークリフトの運搬の記録</td><td>2〜3週間</td></tr>
<tr><td>担当できる工程の一覧、人員の内訳</td><td>1回</td></tr></table>
<div class="tip"><b>日報は1か月で足りるか</b>　平均を知るだけなら約1か月（{min(n20)}〜{max(n20)}日）。人員の判断には、忙しい日の頻度を見る約5か月が必要です。<b>すでに7か月分あるので追加は不要です。</b></div></div>
</div>''')

# 12 進め方
slide("今後の進め方（ご提案）", "データがそろうほど、連動する建屋が増え、試算が確かになります。",
f'''<div class="road">
<div class="step done"><div class="st">いま</div><h4>第二工場で検証</h4><ul><li>全景と建屋内部の3D</li><li>第二工場は設備単位で連動</li><li>移設の試算（現段階の情報）</li></ul></div>
<div class="rarrow">▶</div>
<div class="step"><div class="st">ステップ1</div><h4>データを足す</h4><ul><li>位置データ 2週間</li><li>3つの建屋の図面</li><li>調色の作業記録 1か月</li></ul></div>
<div class="rarrow">▶</div>
<div class="step"><div class="st">ステップ2</div><h4>全建屋を連動</h4><ul><li>移す設備を実物の数・大きさで配置</li><li>移設案を複数つくり比較</li><li>D-108 の置き場所を決定</li></ul></div>
<div class="rarrow">▶</div>
<div class="step"><div class="st">ステップ3</div><h4>移設後に検証</h4><ul><li>移設後3か月のデータで前後を比較</li><li>人員配置の見直しに活用</li><li>ほかの改善にも展開</li></ul></div>
</div>
<div class="ask"><b>本日ご判断いただきたいこと</b>　ステップ1のデータ取得（位置データの追加計測と、図面のご提供）を進めてよいか。</div>''')

# 13 前提
slide("補足：試算の前提", "現段階の情報による試算です。仮定を置いている点を明記します。",
f'''<div class="two">
<div class="panel"><h4>実データに基づくもの</h4><ul class="plain"><li>生産量・生産性・収率（生産データ {f(A["counts"]["batches"])}バッチ、2025年9月〜2026年3月）</li><li>出勤人数・残業・応援（日報 {f(A["counts"]["labor_days"])}日分）</li><li>建屋間の移動回数（位置データ、2026年7〜8月。各工程2名）</li><li>第二工場の設備の位置（レイアウト図面）</li><li>設備の仕様・導入年（設備台帳 {f(A["counts"]["equipment"])}件）</li></ul></div>
<div class="panel"><h4>仮定を置いているもの</h4><ul class="plain"><li>ワニス・調色・第一ペイント・倉庫の内部（図面がないため仮の配置）</li><li>移設で移す設備の数と大きさ、床の使用率、空く床面積</li><li>フォークリフトの行き先と回数（記録がないため）</li><li>建屋間の距離（建屋の代表点の間の直線×迂回係数）</li><li>記録されていない作業（段取り・運搬・洗浄など）は、記録のある作業時間に比例するとみなしています</li><li>事務所棟の位置（配置図での確認が必要）</li></ul></div>
</div>
<p class="foot2">個人名は取り込んでいません。担当者は番号に置き換えています。資料の時期（生産・日報／位置データ／色補正）は重なっていません。</p>''')

CSS = f'''
@page{{size:1280px 720px;margin:0}}*{{box-sizing:border-box}}
body{{margin:0;font-family:"IPAPGothic","IPA Pゴシック","Hiragino Kaku Gothic ProN","Yu Gothic","Meiryo",sans-serif;color:{INK};counter-reset:pg}}
.slide{{width:1280px;height:720px;position:relative;overflow:hidden;page-break-after:always;background:#fff;padding:34px 48px 46px;display:flex;flex-direction:column;counter-increment:pg}}
header{{border-left:7px solid {BLUE};padding-left:16px;margin-bottom:18px}}h2{{margin:0;font-size:32px;color:{NAVY};letter-spacing:.01em}}.lead{{margin:6px 0 0;font-size:19px;color:{SUB}}}
.body{{flex:1;display:flex;flex-direction:column;justify-content:center;min-height:0;zoom:1.3}}   /* 投影で読める大きさに拡大 */
footer{{position:absolute;left:48px;right:48px;bottom:16px;display:flex;justify-content:space-between;font-size:11px;color:#8794a0;border-top:1px solid {LINE};padding-top:6px}}.pg::after{{content:counter(pg)}}
b{{color:{NAVY}}}small{{color:{SUB};font-size:13px;line-height:1.5}}.note{{font-size:13px;color:{SUB};line-height:1.6;margin:8px 0 0}}.foot2{{font-size:12px;color:{SUB};margin:10px 0 0;line-height:1.6}}
.good{{color:#0b7a36!important;font-weight:bold}}.bad{{color:#c4421a!important;font-weight:bold}}.good2 b,.bad2 b{{color:inherit}}
/* 表紙 */
.cover{{padding:0}}.cover .bg{{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}}.cover .veil{{position:absolute;inset:0;background:linear-gradient(100deg,#0c2538f2 0%,#0c2538d9 42%,#0c253855 100%)}}
.cover .ct{{position:absolute;left:70px;top:150px;color:#fff;max-width:760px}}.cover .tag{{display:inline-block;border:1px solid #ffffff99;border-radius:20px;padding:5px 16px;font-size:15px;letter-spacing:.12em}}
.cover h1{{font-size:92px;margin:22px 0 10px;letter-spacing:.04em;color:#fff}}.cover .sub1{{font-size:27px;line-height:1.5;font-weight:bold}}.cover .sub2{{font-size:17px;margin-top:16px;color:#d4e2ec;line-height:1.7}}
.cover footer{{color:#d4e2ec;border-top-color:#ffffff55}}
/* 3カード */
.three{{display:grid;grid-template-columns:repeat(3,1fr);gap:20px}}.card{{border:1px solid {LINE};border-radius:14px;padding:22px 22px 18px;background:#f7fafc;position:relative}}
.card .no{{width:44px;height:44px;border-radius:50%;background:{BLUE};color:#fff;font-size:24px;font-weight:bold;display:flex;align-items:center;justify-content:center;margin-bottom:12px}}
.card h3{{margin:0 0 10px;font-size:21px;color:{NAVY};line-height:1.4}}.card p{{margin:0;font-size:15.5px;line-height:1.8}}.card b{{color:{NAVY};background:linear-gradient(transparent 62%,#ffe08a 62%)}}
.ask{{margin-top:20px;background:{NAVY};color:#fff;border-radius:12px;padding:15px 22px;font-size:16.5px;line-height:1.7}}.ask b{{color:#ffd76a;margin-right:6px}}
/* フロー */
.flow{{display:flex;align-items:stretch;gap:10px}}.fbox{{flex:1;border-radius:14px;padding:22px 24px;border:2px solid {LINE};background:#f7fafc}}.fbox .ft{{font-size:15px;font-weight:bold;color:#fff;background:{SUB};display:inline-block;border-radius:16px;padding:4px 14px;margin-bottom:12px}}
.fbox ul,.fbox ol{{margin:0;padding-left:22px;font-size:17.5px;line-height:2.0}}.fbox.q{{border-color:{ORANGE};background:#fff7f1}}.fbox.q .ft{{background:{ORANGE}}}.fbox.ans{{border-color:{BLUE};background:#f1f7ff}}.fbox.ans .ft{{background:{BLUE}}}
.arrow{{display:flex;align-items:center;color:{BLUE};font-size:26px}}.arrow.big{{font-size:34px}}
/* TWIN LABOとは */
.what{{display:flex;gap:12px;align-items:center}}.what .col{{flex:1}}.what .twin{{flex:1.5;text-align:center}}.what .twin img{{width:100%;border-radius:12px;box-shadow:0 8px 24px #0003}}.cap{{font-size:14px;color:{SUB};margin-top:8px}}
.what h4{{margin:0 0 12px;font-size:17px;color:{NAVY}}}.chip{{background:#eef4f9;border:1px solid {LINE};border-radius:10px;padding:9px 14px;margin-bottom:8px;font-size:16px;font-weight:bold;color:{NAVY};display:flex;justify-content:space-between;align-items:baseline}}.chip small{{font-weight:normal;font-size:13px}}
.do{{border-left:5px solid {BLUE};background:#f1f7ff;border-radius:0 10px 10px 0;padding:11px 14px;margin-bottom:10px;font-size:14.5px;line-height:1.6}}.do b{{display:block;font-size:18px;margin-bottom:2px;color:{BLUE}}}
/* 画像3枚 */
.shots3{{display:grid;grid-template-columns:repeat(3,1fr);gap:18px}}figure{{margin:0}}figure img{{width:100%;border-radius:10px;box-shadow:0 6px 18px #0003;display:block}}figcaption{{font-size:14.5px;color:{SUB};margin-top:10px;line-height:1.6}}figcaption b{{display:block;font-size:17px;color:{NAVY}}}
/* 2カラム */
.two{{display:grid;grid-template-columns:1fr 1fr;gap:22px;align-items:stretch}}.panel{{border:1px solid {LINE};border-radius:14px;padding:18px 22px;background:#fbfcfd}}.panel h4{{margin:0 0 10px;font-size:17px;color:{NAVY}}}.panel p{{font-size:15px;line-height:1.75;margin:10px 0 0}}
.chart{{width:100%;height:auto;display:block}}.chart .lb{{font-size:14px;fill:{INK}}}.chart .val{{font-size:14px;font-weight:bold;fill:{NAVY}}}.chart .ax{{font-size:11.5px;fill:{SUB}}}.chart .valin{{font-size:12.5px;font-weight:bold;fill:#fff}}
.legend{{display:flex;gap:18px;font-size:13px;color:{SUB};margin-bottom:4px}}.legend i{{display:inline-block;width:12px;height:12px;border-radius:3px;margin-right:6px;vertical-align:-1px}}.legend i.ln{{height:3px;width:18px;background:{INK};border-radius:0;vertical-align:4px}}
.mini{{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:14px}}.mini div{{background:#eef4f9;border-radius:10px;padding:10px;font-size:12.5px;color:{SUB};text-align:center;line-height:1.5}}.mini b{{display:block;font-size:22px;color:{NAVY}}}
.delta{{display:flex;gap:12px;margin-top:8px}}.delta span{{flex:1;text-align:center;border-radius:10px;padding:9px;font-size:16px;background:#f1f5f8}}
.why{{display:flex;align-items:center;gap:8px;margin:6px 0 4px}}.node{{background:{NAVY};color:#fff;border-radius:12px;padding:16px 18px;font-size:18px;font-weight:bold;white-space:nowrap}}.link{{flex:1;text-align:center;font-size:14.5px;color:{NAVY};font-weight:bold}}.link i{{display:block;height:0;border-top:4px dashed {ORANGE};margin:6px 0;position:relative}}.link small{{font-weight:normal}}
.tip{{background:#fff7e0;border-left:5px solid #e6a700;border-radius:0 10px 10px 0;padding:11px 14px;font-size:14.5px;line-height:1.7;margin-top:12px}}
/* 移設 */
.reloc{{display:grid;grid-template-columns:1.05fr 1.05fr .9fr;gap:16px;align-items:start}}.eff{{border:2px solid {BLUE};border-radius:14px;padding:14px 16px;background:#f1f7ff}}.eff h4{{margin:0 0 8px;font-size:15.5px;color:{NAVY}}}
table{{border-collapse:collapse;width:100%;font-size:14px}}th{{text-align:left;color:{SUB};font-weight:normal;font-size:12.5px;padding:5px 6px;border-bottom:2px solid {LINE}}}td{{padding:8px 6px;border-bottom:1px solid {LINE};line-height:1.45}}
.eff td:nth-child(n+2),.eff th:nth-child(n+2){{text-align:right;white-space:nowrap}}.req td:last-child,.req th:last-child{{text-align:right;white-space:nowrap;font-weight:bold;color:{NAVY}}}.req td{{font-size:15px;padding:9px 6px}}
/* 結論 */
.concl{{display:grid;grid-template-columns:1fr 1.1fr 1.1fr;gap:18px}}.cbox{{border-radius:14px;padding:20px 22px;border:2px solid {LINE}}}.cbox h3{{margin:0 0 12px;font-size:20px}}.cbox ul,.cbox ol{{margin:0;padding-left:22px;font-size:16px;line-height:1.75}}.cbox li{{margin-bottom:10px}}
.cbox.good{{border-color:#2e9d5b;background:#f1faf4}}.cbox.good h3{{color:#0b7a36}}.cbox.cond{{border-color:{BLUE};background:#f1f7ff}}.cbox.cond h3{{color:{BLUE}}}.cbox.open{{border-color:{ORANGE};background:#fff7f1}}.cbox.open h3{{color:#c4421a}}
/* ロードマップ */
.road{{display:flex;align-items:stretch;gap:8px}}.step{{flex:1;border:2px solid {LINE};border-radius:14px;padding:18px 18px 14px;background:#fbfcfd}}.step.done{{border-color:{BLUE};background:#f1f7ff}}.st{{display:inline-block;background:{SUB};color:#fff;border-radius:14px;padding:3px 14px;font-size:13.5px;font-weight:bold}}.step.done .st{{background:{BLUE}}}
.step h4{{margin:12px 0 8px;font-size:19px;color:{NAVY}}}.step ul{{margin:0;padding-left:20px;font-size:15px;line-height:1.9}}.rarrow{{display:flex;align-items:center;color:{BLUE};font-size:24px}}
ul.plain{{margin:0;padding-left:20px;font-size:15.5px;line-height:1.95}}
'''
doc = f'<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>TWIN LABO 役員ご説明資料</title><style>{CSS}</style></head><body>{"".join(S)}</body></html>'
out = ROOT / "docs" / "TWIN_LABO_役員ご説明資料.pdf"
with tempfile.TemporaryDirectory() as d:
    h = pathlib.Path(d) / "deck.html"; h.write_text(doc, encoding="utf-8"); js = pathlib.Path(d) / "pdf.js"
    js.write_text("const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1280,height:720}});await p.goto('file://'+process.argv[2],{waitUntil:'load'});await p.waitForTimeout(800);await p.pdf({path:process.argv[3],width:'1280px',height:'720px',printBackground:true,preferCSSPageSize:true});await b.close();})();", encoding="utf-8")
    subprocess.run(["node", str(js), str(h), str(out)], check=True, cwd=d)
print("wrote", out, f"{out.stat().st_size/1e6:.1f} MB", len(S), "slides")
