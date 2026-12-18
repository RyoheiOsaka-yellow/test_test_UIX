#!/usr/bin/env python3
"""役員会用の簡潔版スライド（16:9 PDF・8枚）。要点 → いま把握できていること → 何をすればさらに把握できるか。
数値と部品は exec_deck.py（詳細版）と共通。
実行: NODE_PATH=$(npm root -g) python3 tools/exec_deck_simple.py → docs/TWIN_LABO_役員ご説明資料.pdf"""
import pathlib, subprocess, tempfile
HERE = pathlib.Path(__file__).resolve().parent
# 詳細版の前半（定数・グラフ部品・数値）だけを取り込む
exec(compile((HERE / "exec_deck.py").read_text(encoding="utf-8").split("S = []\ndef slide(")[0], str(HERE / "exec_deck.py"), "exec"))

S = []
def slide(sec, msg, body, src=""):
    S.append(f'<section class="slide"><div class="band">{sec}</div><h2 class="msg">{msg}</h2><div class="body">{body}</div>'
             f'<footer><span class="src">{src}</span><span class="conf">Confidential</span><span class="pg"></span></footer></section>')

# 1 表紙
S.append(f"""<section class="slide cover"><img class="cimg" src="{img("s_site.jpg")}"><div class="cshade"></div>
<div class="ct"><div class="tag">役員会ご説明資料</div><h1>加須工場 設備移設の検討</h1>
<div class="sub1">デジタルツイン「TWIN LABO」で分かったこと、これから分かること</div>
<div class="sub2">2027年1月4日</div></div></section>""")

# 2 要点
slide("本日お伝えしたいこと", "移設は画面上で試せるようになりました。効果と条件が見え始めています",
f"""<div class="three">
<div class="pt"><i>1</i><div><b>工場を3Dで再現し、移設を画面上で試せます</b><span>ワニス工場・調色工場の設備を第二工場へ移し、その場で効果を確認できます</span></div></div>
<div class="pt"><i>2</i><div><b>いまのデータで、効果と条件はここまで分かります</b><span>移設は「人の融通」に効きます。条件は、資材置場も一緒に移すこと、工程をまたいで担当できる人を増やすこと</span></div></div>
<div class="pt"><i>3</i><div><b>位置データ2週間と図面があれば、移設案を固められます</b><span>追加でお願いしたいのは、全員の位置データの計測と、3建屋の図面のご提供です</span></div></div>
</div>""")

# 3 TWIN LABO とは
slide("TWIN LABO とは", "工場全体から設備1台まで、3Dと実績データを一つの画面で確認できます",
f"""<div class="shots3">
<figure><img src="{img("s_site.jpg")}"><figcaption><b>工場の全景</b>建屋の配置、人とフォークリフトの動き</figcaption></figure>
<figure><img src="{img("s_paint1.jpg")}"><figcaption><b>建屋の内部</b>設備の配置と作業者、ラインの生産実績</figcaption></figure>
<figure><img src="{img("s_equip.jpg")}"><figcaption><b>設備1台</b>仕様、7か月の使用回数、人の動き</figcaption></figure>
</div>""", src=f"生産データ {f(A['counts']['batches'])}バッチ・日報 {f(A['counts']['labor_days'])}日分・設備台帳 {f(A['counts']['equipment'])}件・位置データ・第二工場の図面を取り込み済み")

# 4 移設を試す
slide("移設を画面上で試す", "ワニス・調色の設備を第二工場へ移し、移設前後をその場で比べられます",
f"""<div class="shots2">
<figure><img src="{img("s_reloc_site.jpg")}"><figcaption><b>全景</b>移した建屋と移設先を矢印で表示</figcaption></figure>
<figure><img src="{img("s_reloc_in.jpg")}"><figcaption><b>第二工場の内部</b>受け入れた設備。置き場所はドラッグで変更可能</figcaption></figure>
</div>""", src="画面上部の「▶ 移設シミュレーション」で、この流れを自動で説明。ワニス・調色工場は図面が未入手のため、移す設備の数と大きさは仮定")

