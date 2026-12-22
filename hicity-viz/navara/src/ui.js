/* 右パネルの中身(HTML文字列)とSVGの小さな図 */
import * as F from './facts.js';
const n = v => Math.round(v).toLocaleString(), man = v => (v / 1e4).toFixed(v < 1e6 ? 1 : 0) + '万';
const f = '<span class="tag f">公表値</span>', e = '<span class="tag e">推計</span>', r = '<span class="tag r">計画</span>';

function visitorsChart(sc) {
  const W = 300, H = 150, all = [...F.VISITORS.map(v => [v[0], v[1], 1]), ['R8', F.FORECAST[sc], 0]], mx = 4.4e6, bw = 32, g = (W - 8) / all.length;
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="来街者数の推移">${all.map(([y, v, k], i) => { const h = v / mx * 108, x = 4 + i * g + (g - bw) / 2, t = 126 - h; return `<rect x="${x}" y="${t}" width="${bw}" height="${h}" rx="3" fill="${k ? '#5fb8d6' : 'none'}" ${k ? '' : 'stroke="#ffcf8a" stroke-dasharray="3 3"'}/><text class="v" x="${x + bw / 2}" y="${t - 5}" text-anchor="middle">${man(v)}</text><text x="${x + bw / 2}" y="141" text-anchor="middle">${y}</text>`; }).join('')}<line x1="0" x2="${W}" y1="126.5" y2="126.5" stroke="#3a4c70"/></svg>`;
}
export function hic(sc = 'mid') {
  const v = F.FORECAST[sc], ec = v * F.YEN / 1e8;
  return `<h2>年間の来訪者数(延べ)${f}</h2><div class="big">387.8万人<small>令和7年度(前年度比 +5.5%)</small></div>${visitorsChart(sc)}
  <p class="note">R2は7月開業からの9か月分。R4以降は集計条件が大きく変わった可能性があり、R3との直接比較には注意。</p>
  <h2>令和8年度の見込み${e}</h2><div class="seg" id="scn">${[['low', '横ばい'], ['mid', '近年の伸び'], ['high', '伸びが2倍']].map(([k, t]) => `<button data-v="${k}" aria-pressed="${k === sc}">${t}</button>`).join('')}</div>
  <div class="two" style="margin-top:8px"><div><span>来訪者</span><div class="big">${man(v)}<small>人/年</small></div></div><div><span>経済波及</span><div class="big">${n(ec)}<small>億円</small></div></div></div>
  <p class="note">来訪者は令和5→7年度の年平均成長率 ${(F.FORECAST.rate * 100).toFixed(1)}% を延長。波及は令和7年度の1人あたり ${n(F.YEN)}円 を掛けた単純計算で、大田区の公式な予測ではありません。</p>
  <h2>経済波及効果${f}</h2><table><tr><th>年度</th>${Object.keys(F.ECON).map(k => `<th class="n">${k}</th>`).join('')}</tr><tr><td>億円</td>${Object.values(F.ECON).map(k => `<td class="n">${k}</td>`).join('')}</tr></table>
  <p class="note">令和7年度の内訳: 直接 278.0 / 一次波及 81.9 / 二次波及 40.4 億円(大田区が産業連関表で推計)</p>
  <h2>ゾーン別 60分以上の滞在者${f}</h2><label class="f" for="mon" id="monl">令和7年度 月平均</label><input type="range" id="mon" min="-1" max="11" value="-1" step="1">
  <table><tr><th></th><th>主な施設</th><th class="n">年間</th><th class="n">前年比</th></tr>${Object.entries(F.ZONES).map(([k, z]) => { const d = (z.v / z.p - 1) * 100; return `<tr data-z="${k}"><td><b style="color:${F.ZTYPE[z.t]}">${k}</b></td><td>${z.f}</td><td class="n">${n(z.v)}</td><td class="n">${d > 0 ? '+' : ''}${d.toFixed(0)}%</td></tr>`; }).join('')}</table>
  <p class="note">色は利用の型: ${Object.entries(F.ZTYPE).map(([k, c]) => `<b style="color:${c}">${k}</b>`).join(' / ')}。上の「延べ来訪者数」とは数え方が違います(KDDI位置情報、20歳未満と訪日客を含まない)。B・Cの境界は案内図からの読み取り。</p>`;
}
export function sta() {
  return `<h2>駅へ移動</h2><div class="btns" id="stb">${[['tenku', '天空橋'], ['otorii', '大鳥居'], ['keikyu', '京急蒲田'], ['kamata', '蒲田'], ['omori', '大森'], ['oimachi', '大井町'], ['t3', '羽田 第3T'], ['t12', '羽田 第1・2T'], ['kojiya', '糀谷'], ['anamori', '穴守稲荷'], ['heiwa', '平和島'], ['omorimachi', '大森町'], ['umeyashiki', '梅屋敷'], ['showa', '昭和島']].map(([k, t]) => `<button data-go="${k}">${t}</button>`).join('')}</div>
  <p class="note">ホームの位置と形はOpenStreetMapの実形状。高さ・改札階・階段は公開情報からの想定です。</p>
  <h2>新空港線(蒲蒲線)${r}</h2><div class="btns" id="shb"><button class="red" data-go="shin-all">全体</button><button class="red" data-go="shin-portal">坑口</button><button class="red" data-go="shin-kamata">蒲田 地下ホーム</button><button class="red" data-go="shin-new">蒲田新駅(仮称)</button><button class="red" data-go="shin-2">第2期 大鳥居方面</button></div>
  <label class="chk" style="margin-top:8px"><input type="checkbox" id="shinrun">開業後の列車を走らせてみる<small>想定</small></label>
  <dl class="kv">${F.SHIN.facts.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>
  <h2>所要時間の短縮(ピーク時)${f}</h2><table><tr><th>区間</th><th class="n">現在</th><th class="n">第1期後</th></tr>${F.SHIN.time.map(([a, b, c]) => `<tr><td>${a}</td><td class="n">約${b}分</td><td class="n"><b style="color:#ff9aa5">約${c}分</b></td></tr>`).join('')}</table>
  <p class="note">第1期の線形は東京都の都市計画素案 計画図(2026年7月)から中心線を読み取り、現在の線路に重ねて位置合わせしたもの(ずれ 約3m)。深さは縦断面図からの概略値で、公表された数値ではありません。第2期の線形は未公表のため全区間が想定です。</p>
  <h2>1日の乗降人員${f}</h2><table>${F.RIDERS.map(([s, l]) => l.map(([a, v, c], i) => `<tr><td>${i ? '' : s}</td><td>${a}</td><td class="n">${n(v)}<br><small style="color:var(--mut)">${c}</small></td></tr>`).join('')).join('')}</table><p class="note">円柱の高さは、乗車人員のみの会社は2倍して乗降相当にそろえています。</p>`;
}
export function ppl() {
  return `<h2>表示する人の動き</h2><div class="seg" id="pmode"><button data-v="kf">2020年の実測</button><button data-v="now">2026年の推計</button></div>
  <div id="pp-kf"><label class="f">日付(K-field ビーコン計測)</label><div class="seg" id="day">${[['0918', '9/18 金'], ['0919', '19 土'], ['0920', '20 日'], ['0921', '21 月祝'], ['0922', '22 火祝']].map(([k, t]) => `<button data-v="${k}">${t}</button>`).join('')}</div>
  <h2>対象</h2><div id="grp">${[['visitor', '来訪者', '#ffb347'], ['staff', 'スタッフ', '#58d0ff'], ['robot', 'ロボット', '#7dff9b'], ['mobility', 'モビリティ', '#ff7bd5']].map(([k, t, c]) => `<label class="chk"><input type="checkbox" data-g="${k}" checked><i style="background:${c}"></i>${t}<small id="c-${k}"></small></label>`).join('')}</div>
  <h2>1時間ごとの計測点数</h2><div id="hr"></div><label class="chk"><input type="checkbox" id="heat" checked>5日間の滞留ヒートマップ</label><p class="note">ビーコンを持った関係者・来訪者のみの記録で、当時の全来街者ではありません。</p></div>
  <div id="pp-now" hidden><div class="big" id="nowsum"></div><p class="note" id="nownote"></p><div id="nowz"></div><p class="note">令和7年度の公表来訪者数 ÷ 365日 × ゾーン別滞在比率 × 施設の型ごとの在館カーブ(想定) × 平均滞在2時間(仮定)。点1つが約5人。</p></div>`;
}
export function hourly(h, groups, now) { const s = Array.from({ length: 24 }, (_, i) => groups.reduce((a, g) => a + (h[g]?.[i] ?? 0), 0)), mx = Math.max(...s, 1); return `<svg viewBox="0 0 300 70" width="100%" role="img" aria-label="時間別の計測点数">${s.map((v, i) => `<rect x="${i * 12.4 + 1}" y="${54 - v / mx * 50}" width="10" height="${v / mx * 50}" rx="2" fill="${i === now ? '#7df9ff' : '#3f6f94'}"/>`).join('')}${[0, 6, 12, 18].map(i => `<text x="${i * 12.4 + 1}" y="67">${i}時</text>`).join('')}</svg>`; }
export function town(C) {
  const u = Object.entries(C.usage).sort((a, b) => b[1] - a[1]), tot = u.reduce((a, b) => a + b[1], 0);
  return `<h2>推計滞在人口 <span id="tnow"></span>${e}</h2><div class="big" id="tsum"></div>
  <p class="note">125mメッシュ。夜間 748,081人・昼間 722,027人(2020年国勢調査ベース・東京都)になるよう、PLATEAUの建物用途と延床から配分したもの。空港の旅客・観光客は含みません。</p><div class="btns"><button id="b-mesh">人口メッシュを見る</button></div>
  <h2>建物 ${n(tot)}棟の用途${f}</h2><table>${u.filter(x => x[1] > 100).map(([k, v]) => `<tr><td><i style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${F.USE_COLOR[k]}"></i> ${k}</td><td class="n">${n(v)}</td></tr>`).join('')}</table>
  <h2>災害リスク${f}</h2><div class="btns"><button data-hz="fl">多摩川の洪水(想定最大)</button><button data-hz="ht">高潮</button><button data-hz="off">消す</button></div><label class="chk" style="margin-top:6px"><input type="checkbox" id="shel">避難施設</label>
  <p class="note">浸水の面はPLATEAUの想定区域図データ。実際の避難は大田区の最新ハザードマップで確認してください。建物をクリックすると用途・高さ・浸水深が出ます。</p>
  <h2>出典</h2><p class="note">${F.SOURCES.map(([t, h, o]) => `${h ? `<a href="${h}" target="_blank" rel="noopener" style="color:#a9c6ff">${t}</a>` : t}${o ? ' — ' + o : ''}`).join('<br>')}</p>`;
}
export function route(names) {
  const o = names.map(x => `<option>${x}</option>`).join('');
  return `<label class="f" for="ra">出発</label><select id="ra">${o}</select><label class="f" for="rb">到着</label><select id="rb">${o}</select><div class="btns" style="margin:10px 0"><button id="rswap">入れ替え</button><button id="rgo" class="on">調べる</button></div><div id="rout"></div>`;
}
