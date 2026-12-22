// クラブ専用版 (site.focus): 1 つの会場を画面の中心に固定して、見る向き・高さ・範囲・切り口を切り替える左パネルの操作。
//   向きと高さと範囲は視点だけを変え、切り口 (site.focus.views。ツアーの場面と同じ書き方) は表示する内容だけを変えるので、自由に組み合わせられる。
//   県全域・関東と全国 は、県全域の表示の「クラブ中心」に切り替える (会場が中心のまま)。
//   試合を選ぶと、per: 'game' の切り口 (試合の日・15 分刻み・試合の前後・歩く人) がその試合になる。ほかの切り口は全試合の平均。
//   「2 画面で比べる」は、選んだ試合の日と、試合のない日や別の試合を、同じ視点で並べる (src/compare.js)。日付で見る切り口 (試合の日・15 分刻み) で使える。
import * as THREE from 'three';
const DIRS = [['北から', 0], ['東から', 90], ['南から', 180], ['西から', 270]];
const ELS = [['真上', 86], ['斜め', 38], ['低く', 14]];
const RANGES = [['venue', '会場', 420, '会場の建物と、そのまわり'], ['walk', '徒歩圏', 1100, '会場から歩いて 10 分ほどの範囲'], ['station', '駅まで', 2300, '最寄りの駅と商店街まで'], ['city', '市内', 15000, '市内のどこから来て、どこへ回るか'], ['pref', '県全域', 0, '県内のどの市町から来るか'], ['wide', '関東・全国', 0, 'どの都道府県から来るか']];
const THEMES = [['model', '模型', '白い建築模型。データの色がいちばん見やすい'], ['real', '実景', '航空写真と空、時刻に合わせた光'], ['night', '夜景', '窓明かりと街灯'], ['paper', '図面', '白い図面'], ['line', '線画', '線だけの図']];
const STYLES = [['col', '柱', 'メッシュごとの柱'], ['bld', '建物', '建物 1 棟ごとの推定で塗る'], ['dots', '粒', '1 粒 = 決まった人数。県内と県外で色を分ける'], ['heat', 'ヒート', 'なめらかな面']];
const fmt = v => Math.round(v).toLocaleString('ja-JP'), pct = v => `${Math.round(v * 100)}%`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function initFocus(ctx) {
  const { site, gps, tour, compare, setClock, applyViewState, applyTheme, themeName, arena, fly, controls, getCamera, terrainSampler } = ctx, F = site?.focus; if (!F?.views?.length || !gps) return null;
  const [cx, cy] = F.c, S = { view: F.start?.view ?? F.views[0].id, az: F.start?.az ?? 200, el: F.start?.el ?? 38, range: F.start?.range ?? 'walk', rot: false, game: -1, cmp: '', dir: 'h', sty: 'col' };   // sty: 柱で見せる切り口を、どの表し方で出すか
  if (gps.fine && F.start?.fine) gps.state.fine = F.start.fine; if (F.start?.theme) applyTheme?.(F.start.theme);
  // game: 試合の日 (-1 = いちばん新しい試合)。cmp: 比べる相手 ('' = 比べない、'base' = 試合のない日、数字 = 別の試合の日)
  const games = gps.gamesOf(F.combo), gameI = () => games.some(g => g.i === S.game) ? S.game : games[games.length - 1]?.i ?? -1, gameOf = i => games.find(g => g.i === i);
  const glab = g => `${gps.dlabel(g.i).slice(2)} vs ${g.opponent ?? ''}`, dated = v => v?.gps?.mode === 'date';
  const el = document.createElement('div'); el.id = 'focus'; (document.getElementById('btn-tour')?.parentElement ?? document.getElementById('panel').firstElementChild).after(el);
  const isPref = () => S.range === 'pref' || S.range === 'wide', near = (a, b) => Math.abs(((a - b + 540) % 360) - 180) < 8;
  // 注視点 (会場) から 方位 az (0 = 北から見る・時計回り)、仰角 el、距離 dist の位置にカメラを置く
  const view = (dist, c = null) => { const [cx, cy] = c ?? F.c, a = S.az * Math.PI / 180, e = S.el * Math.PI / 180, gy = Math.max(0, terrainSampler?.(cx, cy) ?? 0) + 8; return [new THREE.Vector3(cx + Math.sin(a) * Math.cos(e) * dist, gy + Math.sin(e) * dist, -(cy + Math.cos(a) * Math.cos(e) * dist)), new THREE.Vector3(cx, gy, -cy)]; };
  // 手で回したあとは、いまの向きと高さを読み直す (範囲や切り口を変えても、向きが勝手に戻らないように)
  let moved = false, wasAcc = false; controls.addEventListener('start', () => { moved = true; });   // 利用者が手で視点を動かした
  function readCam() {
    if (!moved || isPref()) return; const cam = getCamera(), d = cam.position.clone().sub(controls.target), L = d.length(); if (!(L > 1) || Math.hypot(controls.target.x - cx, controls.target.z + cy) > Math.max(120, L * 0.35)) return;
    S.el = Math.max(6, Math.min(86, Math.asin(Math.max(-1, Math.min(1, d.y / L))) * 180 / Math.PI)); if (S.el < 84) S.az = (Math.atan2(d.x, -d.z) * 180 / Math.PI + 360) % 360;
  }
  function apply(o = {}, instant = false) {
    if (tour?.active) tour.stop(); if (!('az' in o) && !('el' in o)) readCam(); moved = false; Object.assign(S, o);
    let v = F.views.find(q => q.id === S.view) ?? F.views[0];
    if (S.cmp !== '' && (!dated(v) || isPref())) { if ('cmp' in o) { if (!dated(v)) { S.view = F.views.find(dated).id; v = F.views.find(q => q.id === S.view); } if (isPref()) S.range = 'walk'; } else S.cmp = ''; }   // 比較は、日付で見る切り口だけ。比較を選んだときは「試合の日」に、ほかの切り口や県全域を選んだときは比較をやめる
    const gi = gameI(), g = gameOf(gi), cd = S.cmp === '' ? -1 : S.cmp === 'base' ? gps.baseDate(gi, F.venue) : +S.cmp;
    if (isPref()) { gps.set({ tab: 'tour', open: true, on: true, play: false }); gps.pref?.set({ mode: 'club', combo: F.combo, cz: S.range, layer: 'city', play: false }, true); }
    else {
      const st = tour.stateOf(v); if (!v.th) delete st.th;
      if (st.gps?.on) { st.gps = { ...st.gps, scope: S.range === 'city' ? 'wide' : 'core' }; if (st.gps.style === 'col') st.gps.style = S.sty; if (gi >= 0 && dated(v)) st.gps.date = gi; if (gi >= 0 && v.per === 'game' && st.gps.clubView === 'ba') st.gps.baG = gi; if (cd >= 0) { st.gps.open = false; st.gps.tlock = 0; } else if (compare?.active) st.gps.open = true; }
      else if (v.per === 'game' && g && gps.kickQ(g) != null) st.h = Math.max(0, gps.kickQ(g) / 4 - 0.6);   // 歩く人のモデルは、その試合の開始の 35 分ほど前
      if (v.id === 'access') { arena?.setGame(gi); st.gps = { ...st.gps, open: false }; wasAcc = true; } else if (wasAcc) { wasAcc = false; if (cd < 0) st.gps = { ...st.gps, open: true }; }   // 会場への道では、右の実測パネルをたたむ
      applyViewState(st); const [p, t] = S.range === 'station' && v.cc ? view(v.cc[2], v.cc) : view(RANGES.find(q => q[0] === S.range)[2]); fly(p, t, instant);   // cc: その切り口で「駅まで」を選んだときの、画面の中心と距離
    }
    if (compare) { if (cd >= 0 && !isPref()) compare.start(cd, S.dir); else { const was = compare.active; S.cmp = ''; compare.stop(); if (was && !isPref() && gps.state.tab !== 'tour') gps.set({ open: true }); } }
    render();
  }
  const speed0 = controls.autoRotateSpeed;
  function rotate(on) { S.rot = !!on; controls.autoRotate = S.rot; controls.autoRotateSpeed = S.rot ? 1.4 : speed0;   // 約 43 秒で一周
    const c = document.getElementById('chk-rotate'); if (c) c.checked = S.rot; render(); }
  const gk = () => [gps.state.style, gps.state.fine, gps.state.useT, themeName?.()].join(); let tKey = '', gKey = ''; const sp = document.getElementById('style-presets'); if (sp && applyTheme) { sp.style.display = 'none'; if (sp.previousElementSibling?.classList.contains('sec-title')) sp.previousElementSibling.style.display = 'none'; }   // 街の見た目は、この欄で切り替える
  function render() {
    const pv = isPref(), row = (cls, list) => `<div class="fc-row ${cls}">${list.join('')}</div>`, gi = gameI(), I = gi >= 0 ? gps.dayInfo(gi, F.venue) : null, g = gameOf(gi), cur = F.views.find(q => q.id === S.view);
    const vb = q => `<button data-view="${q.id}" class="${!pv && S.view === q.id ? 'active' : ''}" title="${esc(q.tip ?? '')}">${esc(q.n)}</button>`, per = F.views.filter(q => q.per === 'game'), avg = F.views.filter(q => q.per !== 'game' && q.id !== 'access'), acc = F.views.find(q => q.id === 'access');
    const card = I ? `<div class="fc-card">来訪者 <b>${fmt(I.total)}</b> 人${I.base > 0 ? `（試合のない日 ${fmt(I.base)} 人の <b>${(I.total / I.base).toFixed(1)}</b> 倍）` : ''}<br>${g?.attendance ? `入場者 ${fmt(g.attendance)} 人・` : ''}${g?.kickoff ? `開始 ${esc(g.kickoff)}` : ''}${g?.result ? `・${esc(g.result)}` : ''}<br>県外 ${I.out != null ? pct(I.out) : '—'}・鉄道 ${I.rail != null ? pct(I.rail) : '—'}・車 ${I.car != null ? pct(I.car) : '—'}・宿泊 ${fmt(I.lodge)} 人</div>` : '';
    const tq = !pv && cur?.gps?.q != null;   // 15 分刻みの切り口: 再生と時刻の操作をここにも出す (比較のあいだは右のパネルを閉じるので)
    const G0 = gps.state; gKey = gk();
    el.innerHTML = `<div class="sec-title">${esc(F.name)}を中心に見る</div>
      <div class="fc-lab">試合（${games.length} 試合。新しい順）</div><select id="fc-game" class="fc-sel">${[...games].reverse().map((q, k) => `<option value="${q.i}" ${q.i === gi ? 'selected' : ''}>${esc(glab(q))}${k === 0 ? '（最新）' : ''}</option>`).join('')}</select>${card}
      <div class="fc-lab">向き</div>${row('c5', [...DIRS, [F.station?.n ?? '駅から', F.station?.az ?? 270]].map(([n, az]) => `<button data-az="${az}" class="${!pv && S.el < 84 && near(S.az, az) ? 'active' : ''}" ${pv ? 'disabled' : ''}>${n}</button>`))}
      <div class="fc-lab">高さ</div>${row('c4', [...ELS.map(([n, e]) => `<button data-el="${e}" class="${!pv && Math.abs(S.el - e) < 5 ? 'active' : ''}" ${pv ? 'disabled' : ''}>${n}</button>`), `<button data-rot="1" class="${S.rot ? 'active' : ''}" ${pv ? 'disabled' : ''} title="会場のまわりを、ゆっくり一周し続けます">${S.rot ? '■ 止める' : '⟳ まわる'}</button>`])}
      <div class="fc-lab">範囲</div>${row('c3', RANGES.map(([id, n, , tip]) => `<button data-range="${id}" class="${S.range === id ? 'active' : ''}" title="${tip}">${n}</button>`))}
      ${acc && arena ? `<div class="fc-lab">切り口: 会場のまわり</div>${row('c1', [vb(acc)])}${!pv && S.view === 'access' ? arena.html() : ''}` : ''}
      <div class="fc-lab">街の見た目</div>${row('c5', THEMES.map(([k, n, tip]) => `<button data-th="${k}" class="${themeName?.() === k ? 'active' : ''}" ${pv ? 'disabled' : ''} title="${tip}">${n}</button>`))}
      ${gps.fine ? `<div class="fc-lab">人流の表し方</div>${row('c4', STYLES.map(([k, n, tip]) => `<button data-sty="${k}" class="${G0.style === k ? 'active' : ''}" ${pv ? 'disabled' : ''} title="${tip}">${n}</button>`))}` : ''}
      ${gps.fine ? `<div class="fc-lab">メッシュの細かさ${G0.fine > 1 ? (gps.fine.active() > 1 ? '（建物の床面積で割り振った推定）' : '（この表し方では使いません）') : ''}</div>${row('c4', gps.fine.levels.map(([k, m]) => `<button data-fine="${k}" class="${G0.fine === k ? 'active' : ''}" ${pv ? 'disabled' : ''} title="${k === 1 ? '提供データそのままの細かさ' : '250 m メッシュの値を、建物の延べ床面積の比で細かいマスに割り振った推定'}">${m} m</button>`))}` : ''}
      <div class="fc-lab">切り口: 選んだ試合で見る${pv ? '（押すと会場のまわりに戻ります）' : ''}</div>${row('c2', per.map(vb))}
      ${tq ? `<div class="fc-time"><button data-play="1" title="15 分刻みで時刻を送ります">${gps.state.play ? '■ 止める' : '▶ 再生'}</button><input id="fc-q" type="range" min="0" max="95" step="1" value="${Math.max(0, Math.round(gps.state.q))}" /><span id="fc-qt"></span></div>` : ''}
      <div class="fc-lab">切り口: 全試合の平均で見る</div>${row('c2', avg.map(vb))}
      ${compare ? `<div class="fc-lab">2 画面で比べる${S.cmp !== '' ? (S.dir === 'h' ? '（左が相手、右が選んだ試合）' : '（上が相手、下が選んだ試合）') : ''}</div><select id="fc-cmp" class="fc-sel"><option value="">比べない</option><option value="base" ${S.cmp === 'base' ? 'selected' : ''}>試合のない日（同じ曜日のいちばん近い日）</option>${[...games].reverse().filter(q => q.i !== gi).map(q => `<option value="${q.i}" ${String(S.cmp) === String(q.i) ? 'selected' : ''}>別の試合: ${esc(glab(q))}</option>`).join('')}</select>
      ${S.cmp !== '' ? row('c3', [`<button data-dir="h" class="${S.dir === 'h' ? 'active' : ''}">左右に並べる</button>`, `<button data-dir="v" class="${S.dir === 'v' ? 'active' : ''}">上下に並べる</button>`, '<button data-cmpoff="1">やめる</button>']) : ''}` : ''}`;
    tKey = ''; update();
    el.querySelector('#fc-game').onchange = e => { const q = F.views.find(x => x.id === S.view); apply({ game: +e.target.value, view: q?.per === 'game' ? S.view : F.views[0].id, range: isPref() ? 'walk' : S.range }); };
    arena?.bind?.(el); const cs = el.querySelector('#fc-cmp'); if (cs) cs.onchange = e => apply({ cmp: e.target.value });
    const qs = el.querySelector('#fc-q'); if (qs) qs.oninput = e => gps.set({ q: +e.target.value, play: false });
  }
  // 毎フレーム: 15 分刻みの時刻の表示と、再生のボタンを合わせる
  function update() {
    if (compare?.active && tour?.active) compare.stop();   // ツアーを始めたら、比較はやめる
    if (gKey !== gk() && !el.contains(document.activeElement)) { if (gps.state.tab === 'map' && gps.state.scope !== 'wide' && STYLES.some(q => q[0] === gps.state.style)) S.sty = gps.state.style; render(); }   // 右のパネルで変えた表し方・細かさに合わせる
    const t = el.querySelector('#fc-qt'); if (!t) return; const G = gps.state, q = Math.max(0, Math.floor(G.q)), k = q + '|' + G.play; if (k === tKey) return; tKey = k;
    t.textContent = `${Math.floor(q / 4)}:${String(q % 4 * 15).padStart(2, '0')}`; const sl = el.querySelector('#fc-q'); if (sl && document.activeElement !== sl) sl.value = q; const b = el.querySelector('[data-play]'); if (b) b.textContent = G.play ? '■ 止める' : '▶ 再生';
  }
  el.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset;
    if (d.az != null) { readCam(); apply({ az: +d.az, el: S.el >= 84 ? 38 : S.el }); }
    else if (d.el != null) { readCam(); apply({ el: +d.el, az: S.az }); }
    else if (d.rot) rotate(!S.rot);
    else if (d.range) apply({ range: d.range });
    else if (d.fine) { gps.set({ fine: +d.fine }); render(); }
    else if (d.ap) { arena?.set({ show: true, r: d.ap }); render(); }
    else if (d.applay) arena?.play();
    else if (d.apflow) arena?.flow({ on: !arena.fl.on });
    else if (d.apjump) arena?.flow({ t: +d.apjump });
    else if (d.apwalk) { if (S.rot) rotate(false); arena?.walk(!arena.state.walk); }
    else if (d.sty) { S.sty = d.sty; gps.set({ style: d.sty }); render(); }
    else if (d.th) { applyTheme?.(d.th); render(); }
    else if (d.play) gps.set({ play: !gps.state.play, ...(gps.state.q >= 94 ? { q: 40 } : {}) });
    else if (d.dir) apply({ dir: d.dir });
    else if (d.cmpoff) apply({ cmp: '' });
    else if (d.view) { const q = F.views.find(x => x.id === d.view); apply({ view: d.view, range: q?.range ?? (isPref() ? 'walk' : S.range) }); }
  });
  render();
  return { apply, rotate, update, refresh: () => render(), compareStopped: () => { if (S.cmp !== '') { S.cmp = ''; render(); } }, state: S, get games() { return games.map(g => g.i); }, get views() { return F.views.map(q => q.id); } };
}
