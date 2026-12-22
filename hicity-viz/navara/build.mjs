/* Navara版を「1つのHTMLファイル」にまとめるビルド。
   WASM・ワーカー・大気テクスチャ・データをgzip+base64で埋め込み、起動時に展開してblob URLで渡す。
   → サーバー不要。HTMLをダブルクリックするだけで開ける(地図タイルの取得にネット接続は必要)。
   使い方: node build.mjs [entry] [template] [out] */
import { build } from 'esbuild';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { dirname, basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const [entry = 'src/main.js', template = 'index.html', out = 'dist/HICity_Navara.html'] = process.argv.slice(2);
const assets = new Map();                       // name -> absolute path
const STUB = /spark\.module|opentype-/;         // 3Dガウシアン/3D文字は未使用なので同梱しない
const SKIP = /assets\/cloud\//;                 // 雲エフェクトは未使用
const MIME = { wasm: 'application/wasm', js: 'text/javascript', exr: 'application/octet-stream', bin: 'application/octet-stream', png: 'image/png', json: 'application/json' };

const inlineAssets = {
  name: 'inline-assets',
  setup(b) {
    b.onLoad({ filter: /@navaramap[\\/].*\.js$/ }, a => {
      if (STUB.test(basename(a.path))) return { contents: 'export default {};', loader: 'js' };
      let code = readFileSync(a.path, 'utf8');
      code = code.replace(/new URL\((["'])([^"']+\.(?:wasm|exr|bin|png|js))\1, import\.meta\.url\)/g, (m, q, rel) => {
        if (SKIP.test(rel)) return 'new URL("about:blank")';
        const name = basename(rel);
        assets.set(name, join(dirname(a.path), rel));
        return `new URL(globalThis.__asset(${JSON.stringify(name)}))`;
      });
      return { contents: code, loader: 'js' };
    });
  },
};

const r = await build({
  entryPoints: [resolve(entry)], bundle: true, minify: true, write: false, format: 'iife', target: 'es2022',
  plugins: [inlineAssets], logLevel: 'warning', define: { 'import.meta.url': 'location.href' }, charset: 'utf8',
  nodePaths: [join(HERE, 'node_modules')],
});
/* ワーカー内のWASM参照(self.location基準)は、親が作ったblob URLへ差し替える */
for (const [name, p] of [...assets]) if (name.endsWith('.js')) {
  const code = readFileSync(p, 'utf8');
  for (const m of code.matchAll(/new URL\(new URL\(`([^`]+\.wasm)`,self\.location\.href\)\.href,``\+self\.location\.href\)/g)) assets.set(m[1], join(dirname(p), m[1]));
}
const pack = {}; let raw = 0, packed = 0;
for (const [name, p] of assets) {
  let buf = readFileSync(p);
  if (name.endsWith('.js')) buf = Buffer.from(buf.toString('utf8')
    .replace(/new URL\(new URL\(`([^`]+\.wasm)`,self\.location\.href\)\.href,``\+self\.location\.href\)/g, (m, n) => `"@@${n}@@"`)
    .replace(/\/\/# sourceMappingURL=.*$/m, ''));
  const z = gzipSync(buf, { level: 9 }); raw += buf.length; packed += z.length;
  pack[name] = [MIME[name.split('.').pop()], z.toString('base64')];
}
/* 同一内容の重複(ハッシュ付き/なしの同じWASM)は1つにまとめる */
const seen = new Map();
for (const [n, v] of Object.entries(pack)) { if (seen.has(v[1])) pack[n] = [v[0], '=' + seen.get(v[1])]; else seen.set(v[1], n); }
const dataFile = join(HERE, 'data/city.json');
if (existsSync(dataFile)) pack['city.json'] = [MIME.json, gzipSync(readFileSync(dataFile), { level: 9 }).toString('base64')];

/* file:// ではワーカーが親のblob URLを読めないため、ワーカーから参照されるWASMはdata URLで渡す */
const boot = `(async()=>{const P=JSON.parse(document.getElementById('pack').textContent),U={},src=n=>P[n][1][0]==='='?P[n][1].slice(1):n;
const un=async b=>new Response(new Blob([Uint8Array.from(atob(b),c=>c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip')));
const durl=b=>new Promise((r,j)=>{const f=new FileReader();f.onload=()=>r(f.result);f.onerror=j;f.readAsDataURL(b)});
const D={},names=Object.keys(P),js=names.filter(n=>n.endsWith('.js')),bin=names.filter(n=>!n.endsWith('.js')&&n!=='city.json');
await Promise.all(bin.filter(n=>src(n)===n).map(async n=>{const b=new Blob([await (await un(P[n][1])).arrayBuffer()],{type:P[n][0]});if(/draco|worker/.test(n))D[n]=U[n]=await durl(b);else U[n]=URL.createObjectURL(b)}));
for(const n of bin)U[n]=U[src(n)];
for(const n of js){const s=(await (await un(P[n][1])).text()).replace(/@@([^@]+)@@/g,(m,w)=>U[w]);U[n]=URL.createObjectURL(new Blob([s],{type:P[n][0]}))}
if(P['city.json'])globalThis.__CITY=await (await un(P['city.json'][1])).json();
document.getElementById('pack').remove();globalThis.__asset=n=>{if(!U[n])throw Error('missing asset '+n);return U[n]};
const s=document.createElement('script');s.textContent=document.getElementById('app-src').textContent;document.body.appendChild(s)})().catch(e=>{console.error(e);const s=document.getElementById('status');if(s)s.textContent='起動に失敗しました: '+e.message});`;
const esc = s => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const html = readFileSync(template, 'utf8').replace('<!--APP-->', () =>
  `<script type="application/json" id="pack">${JSON.stringify(pack)}</script>\n<script type="text/plain" id="app-src">${esc(r.outputFiles[0].text)}</script>\n<script>${boot}</script>`);
mkdirSync(dirname(resolve(out)), { recursive: true });
writeFileSync(out, html);
console.log(`${out}: ${(html.length / 1e6).toFixed(1)}MB (assets ${(raw / 1e6).toFixed(1)}→${(packed / 1e6).toFixed(1)}MB gz) ${[...assets.keys()].join(' ')}`);
