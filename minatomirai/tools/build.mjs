// dist/index.html を生成: src/main.js を esbuild でバンドルし、data/minatomirai.pack を base64 で埋め込む。
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// 対象地区 (環境変数 MM_SITE)。既定は みなとみらい。宇都宮は data/utsunomiya を読み、dist/tochigi/index.html を出す
const SITE = process.env.MM_SITE || 'minatomirai';
const D = SITE === 'minatomirai' ? 'data' : `data/${SITE}`, PACK = SITE === 'minatomirai' ? 'minatomirai.pack' : 'city.pack', OUTDIR = SITE === 'minatomirai' ? 'dist' : (['utsunomiya', 'kanseki', 'green'].includes(SITE) ? 'dist/tochigi' : `dist/${SITE}`), OUTFILE = SITE === 'kanseki' || SITE === 'green' ? `${SITE}.html` : 'index.html';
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
const lrt = TOCHIGI ? readShared('lrt.json') : null, lrtPublic = TOCHIGI ? readShared('lrt_public.json') : null;                    // 位置情報データの集計 (tools/gps_aggregate.py)
let wideMap = null; try { if (SITE !== 'minatomirai') wideMap = { img: 'data:image/jpeg;base64,' + readFileSync(join(root, SH, 'wide.jpg')).toString('base64'), meta: readShared('wide.json') }; } catch (e) { }   // 広域の下敷き地図 (tools/make_wide.py)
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
  .replace('/*__PACK__*/', () => `window.__PACK_B64=${JSON.stringify(pack)};window.__FLOORGUIDE=${JSON.stringify(guide)};window.__UNDERLAYS=${JSON.stringify(underlays)};window.__ZONES=${JSON.stringify(zones)};window.__GROUND=${JSON.stringify(ground)};window.__PEOPLE_CALIB=${JSON.stringify(peopleCalib)};window.__STATS=${JSON.stringify(stats)};window.__CORES=${JSON.stringify(cores)};window.__SITE=${JSON.stringify(site)};window.__GPS=${JSON.stringify(gps)};window.__WIDE=${JSON.stringify(wideMap)};window.__LRT=${JSON.stringify(lrt ? { pub: lrtPublic } : null)};window.__PUB=${JSON.stringify(TOCHIGI ? readShared('pub_stats.json') : null)};window.__SIGNALS=${JSON.stringify(signals)};`)
  .replace('/*__APP__*/', () => js)
  .replaceAll('みなとみらい 立体地図 3D', site?.title ?? 'みなとみらい 立体地図 3D').replace('MINATO MIRAI 21 · CITY &amp; STATION 3D MAP', site?.sub ?? 'MINATO MIRAI 21 · CITY &amp; STATION 3D MAP');
mkdirSync(join(root, OUTDIR), { recursive: true });
writeFileSync(join(root, OUTDIR, OUTFILE), html);
console.log(`${OUTDIR}/${OUTFILE}: ${(html.length / 1e6).toFixed(2)} MB (js ${(js.length / 1e3).toFixed(0)} KB, pack b64 ${(pack.length / 1e6).toFixed(2)} MB)`);