# 5 いま把握できていること（数字）
slide("いま把握できていること", "移設は「人の融通」に効きます。ただし資材置場も一緒に移すことが条件です",
f"""<div class="kpis">
<div class="kpi"><div class="kh">人員</div><div class="kn good">{f(PO[2]['short_minus2'])}<small>%</small></div><div class="kl">2名減らしたとき、人が足りなくなる日</div>
<p>4工程で人を融通できる場合。工程ごとに減らすと {f(ST['ワニス']['over_p90_minus1'])}〜{f(ST['2B']['over_p90_minus1'])}% の日で不足</p></div>
<div class="kpi"><div class="kh">歩く時間</div><div class="kn bad">＋{f(WALK_MOVED-WALK_NOW)}<small>分/日</small></div><div class="kl">設備だけを移した場合の、建屋間の歩行</div>
<p>調色の資材置場も移せば、現状より <b>{f(WALK_NOW-WALK_STORE)}分</b> 短くなる</p></div>
<div class="kpi"><div class="kh">第二工場の床</div><div class="kn">10<small>%</small> → 19<small>%</small></div><div class="kl">床の使用率。受け入れる余地がある</div>
<p>空く建屋の床は約1,390㎡（配置図の外形より）</p></div>
</div>
<div class="so"><b>条件</b>① 調色の資材置場を同時に移す　② 工程をまたいで担当できる人を増やす</div>""",
src="日報・生産データ（2025年9月〜2026年3月）、位置データ（2026年7〜8月）による現段階の試算")

# 6 把握できていること / まだのこと
ck = lambda items, c: f'<ul class="{c}">' + "".join(f"<li>{x}</li>" for x in items) + "</ul>"
slide("把握できていること・まだ把握できていないこと", "生産と人員は把握できています。全員の動きと、第二工場以外の内部がまだ見えていません",
f"""<div class="two">
<div class="col ok"><div class="chd">いま把握できていること</div>{ck(["<b>生産量と生産性</b>　7か月・ライン別", "<b>日ごとの人員の過不足</b>　4工程", "<b>第二工場の設備配置と動線</b>　図面どおり", "<b>建屋間の人の行き来</b>　各工程2名分"], "yes")}</div>
<div class="col ng"><div class="chd">まだ把握できていないこと</div>{ck(["<b>全員の動き</b>　位置データは各工程2名のみ", "<b>第一ペイント・ワニス・調色の内部</b>　図面なし", "<b>調色の作業量</b>　日別の記録なし", "<b>誰がどの工程を担当できるか</b>"], "no")}</div>
<img class="sideimg" src="{img("s_data.jpg")}">
</div>""")

# 7 何をすれば何が分かるか
slide("何をすれば、さらに把握できるか", "位置データ2週間と3建屋の図面で、移設案を固められる精度になります",
f"""<table class="next"><tr><th>お願いしたいこと</th><th class="pd">期間</th><th></th><th>把握できるようになること</th></tr>
<tr><td><b>位置データの計測</b><span>生産人員の全員</span></td><td class="pd">2週間</td><td class="ar">▶</td><td><b>移設後の歩く時間と動線</b><span>全工程を実測にもとづいて試算</span></td></tr>
<tr><td><b>図面と設備一覧のご提供</b><span>第一ペイント・ワニス・調色</span></td><td class="pd">1回</td><td class="ar">▶</td><td><b>移す設備が収まるか、通路が確保できるか</b><span>実物の数と大きさで配置</span></td></tr>
<tr><td><b>調色の作業記録</b><span>製品・数量・作業時間</span></td><td class="pd">1か月</td><td class="ar">▶</td><td><b>調色を含めた人員の過不足</b><span>現在は4工程のみ</span></td></tr>
<tr><td><b>担当できる工程の一覧</b><span>誰がどの工程に入れるか</span></td><td class="pd">1回</td><td class="ar">▶</td><td><b>2名削減が実際に成り立つ人員配置</b><span>融通の前提を確認</span></td></tr></table>
<p class="note">日報・生産記録は7か月分あり、追加のお願いはありません。</p>""")

# 8 進め方
slide("今後の進め方", "まずデータを集め、移設案を比べて固め、移設後に効果を確かめます",
f"""<div class="steps">
<div class="st now"><em>現在</em><b>移設を試せる状態</b><span>全景・内部の3D、現段階の情報による効果の試算</span></div>
<div class="st"><em>ステップ1</em><b>データを集める</b><span>位置データ2週間、3建屋の図面、調色の記録</span></div>
<div class="st"><em>ステップ2</em><b>移設案を固める</b><span>複数の案を比べ、推奨案と人員配置案をご提示</span></div>
<div class="st"><em>ステップ3</em><b>効果を確かめる</b><span>移設後3か月のデータで前後を比較</span></div>
</div>
<div class="ask"><b>本日ご判断いただきたいこと</b>ステップ1（位置データの計測と図面のご提供）に進んでよいか</div>""")

