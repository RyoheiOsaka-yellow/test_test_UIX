// クラブを中心に、会場から全国まで縮尺を行き来する操作バー。どの段でも会場が画面の中心に来る。
//   会場・駅と周辺・市内 は、その会場のあるエリアの 3D (別のエリアなら切り替える)。県全域・関東と全国 は、県全域の表示の「クラブ中心」。
import * as THREE from 'three';
const STEPS = [['venue', '会場', '会場の建物と、試合日の人の集まり'], ['near', '駅と周辺', '最寄りの駅・停留場から会場までの歩く流れ'], ['city', '市内', '市内のどこから来て、どこへ回るか'], ['pref', '県全域', '県内のどの市町から来るか'], ['wide', '関東・全国', 'どの都道府県から来るか']];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function initClubScale(ctx) {
  const { gps, site, flyTo, goArea } = ctx; if (!gps?.combos?.length) return null;
  const el = document.createElement('div'); el.id = 'club-scale'; el.style.display = 'none'; document.body.appendChild(el);
  const areaOf = v => (site?.areas ?? []).find(q => (q.venues ?? []).includes(v)) ?? null, comboOf = key => gps.combos.find(c => c.key === key) ?? null;
  let local = 'near', key = '';
  function state() {
    const S = gps.state, P = gps.pref?.state;
    if (S.on && S.tab === 'tour' && P?.mode === 'club') return { on: true, combo: P.combo === 'all' ? '' : P.combo, step: P.combo === 'all' ? '' : P.cz === 'wide' ? 'wide' : 'pref' };
    if (S.on && S.tab === 'club') return { on: true, combo: S.combo, step: S.scope === 'wide' ? 'city' : local };
    return { on: false, combo: S.combo, step: '' };
  }
  function go(step, comboKey) {
    const cb = comboOf(comboKey || state().combo) ?? gps.combos[0], v = gps.V[cb.v], area = areaOf(cb.v); if (!v) return;
    if ((step === 'pref' || step === 'wide') && gps.pref) { gps.set({ tab: 'tour', open: true, on: true }); gps.pref.set({ mode: 'club', combo: cb.key, cz: step, layer: 'city', play: false }, true); return; }
    if (area && site?.area && area.id !== site.area) { goArea(area.id, { club: { step, combo: cb.key } }); return; }
    const [x, y] = v.xy, h = Math.max(0, ctx.terrainSampler?.(x, y) ?? 0), D = step === 'venue' ? 430 : step === 'city' ? 15000 : 2300; if (step !== 'city') local = step;
    gps.set({ tab: 'club', open: true, on: true, combo: cb.key, scope: step === 'city' ? 'wide' : 'core' });
    flyTo(new THREE.Vector3(x + D * 0.12, h + D * 0.6, -y + D * 0.84), new THREE.Vector3(x, h + (step === 'venue' ? 12 : 0), -y));
  }
  function render() {
    const st = state(), k = JSON.stringify(st); if (k === key) return; key = k; el.style.display = st.on ? '' : 'none'; if (!st.on) return;
    const cb = comboOf(st.combo), area = cb ? areaOf(cb.v) : null, away = !!(area && site?.area && area.id !== site.area);
    el.innerHTML = `<span class="cs-dot" style="background:${cb?.club.color ?? '#8ea2c2'}"></span><select id="cs-combo" title="中心に置くクラブと会場">${cb ? '' : '<option value="">クラブを選ぶ</option>'}${gps.combos.map(c => `<option value="${esc(c.key)}" ${c.key === st.combo ? 'selected' : ''}>${esc(c.label ?? c.club.n)}</option>`).join('')}</select><span class="cs-t">を中心に</span>
      ${STEPS.map(([id, n, tip]) => `<button data-step="${id}" class="${id === st.step ? 'active' : ''}" title="${tip}${away && id !== 'pref' && id !== 'wide' ? `（${esc(area.n)} のエリアに切り替えます）` : ''}">${n}${away && id !== 'pref' && id !== 'wide' ? '<i>↗</i>' : ''}</button>`).join('')}`;
  }
  el.addEventListener('click', e => { const b = e.target.closest('[data-step]'); if (b) { go(b.dataset.step); key = ''; render(); } });
  el.addEventListener('change', e => { if (e.target.id !== 'cs-combo' || !e.target.value) return; const st = state(); go(st.step || 'pref', e.target.value); key = ''; render(); });
  setInterval(render, 300); render();
  return { go, state, render, el };
}
