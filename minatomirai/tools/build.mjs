// dist/index.html を生成: src/main.js を esbuild でバンドルし、data/minatomirai.pack を base64 で埋め込む。
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// MM_SITE=tochigi: 栃木の 3 エリアを 1 つの HTML にまとめる (dist/tochigi/index.html)。エリアごとのデータは <script type="application/json"> に分けて入れ、開いたエリアの分だけを読む。
//   エリアの切り替えはページの中で行う (window.name に行き先を入れて読み直す) ので、HTML を 1 つだけ開いても、どの会場にも移れる。
const AREAS = ['utsunomiya', 'kanseki', 'green'];
if (process.env.MM_SITE === 'tochigi') {
  const { execFileSync } = await import('node:child_process'), { tmpdir } = await import('node:os'), { rmSync } = await import('node:fs'), self = fileURLToPath(import.meta.url), per = {};
  for (const a of AREAS) { const f = join(tmpdir(), `mm_emit_${process.pid}_${a}.json`); execFileSync(process.execPath, [self], { env: { ...process.env, MM_SITE: a, MM_EMIT: f }, stdio: 'inherit' }); per[a] = JSON.parse(readFileSync(f, 'utf8')); rmSync(f); }
  const keys = Object.keys(per[AREAS[0]]), str = Object.fromEntries(AREAS.map(a => [a, Object.fromEntries(keys.map(k => [k, JSON.stringify(per[a][k])]))])), shared = keys.filter(k => AREAS.every(a => str[a][k] === str[AREAS[0]][k])), own = keys.filter(k => !shared.includes(k));
  const js = (await build({ entryPoints: [join(root, 'src/main.js')], bundle: true, minify: true, format: 'iife', target: ['es2022'], write: false, legalComments: 'none' })).outputFiles[0].text, safe = t => t.replace(/</g, '\\u003c');
  const blocks = AREAS.map(a => `<script type="application/json" id="area-${a}">{${own.map(k => `${JSON.stringify(k)}:${safe(str[a][k])}`).join(',')}}</script>`).join('\n');
  const boot = `${shared.map(k => `window.${k}=${str[AREAS[0]][k]};`).join('')}
(function(){var ids=${JSON.stringify(AREAS)},id='',intent='';try{var m=/^tg:([a-z]+)(?:\\|([\\s\\S]*))?$/.exec(window.name||'');if(m){id=m[1];intent=m[2]||'';window.name='tg:'+id;}}catch(e){}
if(!id){var h=/[#&]area=([a-z]+)/.exec(location.hash||'');if(h)id=h[1];}if(ids.indexOf(id)<0)id=ids[0];
var d=JSON.parse(document.getElementById('area-'+id).textContent);for(var k in d)window[k]=d[k];
var g=window.__GPS;if(g&&g.cores){g.core=g.cores[id]||g.cores.utsunomiya;for(var v in g.venues){var od=g.venues[v].od;if(od&&od.core)Object.assign(od,od.core[id]||od.core.utsunomiya);}}
window.__AREA_INTENT=intent;window.__goArea=function(to,it){if(ids.indexOf(to)<0)return false;try{window.name='tg:'+to+(it?'|'+it:'');}catch(e){}try{history.replaceState(null,'','#area='+to);}catch(e){}location.reload();return true;};})();`;
  const site0 = per[AREAS[0]].__SITE, html = readFileSync(join(root, 'src/index.html'), 'utf8').replace('<script>/*__PACK__*/</script>', () => `${blocks}\n<script>${boot}</script>`).replace('/*__APP__*/', () => js).replaceAll('みなとみらい 立体地図 3D', site0.title).replace('MINATO MIRAI 21 · CITY &amp; STATION 3D MAP', site0.sub);
  mkdirSync(join(root, 'dist/tochigi'), { recursive: true }); const out = process.env.MM_OUTFILE || 'index.html'; writeFileSync(join(root, 'dist/tochigi', out), html);
  console.log(`dist/tochigi/${out}: ${(html.length / 1e6).toFixed(2)} MB (3 エリア。共有 ${shared.length} 項目、エリア別 ${own.length} 項目: ${own.join(' ')})`); process.exit(0);
}
// 対象地区 (環境変数 MM_SITE)。既定は みなとみらい。宇都宮は data/utsunomiya を読み、dist/tochigi/index.html を出す
const SITE = process.env.MM_SITE || 'minatomirai';
const D = SITE === 'minatomirai' ? 'data' : `data/${SITE}`, PACK = SITE === 'minatomirai' ? 'minatomirai.pack' : 'city.pack', OUTDIR = SITE === 'minatomirai' ? 'dist' : (['utsunomiya', 'kanseki', 'green'].includes(SITE) ? 'dist/tochigi' : `dist/${SITE}`), EMIT = process.env.MM_EMIT || '', OUTFILE = process.env.MM_OUTFILE || (process.env.MM_FOCUS ? `${process.env.MM_FOCUS}.html` : ['utsunomiya', 'kanseki', 'green'].includes(SITE) ? `${SITE}.html` : 'index.html');   // 栃木の index.html は 3 エリアをまとめた版 (MM_SITE=tochigi)   // MM_OUTFILE: 出力ファイル名の上書き (試作用)
const readJSON = (f, d = null) => { try { return JSON.parse(readFileSync(join(root, D, f), 'utf8')); } catch (e) { return d; } };
const site = SITE === 'minatomirai' ? null : readJSON('site.json', { name: SITE });   // アプリ側の地区設定 (題名・駅・視点など)
// MM_FOCUS=<クラブ>: 1 つのクラブと会場に絞った版 (例 MM_SITE=utsunomiya MM_FOCUS=brex -> dist/tochigi/brex.html)。地区の設定の focus[<クラブ>] で題・コース・左パネルの「会場を中心に見る」を切り替える
const FOCUS = process.env.MM_FOCUS || '';
if (site) {
  const F = FOCUS ? site.focus?.[FOCUS] : null; if (FOCUS && !F) throw new Error(`この地区の設定に focus.${FOCUS} がありません`);
  if (site.tours) site.tours = site.tours.filter(t => F ? F.tours.includes(t.id) : !t.focus);
  if (F) { site.title = F.title; site.sub = F.sub; site.focus = { id: FOCUS, ...F }; delete site.areas; } else delete site.focus;
}
// 栃木の 3 エリア (utsunomiya / kanseki / green) は、人流の集計・試合日程・ライトライン・広域の地図を data/utsunomiya から共有する
const TOCHIGI = ['utsunomiya', 'kanseki', 'green'].includes(SITE), SH = TOCHIGI ? 'data/utsunomiya' : D;
const readShared = (f, d = null) => { try { return JSON.parse(readFileSync(join(root, SH, f), 'utf8')); } catch (e) { return d; } };
const gps = SITE === 'minatomirai' ? null : readShared('gps.json');
if (gps?.cores && !EMIT) {   // このエリアの中心部だけを残す (1 つにまとめる版では、開いたときに選ぶ)
  gps.core = gps.cores[SITE] ?? gps.cores.utsunomiya; delete gps.cores;
  for (const v of Object.values(gps.venues)) { Object.assign(v.od, v.od.core[SITE] ?? v.od.core.utsunomiya); delete v.od.core; }
}
// 会場への道と会場のまわり (tools/make_approach.py)
if (site) try { site.approach = JSON.parse(readFileSync(join(root, D, 'approach.json'), 'utf8')); } catch (e) { }
// 歩行者モデルの試合イベントを、位置情報データで較正する (ビルド時だけ。較正した値は完成物にだけ入り、リポジトリの site.json は変えない)
//   着く時刻: 時間帯別の値は「その 1 時間にいた人」なので、試合日から同じ曜日区分の試合のない日の平均を引いた増分を、まず着いた人数に直す
//     (その 1 時間にいた人 = 時間帯の初めにすでにいた人 + その 1 時間に着いた人。すでにいた人は、試合日の会場の滞在時間の分布から求める)。それを開始時刻からの相対時刻で集めて三角形にする
//   駅・停留場から歩く人数: 公式の入場者数の平均 × 増分のうち鉄道で来た人の割合
if (gps && site?.events) {
  const f32 = b => new Float32Array(new Uint8Array(Buffer.from(b, 'base64')).buffer), u16 = b => new Uint16Array(new Uint8Array(Buffer.from(b, 'base64')).buffer), N = gps.meta.days, cls = gps.cal.cls;
  for (const e of Object.values(site.events)) {
    const v = gps.venues[e.venue]; if (!v) continue; const games = gps.games.filter(g => g.v === e.venue && g.kickoff), gset = new Set([...(v.gameDays ?? []), ...(v.eventDays ?? [])]); if (games.length < 4) continue;
    const hour = u16(v.hour), daily = f32(v.daily), base = [0, 1, 2].map(c => { const o = new Float64Array(27); let n = 0; for (let i = 0; i < N; i++) if (cls[i] === c && !gset.has(i)) { for (let h = 0; h < 24; h++) o[h] += hour[i * 24 + h]; o[24] += daily[i]; o[25] += daily[2 * N + i]; o[26] += daily[N + i]; n++; } return o.map(x => x / Math.max(1, n)); });
    // 残っている割合: 着いた時間帯の始まりから m 時間後に、まだいる割合 (着いた時刻は 1 時間のなかで一様とする)。滞在時間の段は 30 分・1・2・3・4・6 時間で、最後の段は 9 時間までとみなす
    const stay = u16(v.stay), fr = new Float64Array(7), E = [0, 30, 60, 120, 180, 240, 360, 540]; for (const g of games) for (let k = 0; k < 7; k++) fr[k] += stay[g.i * 7 + k]; const frT = fr.reduce((a, x) => a + x, 0) || 1;
    const surv = t => { let c = 0; for (let k = 0; k < 7; k++) { if (t >= E[k + 1]) c += fr[k]; else { if (t > E[k]) c += fr[k] * (t - E[k]) / (E[k + 1] - E[k]); break; } } return Math.max(0, 1 - c / frT); };
    const kern = Array.from({ length: 12 }, (_, m) => { if (!m) return 0; let a = 0; for (let t = (m - 1) * 60 + 2.5; t < m * 60; t += 5) a += surv(t); return a / 12; });
    const rel = new Float64Array(40), arr = new Float64Array(24); let up = 0, upRail = 0, upCar = 0, att = 0, na = 0;   // 相対時刻 −7〜+3 時間を 15 分刻み
    for (const g of games) { const [kh, km] = g.kickoff.split(':').map(Number), K = kh + km / 60, b = base[cls[g.i]]; for (let h = 0; h < 24; h++) { let P = 0; for (let i = Math.max(0, h - 11); i < h; i++) P += arr[i] * kern[h - i]; const d = arr[h] = Math.max(0, Math.max(0, hour[g.i * 24 + h] - b[h]) - P); for (let q = 0; q < 4; q++) { const r = Math.floor((h + (q + 0.5) / 4 - K + 7) * 4); if (r >= 0 && r < 40) rel[r] += d / 4; } }
      up += Math.max(0, daily[g.i] - b[24]); upRail += Math.max(0, daily[2 * N + g.i] - b[25]); upCar += Math.max(0, daily[N + g.i] - b[26]); if (g.attendance) { att += g.attendance; na++; } }
    const tot = rel.reduce((a, x) => a + x, 0); if (!(tot > 0) || !(up > 0)) continue; let acc = 0, q05 = null, q95 = null, pk = 0; rel.forEach((x, r) => { if (x > rel[pk]) pk = r; acc += x; if (q05 == null && acc >= tot * 0.05) q05 = r; if (q95 == null && acc >= tot * 0.95) q95 = r; });
    const T = r => (r + 0.5) / 4 - 7, K = e.kick ?? e.arrive[2], rail = Math.min(0.9, upRail / up), people = Math.round((na ? att / na : e.people) * rail / 10) * 10, a0 = K + T(q05), a1 = Math.min(K + 0.1, K + T(pk)), a2 = Math.max(a1 + 0.25, Math.min(K + 0.5, K + T(q95)));
    Object.assign(e, { people, arrive: [+a0.toFixed(2), +a1.toFixed(2), +a2.toFixed(2)], n: `${e.title ?? e.n}（駅・停留場から歩く人 約 ${people.toLocaleString('ja-JP')} 人。到着の時刻と鉄道の割合は実測で較正）`, calib: { games: games.length, rail: +rail.toFixed(3), car: +Math.min(0.95, upCar / up).toFixed(3), att: na ? Math.round(att / na) : null } });
    console.log(`  event ${e.venue}: people ${people} (rail ${(rail * 100).toFixed(1)}%), arrive ${e.arrive.join(' / ')}`);
  }
}
// 時間帯別の到着人数 (メッシュ × 日 × 時) と滞在時間の分布 (tools/gps_aggregate.py が出す gps_time.json)。このエリアの分だけを入れる。無ければ、15 分刻みの表示を出さない
let gpsTime = null; { const t = TOCHIGI ? readShared('gps_time.json') : null, a = t?.areas?.[SITE]; if (a) gpsTime = { days: t.days, stayBins: t.stayBins, ...a }; }
const lrt = TOCHIGI ? readShared('lrt.json') : null, lrtPublic = TOCHIGI ? readShared('lrt_public.json') : null;                    // 位置情報データの集計 (tools/gps_aggregate.py)
let wideMap = null; try { if (SITE !== 'minatomirai') wideMap = { img: 'data:image/jpeg;base64,' + readFileSync(join(root, SH, 'wide.jpg')).toString('base64'), meta: readShared('wide.json') }; } catch (e) { }   // 広域の下敷き地図 (tools/make_wide.py)
// 県全域の表示の下敷き (tools/make_pref_map.py) と集計 (tools/gps_pref.py)
const jpg = f => { try { return 'data:image/jpeg;base64,' + readFileSync(join(root, SH, f)).toString('base64'); } catch (e) { return null; } };
let prefGeo = null; try { if (TOCHIGI) { prefGeo = { geo: readShared('pref_geo.json'), maps: { inner: 'data:image/jpeg;base64,' + readFileSync(join(root, SH, 'pref_map.jpg')).toString('base64'), outer: 'data:image/jpeg;base64,' + readFileSync(join(root, SH, 'kanto_map.jpg')).toString('base64'), innerDark: jpg('pref_map_dark.jpg'), outerDark: jpg('kanto_map_dark.jpg') }, dem: readShared('pref_dem.json'), corridors: readShared('corridors.json'), pop: readShared('pref_pop.json'), water: readShared('pref_water.json') }; if (prefGeo.dem) prefGeo.dem = { inner: prefGeo.dem.inner }; } } catch (e) { }
let tourPub = null; { const t = TOCHIGI ? readShared('tourism.json') : null; if (t) tourPub = { stats: { survey: t.stats.survey, publisher: t.stats.publisher, year: t.stats.year, by_city: t.stats.by_city, pref_total: t.stats.pref_total, sources: t.stats.sources }, gateways: t.gateways.map(g => ({ n: g.n, kind: g.kind, lat: g.lat, lon: g.lon })) }; const b = readShared('bus_gtfs.json'); if (tourPub && b) tourPub.bus = { source: b.source, license: b.license, feeds: b.feeds, lines: b.lines }; }   // 県の観光統計と玄関口 (公開情報)
const result = EMIT ? { outputFiles: [{ text: '' }] } : await build({
  entryPoints: [join(root, 'src/main.js')],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['es2022'],
  write: false,
  legalComments: 'none',
});
const js = result.outputFiles[0].text;
const pack = readFileSync(join(root, D, PACK)).toString('base64');
let guide = ''; try { guide = readFileSync(join(root, D, 'floorguide.csv'), 'utf8'); } catch (e) { }
// 下敷き画像 (公式フロアマップ) を data URL で埋め込む
let zones = []; try { zones = JSON.parse(readFileSync(join(root, D, 'zones.json'), 'utf8')); } catch (e) { }
let peopleCalib = null; try { peopleCalib = JSON.parse(readFileSync(join(root, D, 'people_calib.json'), 'utf8')); } catch (e) { }
try { if (peopleCalib) peopleCalib.mode = JSON.parse(readFileSync(join(root, D, 'mode_split.json'), 'utf8')); } catch (e) { }   // 鉄道以外の手段の内訳 (tools/mode_split.py)
let stats = null; try { stats = JSON.parse(readFileSync(join(root, D, 'stats_mesh.json'), 'utf8')); } catch (e) { }
let cores = []; try { cores = JSON.parse(readFileSync(join(root, D, 'cores.json'), 'utf8')); } catch (e) { }
let signals = null; try { signals = JSON.parse(readFileSync(join(root, D, 'signals.json'), 'utf8')); } catch (e) { }   // 横断歩道ごとの信号 (tools/signals.py)
let ground = ''; try { ground = 'data:image/jpeg;base64,' + readFileSync(join(root, D, 'ground.jpg')).toString('base64'); } catch (e) { }
let underlays = [];
try {
  underlays = JSON.parse(readFileSync(join(root, D, 'underlays.json'), 'utf8')).map(u => ({ ...u, data: 'data:image/jpeg;base64,' + readFileSync(join(root, D, 'underlays', u.file)).toString('base64') }));
} catch (e) { }
const GLOBALS = { __PACK_B64: pack, __FLOORGUIDE: guide, __UNDERLAYS: underlays, __ZONES: zones, __GROUND: ground, __PEOPLE_CALIB: peopleCalib, __STATS: stats, __CORES: cores, __SITE: site, __GPS: gps, __GPSU: TOCHIGI ? readShared('gps_use.json') : null, __WIDE: wideMap, __LRT: lrt ? { pub: lrtPublic, tt: readShared('lrt_timetable.json') } : null, __PUB: TOCHIGI ? readShared('pub_stats.json') : null, __GPSP: TOCHIGI ? readShared('gps_pref.json') : null, __PREFGEO: prefGeo, __TOUR: tourPub, __SIGNALS: signals, __GPST: gpsTime };
if (EMIT) { writeFileSync(EMIT, JSON.stringify(GLOBALS)); process.exit(0); }
const html = readFileSync(join(root, 'src/index.html'), 'utf8')
  .replace('/*__PACK__*/', () => Object.entries(GLOBALS).map(([k, v]) => `window.${k}=${JSON.stringify(v)};`).join(''))
  .replace('/*__APP__*/', () => js)
  .replaceAll('みなとみらい 立体地図 3D', site?.title ?? 'みなとみらい 立体地図 3D').replace('MINATO MIRAI 21 · CITY &amp; STATION 3D MAP', site?.sub ?? 'MINATO MIRAI 21 · CITY &amp; STATION 3D MAP');
mkdirSync(join(root, OUTDIR), { recursive: true });
writeFileSync(join(root, OUTDIR, OUTFILE), html);
console.log(`${OUTDIR}/${OUTFILE}: ${(html.length / 1e6).toFixed(2)} MB (js ${(js.length / 1e3).toFixed(0)} KB, pack b64 ${(pack.length / 1e6).toFixed(2)} MB)`);
