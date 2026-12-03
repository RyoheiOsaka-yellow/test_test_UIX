// dist/index.html を生成: src/main.js を esbuild でバンドルし、data/minatomirai.pack を base64 で埋め込む。
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// 対象地区 (環境変数 MM_SITE)。既定は みなとみらい。宇都宮は data/utsunomiya を読み、dist/tochigi/index.html を出す
const SITE = process.env.MM_SITE || 'minatomirai';
const D = SITE === 'minatomirai' ? 'data' : `data/${SITE}`, PACK = SITE === 'minatomirai' ? 'minatomirai.pack' : 'city.pack', OUTDIR = SITE === 'minatomirai' ? 'dist' : (['utsunomiya', 'kanseki', 'green'].includes(SITE) ? 'dist/tochigi' : `dist/${SITE}`), OUTFILE = process.env.MM_OUTFILE || (SITE === 'kanseki' || SITE === 'green' ? `${SITE}.html` : 'index.html');   // MM_OUTFILE: 出力ファイル名の上書き (試作用)
const readJSON = (f, d = null) => { try { return JSON.parse(readFileSync(join(root, D, f), 'utf8')); } catch (e) { return d; } };
const site = SITE === 'minatomirai' ? null : readJSON('site.json', { name: SITE });   // アプリ側の地区設定 (題名・駅・視点など)
// 栃木の 3 エリア (utsunomiya / kanseki / green) は、人流の集計・試合日程・ライトライン・広域の地図を data/utsunomiya から共有する
const TOCHIGI = ['utsunomiya', 'kanseki', 'green'].includes(SITE), SH = TOCHIGI ? 'data/utsunomiya' : D;
const readShared = (f, d = null) => { try { return JSON.parse(readFileSync(join(root, SH, f), 'utf8')); } catch (e) { return d; } };
const gps = SITE === 'minatomirai' ? null : readShared('gps.json');
if (gps?.cores) {   // このエリアの中心部だけを残す
  gps.core = gps.cores[SITE] ?? gps.cores.utsunomiya; delete gps.cores;
  for (const v of Object.values(gps.venues)) { Object.assign(v.od, v.od.core[SITE] ?? v.od.core.utsunomiya); delete v.od.core; }
}
// 歩行者モデルの試合イベントを、位置情報データで較正する (ビルド時だけ。較正した値は完成物にだけ入り、リポジトリの site.json は変えない)
//   着く時刻: 試合日の時間帯別の来訪者から、同じ曜日区分の試合のない日の平均を引いた増分を、開始時刻からの相対時刻で集めて三角形にする
//   駅・停留場から歩く人数: 公式の入場者数の平均 × 増分のうち鉄道で来た人の割合
if (gps && site?.events) {
  const f32 = b => new Float32Array(new Uint8Array(Buffer.from(b, 'base64')).buffer), u16 = b => new Uint16Array(new Uint8Array(Buffer.from(b, 'base64')).buffer), N = gps.meta.days, cls = gps.cal.cls;
  for (const e of Object.values(site.events)) {
    const v = gps.venues[e.venue]; if (!v) continue; const games = gps.games.filter(g => g.v === e.venue && g.kickoff), gset = new Set([...(v.gameDays ?? []), ...(v.eventDays ?? [])]); if (games.length < 4) continue;
    const hour = u16(v.hour), daily = f32(v.daily), base = [0, 1, 2].map(c => { const o = new Float64Array(26); let n = 0; for (let i = 0; i < N; i++) if (cls[i] === c && !gset.has(i)) { for (let h = 0; h < 24; h++) o[h] += hour[i * 24 + h]; o[24] += daily[i]; o[25] += daily[2 * N + i]; n++; } return o.map(x => x / Math.max(1, n)); });
    const rel = new Float64Array(40); let up = 0, upRail = 0, att = 0, na = 0;   // 相対時刻 −7〜+3 時間を 15 分刻み
    for (const g of games) { const [kh, km] = g.kickoff.split(':').map(Number), K = kh + km / 60, b = base[cls[g.i]]; for (let h = 0; h < 24; h++) { const d = Math.max(0, hour[g.i * 24 + h] - b[h]); for (let q = 0; q < 4; q++) { const r = Math.floor((h + (q + 0.5) / 4 - K + 7) * 4); if (r >= 0 && r < 40) rel[r] += d / 4; } }
      up += Math.max(0, daily[g.i] - b[24]); upRail += Math.max(0, daily[2 * N + g.i] - b[25]); if (g.attendance) { att += g.attendance; na++; } }
    const tot = rel.reduce((a, x) => a + x, 0); if (!(tot > 0) || !(up > 0)) continue; let acc = 0, q05 = null, q95 = null, pk = 0; rel.forEach((x, r) => { if (x > rel[pk]) pk = r; acc += x; if (q05 == null && acc >= tot * 0.05) q05 = r; if (q95 == null && acc >= tot * 0.95) q95 = r; });
    const T = r => (r + 0.5) / 4 - 7, K = e.kick ?? e.arrive[2], rail = Math.min(0.9, upRail / up), people = Math.round((na ? att / na : e.people) * rail / 10) * 10, a0 = K + T(q05), a1 = Math.min(K + 0.1, K + T(pk)), a2 = Math.max(a1 + 0.25, Math.min(K + 0.5, K + T(q95)));
    Object.assign(e, { people, arrive: [+a0.toFixed(2), +a1.toFixed(2), +a2.toFixed(2)], n: `${e.title ?? e.n}（駅・停留場から歩く人 約 ${people.toLocaleString('ja-JP')} 人。到着の時刻と鉄道の割合は実測で較正）`, calib: { games: games.length, rail: +rail.toFixed(3), att: na ? Math.round(att / na) : null } });
    console.log(`  event ${e.venue}: people ${people} (rail ${(rail * 100).toFixed(1)}%), arrive ${e.arrive.join(' / ')}`);
  }
}
const lrt = TOCHIGI ? readShared('lrt.json') : null, lrtPublic = TOCHIGI ? readShared('lrt_public.json') : null;                    // 位置情報データの集計 (tools/gps_aggregate.py)
let wideMap = null; try { if (SITE !== 'minatomirai') wideMap = { img: 'data:image/jpeg;base64,' + readFileSync(join(root, SH, 'wide.jpg')).toString('base64'), meta: readShared('wide.json') }; } catch (e) { }   // 広域の下敷き地図 (tools/make_wide.py)
// 県全域の表示の下敷き (tools/make_pref_map.py) と集計 (tools/gps_pref.py)
let prefGeo = null; try { if (TOCHIGI) prefGeo = { geo: readShared('pref_geo.json'), maps: { inner: 'data:image/jpeg;base64,' + readFileSync(join(root, SH, 'pref_map.jpg')).toString('base64'), outer: 'data:image/jpeg;base64,' + readFileSync(join(root, SH, 'kanto_map.jpg')).toString('base64') } }; } catch (e) { }
let tourPub = null; { const t = TOCHIGI ? readShared('tourism.json') : null; if (t) tourPub = { stats: { survey: t.stats.survey, publisher: t.stats.publisher, year: t.stats.year, by_city: t.stats.by_city, pref_total: t.stats.pref_total, sources: t.stats.sources }, gateways: t.gateways.map(g => ({ n: g.n, kind: g.kind, lat: g.lat, lon: g.lon })) }; const b = readShared('bus_gtfs.json'); if (tourPub && b) tourPub.bus = { source: b.source, license: b.license, feeds: b.feeds, lines: b.lines }; }   // 県の観光統計と玄関口 (公開情報)
const result = await build({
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
const html = readFileSync(join(root, 'src/index.html'), 'utf8')
  .replace('/*__PACK__*/', () => `window.__PACK_B64=${JSON.stringify(pack)};window.__FLOORGUIDE=${JSON.stringify(guide)};window.__UNDERLAYS=${JSON.stringify(underlays)};window.__ZONES=${JSON.stringify(zones)};window.__GROUND=${JSON.stringify(ground)};window.__PEOPLE_CALIB=${JSON.stringify(peopleCalib)};window.__STATS=${JSON.stringify(stats)};window.__CORES=${JSON.stringify(cores)};window.__SITE=${JSON.stringify(site)};window.__GPS=${JSON.stringify(gps)};window.__WIDE=${JSON.stringify(wideMap)};window.__LRT=${JSON.stringify(lrt ? { pub: lrtPublic, tt: readShared('lrt_timetable.json') } : null)};window.__PUB=${JSON.stringify(TOCHIGI ? readShared('pub_stats.json') : null)};window.__GPSP=${JSON.stringify(TOCHIGI ? readShared('gps_pref.json') : null)};window.__PREFGEO=${JSON.stringify(prefGeo)};window.__TOUR=${JSON.stringify(tourPub)};window.__SIGNALS=${JSON.stringify(signals)};`)
  .replace('/*__APP__*/', () => js)
  .replaceAll('みなとみらい 立体地図 3D', site?.title ?? 'みなとみらい 立体地図 3D').replace('MINATO MIRAI 21 · CITY &amp; STATION 3D MAP', site?.sub ?? 'MINATO MIRAI 21 · CITY &amp; STATION 3D MAP');
mkdirSync(join(root, OUTDIR), { recursive: true });
writeFileSync(join(root, OUTDIR, OUTFILE), html);
console.log(`${OUTDIR}/${OUTFILE}: ${(html.length / 1e6).toFixed(2)} MB (js ${(js.length / 1e3).toFixed(0)} KB, pack b64 ${(pack.length / 1e6).toFixed(2)} MB)`);
