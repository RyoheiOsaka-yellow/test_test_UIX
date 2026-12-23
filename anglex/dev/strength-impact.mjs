// 強度の影響の一覧（計算の部分）: 標準の金具を、アンカー・板・配管・鋼材・高さ・耐震クラスを変えて、前の版と今の版の両方で計算し、結果を JSON に書く。
// 使い方: git archive 3475bcb anglex | tar xf - -C <前の版> --strip-components=1
//         node dev/strength-impact.mjs --old <前の版のフォルダ> --out result.json [--project 案件.json ...]
//   表と PDF にするのは tools/build_strength_impact.py。--project に案件の JSON を渡すと、その案件の金具も同じ表に足す
import pw from '/opt/node-tools/node_modules/playwright/index.js'; const { chromium } = pw; import http from 'http'; import fs from 'fs'; import path from 'path';
const arg = (k, d = null) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; }; const root = path.resolve(new URL('..', import.meta.url).pathname), old = path.resolve(arg('old', '')), out = path.resolve(arg('out', 'strength-impact.json'));
const projects = process.argv.flatMap((a, i) => (a === '--project' ? [process.argv[i + 1]] : [])).map(f => ({ file: path.basename(f), json: JSON.parse(fs.readFileSync(f, 'utf8')) }));
if (!fs.existsSync(path.join(old, 'js/bim/strength.js'))) { console.error('--old に前の版のフォルダを指定してください'); process.exit(1); }
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const serve = dir => new Promise(r => { const s = http.createServer((q, w) => { const p = path.join(dir, path.normalize(decodeURIComponent(q.url.split('?')[0]))); if (!p.startsWith(dir)) { w.writeHead(403); w.end(); return; } fs.readFile(p, (e, d) => { if (e) { w.writeHead(404); w.end(); return; } w.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); w.end(d); }); }); s.listen(0, '127.0.0.1', () => r(s)); });
const L = ['L-50x50x6', 'L-65x65x6', 'L-75x75x9'], PIPE = ['50A', '80A', '100A', '125A', '150A'];
// 条件の組（掛け合わせ）。d = 型の初期値から変えるもの
const GRID = [
  { fam: 'portal_frame', vary: { anchorM: ['M10', 'M12', 'M16'], anchorN: [2, 4], baseW: [150, 200], H: [300, 600, 900], colSpec: L, pipes: [...PIPE, '100A,50A', '125A,32A,20A'] } }, // 梁は柱と同じ鋼材、板は正方形にする
  { fam: 'bracket_L', vary: { wallHoleD: [12, 15, 19], wallHoles: [2, 3, 4], A: [300, 400, 500], H: [300, 400], spec: L, pipes: PIPE } },
  { fam: 'bracket_tri', vary: { wallHoleD: [12, 15, 19], wallHoles: [2, 3, 4], A: [300, 400], H: [350, 450], spec: ['L-50x50x4', 'L-50x50x6', 'L-65x65x6'], pipes: PIPE } },
  { fam: 'channel_stand', vary: { slotD: [12, 15, 19], spec: ['[-100x50x5x7.5', '[-125x65x6x8'], L: [300, 500], pipes: PIPE } },
  { fam: 'pole', vary: { H: [1200, 1800], spec: ['L-65x65x6', 'L-75x75x9'], baseW: [200, 250], pipes: ['25A', '50A', '80A'] } },
  { fam: 'ceiling_trapeze', vary: { rodM: ['W3/8', 'W1/2', 'M12'], L: [600, 800, 1200], spec: L, pipes: [...PIPE, '80A,80A'] } },
  { fam: 'pump_unit', vary: { anchorM: ['M12', 'M16', 'M20'], plateT: [8, 12] } },
];
const CLASSES = ['B', 'A', 'S'];
const run = async ([GRID, CLASSES, projects]) => { const F = await import('./js/bim/families.js'); const S = await import('./js/bim/strength.js'); const M = await import('./js/bim/model.js'); const all = window.app.model.families || F.FAMILIES; const list = Array.isArray(all) ? all : all instanceof Map ? [...all.values()] : Object.values(all); const res = [];
  const calc = (f, p, st, opt = {}) => { try { const r = S.analyzeParts(f.parts(p, {}), st, opt); const w = (r.items || []).reduce((a, b) => (!a || b.ratio > a.ratio ? b : a), null); const an = (r.items || []).filter(i => i.kind === 'anchorT').reduce((a, b) => Math.max(a, b.ratio), 0); return [Math.round(r.ratio * 1e5) / 1e5, !!r.ok, w ? `${w.part} ${w.label}` : '', Math.round(an * 1000) / 1000, w ? w.kind : '']; } catch (e) { return [null, false, 'エラー: ' + e.message, 0, '']; } };
  for (const g of GRID) { const f = list.find(x => x.id === g.fam); const base = Object.fromEntries(f.params.map(d => [d.key, d.default])); const keys = Object.keys(g.vary); const n = keys.reduce((a, k) => a * g.vary[k].length, 1); const lab = Object.fromEntries(f.params.map(d => [d.key, d.label]));
    for (let i = 0; i < n; i++) { let q = i; const v = {}; for (const k of keys) { v[k] = g.vary[k][q % g.vary[k].length]; q = Math.floor(q / g.vary[k].length); } const p = { ...base, ...v, ...(g.fam === 'portal_frame' ? { baseD: v.baseW, beamSpec: v.colSpec } : {}) }; const by = x => Object.fromEntries(CLASSES.map(c => [c, calc(f, p, S.settingsOf({ strength: { seismicClass: c, ...x } }))])); res.push({ fam: g.fam, name: f.name, v, r: by({}), ...(/^bracket/.test(g.fam) ? { leg: by({ legLever: false }) } : {}) }); } if (!res.labels) res.labels = {}; res.labels[g.fam] = lab; }
  const st = S.settingsOf({}); const defaults = list.map(f => { const p = Object.fromEntries(f.params.map(d => [d.key, d.default])); return { fam: f.id, name: f.name, r: calc(f, p, st) }; });
  const proj = []; for (const { file, json } of projects) { const m = new M.Model(); const src = json.model || json.project?.model || json; try { (m.load || m.fromJSON).call(m, src); } catch (e) { proj.push({ file, error: e.message }); continue; } const s = S.settingsOf(json.project || json); for (const inst of m.instances) { const f = m.familyOf(inst); proj.push({ file, mark: inst.mark, fam: f.id, name: f.name, v: m.resolved(inst), r: calc(f, m.resolved(inst), s) }); } }
  return { labels: res.labels, rows: [...res], defaults, proj }; };
const b = await chromium.launch(); const go = async dir => { const s = await serve(dir); const p = await b.newPage(); p.setDefaultTimeout(600000); await p.goto(`http://127.0.0.1:${s.address().port}/index.html`); await p.waitForFunction(() => window.app && app.model, null, { timeout: 90000 }); const r = await p.evaluate(run, [GRID, CLASSES, projects]); s.close(); await p.close(); return r; };
const t0 = Date.now(); const [A, B] = await Promise.all([go(old), go(root)]); fs.writeFileSync(out, JSON.stringify({ grid: GRID.map(({ fam, vary }) => ({ fam, vary })), classes: CLASSES, labels: B.labels, old: A, now: B })); console.log(`書き出し ${out}: ${B.rows.length} 組 × ${CLASSES.length} クラス、${((Date.now() - t0) / 1000).toFixed(0)} 秒`); await b.close(); process.exit(0);
