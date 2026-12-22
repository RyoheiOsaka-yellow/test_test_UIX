/* 経路計算: 実線路長÷表定速度 + 待ち(運転間隔の半分) + 乗換徒歩。現行 / 第1期後 / 第2期後 */
import { SERVICE } from './facts.js';
export function buildRouter(C) {
  const LN = Object.fromEntries(C.lines.map(l => [l.id, l.n])); LN.toyoko = '東急東横線(地図の範囲外)'; LN.thru = '東横線〜新空港線 直通(計画)'; LN.walk = '徒歩';
  const COL = Object.fromEntries(C.lines.map(l => [l.id, l.c])); COL.toyoko = '#ff6b6b'; COL.thru = '#ff4d5e'; COL.walk = '#93a4c3';
  const base = []; for (const l of C.lines) { const s = l.d.dn.s, v = SERVICE[l.id][1] / 60; for (let i = 0; i + 1 < s.length; i++) base.push([l.id, s[i][0], s[i + 1][0], (s[i + 1][1] - s[i][1]) / 1000 / v]); }
  const s1 = C.shin1.s, L1 = (s1[1][1] - s1[0][1]) / 1000, L2 = C.shin2.p.length / 3 * C.shin2.step / 1000, NEW = '蒲田新駅(仮称)';
  const HIC = '羽田イノベーションシティ';
  const walk = [['蒲田', '京急蒲田', 12], [HIC, '天空橋', 3], ['羽田空港第1・第2ターミナル', '羽田空港第1ターミナル', 5], ['羽田空港第1・第2ターミナル', '羽田空港第2ターミナル', 5], ['大森', '大森海岸', 11], ['大井町', '鮫洲', 13]];
  /* 東横線は地図外なので駅間のみ。直通列車の停車駅(多摩川・下丸子・蒲田・新駅)は大田区Q&Aの想定、速度45km/hは仮定 */
  const TM = C.lines.find(l => l.id === 'tamagawa').d.dn.s, km = (a, b) => Math.abs(TM.find(x => x[0] === a)[1] - TM.find(x => x[0] === b)[1]) / 1000, V = .75;
  base.push(['toyoko', '中目黒', '自由が丘', 6.5], ['toyoko', '自由が丘', '多摩川', 3.2]);
  function edges(ph) { const e = [...base], w = [...walk]; if (ph) { e.push(['thru', '中目黒', '自由が丘', 6.5], ['thru', '自由が丘', '多摩川', 3.2], ['thru', '多摩川', '下丸子', km('多摩川', '下丸子') / V], ['thru', '下丸子', '蒲田', km('下丸子', '蒲田') / V], ['thru', '蒲田', NEW, L1 / V]); if (ph > 1) e.push(['thru', NEW, '大鳥居', L2 / V], ...base.filter(b => b[0] === 'kuko' && !['京急蒲田', '糀谷'].includes(b[1])).map(b => ['thru', ...b.slice(1)])); e.push(['tamagawa', '蒲田', NEW, L1 / .55]); w.push([NEW, '京急蒲田', 6.3]); } if (ph > 1) e.push(['tamagawa', NEW, '大鳥居', L2 / .6], ...base.filter(b => b[0] === 'kuko' && !['京急蒲田', '糀谷'].includes(b[1])).map(b => ['tamagawa', ...b.slice(1)])); return [e, w]; }
  const names = [HIC, ...new Set(base.flatMap(b => [b[1], b[2]]))];
  function solve(a, b, ph) {
    const SV = l => SERVICE[l]?.[0] ?? (l === 'toyoko' ? 15 : 10), [E, Wk] = edges(ph), adj = {}; const push = (u, v, l, t) => (adj[u] ??= []).push([v, l, t]); for (const [l, x, y, t] of E) { push(x, y, l, t); push(y, x, l, t); } for (const [x, y, t] of Wk) { push(x, y, 'walk', t); push(y, x, 'walk', t); }
    const D = new Map([[a + '|', 0]]), P = {}, done = new Set();
    for (;;) {
      let k = null, d = 1e9; for (const [q, v] of D) if (!done.has(q) && v < d) { d = v; k = q; } if (k === null) return null; done.add(k); const [u, l] = k.split('|');
      if (u === b) { const seq = []; let c = k; while (P[c]) { seq.unshift(P[c].e); c = P[c].f; } const legs = []; for (const s of seq) { const m = legs.at(-1); if (m && m.l === s.l) { m.t += s.t; m.to = s.to; } else legs.push({ ...s }); } return { t: d, legs }; }
      for (const [v, m, t] of adj[u] ?? []) { const chg = m === l ? 0 : m === 'walk' ? 0 : (l && l !== 'walk' ? (u === '蒲田' && ph && (m === 'tamagawa' || l === 'tamagawa' || l === 'thru' || m === 'thru') ? 5.3 : 3) : 0) + (60 / SV(m)) / 2, nk = v + '|' + m, nd = d + t + chg; if (nd < (D.get(nk) ?? 1e9)) { D.set(nk, nd); P[nk] = { f: k, e: { l: m, fr: u, to: v, t, w: chg } }; } }
    }
  }
  const label = (l, leg, ph) => l === 'tamagawa' && ph && [leg.fr, leg.to].some(s => s === NEW || s.startsWith('羽田') || s === '天空橋' || s === '大鳥居') ? '東急多摩川線〜新空港線(計画)' : LN[l];
  return { names, HIC, solve, label, COL };
}