CSS = f"""
@page{{size:1280px 720px;margin:0}}*{{box-sizing:border-box}}
body{{margin:0;font-family:"IPAPGothic","IPA Pゴシック","Hiragino Kaku Gothic ProN","Yu Gothic","Meiryo",sans-serif;color:{INK};counter-reset:pg;font-size:19px;line-height:1.6}}
.slide{{width:1280px;height:720px;position:relative;overflow:hidden;page-break-after:always;background:#fff;padding:0 56px 44px;display:flex;flex-direction:column;counter-increment:pg}}
.band{{margin:0 -56px;height:38px;background:linear-gradient(90deg,#0b4a8f 0%,#1f76c8 62%,#0b2f5c 100%);color:#fff;font-weight:bold;font-size:17px;display:flex;align-items:center;padding:0 56px;letter-spacing:.06em}}
.msg{{margin:22px 0 0;font-size:29px;line-height:1.45;color:{NAVY};border-bottom:3px solid {NAVY};padding-bottom:14px}}
.body{{flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;padding:14px 0 6px}}
footer{{position:absolute;left:56px;right:56px;bottom:14px;display:grid;grid-template-columns:1fr auto 50px;gap:16px;font-size:11.5px;color:#7b8794;align-items:center}}.conf{{letter-spacing:.08em}}.pg{{text-align:right}}.pg::after{{content:counter(pg)}}
b{{color:{NAVY}}}.good{{color:#0b7a36!important}}.bad{{color:#c4421a!important}}
.cover{{padding:0}}.cimg{{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}}.cshade{{position:absolute;inset:0;background:linear-gradient(90deg,#0b2f5cf2 0%,#0b2f5ce0 44%,#0b2f5c33 78%,#0b2f5c00 100%)}}
.ct{{position:absolute;left:72px;top:210px;width:640px;color:#fff}}.tag{{display:inline-block;border:1px solid #fff;padding:5px 18px;font-size:16px;letter-spacing:.14em}}
.cover h1{{font-size:52px;margin:26px 0 18px;line-height:1.3}}.sub1{{font-size:23px;line-height:1.6;border-top:2px solid #fff;padding-top:18px}}.sub2{{font-size:17px;margin-top:22px;opacity:.9}}
.three{{display:flex;flex-direction:column;gap:18px}}.pt{{display:flex;gap:24px;align-items:center;background:#f3f6f9;border-left:8px solid #1f76c8;padding:20px 28px}}.pt i{{font-style:normal;font-size:44px;font-weight:bold;color:#1f76c8;width:40px;text-align:center}}.pt b{{display:block;font-size:25px}}.pt span{{font-size:18px;color:{SUB}}}
figure{{margin:0}}figure img{{width:100%;display:block;border:1px solid #b9c4ce}}figcaption{{font-size:17px;margin-top:10px;color:{SUB};line-height:1.5}}figcaption b{{display:block;font-size:21px}}
.shots3{{display:grid;grid-template-columns:repeat(3,1fr);gap:20px}}.shots2{{display:grid;grid-template-columns:1fr 1fr;gap:26px;padding:0 40px}}
.kpis{{display:grid;grid-template-columns:repeat(3,1fr);gap:20px}}.kpi{{border:1px solid #b9c4ce;padding:0 20px 14px;text-align:center}}.kh{{margin:0 -20px;background:{NAVY};color:#fff;font-weight:bold;padding:6px;font-size:18px}}
.kn{{font-size:62px;font-weight:bold;color:{NAVY};line-height:1.25;margin-top:10px;white-space:nowrap}}.kn small{{font-size:24px;margin-left:4px}}.kl{{font-weight:bold;color:{NAVY};font-size:18px}}.kpi p{{margin:10px 0 0;font-size:16px;color:{SUB};border-top:1px solid {LINE};padding-top:10px;line-height:1.55}}
.so{{margin-top:18px;background:#fff8e6;border:1px solid #e6b84d;padding:13px 20px;font-size:21px;font-weight:bold;color:{NAVY}}}.so b{{background:#e6a700;color:#fff;padding:3px 14px;margin-right:16px;font-size:17px}}
.two{{display:grid;grid-template-columns:1fr 1fr .9fr;gap:20px;align-items:stretch}}.col{{border:1px solid #b9c4ce}}.chd{{color:#fff;font-weight:bold;padding:9px 18px;font-size:20px}}.ok .chd{{background:#1e8a4c}}.ng .chd{{background:#c4571a}}
.col ul{{list-style:none;margin:0;padding:8px 18px 10px}}.col li{{position:relative;padding:11px 0 11px 36px;border-bottom:1px solid #e3e8ed;font-size:16.5px;color:{SUB};line-height:1.5}}.col li:last-child{{border:0}}.col li b{{display:block;font-size:19.5px}}
.col li::before{{position:absolute;left:0;top:10px;font-size:22px;font-weight:bold}}ul.yes li::before{{content:"✓";color:#1e8a4c}}ul.no li::before{{content:"？";color:#c4571a}}
.sideimg{{width:100%;height:100%;object-fit:cover;object-position:left top;border:1px solid #b9c4ce;min-height:0}}
table{{border-collapse:collapse;width:100%}}.next th{{background:{NAVY};color:#fff;text-align:left;padding:9px 18px;font-size:18px}}.next td{{border-bottom:1px solid #b9c4ce;padding:12px 18px;font-size:16.5px;color:{SUB};vertical-align:middle}}
.next td b{{display:block;font-size:21px}}.next td span{{display:block}}.next .pd{{width:110px;text-align:center;font-weight:bold;color:#1f76c8;font-size:21px;white-space:nowrap}}.next th.pd{{color:#fff;font-size:18px}}.next .ar{{width:50px;color:#1f76c8;font-size:22px;text-align:center}}
.next td:first-child{{background:#f3f6f9;width:34%}}.next td:last-child{{background:#eef7f1}}.note{{font-size:16.5px;color:{SUB};margin:12px 0 0}}
.steps{{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}}.st{{background:#dcebf8;padding:22px 30px 24px 38px;clip-path:polygon(0 0,calc(100% - 22px) 0,100% 50%,calc(100% - 22px) 100%,0 100%,22px 50%);min-height:210px}}.st.now{{background:{NAVY};clip-path:polygon(0 0,calc(100% - 22px) 0,100% 50%,calc(100% - 22px) 100%,0 100%)}}
.st em{{font-style:normal;font-size:16px;font-weight:bold;color:#1f76c8}}.st b{{display:block;font-size:23px;margin:6px 0 10px}}.st span{{font-size:16.5px;line-height:1.6;display:block}}.st.now em,.st.now b,.st.now span{{color:#fff}}
.ask{{margin-top:26px;background:{NAVY};color:#fff;padding:16px 24px;font-size:22px;display:flex;gap:22px;align-items:center}}.ask b{{color:#ffd76a;white-space:nowrap;border-right:1px solid #ffffff66;padding-right:22px;font-size:19px}}
"""
doc = f'<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>TWIN LABO 役員会ご説明資料</title><style>{CSS}</style></head><body>{"".join(S)}</body></html>'
out = ROOT / "docs" / "TWIN_LABO_役員ご説明資料.pdf"
with tempfile.TemporaryDirectory() as d:
    h = pathlib.Path(d) / "deck.html"; h.write_text(doc, encoding="utf-8"); js = pathlib.Path(d) / "pdf.js"
    js.write_text("const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1280,height:720}});await p.goto('file://'+process.argv[2],{waitUntil:'load'});await p.waitForTimeout(800);"
                  "const over=await p.evaluate(()=>[...document.querySelectorAll('.body')].map((b,i)=>b.scrollHeight>b.clientHeight+1?i+2:0).filter(Boolean));if(over.length)console.log('OVERFLOW slides',over);"
                  "await p.pdf({path:process.argv[3],width:'1280px',height:'720px',printBackground:true});await b.close();})();")
    subprocess.run(["node", str(js), str(h), str(out)], check=True, cwd=d)
print("wrote", out, f"{out.stat().st_size/1e6:.1f} MB", len(S), "slides")
