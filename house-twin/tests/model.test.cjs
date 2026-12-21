// node tests/model.test.cjs
global.window = {};
require('../data/nerima2025.js');
const M = require('../js/model.js'), H = M.H, assert = require('assert');
const n = M.buildNet();
const a1 = H.zones.filter(z => z.fl === 1).reduce((s, z) => s + n.area[H.zoneIndex[z.id]], 0), a2 = H.zones.filter(z => z.fl === 2).reduce((s, z) => s + n.area[H.zoneIndex[z.id]], 0);
console.log('床面積 1F', a1.toFixed(2), '(図面 57.96)  2F', a2.toFixed(2), '(図面 54.24)');
assert(Math.abs(a1 - 57.96) < 0.05 && Math.abs(a2 - 54.24) < 0.05);
H.openings.forEach(o => { if (o.kind === 'win') assert(o.zone >= 0, o.id + ' が外壁に乗っていない'); });
assert.strictEqual(n.idoors.length, H.openings.filter(o => o.kind !== 'win' && o.kind !== 'entrance').length, '室内建具がすべて2室の間にあること');
const wx = M.weatherFromData(window.WX_SETS.nerima);
const run = (o) => { const p = Object.assign(M.defaults(), o), t = Date.now(), r = M.simulate(wx, p), s = r.sum;
  console.log(JSON.stringify(o), 'UA', r.env.UA.toFixed(2), 'kWh', s.kwh.toFixed(0), '(暖', s.heat.toFixed(0), '冷', s.cool.toFixed(0), '床', s.fh.toFixed(0), '他', s.aux.toFixed(0) + ')', '円', Math.round(s.cost),
    '冬夜 LDK', s.ldkWin.toFixed(1), '洗面', s.senWin.toFixed(1), '差', s.dShock.toFixed(1), '朝5時 寝室', s.wake.toFixed(1), '洗面', s.wakeS.toFixed(1), 'WC最低', s.wcMin.toFixed(1), '夏20時 洋室3', s.hot2.toFixed(1), '快適', (s.comf * 100).toFixed(0) + '%', (Date.now() - t) + 'ms');
  for (let i = 0; i < r.Ta.length; i++) assert(r.Ta[i] > -5 && r.Ta[i] < 45, '温度が発散');
  return r; };
const A = run({}), B = run({ ins: 'g6', win: 'resin', vent: 'hx1', hvac: 'whole' });
run({ hvac: 'roomfh' }); run({ ins: 'g7', win: 'triple', vent: 'hx1', hvac: 'whole' }); run({ doors: 'open' }); run({ ins: 'g6', win: 'resin' });
assert(B.env.UA < A.env.UA && B.sum.dShock < A.sum.dShock);
const st = M.stateAt(A, wx, 20 * 24 + 7.5), f = M.computeField(A, st, 1, 0.1), g = M.fieldGrid();
let lo = 99, hi = -99; f.forEach(v => { if (v === v) { lo = Math.min(lo, v); hi = Math.max(hi, v); } });
console.log('1/21 7:30 1F 足元', lo.toFixed(1), '〜', hi.toFixed(1), '外気', st.To.toFixed(1), 'grid', g.nx, g.ny);
for (const R of [A, B]) for (const hh of [3, 7, 13, 19, 22]) { const h = 20 * 24 + hh; console.log(hh + '時', '外', wx.T[h].toFixed(1), H.zones.map((z, k) => z.id + ' ' + R.Ta[h * M.NZ + k].toFixed(1) + '/' + R.Tm[h * M.NZ + k].toFixed(1)).join('  ')); }
console.log('ok');
