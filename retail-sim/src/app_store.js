/* =========================================================================
   店舗の見た目（什器・商品・人体・照明・ラベル）
   - 商品は形状別（ボトル/缶/袋/カップ/箱/おにぎり/弁当/雑誌…）の InstancedMesh。
     パッケージの絵柄は1枚のアトラスに描き、インスタンスごとにタイルを選ぶ
   - 置いた商品は PRODUCTS に残し、点群デジタルツインも同じ実体から生成する
   - 乱数は visRng を使い、行動シミュレーションの乱数列（rng）を消費しない
   ========================================================================= */
let visRng = mulberry32(5150);
let PRODUCTS = [];

/* ---------- 共有ジオメトリ／マテリアル（客が入れ替わるたびに作り直さない） ---------- */
const SHARED = {};
function shared(key, make) {
  if (!SHARED[key]) { SHARED[key] = make(); SHARED[key].userData.shared = true; }
  return SHARED[key];
}
function flatMat(hex) { return shared('m' + hex, () => new THREE.MeshLambertMaterial({ color: hex })); }

/* ---------- パッケージのアトラス ---------- */
const ATLAS_N = 13, TILE = 240;       // 最大169 SKU。絵柄は256基準で描いて縮める
let atlas = null;
function newAtlas() {
  const c = document.createElement('canvas');
  c.width = c.height = ATLAS_N * TILE;
  atlas = { c, ctx: c.getContext('2d'), map: {}, n: 0 };
}
function tileFor(key, paint) {
  if (atlas.map[key] == null) {
    const i = Math.min(atlas.n++, ATLAS_N * ATLAS_N - 1);
    const x = (i % ATLAS_N) * TILE, y = Math.floor(i / ATLAS_N) * TILE;
    const g = atlas.ctx;
    g.save(); g.beginPath(); g.rect(x, y, TILE, TILE); g.clip(); g.translate(x, y); g.scale(TILE / 256, TILE / 256);
    paint(g); g.restore();
    atlas.map[key] = i;
  }
  return atlas.map[key];
}
const JP = '"Hiragino Kaku Gothic ProN","Noto Sans JP","IPAGothic",sans-serif';
function fitText(g, txt, cx, cy, maxW, px, fill, weight) {
  g.font = `${weight || 800} ${px}px ${JP}`;
  const w = g.measureText(txt).width;
  if (w > maxW) g.font = `${weight || 800} ${Math.floor(px * maxW / w)}px ${JP}`;
  g.fillStyle = fill; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, cx, cy);
}
const css = h => '#' + h.toString(16).padStart(6, '0');
const T = 256;
/* 絵柄: v は下→上。canvas は上→下なので、上端が商品の天側になる */
const PAINT = {
  bottle: k => g => {           // キャップ / 首 / ラベル / 液色
    g.fillStyle = css(k.liquid); g.fillRect(0, 0, T, T);
    g.fillStyle = css(k.cap || 0xf4f6f8); g.fillRect(0, 0, T, T * 0.10);
    g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(T * 0.60, T * 0.12, T * 0.05, T * 0.86);
    g.fillStyle = css(k.label); g.fillRect(0, T * 0.40, T, T * 0.38);
    g.fillStyle = css(k.sub); g.fillRect(0, T * 0.40, T, T * 0.035); g.fillRect(0, T * 0.745, T, T * 0.035);
    fitText(g, k.text, T / 2, T * 0.58, T * 0.34, 62, css(k.ink || 0xffffff));
  },
  can: k => g => {
    g.fillStyle = css(k.label); g.fillRect(0, 0, T, T);
    g.fillStyle = '#c9ced4'; g.fillRect(0, 0, T, T * 0.06); g.fillRect(0, T * 0.95, T, T * 0.05);
    g.fillStyle = css(k.sub); g.beginPath(); g.ellipse(T / 2, T * 0.55, T * 0.17, T * 0.26, 0, 0, 7); g.fill();
    fitText(g, k.text, T / 2, T * 0.55, T * 0.30, 54, css(k.ink || 0xffffff));
  },
  box: k => g => {
    g.fillStyle = css(k.label); g.fillRect(0, 0, T, T);
    g.fillStyle = css(k.sub); g.beginPath(); g.moveTo(0, T); g.lineTo(0, T * 0.70); g.quadraticCurveTo(T / 2, T * 0.52, T, T * 0.74); g.lineTo(T, T); g.fill();
    g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(T * 0.09, T * 0.16, T * 0.82, T * 0.30);
    fitText(g, k.text, T / 2, T * 0.315, T * 0.74, 64, css(k.ink || k.label));
    g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.arc(T * 0.76, T * 0.78, T * 0.10, 0, 7); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 5; g.strokeRect(2, 2, T - 4, T - 4);
  },
  bag: k => g => {              // ピロー包装: 上下のシール＋中央ロゴ
    const gr = g.createLinearGradient(0, 0, T, 0);
    gr.addColorStop(0, 'rgba(0,0,0,.22)'); gr.addColorStop(0.3, 'rgba(255,255,255,.16)'); gr.addColorStop(0.7, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.24)');
    g.fillStyle = css(k.label); g.fillRect(0, 0, T, T);
    g.fillStyle = css(k.sub); g.beginPath(); g.ellipse(T / 2, T * 0.66, T * 0.34, T * 0.20, -0.2, 0, 7); g.fill();
    fitText(g, k.text, T / 2, T * 0.34, T * 0.80, 74, css(k.ink || 0xffffff), 900);
    g.fillStyle = gr; g.fillRect(0, 0, T, T);
    g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(0, 0, T, T * 0.06); g.fillRect(0, T * 0.94, T, T * 0.06);
  },
  cup: k => g => {
    g.fillStyle = css(k.label); g.fillRect(0, 0, T, T);
    g.fillStyle = '#f7f4ee'; g.fillRect(0, 0, T, T * 0.09);
    g.fillStyle = css(k.sub); g.fillRect(0, T * 0.70, T, T * 0.16);
    fitText(g, k.text, T / 2, T * 0.42, T * 0.32, 60, css(k.ink || 0xffffff), 900);
    g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(0, T * 0.90, T, T * 0.03);
  },
  onigiri: k => g => {
    g.fillStyle = '#fbfaf5'; g.fillRect(0, 0, T, T);
    g.fillStyle = '#1f2a22'; g.fillRect(T * 0.18, T * 0.52, T * 0.64, T * 0.48);
    g.fillStyle = css(k.label); g.fillRect(T * 0.27, T * 0.42, T * 0.46, T * 0.26);
    fitText(g, k.text, T / 2, T * 0.555, T * 0.40, 52, '#fff', 900);
  },
  sand: k => g => {             // 三角サンド: 断面
    g.fillStyle = '#f6e7c6'; g.fillRect(0, 0, T, T);
    [['#7fb24a', .30], ['#f3d35a', .42], [css(k.label), .54]].forEach(([c, y]) => { g.fillStyle = c; g.fillRect(0, T * y, T, T * 0.10); });
    g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(T * 0.2, T * 0.76, T * 0.6, T * 0.17);
    fitText(g, k.text, T / 2, T * 0.845, T * 0.56, 38, css(k.ink || 0x5a3b1c));
  },
  tray: k => g => {             // 上3/4=天面（中身）、下1/4=側面
    g.fillStyle = css(k.tray || 0x23282d); g.fillRect(0, 0, T, T);
    const P = 10, H0 = T * 0.75, r = mulberry32((k.seed || 7) * 97);
    if (k.style === 'bento') {
      g.fillStyle = '#fbfaf4'; g.fillRect(P, P, T * 0.42, H0 - P * 2);
      g.fillStyle = '#c2453a'; g.beginPath(); g.arc(P + T * 0.21, H0 / 2, 13, 0, 7); g.fill();
      const cols = k.food;
      for (let i = 0; i < 4; i++) { g.fillStyle = css(cols[i % cols.length]); g.fillRect(T * 0.50 + (i % 2) * T * 0.24, P + Math.floor(i / 2) * (H0 / 2 - 4), T * 0.21, H0 / 2 - P * 1.4); }
    } else {
      for (let i = 0; i < 26; i++) {
        g.fillStyle = css(k.food[i % k.food.length]);
        g.beginPath(); g.ellipse(P * 2 + r() * (T - P * 4), P * 2 + r() * (H0 - P * 4), 17 + r() * 14, 12 + r() * 9, r() * 3, 0, 7); g.fill();
      }
    }
    g.fillStyle = 'rgba(255,255,255,.16)'; g.beginPath(); g.moveTo(T * .1, 0); g.lineTo(T * .34, 0); g.lineTo(T * .12, H0); g.lineTo(0, H0); g.lineTo(0, T * .3); g.fill();
    if (k.text) { g.fillStyle = '#fff'; g.fillRect(T * 0.55, H0 * 0.66, T * 0.40, H0 * 0.26); fitText(g, k.text, T * 0.75, H0 * 0.79, T * 0.36, 34, '#2b2b2b'); }
  },
  mag: k => g => {
    const gr = g.createLinearGradient(0, 0, T, T);
    gr.addColorStop(0, css(k.label)); gr.addColorStop(1, css(k.sub)); g.fillStyle = gr; g.fillRect(0, 0, T, T);
    g.fillStyle = 'rgba(255,255,255,.30)'; g.beginPath(); g.arc(T * 0.56, T * 0.50, T * 0.17, 0, 7); g.fill();
    g.beginPath(); g.ellipse(T * 0.56, T * 0.92, T * 0.30, T * 0.26, 0, 0, 7); g.fill();
    fitText(g, k.text, T / 2, T * 0.14, T * 0.92, 76, '#fff', 900);
    g.fillStyle = 'rgba(255,255,255,.85)'; for (let i = 0; i < 4; i++) g.fillRect(T * 0.06, T * (0.34 + i * 0.09), T * (0.26 - (i % 2) * 0.08), T * 0.035);
  },
  gift: k => g => {
    g.fillStyle = css(k.label); g.fillRect(0, 0, T, T);
    g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = 3;
    for (let i = -T; i < T; i += 26) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + T, T); g.stroke(); }
    g.fillStyle = css(k.sub); g.fillRect(T * 0.43, 0, T * 0.14, T); g.fillRect(0, T * 0.44, T, T * 0.12);
    g.fillStyle = '#fffdf6'; g.fillRect(T * 0.30, T * 0.34, T * 0.40, T * 0.32);
    fitText(g, k.text, T / 2, T * 0.50, T * 0.36, 44, css(k.ink || 0x5a3b1c));
  },
  bun: k => g => {
    const gr = g.createLinearGradient(0, 0, 0, T);
    gr.addColorStop(0, css(k.label)); gr.addColorStop(1, css(k.sub)); g.fillStyle = gr; g.fillRect(0, 0, T, T);
    const r = mulberry32(31); g.fillStyle = 'rgba(255,244,214,.55)';
    for (let i = 0; i < 40; i++) g.fillRect(r() * T, r() * T * 0.5, 7, 4);
  },
};

/* ---------- 形状（いずれも底面中心が原点・1×1×1に正規化） ---------- */
function lathe(pts, seg) {
  // phiStart=π で、絵柄の中央(u=0.5)が正面 +z を向く
  return new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg, Math.PI, Math.PI * 2);
}
function latheV(geo) {          // v を高さに合わせ直す（LatheGeometry の v は点の番号順）
  const p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setY(i, clamp(p.getY(i), 0.004, 0.996));
  return geo;
}
const SHAPES = {
  bottle: () => latheV(lathe([[.5, 0], [.5, .62], [.24, .84], [.25, 1], [0, 1]], 9)),
  can: () => latheV(lathe([[.45, 0], [.5, .05], [.5, .95], [0, 1]], 10)),
  cup: () => latheV(lathe([[.37, 0], [.48, .90], [.5, .92], [.5, 1], [0, 1]], 10)),
  box: () => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
  tray: () => {
    const g = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, i >= 8 && i < 12 ? 0.25 + uv.getY(i) * 0.75 : uv.getY(i) * 0.22);
    return g;
  },
  bag: () => {
    const n = 4, pos = [], uv = [], idx = [];
    [1, -1].forEach(side => {
      const base = pos.length / 3;
      for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
        const u = i / n, v = j / n, a = 1 - Math.pow(2 * u - 1, 4), b = 1 - Math.pow(2 * v - 1, 4);
        pos.push((u - 0.5) * (0.93 + 0.07 * Math.abs(2 * v - 1)), v, side * 0.5 * a * b); uv.push(side > 0 ? u : 1 - u, v);
      }
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const a = base + j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
        side > 0 ? idx.push(a, b, d, a, d, c) : idx.push(a, d, b, a, c, d);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  },
  tri: () => {                  // 三角柱（おにぎり・サンド）
    const s = new THREE.Shape(); s.moveTo(-.42, 0); s.quadraticCurveTo(-.5, 0, -.46, .1); s.lineTo(-.08, .94); s.quadraticCurveTo(0, 1.05, .08, .94); s.lineTo(.46, .1); s.quadraticCurveTo(.5, 0, .42, 0);
    const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false, curveSegments: 4 }).translate(0, 0, -.5);
    const p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, clamp(p.getX(i) + .5, .01, .99), clamp(p.getY(i), .01, .99));
    return g;
  },
  bun: () => new THREE.SphereGeometry(0.5, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62).translate(0, 0.18, 0),
};
SHAPES.mag = SHAPES.box; SHAPES.gift = SHAPES.box; SHAPES.onigiri = SHAPES.tri; SHAPES.sand = SHAPES.tri;

/* ---------- 商品マスタ（架空のSKU）。sz = [幅, 高さ, 奥行] m ---------- */
const P = (shape, text, label, sub, sz, o) => Object.assign({ shape, text, label, sub, sz }, o);
const B5 = [.068, .215, .068], B2 = [.105, .31, .09], CAN = [.066, .122, .066], CAN5 = [.066, .168, .066];
const PLAN = {
  chill: [
    [P('tray', 'から揚げ', 0, 0, [.24, .055, .19], { style: 'bento', food: [0xb9722e, 0x6ca23c, 0xe6b93c, 0xb9722e], seed: 1 }), P('tray', '幕の内', 0, 0, [.24, .055, .19], { style: 'bento', food: [0xd98f5a, 0x7fae46, 0xc94f3b, 0xe9c95a], seed: 2 }), P('tray', '焼肉', 0, 0, [.24, .055, .19], { style: 'bento', food: [0x7a4526, 0x8f5a30, 0x6ca23c, 0xd85c3e], seed: 3 })],
    [P('tray', '冷し中華', 0, 0, [.19, .07, .19], { food: [0xeccb5a, 0x78ad47, 0xd9533f, 0xf0dc8c], seed: 4, tray: 0x30383f }), P('tray', 'パスタ', 0, 0, [.19, .07, .19], { food: [0xd5622f, 0xe7bd62, 0x9b3a22], seed: 5 }), P('tray', 'サラダ', 0, 0, [.17, .075, .17], { food: [0x7fb54c, 0x9ccb62, 0xd9443a, 0xf1e3a0], seed: 6, tray: 0xdfe8ea })],
    [P('sand', 'たまご', 0xf3cf52, 0, [.15, .15, .07]), P('sand', 'ハム', 0xe79a94, 0, [.15, .15, .07]), P('sand', 'カツ', 0x9a5a2a, 0, [.15, .15, .07])],
    [P('onigiri', '鮭', 0xe2703a, 0, [.105, .11, .035]), P('onigiri', '梅', 0xc23b4b, 0, [.105, .11, .035]), P('onigiri', '昆布', 0x3d6b4a, 0, [.105, .11, .035]), P('onigiri', 'ツナ', 0x2f6fb0, 0, [.105, .11, .035])],
  ],
  drink: [
    [P('bottle', '天然水', 0x3f8fd0, 0xffffff, B2, { liquid: 0xd6e8f2 }), P('bottle', '緑茶', 0x2f7d46, 0xe8dfb0, B2, { liquid: 0x9bb35a, cap: 0x2f7d46 }), P('bottle', '麦茶', 0xb5472f, 0xf0d9a0, B2, { liquid: 0x8a4e22, cap: 0xb5472f })],
    [P('bottle', '緑茶', 0x2f7d46, 0xe8dfb0, B5, { liquid: 0x9bb35a }), P('bottle', '烏龍', 0x7a3b22, 0xd9a65a, B5, { liquid: 0x8f5526 }), P('bottle', '天然水', 0x3f8fd0, 0xffffff, B5, { liquid: 0xd6e8f2 }), P('bottle', '麦茶', 0xb5472f, 0xf0d9a0, B5, { liquid: 0x8a4e22 })],
    [P('bottle', 'COLA', 0xb3202c, 0xffffff, B5, { liquid: 0x2a1614, cap: 0xb3202c }), P('bottle', 'SPORT', 0x2456a6, 0xffffff, B5, { liquid: 0xe9eef0, cap: 0x2456a6 }), P('bottle', 'オレンジ', 0xe88a1e, 0xffffff, B5, { liquid: 0xf0a63a, cap: 0xe88a1e }), P('bottle', 'レモン', 0xe8c81e, 0x3a8f4a, B5, { liquid: 0xf0e59a, ink: 0x2d5b2f })],
    [P('can', '微糖', 0x26303c, 0xb48a3c, CAN5), P('can', 'カフェ', 0x8a5a33, 0xf0e2c8, CAN5, { ink: 0x5a3517 }), P('can', 'BLACK', 0x15181c, 0x7d868f, CAN5), P('can', 'ENERGY', 0x1c6b52, 0x9ad14b, CAN5)],
  ],
  frozen: [
    [P('bag', '餃子', 0xc7402f, 0xf0d9a0, [.24, .27, .07]), P('bag', '枝豆', 0x3f8a3c, 0xb8d977, [.22, .26, .06]), P('bag', '炒飯', 0xd98a22, 0xf4e3b0, [.22, .27, .06])],
    [P('bag', 'うどん', 0x2d5fa0, 0xf5efe0, [.22, .25, .06]), P('box', 'グラタン', 0xc9562c, 0xf0cf7a, [.18, .13, .05]), P('bag', '唐揚げ', 0xa8622a, 0xf0c67a, [.22, .26, .07])],
    [P('cup', 'バニラ', 0xf0e2b8, 0x9a7a3c, [.09, .085, .09], { ink: 0x6a4a1c }), P('cup', '抹茶', 0x6f9a46, 0x3d5f2a, [.09, .085, .09]), P('cup', 'いちご', 0xe58aa2, 0xb23a58, [.09, .085, .09])],
    [P('box', 'アイスバー', 0x3aa0c8, 0xffffff, [.17, .12, .06]), P('box', 'チョコ', 0x5a321c, 0xd9a65a, [.17, .12, .06]), P('box', 'シャーベット', 0x7cc3a0, 0xf4f0d0, [.17, .12, .06])],
  ],
  daily: [
    [P('box', 'ティッシュ', 0x8fc0dd, 0xffffff, [.24, .11, .11]), P('bag', 'トイレ紙', 0xb9d6c6, 0xffffff, [.24, .28, .12], { ink: 0x3f6d58 })],
    [P('bottle', '洗剤', 0x2f86c4, 0xffffff, [.10, .25, .07], { liquid: 0x6fb6e0 }), P('bottle', '柔軟剤', 0xd993b4, 0xffffff, [.10, .25, .07], { liquid: 0xf0c5d8 }), P('bag', '詰替', 0x66b0a0, 0xffffff, [.13, .22, .05])],
    [P('bottle', '髪', 0x6b57a5, 0xe5dff2, [.07, .20, .06], { liquid: 0xb3a6d8 }), P('bottle', '手', 0x55a88e, 0xffffff, [.07, .17, .06], { liquid: 0xcfe9df }), P('box', '歯みがき', 0x2f6fb0, 0xffffff, [.17, .05, .05])],
    [P('box', 'マスク', 0xffffff, 0x7fb4d8, [.17, .09, .09], { ink: 0x3a6f9a }), P('box', '絆創膏', 0xd9a878, 0xffffff, [.09, .12, .04]), P('box', '電池', 0x2f343a, 0xd6a432, [.09, .13, .03])],
  ],
  mag: [
    [P('mag', '週刊', 0xb3343a, 0x3a1c28, [.21, .28, .012]), P('mag', '旅', 0x2f86a8, 0xd9b45a, [.21, .28, .012]), P('mag', '料理', 0xd98a3c, 0x8a3a22, [.21, .28, .012])],
    [P('mag', 'STYLE', 0x9a8ab8, 0xe5c4cf, [.21, .28, .012]), P('mag', '経済', 0x24405f, 0x7a94ad, [.21, .28, .012]), P('mag', 'GAME', 0x4b2f86, 0x2fa8b0, [.21, .28, .012])],
    [P('mag', '漫画', 0xe0c02c, 0xc2452f, [.19, .26, .03]), P('mag', '趣味', 0x3f7a4c, 0xb8c96a, [.21, .28, .012]), P('mag', '新書', 0xe9e4d6, 0xa9a08a, [.13, .19, .02])],
  ],
  bread: [
    [P('bag', '食パン', 0xe5c48a, 0xb5472f, [.15, .22, .11], { ink: 0x7a3f1c }), P('bag', 'ロール', 0xd9a35a, 0xf5e6c0, [.20, .15, .10], { ink: 0x7a3f1c })],
    [P('bag', 'あん', 0x9a5a34, 0xe8c79a, [.12, .10, .08]), P('bag', 'メロン', 0xcfcf6a, 0x7a9a3c, [.12, .10, .08], { ink: 0x4c6a22 }), P('bag', 'カレー', 0xc7742a, 0x8a3a1c, [.12, .10, .08])],
    [P('cup', 'プリン', 0xf0cf6a, 0x7a3f1c, [.085, .09, .085], { ink: 0x7a3f1c }), P('cup', 'ムース', 0xe9b8c6, 0xb23a58, [.085, .09, .085]), P('tray', 'ケーキ', 0, 0, [.12, .06, .12], { food: [0xfaf3e4, 0xe04a50, 0xf7e6c8], seed: 8, tray: 0xf0ece4 })],
    [P('bag', 'クッキー', 0xc99a5a, 0x6a3a1c, [.13, .16, .05]), P('bag', 'ドーナツ', 0xe5a4b8, 0xffffff, [.12, .12, .06]), P('bag', 'ワッフル', 0xe2b34c, 0x9a5a22, [.13, .14, .05])],
  ],
  g1L: [
    [P('bag', 'お徳用', 0xc8402f, 0xf4dc8a, [.23, .28, .10]), P('bag', '煎餅', 0x8a4a26, 0xf0d9a0, [.22, .27, .09])],
    [P('box', 'チョコ', 0x5a321c, 0xd9a65a, [.10, .17, .03]), P('box', 'ビスケ', 0xe0a83c, 0xb33a2a, [.10, .17, .04]), P('box', 'いちご', 0xd9506e, 0xffffff, [.10, .17, .03]), P('box', '抹茶', 0x5f8a3c, 0xe8e2b8, [.10, .17, .03])],
    [P('bag', 'グミ', 0x7fc04a, 0xf6f0a0, [.10, .16, .03]), P('bag', 'のど飴', 0xe2a02c, 0xffffff, [.11, .16, .03]), P('bag', 'ラムネ', 0x4aa6d9, 0xffffff, [.10, .16, .03]), P('bag', 'ソーダ', 0x3a6fc0, 0xbfe4f5, [.10, .16, .03])],
    [P('box', 'ガム', 0x2f9a78, 0xffffff, [.05, .11, .03]), P('box', 'ミント', 0x2456a6, 0xbfe4f5, [.05, .11, .03]), P('box', 'キャラメル', 0xe5c04a, 0x8a4a26, [.07, .10, .03])],
  ],
  g1R: [
    [P('bag', 'BIG塩', 0xe6d8a8, 0x2f7fc0, [.24, .30, .11], { ink: 0x1f5f98 }), P('bag', 'BIG海苔', 0x2f5f42, 0xe0c25a, [.24, .30, .11])],
    [P('bag', 'うすしお', 0xe0c23c, 0xc23b2f, [.18, .25, .08], { ink: 0xa52a22 }), P('bag', 'コンソメ', 0xb5542a, 0xf4dc8a, [.18, .25, .08]), P('bag', 'のり塩', 0x3f8a4c, 0xf0ecc0, [.18, .25, .08])],
    [P('bag', 'コーン', 0xe89a22, 0x5a8a2c, [.17, .24, .08]), P('bag', 'チーズ', 0xe8b41c, 0xc9502c, [.17, .24, .08]), P('bag', 'えび', 0xd9604a, 0xf6d6b8, [.17, .24, .08])],
    [P('bag', 'ナッツ', 0x6a4a2c, 0xe0b46a, [.12, .17, .04]), P('bag', 'いか', 0xc9b48a, 0x7a3a2c, [.12, .17, .03]), P('bag', '柿の種', 0xd9702c, 0x3a2a1c, [.13, .17, .04])],
  ],
  g2L: [
    [P('cup', '大盛', 0xb3202c, 0xf0c23c, [.14, .115, .14]), P('cup', '焼そば', 0x3a2a22, 0xe0902c, [.15, .10, .15])],
    [P('cup', '醤油', 0xc23b2f, 0xf6ead0, [.098, .108, .098]), P('cup', 'カレー', 0xd9942c, 0x7a3f1c, [.098, .108, .098]), P('cup', '海鮮', 0x2f7fc0, 0xffffff, [.098, .108, .098])],
    [P('cup', '味噌', 0xb5702c, 0xf6ead0, [.098, .108, .098]), P('cup', '豚骨', 0xf0e6cf, 0xb3202c, [.098, .108, .098], { ink: 0x9a1c22 }), P('cup', '辛', 0x9a1c22, 0x1c1c1c, [.098, .108, .098])],
    [P('cup', 'そば', 0x4a6a3c, 0xe8dfb0, [.13, .085, .13]), P('cup', 'うどん', 0xd9c08a, 0xb5472f, [.13, .085, .13], { ink: 0x8a3a1c }), P('cup', '春雨', 0x7fb48a, 0xffffff, [.098, .108, .098])],
  ],
  g2R: [
    [P('bag', '米', 0xf4f0e2, 0xc23b2f, [.24, .30, .10], { ink: 0x9a1c22 }), P('bag', '小麦粉', 0xe9e2cf, 0x2f6fb0, [.16, .24, .07], { ink: 0x24507f })],
    [P('box', 'カレー', 0xc2702a, 0x6a2a1c, [.13, .18, .03]), P('box', 'シチュー', 0xe9dcb0, 0xd9803c, [.13, .18, .03], { ink: 0x8a4a22 }), P('box', '丼', 0x8a2f26, 0xf0d28a, [.13, .18, .03])],
    [P('can', 'ツナ', 0x2f6fb0, 0xf0e6cf, [.085, .045, .085], { ink: 0x24507f }), P('can', 'さば', 0x24405f, 0xc9d4dc, [.075, .10, .075], { ink: 0x24405f }), P('can', 'コーン', 0xe5b82c, 0x3f8a3c, [.075, .10, .075])],
    [P('bottle', '醤油', 0xb3202c, 0xffffff, [.065, .21, .065], { liquid: 0x2a1410, cap: 0xb3202c }), P('bottle', 'ソース', 0x24405f, 0xf0c23c, [.065, .21, .065], { liquid: 0x3a1c14 }), P('bottle', 'ポン酢', 0xe0a02c, 0x3f7a3c, [.065, .21, .065], { liquid: 0x9a5a22 })],
  ],
  g3L: [
    [P('box', '6缶', 0xd9b45a, 0x24405f, [.20, .17, .13]), P('box', '6缶', 0xb3202c, 0xf0e6cf, [.20, .17, .13])],
    [P('can', '生', 0xe6dfc8, 0xc9982c, CAN5, { ink: 0xffffff }), P('can', '黒', 0x15181c, 0xc9982c, CAN5), P('can', 'LAGER', 0x24507f, 0xe6dfc8, CAN5, { ink: 0x24507f })],
    [P('can', 'レモン', 0xe8d23c, 0x3f8a3c, CAN5), P('can', '梅', 0xc9607a, 0xf6dfe4, CAN5, { ink: 0x9a2f4a }), P('can', 'ハイ', 0xb8862c, 0x2a1c14, CAN5), P('can', 'ぶどう', 0x5a3a86, 0xd6c4e6, CAN5)],
    [P('bottle', '赤', 0x7a1c2c, 0xe6d9b8, [.075, .29, .075], { liquid: 0x2a0f16, cap: 0x5a1420 }), P('bottle', '白', 0xeee6cc, 0x8a9a4c, [.075, .29, .075], { liquid: 0x9aa65a, ink: 0x5a6a2c }), P('bottle', '酒', 0xf4f0e6, 0x24405f, [.075, .29, .075], { liquid: 0x4a7a6a, ink: 0x1c1c1c })],
  ],
  g3R: [
    [P('box', 'プロテイン', 0x24282e, 0xd9502c, [.16, .25, .10]), P('box', '青汁', 0x3f7a3c, 0xb8d977, [.16, .20, .08])],
    [P('bottle', '乳液', 0xf0e2e0, 0xc98a94, [.055, .15, .045], { liquid: 0xfaf4f2, ink: 0x9a4a5a }), P('bottle', '化粧水', 0x8ab8d0, 0xffffff, [.055, .17, .045], { liquid: 0xd8ecf4 }), P('box', 'パック', 0xe9b8c6, 0xffffff, [.12, .15, .03])],
    [P('bag', 'ビタC', 0xe8c01c, 0xf4f0d0, [.09, .14, .02]), P('bag', '鉄', 0xb3343a, 0xf0d2d0, [.09, .14, .02]), P('bag', '亜鉛', 0x3a6fa8, 0xd0e0f0, [.09, .14, .02]), P('bag', 'DHA', 0x2a5f7f, 0x9ad0e0, [.09, .14, .02])],
    [P('bottle', '栄養', 0x9a5a1c, 0xf0c23c, [.045, .12, .045], { liquid: 0x5a2f14 }), P('bottle', 'V', 0xc9a22c, 0x8a1c22, [.045, .12, .045], { liquid: 0x6a3a14 })],
  ],
  endG2: [0, 1, 2, 3].map(i => [P('bag', 'グミX', i % 2 ? 0xe0559a : 0xd53f86, i % 2 ? 0xffd9ec : 0xf7e04a, [.12, .19, .045]), P('bag', i % 2 ? '桃X' : '葡萄X', i % 2 ? 0xf08aa8 : 0x7a4ab0, 0xffffff, [.12, .19, .045])]),
  hot: [[P('tray', '', 0, 0, [.24, .07, .22], { food: [0xb5702c, 0xd9943c, 0x8a4e1c], seed: 21, tray: 0xb8bec4 }), P('tray', '', 0, 0, [.24, .07, .22], { food: [0x7a3f1c, 0xa55a26, 0xd9a35a], seed: 22, tray: 0xb8bec4 }), P('tray', '', 0, 0, [.24, .07, .22], { food: [0xf0e2c0, 0xe5cf9a, 0xfaf4e2], seed: 23, tray: 0xb8bec4 })]],
  /* 百貨店 */
  patisserie: [
    [P('gift', '焼菓子', 0x2f4a6a, 0xd9b45a, [.30, .10, .22]), P('gift', 'サブレ', 0x9a2f3a, 0xe8d29a, [.30, .10, .22])],
    [P('gift', 'ショコラ', 0x3f241c, 0xc9a25a, [.24, .09, .18]), P('gift', 'フィナ', 0xe6d3b0, 0x9a6a3a, [.24, .09, .18])],
    [P('gift', '缶', 0xc9708a, 0xf4e6d0, [.18, .12, .18]), P('gift', '限定', 0x5f8a7c, 0xf0e2b8, [.18, .12, .18])],
    [P('gift', '小箱', 0x7a5a9a, 0xf0e2b8, [.13, .13, .13]), P('gift', '季節', 0xd98a5a, 0xfff4e0, [.13, .13, .13])],
  ],
  wagashi: [
    [P('gift', '羊羹', 0x3a2430, 0xb8923c, [.30, .08, .16]), P('gift', '最中', 0xb8925a, 0x5a2f1c, [.30, .08, .16])],
    [P('gift', '煎餅', 0xc9a87a, 0x7a2f26, [.24, .11, .20]), P('gift', '餅', 0xe9ddd0, 0x8a5a6a, [.24, .09, .18])],
    [P('gift', '栗', 0x7a4a26, 0xe0b45a, [.18, .10, .16]), P('gift', '抹茶', 0x4f6a3a, 0xd9d2a0, [.18, .10, .16])],
    [P('gift', '干菓子', 0xd6a4b0, 0xfaf4ea, [.14, .09, .14]), P('gift', '柚子', 0xd9b83c, 0x4f6a3a, [.14, .09, .14])],
  ],
  bakery: [
    [P('bun', '', 0xb5702c, 0xe0b06a, [.26, .16, .16]), P('bun', '', 0x8a4e22, 0xc98a44, [.30, .15, .14])],
    [P('bun', '', 0xc98a3c, 0xeac98a, [.13, .11, .11]), P('bun', '', 0x9a5a26, 0xd9a35a, [.14, .10, .12])],
    [P('bun', '', 0xe0b45a, 0xf4e0b0, [.12, .10, .12]), P('bun', '', 0x6a3a1c, 0xa8703c, [.12, .10, .12])],
    [P('bag', '食パン', 0xeee0c4, 0xb5702c, [.15, .22, .12], { ink: 0x6a3f1c }), P('bag', '胡桃', 0xc9a878, 0x5a341c, [.15, .20, .11], { ink: 0x4a2a14 })],
  ],
  fish: [0, 1, 2, 3].map(i => [P('tray', '鮪', 0, 0, [.22, .045, .15], { food: [0xc23b40, 0xa82a34, 0xd95a5a], seed: 31 + i, tray: 0xeef2f4 }), P('tray', '鮭', 0, 0, [.22, .045, .15], { food: [0xe8804a, 0xf0a070, 0xd96a38], seed: 41 + i, tray: 0xeef2f4 }), P('tray', '帆立', 0, 0, [.20, .045, .15], { food: [0xf4ecd8, 0xe8d8b8, 0xfaf6ea], seed: 51 + i, tray: 0x24405f })].slice(0, i < 2 ? 3 : 2)),
  meat: [0, 1, 2, 3].map(i => [P('tray', '和牛', 0, 0, [.22, .045, .16], { food: [0xb8383f, 0xf0d6d0, 0x9a2a30], seed: 61 + i, tray: 0x15181c }), P('tray', '豚', 0, 0, [.22, .045, .16], { food: [0xe8a4a0, 0xf6dcd6, 0xd98a88], seed: 71 + i, tray: 0xeef2f4 })]),
  wine: [0, 1, 2, 3].map(i => [P('bottle', '赤', 0xeee6d0, 0x7a1c2c, [.08, .31, .08], { liquid: 0x1f1418, cap: 0x7a1c2c, ink: 0x5a1420 }), P('bottle', '白', 0xf4f0e2, 0x9a8a3c, [.08, .31, .08], { liquid: 0x8a9a50, cap: 0xc9b45a, ink: 0x4a4a1c }), P('bottle', '泡', 0x24282e, 0xc9a22c, [.085, .32, .085], { liquid: 0x2f4a34, cap: 0xc9a22c })].slice(i % 2, 3)),
  tea: [
    [P('gift', '茶葉', 0x2f4f3a, 0xd9c27a, [.24, .12, .18]), P('gift', '珈琲', 0x3f281c, 0xd9a65a, [.24, .12, .18])],
    [P('can', 'EARL', 0x24405f, 0xe6d9b8, [.09, .14, .09], { ink: 0x24405f }), P('can', 'ASSAM', 0x8a3a26, 0xe6d9b8, [.09, .14, .09], { ink: 0x8a3a26 }), P('can', 'MILK', 0xd9c49a, 0x7a4a26, [.09, .14, .09])],
    [P('bag', '深煎', 0x2a1c16, 0xc98a3c, [.11, .20, .07]), P('bag', '浅煎', 0xc9a27a, 0x5a341c, [.11, .20, .07]), P('bag', '中煎', 0x7a5236, 0xe8d2a0, [.11, .20, .07])],
    [P('gift', 'セット', 0x9a7ab0, 0xf4ecd8, [.16, .12, .14]), P('gift', '蜂蜜', 0xd9a02c, 0xfff4d8, [.16, .12, .14])],
  ],
  deli: [[0xd9702c, 0x7fae46, 0xe6c25a, 81], [0x8a4e22, 0xc98a3c, 0x5f8a3c, 82], [0xd94a3a, 0xf0dc9a, 0x6ca23c, 83]],
  cheese: [[0xf0cf6a, 0xe5b23c, 0xfaf0c8, 84], [0xfaf4e6, 0xe9dcc0, 0x8aa0b0, 85], [0xd98a3c, 0xf0cf6a, 0x7a2f22, 86]],
  tsukudani: [[0x4a2f1c, 0x6a4526, 0x3a2414, 87], [0x5a6a2c, 0x7a8a3c, 0x3f4a1c, 88], [0xb5542a, 0x8a3a1c, 0xd98a4a, 89]],
  grocery: [[0xc23b2f, 0xe5a02c, 0x5f8a3c, 90], [0xd9b45a, 0x9a6a2c, 0xf0e0b0, 91], [0x3f6a3c, 0x8aa84a, 0x24402a, 92]],
  salad: [[0x7fb54c, 0x9ccb62, 0xd9443a, 93], [0xf0a02c, 0xe5d23c, 0xd94a5a, 94], [0x5f9a3c, 0xb8d977, 0xf4ecc8, 95]],
  bento: [[0xf4ecd8, 0xe8704a, 0x2a2f24, 96], [0xc23b40, 0xf6f2e6, 0xe8a04a, 97], [0xb5702c, 0xf6f2e6, 0x7fae46, 98]],
  kashi: [[0xe9b8c6, 0xf7e6c8, 0xb23a58, 99], [0x5a321c, 0x8a5230, 0xf0e0c0, 100], [0xe0b45a, 0xf4e4b8, 0x9a5a22, 101]],
  meika: [[0xd9b87a, 0xf0e2c0, 0x8a5a2c, 102], [0x6a8a4a, 0xd9d2a0, 0x3f5a2c, 103], [0xc9708a, 0xf4e0e4, 0x8a3a52, 104]],
  promoDais: [[0xf0a0c3, 0xffffff, 0xd5519a, 105], [0xe0559a, 0xf7e04a, 0xffe4f0, 106], [0xffd0e4, 0xc23b7a, 0xfff6fa, 107]],
};
['deli', 'cheese', 'tsukudani', 'grocery', 'salad', 'bento', 'kashi', 'meika', 'promoDais'].forEach(k => {
  PLAN[k] = [PLAN[k].map(r => P('tray', '', 0, 0, [.34, .06, .26], { food: r.slice(0, 3), seed: r[3], tray: k === 'promoDais' ? 0xfdeaf3 : 0xf2efe8 }))];
});

/* 段の棚板の高さ（床上 m）。視線の段（30/75/115/155cm）と商品中心がおおむね一致する */
function boardsOf(s) {
  const n = s.id === 'mag' ? 3 : 4, y0 = 0.16, step = (s.size[1] - y0 - 0.05) / n;
  return Array.from({ length: n }, (_, i) => ({ y: y0 + i * step, clear: step - 0.03 }));
}

/* 1段ぶんの商品を、SKUごとにフェイスをまとめて置く */
function stockTier(s, si, skus, y, clear, len, frontOff, depth, ry, tilt) {
  const { alongX } = shelfAxis(s), n = s.normal;
  let cur = -len / 2 + 0.03, k = 0;
  while (cur < len / 2 - 0.05) {
    const sku = skus[k++ % skus.length], [sx, sy, sz] = sku.sz;
    const faces = Math.max(2, Math.round((sx > 0.18 ? 2 : 3) + visRng() * 2));
    const tile = tileFor(s.id + ':' + sku.shape + sku.text + sku.label + (sku.seed || ''), PAINT[sku.shape](sku));
    const stack = sku.shape === 'mag' || sku.shape === 'bag' || sku.shape === 'tri' || sku.shape === 'sand' || sku.shape === 'onigiri' || sku.shape === 'bottle' || sku.shape === 'bun'
      ? 1 : clamp(Math.floor((clear - 0.05) / sy), 1, sku.shape === 'tray' ? 2 : 3);
    const rows = Math.min(sy * stack > clear * 0.8 ? 2 : 3, Math.max(1, Math.floor(depth / (sz + 0.01))));
    for (let f = 0; f < faces && cur + sx < len / 2 - 0.02; f++) {
      const along = cur + sx / 2; cur += sx + 0.008;
      const taken = visRng() < 0.05 ? 1 : 0;                      // 直前に取られたフェイス（売場の生活感）
      for (let r = taken; r < rows; r++) for (let q = 0; q < (taken ? 1 : stack); q++) {
        const off = frontOff - sz / 2 - r * (sz + 0.01);
        PRODUCTS.push({
          shape: sku.shape, tile, sku, si,
          x: s.pos[0] + (alongX ? along : n[0] * off), y: y + q * sy, z: s.pos[2] + (alongX ? n[2] * off : along),
          ry: ry + (visRng() - 0.5) * 0.07, tilt: tilt || 0, sx, sy, sz, u: along / len + 0.5,
        });
      }
    }
    cur += 0.012;
  }
}

/* ---------- 売場サイン・値札 ---------- */
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; t.minFilter = THREE.LinearMipMapLinearFilter; t.generateMipmaps = true;
  return t;
}
const CAT_SIGN = { food: 0xb8552a, drink: 0x246a9c, snack: 0x8a3f86, daily: 0x3f7f78, mag: 0x4a586c, promo: 0xc23b7a, gift: 0x8a6a2a, fresh: 0x3f7a48 };
function signTex(text, bg, aspect) {
  return canvasTex(Math.min(2048, Math.round(72 * aspect)), 72, (g, w, h) => {
    g.fillStyle = css(bg); g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(0, h - 8, w, 8);
    fitText(g, text, w / 2, h / 2, w * 0.9, 46, '#fff', 700);
  });
}
function priceRailTex() {
  return canvasTex(256, 32, (g, w, h) => {
    g.fillStyle = '#e9edf1'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2; i++) {
      g.fillStyle = i ? '#fff7cf' : '#ffffff'; g.fillRect(12 + i * 128, 3, 92, 26);
      g.fillStyle = i ? '#c23b2f' : '#2c3a48'; g.font = '700 19px sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'center';
      g.fillText('¥' + (i ? 198 : 128), 58 + i * 128, 17);
    }
  });
}

/* ---------- 什器 ---------- */
function buildShelf(s, si) {
  const g = new THREE.Group(), [w, h, d] = s.size, promo = !!s.promoted;
  const { alongX, len } = shelfAxis(s), n = s.normal, ry = Math.atan2(n[0], n[2]);
  const add = (geo, mat, x, y, z, o) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z);
    m.castShadow = !(o && o.noCast); m.receiveShadow = true; g.add(m); return m;
  };
  // 什器ローカル座標（a=長手方向, y, out=正面方向）→ 直方体
  const slab = (a, y, out, la, ly, lo, mat, o) => add(
    alongX ? new THREE.BoxGeometry(la, ly, lo) : new THREE.BoxGeometry(lo, ly, la), mat,
    s.pos[0] + (alongX ? a : n[0] * out), y, s.pos[2] + (alongX ? n[2] * out : a), o);
  const face = (a, y, out, la, ly, mat) => {          // 正面を向いた板
    const m = add(new THREE.PlaneGeometry(la, ly), mat, s.pos[0] + (alongX ? a : n[0] * out), y, s.pos[2] + (alongX ? n[2] * out : a), { noCast: true });
    m.rotation.y = ry; return m;
  };
  const metal = flatMat(0xdfe4e9), kick = flatMat(0x8d97a3), panel = flatMat(promo ? 0xf6dbe8 : 0xf1f3f5);
  const glass = new THREE.MeshPhongMaterial({ color: 0xcfe3ee, transparent: true, opacity: 0.16, shininess: 90, depthWrite: false, side: THREE.DoubleSide });
  const plan = PLAN[s.id] || PLAN.g1L;
  let hitH = h, hitGeo;

  if (s.kind === 'island-case') {
    slab(0, 0.05, 0, w - 0.08, 0.10, d - 0.08, kick);
    slab(0, 0.36, 0, w, 0.52, d, flatMat(promo ? 0xf3cfe0 : 0xe6dcc9));
    slab(0, 0.36, d / 2 + 0.006, w * 0.96, 0.40, 0.012, flatMat(promo ? 0xd5679c : 0xf7f3ea));
    slab(0, 0.635, 0, w + 0.03, 0.03, d + 0.03, flatMat(0xf4f1ea));
    const gb = new THREE.Mesh(new THREE.BoxGeometry(w - 0.06, 0.36, d - 0.06), glass); gb.position.set(s.pos[0], 0.83, s.pos[2]); g.add(gb);
    slab(0, 1.02, -d * 0.18, w - 0.04, 0.025, d * 0.5, flatMat(0xf7f8f9));
    [-1, 1].forEach(e => slab(e * (w / 2 - 0.03), 0.83, 0, 0.02, 0.36, d - 0.06, flatMat(0xc8cdd3)));
    for (let row = 0; row < 3; row++) stockTier(s, si, plan[0].slice(row).concat(plan[0].slice(0, row)), 0.655 + row * 0.03, 0.12, len - 0.14, d / 2 - 0.10 - row * (d - 0.16) / 3, 0.3, ry, 0.10);
    hitH = 1.05;
  } else if (s.kind === 'counter') {
    // レジ台の上に載るホットスナックの保温ケース
    slab(-0.45, 1.03, 0.02, 1.35, 0.05, 0.46, flatMat(0x343c46));
    slab(-0.45, 1.44, 0.02, 1.35, 0.07, 0.46, flatMat(0xc2452f));
    [-1.12, 0.22].forEach(a => slab(a, 1.23, 0.02, 0.03, 0.36, 0.46, flatMat(0xb8bec4)));
    const gb = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.35, 0.44), glass); gb.position.set(s.pos[0] - 0.45, 1.23, s.pos[2] + 0.02); g.add(gb);
    const old = s.pos[0]; const at = { id: s.id, pos: [old - 0.45, 0, s.pos[2]], size: s.size, normal: s.normal };
    [1.06, 1.24].forEach(y => stockTier(at, si, plan[0], y, 0.1, 1.24, 0.22, 0.24, ry, 0.12));
    hitH = 1.45;
  } else {
    const gond = s.kind === 'gondola-side';
    const back = gond ? -0.44 : -((alongX ? d : w) / 2) + 0.03;       // 背板の位置（正面方向）
    const front = gond ? 0.06 : (alongX ? d : w) / 2 - 0.02;          // 棚板の前端
    const deep = front - back, mid = (front + back) / 2;
    const lit = s.id === 'drink' || s.id === 'frozen' || s.id === 'chill';
    slab(0, 0.065, mid, len - 0.02, 0.13, deep - 0.05, kick);
    slab(0, h / 2, back, len, h, 0.04, lit ? flatMat(0xf8fbfd) : panel);
    [-1, 1].forEach(e => slab(e * (len / 2 - 0.012), h / 2, mid, 0.024, h, deep, metal));
    if (!gond) slab(0, h - 0.02, mid, len, 0.04, deep, metal);
    const rail = new THREE.MeshLambertMaterial({ map: priceRailTex() });
    rail.map.wrapS = THREE.RepeatWrapping; rail.map.repeat.set(Math.round(len / 0.25), 1);
    boardsOf(s).forEach((b, t) => {
      const dep = deep * (gond && t === 0 ? 1 : gond ? 0.9 : 0.94);
      const f = front - (gond && t ? 0.035 * t : 0);
      slab(0, b.y - 0.012, f - dep / 2, len - 0.05, 0.022, dep, flatMat(0xeceff2));
      face(0, b.y - 0.012, f + 0.004, len - 0.05, 0.042, rail);
      stockTier(s, si, plan[Math.min(t, plan.length - 1)], b.y, b.clear, len - 0.07, f - 0.02, dep, ry, s.id === 'mag' ? -0.22 : (s.id === 'chill' && t < 2 ? 0.16 : 0));
    });
    // ヘッダーサイン（売場名を什器そのものに掲示）
    const sh = 0.17; face(0, h + sh / 2 + (gond ? 0.02 : 0), gond ? back + 0.03 : front - 0.02, Math.min(len, 5), sh, new THREE.MeshLambertMaterial({ map: signTex(promo ? '★ 新登場 ★ ' + STORE.promoName : s.name, CAT_SIGN[s.cat] || 0x4a586c, Math.min(len, 5) / sh) }));
    slab(0, h + sh / 2 + (gond ? 0.02 : 0), gond ? back : front - 0.045, Math.min(len, 5), sh, 0.03, metal);
    if (s.id === 'drink' || s.id === 'frozen') {                     // リーチイン: ガラス扉と枠
      const nd = Math.round(len / 0.8), dw = len / nd;
      for (let i = 0; i <= nd; i++) slab(-len / 2 + i * dw, h / 2 + 0.06, front + 0.03, 0.035, h - 0.14, 0.03, flatMat(0x3b444f));
      [0.15, h - 0.03].forEach(y => slab(0, y, front + 0.03, len, 0.045, 0.03, flatMat(0x3b444f)));
      const gl = face(0, h / 2 + 0.06, front + 0.035, len, h - 0.16, glass); gl.receiveShadow = false;
      for (let i = 0; i < nd; i++) slab(-len / 2 + (i + 0.86) * dw, h * 0.55, front + 0.06, 0.02, 0.34, 0.02, flatMat(0xc9d0d7));
    }
    if (promo) {
      face(0, h + 0.36, front - 0.03, w * 0.92, 0.34, new THREE.MeshBasicMaterial({ map: promoTex() }));
    }
  }

  // 選択用の輪郭と不可視のヒット箱
  hitGeo = s.kind === 'gondola-side' ? new THREE.BoxGeometry(0.46, hitH, d) : new THREE.BoxGeometry(w, hitH, d);
  const cx = s.kind === 'gondola-side' ? s.pos[0] - n[0] * 0.18 : s.pos[0];
  const edge = neonEdges(hitGeo, promo ? 0xd55181 : EDGE_COLOR, promo ? 0.5 : 0.16);
  edge.position.set(cx, hitH / 2, s.pos[2]); g.add(edge);
  const hit = new THREE.Mesh(hitGeo, new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.copy(edge.position); hit.userData.shelfId = s.id; g.add(hit); pickMeshes.push(hit);
  shelfMeshes[s.id] = { group: g, mesh: hit, edge, heat: buildShelfHeat(s, g) };

  const label = makeLabel(s.name, promo ? '#b03a66' : '#2c3e55');
  label.position.set(s.pos[0] + n[0] * 0.2, hitH + (promo ? 0.75 : 0.42), s.pos[2] + n[2] * 0.2);
  label.userData.pri = promo ? 3 : 1;
  (promo ? g : storeGroup).add(label); labelSprites.push(label);
  if (promo) promoGroup = g;
  storeGroup.add(g);
}
function promoTex() {
  return canvasTex(512, 192, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#d53f86'); gr.addColorStop(1, '#7a4ab0');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    fitText(g, 'NEW', w * 0.16, h * 0.32, w * 0.24, 54, '#f7e04a', 900);
    fitText(g, STORE.promoName, w * 0.5, h * 0.62, w * 0.88, 84, '#fff', 900);
  });
}

/* 棚面の視線ヒート（通常表示でも 12×6 の実測グリッドを商品の手前に重ねる） */
function buildShelfHeat(s, g) {
  if (s.kind === 'counter') return null;
  const c = document.createElement('canvas'); c.width = GRID_U; c.height = GRID_V;
  const tex = new THREE.CanvasTexture(c); tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false;
  const isle = s.kind === 'island-case', pos = [], n = s.normal;
  [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]].forEach(([u, v]) => {
    const q = shelfFacePoint(s, u, isle ? 0.5 + v * 0.549 : v * s.size[1], s.pos[2] + 5);
    pos.push(q[0] + (isle ? 0 : n[0] * 0.05), isle ? 1.045 : q[1], q[2] + (isle ? 0 : n[2] * 0.05));
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
  // 正面からだけ見える向きに揃える（裏から見ると視界を遮る膜になるため）
  if (!isle && (s.normal[2] < 0 || s.normal[0] > 0)) ['position', 'uv'].forEach(k => {
    const at = geo.attributes[k], z = at.itemSize, r = at.array;
    [0, 3].forEach(t => { for (let i = 0; i < z; i++) { const a = (t + 1) * z + i, b = (t + 2) * z + i, v = r[a]; r[a] = r[b]; r[b] = v; } });
  });
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  m.renderOrder = 5; g.add(m);
  return { m, ctx: c.getContext('2d'), tex, img: c.getContext('2d').createImageData(GRID_U, GRID_V) };
}
function updateShelfHeatVisual() {
  let maxTot = 1e-6, liveMax = 0.4;
  const tot = {};
  SHELVES.forEach(s => {
    const st = STATS.shelves[s.id]; let t = 0;
    for (let i = 0; i < st.grid.length; i++) { t += st.grid[i]; if (st.gridLive[i] > liveMax) liveMax = st.gridLive[i]; }
    tot[s.id] = t; if (t > maxTot) maxTot = t;
  });
  SHELVES.forEach(s => {
    const h = shelfMeshes[s.id] && shelfMeshes[s.id].heat; if (!h) return;
    h.m.visible = S.layers.shelfheat; if (!S.layers.shelfheat) return;
    const st = STATS.shelves[s.id], sm = smoothGrid(st.grid), lv = st.gridLive, px = h.img.data;
    let mx = 1e-6; for (let i = 0; i < sm.length; i++) if (sm[i] > mx) mx = sm[i];
    const rel = lerp(0.62, 1, Math.sqrt(tot[s.id] / maxTot));
    for (let r = 0; r < GRID_V; r++) for (let u = 0; u < GRID_U; u++) {
      const i = r * GRID_U + u, o = ((GRID_V - 1 - r) * GRID_U + u) * 4;
      const v = Math.pow(sm[i] / mx, 0.9) * rel, l = clamp(lv[i] / liveMax, 0, 1);
      const c = heatRamp(v);
      px[o] = lerp(c[0] * 255, 255, l * 0.8); px[o + 1] = lerp(c[1] * 255, 255, l * 0.8); px[o + 2] = lerp(c[2] * 255, 255, l * 0.8);
      px[o + 3] = 255 * clamp(Math.max(0, v - 0.40) * 0.95 + l * 0.42, 0, 0.66);
    }
    h.ctx.putImageData(h.img, 0, 0); h.tex.needsUpdate = true;
  });
}

/* ---------- 商品の InstancedMesh 化 ---------- */
function buildProducts() {
  const tex = new THREE.CanvasTexture(atlas.c);
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); tex.minFilter = THREE.LinearMipMapLinearFilter;
  const byShape = {};
  PRODUCTS.forEach(p => { (byShape[p.shape] = byShape[p.shape] || []).push(p); });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), eu = new THREE.Euler(0, 0, 0, 'YXZ');
  Object.keys(byShape).forEach(shape => {
    const list = byShape[shape], geo = SHAPES[shape]();
    const shiny = shape === 'bottle' || shape === 'can';
    const mat = shiny ? new THREE.MeshPhongMaterial({ map: tex, shininess: 60, specular: 0x555555 }) : new THREE.MeshLambertMaterial({ map: tex });
    mat.onBeforeCompile = sh => {
      sh.vertexShader = 'attribute vec2 aTile;\n' + sh.vertexShader.replace('#include <uv_vertex>',
        `#include <uv_vertex>\nvUv = (aTile + clamp(vUv, 0.012, 0.988)) / ${ATLAS_N.toFixed(1)};`);
    };
    const im = new THREE.InstancedMesh(geo, mat, list.length), tiles = new Float32Array(list.length * 2);
    list.forEach((p, i) => {
      eu.set(p.tilt, p.ry, 0); q.setFromEuler(eu); v.set(p.x, p.y, p.z); sc.set(p.sx, p.sy, p.sz);
      im.setMatrixAt(i, m4.compose(v, q, sc));
      tiles[i * 2] = p.tile % ATLAS_N; tiles[i * 2 + 1] = ATLAS_N - 1 - Math.floor(p.tile / ATLAS_N);
    });
    geo.setAttribute('aTile', new THREE.InstancedBufferAttribute(tiles, 2));
    im.frustumCulled = false; im.receiveShadow = true;
    // 販促エンドの商品は什器と一緒に表示/非表示が切り替わる
    const promoN = list.filter(p => SHELVES[p.si].promoted).length;
    if (promoN) im.userData.promoSplit = { all: list.length, base: list.length - promoN };
    storeGroup.add(im); productMeshes.push(im);
  });
}
let productMeshes = [], wallSides = [], ceilingGroup = null;

/* ---------- 店舗全体 ---------- */
function buildStore() {
  if (storeGroup) { scene.remove(storeGroup); disposeObject(storeGroup); }
  storeGroup = new THREE.Group();
  shelfMeshes = {}; labelSprites = []; pickMeshes = []; promoGroup = null; novStandGroup = null;
  productMeshes = []; wallSides = []; PRODUCTS = []; visRng = mulberry32(5150); newAtlas();
  const W = STORE.floorW, D = STORE.floorD, H = STORE.wallH, dep = FKEY === 'depato';

  const plane = (w, d, x, y, z, mat) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); storeGroup.add(m); return m; };
  plane(220, 220, 0, -0.04, 0, new THREE.MeshLambertMaterial({ color: dep ? 0xc9ccd0 : 0xbfc7cf }));
  // 床: 目地つきの大判タイル
  const ft = canvasTex(512, 512, (g, w) => {
    const r = mulberry32(9), base = dep ? [216, 208, 195] : [214, 217, 219];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const k = (r() - 0.5) * 9; g.fillStyle = `rgb(${base.map(b => b + k | 0).join()})`; g.fillRect(i * 128, j * 128, 128, 128); }
    for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(${dep ? '120,95,70' : '110,120,132'},${r() * 0.07})`; g.fillRect(r() * w, r() * w, 1 + r() * 5, 1 + r() * 2); }
    g.strokeStyle = dep ? 'rgba(130,110,90,.30)' : 'rgba(110,122,135,.32)'; g.lineWidth = 1.5;
    for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 128, 0); g.lineTo(i * 128, w); g.moveTo(0, i * 128); g.lineTo(w, i * 128); g.stroke(); }
  });
  ft.wrapS = ft.wrapT = THREE.RepeatWrapping; ft.repeat.set(W / 2.4, D / 2.4);
  plane(W, D, 0, 0, 0, new THREE.MeshPhongMaterial({ map: ft, shininess: 26, specular: 0x1c1c1c })).receiveShadow = true;
  // 接地影（什器の足元のにじんだ暗さ）
  const K = 48, ao = canvasTex(Math.round(W * K), Math.round(D * K), (g, w, h) => {
    g.shadowColor = 'rgba(30,42,56,.62)'; g.shadowBlur = K * 0.34; g.fillStyle = 'rgba(30,42,56,.55)';
    const r = (x, z, a, b) => g.fillRect(w / 2 + (x - a / 2) * K, h / 2 + (z - b / 2) * K, a * K, b * K);
    SHELVES.forEach(s => { if (s.kind === 'wall' || s.kind === 'island-case' || s.kind === 'endcap') r(s.pos[0], s.pos[2], s.size[0], s.size[2]); });
    STORE.gondolas.concat(STORE.counters).forEach(o => r(o.x, o.z, o.w, o.d));
  });
  plane(W, D, 0, 0.006, 0, new THREE.MeshBasicMaterial({ map: ao, transparent: true, depthWrite: false }));

  // 回遊ヒートマップ
  heat.w = STORE.heatW; heat.h = STORE.heatH;
  heat.grid = new Float32Array(heat.w * heat.h); heat.live = new Float32Array(heat.w * heat.h);
  heat.canvas = document.createElement('canvas'); heat.canvas.width = heat.w; heat.canvas.height = heat.h;
  if (heat.tex) heat.tex.dispose();
  heat.tex = new THREE.CanvasTexture(heat.canvas); heat.tex.minFilter = THREE.LinearFilter;
  heat.plane = plane(W, D, 0, 0.012, 0, new THREE.MeshBasicMaterial({ map: heat.tex, transparent: true, opacity: 0.8, depthWrite: false }));

  buildWalls(W, D, H, dep);

  // ゴンドラの背骨・天板（棚板と商品は buildShelf が両面に作る）
  STORE.gondolas.forEach(o => {
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.03, o.d), flatMat(0xdfe4e9)); top.position.set(o.x, o.h + 0.01, o.z); top.castShadow = true; storeGroup.add(top);
  });
  STORE.counters.forEach(c => {
    const box = (w, h, d, x, y, z, col) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), flatMat(col)); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; storeGroup.add(m); return m; };
    box(c.w, c.h - 0.04, c.d, c.x, (c.h - 0.04) / 2, c.z, dep ? 0xe6dcc9 : 0xe4e8ec);
    box(c.w + 0.04, 0.04, c.d + 0.06, c.x, c.h - 0.02, c.z, dep ? 0x6a5a48 : 0x54606d);
    box(c.w * 0.98, 0.10, 0.012, c.x, c.h * 0.72, c.z + c.d / 2 + 0.006, dep ? 0xb8923c : 0x2f9aae);
    [0.24, 0.42].forEach((f, i) => {
      const x = c.x + c.w * (f - 0.02);
      if (dep && i) return;
      box(0.30, 0.03, 0.26, x, c.h + 0.015, c.z, 0x2c343d);
      const scr = box(0.30, 0.20, 0.02, x, c.h + 0.19, c.z - 0.02, 0x1f262d); scr.rotation.x = -0.25;
      const lit = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.16), new THREE.MeshBasicMaterial({ color: 0x9fd6e4 })); lit.position.set(x, c.h + 0.193, c.z - 0.008); lit.rotation.x = -0.25; storeGroup.add(lit);
      box(0.09, 0.05, 0.14, x + 0.22, c.h + 0.03, c.z + 0.1, 0x3d4752);
    });
    const lb = makeLabel('レジ', '#1d7a5f'); lb.position.set(c.x, c.h + 0.75, c.z); lb.userData.pri = 2; storeGroup.add(lb); labelSprites.push(lb);
  });

  SHELVES.forEach((s, si) => buildShelf(s, si));
  // 販促商品を配列の末尾に寄せる（count を絞るだけで消せる）
  PRODUCTS.sort((a, b) => (SHELVES[a.si].promoted ? 1 : 0) - (SHELVES[b.si].promoted ? 1 : 0));
  buildProducts();
  buildFacilityExtras();
  buildSignage();

  // ノベルティ配布スタンド
  novStandGroup = new THREE.Group();
  const N = STORE.novStand, np = (geo, col, y, z) => { const m = new THREE.Mesh(geo, flatMat(col)); m.position.set(N.x, y, N.z + (z || 0)); m.castShadow = true; novStandGroup.add(m); return m; };
  np(new THREE.BoxGeometry(0.62, 0.86, 0.42), 0xf2dfb6, 0.43); np(new THREE.BoxGeometry(0.70, 0.04, 0.50), 0xa87420, 0.88);
  for (let i = 0; i < 6; i++) { const m = np(new THREE.BoxGeometry(0.13, 0.09, 0.09), i % 2 ? 0xe0559a : 0x7a4ab0, 0.945, i < 3 ? 0.09 : -0.07); m.position.x += (i % 3 - 1) * 0.19; }
  const nbM = new THREE.MeshBasicMaterial({
    map: canvasTex(256, 128, (g, w, h) => { g.fillStyle = '#c98500'; g.fillRect(0, 0, w, h); fitText(g, 'プレゼント中', w / 2, h / 2, w * 0.9, 44, '#fff', 900); }) });
  [0, Math.PI].forEach(r => { const f = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.30), nbM); f.rotation.y = r; f.position.set(N.x, 1.42, N.z); novStandGroup.add(f); });
  np(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 6), 0x8d97a3, 1.09);
  const nl = makeLabel('ノベルティ配布', '#8a5c05'); nl.position.set(N.x, 1.85, N.z); nl.userData.pri = 2; novStandGroup.add(nl); labelSprites.push(nl);
  storeGroup.add(novStandGroup);

  scene.add(storeGroup);
  fitShadow();
  if (window.__cloudReady) buildPointCloud();
}

/* 壁: カメラ側の面だけ自動で外す「ドールハウス」方式（中がいつでも見える） */
function buildWalls(W, D, H, dep) {
  const wallM = new THREE.MeshLambertMaterial({ emissive: 0x101214, color: dep ? 0xf6f0e4 : 0xf5f8fa });
  const mk = (len, x, z, ry, nx, nz, glassy) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry;
    const put = (w, h, d, px, py, pz, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(px, py, pz); m.receiveShadow = true; g.add(m); };
    if (glassy) {
      const gm = new THREE.MeshPhongMaterial({ color: 0xbfdbe8, transparent: true, opacity: 0.20, shininess: 100, depthWrite: false });
      const cuts = STORE.doors.map(o => [o.x - o.w / 2, o.x + o.w / 2]).sort((a, b) => a[0] - b[0]);
      let c = -W / 2; cuts.concat([[W / 2, W / 2]]).forEach(([a, b]) => {
        if (a - c > 0.1) {
          put(a - c, H - 0.5, 0.03, (a + c) / 2, H / 2 - 0.1, 0, gm); put(a - c, 0.3, 0.08, (a + c) / 2, 0.15, 0, flatMat(0x9aa5b0));
          const nM = Math.max(1, Math.round((a - c) / 1.8)); for (let i = 0; i <= nM; i++) put(0.05, H - 0.3, 0.07, c + (a - c) * i / nM, H / 2 - 0.05, 0, flatMat(0x7f8b97));
        } c = b;
      });
      put(W, 0.42, 0.14, 0, H - 0.21, 0, flatMat(dep ? 0x5a4a3a : 0x2f8fa3)); if (!dep) put(W, 0.06, 0.15, 0, H - 0.40, 0, flatMat(0xd5679c));
    } else {
      put(len, H, 0.08, 0, H / 2, 0, wallM); put(len, 0.12, 0.10, 0, 0.06, 0.01, flatMat(0x9aa5b0));
      put(len, 0.10, 0.10, 0, H - 0.05, 0, flatMat(dep ? 0xb8923c : 0x2f8fa3));
    }
    storeGroup.add(g); wallSides.push({ g, nx, nz, lim: (nx ? W : D) / 2 });
    const stub = new THREE.Mesh(new THREE.BoxGeometry(len, 0.05, 0.08), flatMat(0x8d99a6)); stub.position.set(x, 0.02, z); stub.rotation.y = ry; if (!glassy) storeGroup.add(stub);
  };
  mk(W, 0, -D / 2 - 0.04, 0, 0, -1); mk(D, -W / 2 - 0.04, 0, Math.PI / 2, -1, 0); mk(D, W / 2 + 0.04, 0, -Math.PI / 2, 1, 0); mk(W, 0, D / 2, 0, 0, 1, true);
  STORE.doors.forEach(o => {
    const mat = new THREE.Mesh(new THREE.PlaneGeometry(o.w, 1.1), new THREE.MeshLambertMaterial({ color: dep ? 0x6a3f3a : 0x4d5a66 }));
    mat.rotation.x = -Math.PI / 2; mat.position.set(o.x, 0.009, D / 2 - 0.62); mat.receiveShadow = true; storeGroup.add(mat);
  });
  // 天井と照明（カメラが店内にいるときだけ見える）
  ceilingGroup = new THREE.Group();
  const ce = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshBasicMaterial({ color: 0xdfe4e8 })); ce.rotation.x = Math.PI / 2; ce.position.y = H; ceilingGroup.add(ce);
  const lg = new THREE.PlaneGeometry(1.2, 0.22), lm = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (let x = -W / 2 + 1.4; x < W / 2 - 0.8; x += 2.2) for (let z = -D / 2 + 1.2; z < D / 2; z += 1.9) { const l = new THREE.Mesh(lg, lm); l.rotation.x = Math.PI / 2; l.position.set(x, H - 0.01, z); ceilingGroup.add(l); }
  storeGroup.add(ceilingGroup);
}
function updateCutaway() {
  const c = camera.position;
  wallSides.forEach(w => { w.g.visible = c.x * w.nx + c.z * w.nz < w.lim; });
  if (ceilingGroup) ceilingGroup.visible = c.y < STORE.wallH - 0.05;
  productMeshes.forEach(m => { const p = m.userData.promoSplit; if (p) m.count = S.endcap ? p.all : p.base; });
}

function dotTexture() {
  return canvasTex(64, 64, g => { g.fillStyle = 'rgba(255,255,255,.95)'; g.beginPath(); g.arc(32, 32, 30, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(32, 32, 16, 0, 7); g.fill(); });
}

/* ---------- 照明 ---------- */
let sunLight = null;
function buildLights() {
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // 合計がおよそ1.0に収まる配分（1を超えると白が飽和して質感が消える）
  scene.add(new THREE.AmbientLight(0xffffff, 0.50));
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd8d2c8, 0.30));
  sunLight = new THREE.DirectionalLight(0xfffaf0, 0.32);
  sunLight.castShadow = true; sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.bias = -0.0004; sunLight.shadow.normalBias = 0.025;
  scene.add(sunLight); scene.add(sunLight.target);
}
/* 描画が追いつかない端末では段階的に画質を下げる（解像度 → 影の更新頻度 → 影なし） */
let quality = 0, slowT = 0, slowN = 0;
function watchFrameRate(ms) {
  if (ms > 1000) { slowT = slowN = 0; return; }          // タブ復帰直後などは数えない
  slowT += ms; slowN++;
  if (slowT < 2500) { if (quality === 2 && slowN % 4 === 0) renderer.shadowMap.needsUpdate = true; return; }
  const avg = slowT / slowN; slowT = slowN = 0;
  if (avg < 42 || quality >= 3) return;                   // 24fps 以上なら維持
  quality++;
  if (quality === 1) { renderer.setPixelRatio(1); }
  if (quality === 2) { renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true; }
  if (quality === 3) { sunLight.castShadow = false; renderer.shadowMap.needsUpdate = true; }
}
function fitShadow() {
  if (!sunLight) return;
  const R = Math.hypot(STORE.floorW, STORE.floorD) / 2 + 1, c = sunLight.shadow.camera;
  sunLight.position.set(R * 0.42, R * 1.7, R * 0.62);
  c.left = -R; c.right = R; c.top = R; c.bottom = -R; c.near = 1; c.far = R * 4; c.updateProjectionMatrix();
}

/* ---------- ラベル（画面上の大きさを固定し、重なったら優先度の低い方を隠す） ---------- */
const labelK = () => 2 * Math.tan(camera.fov * Math.PI / 360) / Math.max(renderer.domElement.clientHeight, 1);
let labelKNow = 0;
function makeLabel(text, colorText, colorBg) {
  const px = 2, fs = 11.5 * px, c = document.createElement('canvas');
  let g = c.getContext('2d'); g.font = `600 ${fs}px ${JP}`;
  const w = Math.ceil(g.measureText(text).width) + 16 * px, h = 21 * px;
  c.width = w; c.height = h; g = c.getContext('2d'); g.font = `600 ${fs}px ${JP}`;
  g.fillStyle = colorBg || 'rgba(255,255,255,0.93)'; g.strokeStyle = 'rgba(70,90,115,0.32)'; g.lineWidth = px;
  g.beginPath(); g.roundRect(px / 2, px / 2, w - px, h - px, 6 * px); g.fill(); g.stroke();
  g.fillStyle = colorText || '#2c3e55'; g.textBaseline = 'middle'; g.fillText(text, 8 * px, h / 2 + 1);
  const tex = new THREE.CanvasTexture(c); tex.minFilter = THREE.LinearFilter;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, sizeAttenuation: false }));
  const k = labelKNow || (labelKNow = labelK());
  sp.scale.set(w / px * k, h / px * k, 1); sp.renderOrder = 1000; sp.userData.label = true;
  return sp;
}
function rescaleLabels() {
  const k = labelK(), r = k / (labelKNow || k); labelKNow = k;
  scene.traverse(o => { if (o.userData.label) o.scale.multiplyScalar(r); });
}
const _lv = new THREE.Vector3();
function declutterLabels() {
  const on = window.CLOUD && CLOUD.on;
  const list = (on ? CLOUD.cams.map(c => c.label) : labelSprites).filter(l => S.layers.labels && l.parent && !(l.parent === novStandGroup && !S.novelty) && !(l.parent === promoGroup && !S.endcap));
  if (!on) labelSprites.forEach(l => { l.visible = false; });
  if (on && CLOUD.trackLabel && CLOUD.trackLabel.visible) { CLOUD.trackLabel.userData.pri = 9; list.push(CLOUD.trackLabel); }
  const W = renderer.domElement.clientWidth, H = renderer.domElement.clientHeight, used = [];
  list.map(l => {
    l.getWorldPosition(_lv); const dist = _lv.distanceTo(camera.position); _lv.project(camera);
    return { l, x: (_lv.x + 1) / 2 * W, y: (1 - _lv.y) / 2 * H, z: _lv.z, dist, w: l.scale.x / labelKNow / 2, h: l.scale.y / labelKNow / 2 };
  }).sort((a, b) => (b.l.userData.pri || 1) - (a.l.userData.pri || 1) || a.dist - b.dist).forEach(o => {
    const hit = o.z > 1 || used.some(q => Math.abs(q.x - o.x) < q.w + o.w + 3 && Math.abs(q.y - o.y) < q.h + o.h + 2);
    o.l.visible = !hit; if (!hit) used.push(o);
  });
}

/* ---------- 人体（客・店員） ---------- */
const HAIR = [0x1f1a18, 0x2b211c, 0x3d2c22, 0x4a3426], PANTS = [0x2f3a4a, 0x3f434a, 0x5a5348, 0x26303c, 0x6b6f76];
const SKIN = [0xf0d2b6, 0xe8c4a2, 0xf3d9c2, 0xd9ad86];
const pickV = a => a[Math.floor(visRng() * a.length)];
function humanGeo() {
  return shared('torso', () => lathe([[0, 0], [.128, 0], [.142, .10], [.128, .36], [.162, .70], [.170, .84], [.128, .95], [.05, 1], [0, 1]], 14)) && SHARED;
}
function buildHuman(g, E, o) {
  humanGeo();
  const hipY = E * 0.525, sh = E - 0.215, tH = sh - hipY + 0.03;
  const parts = [], mesh = (geo, mat, x, y, z, par) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = geo.type !== 'SphereGeometry' && geo.type !== 'ConeGeometry'; par.add(m); parts.push(m); return m; };
  const top = flatMat(o.top), pants = flatMat(o.pants), skin = flatMat(o.skin), hair = flatMat(o.hair), shoe = flatMat(0x23272c);
  const cyl = (k, a, b, h, s) => shared(k + h.toFixed(3), () => new THREE.CylinderGeometry(a, b, h, s || 9).translate(0, -h / 2, 0));
  const ball = (k, r) => shared('b' + k, () => new THREE.SphereGeometry(r, 12, 9));

  const torsoPivot = new THREE.Group(); torsoPivot.position.y = hipY; g.add(torsoPivot);
  const t = mesh(SHARED.torso, top, 0, -0.03, 0, torsoPivot); t.scale.set(1.16, tH + 0.03, 0.80);
  mesh(ball('hip', 0.142), pants, 0, -0.02, 0, torsoPivot).scale.set(1.10, 0.62, 0.80);
  [-1, 1].forEach(s => mesh(ball('sh', 0.062), top, s * 0.178, tH - 0.075, 0, torsoPivot));
  mesh(cyl('neck', 0.045, 0.050, 0.10), skin, 0, tH + 0.075, 0, torsoPivot);

  const L = hipY / 2, legs = [], shins = [];
  [-1, 1].forEach(s => {
    const p = new THREE.Group(); p.position.set(s * 0.082, hipY, 0); g.add(p); legs.push(p);
    mesh(cyl('th', 0.080, 0.060, L), pants, 0, 0, 0, p); mesh(ball('kn', 0.060), pants, 0, -L, 0, p);
    const k = new THREE.Group(); k.position.y = -L; p.add(k); shins.push(k);
    mesh(cyl('sn', 0.058, 0.044, L - 0.05), pants, 0, 0, 0, k);
    mesh(shared('shoe', () => new THREE.BoxGeometry(0.088, 0.066, 0.235)), shoe, 0, -L + 0.033, 0.045, k);
  });
  const arms = [], fores = [], A = tH * 0.52;
  [-1, 1].forEach(s => {
    const p = new THREE.Group(); p.position.set(s * 0.205, tH - 0.08, 0); p.rotation.z = s * 0.07; torsoPivot.add(p); arms.push(p);
    mesh(cyl('ua', 0.050, 0.040, A), top, 0, 0, 0, p); mesh(ball('el', 0.040), top, 0, -A, 0, p);
    const f = new THREE.Group(); f.position.y = -A; p.add(f); fores.push(f);
    mesh(cyl('fa', 0.039, 0.031, A * 0.86), top, 0, 0, 0, f); mesh(ball('hd', 0.042), skin, 0, -A * 0.93, 0, f);
  });
  const headPivot = new THREE.Group(); headPivot.position.y = tH + 0.075; torsoPivot.add(headPivot);
  mesh(ball('head', 0.105), skin, 0, 0.115, 0.004, headPivot).scale.set(0.90, 1.12, 1.0);
  mesh(shared('hair', () => new THREE.SphereGeometry(0.113, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56)), hair, 0, 0.128, -0.012, headPivot).rotation.x = -0.42;
  mesh(shared('nose', () => new THREE.ConeGeometry(0.015, 0.034, 6).rotateX(Math.PI / 2)), skin, 0, 0.105, 0.112, headPivot);
  [-1, 1].forEach(s => mesh(ball('eye', 0.0095), flatMat(0x20262d), s * 0.034, 0.128, 0.096, headPivot));
  return { hipY, torsoPivot, legs, shins, arms, fores, headPivot, parts, tH, A, mesh };
}
let HEADLESS = false;            // 反復実行中は3Dメッシュを作らない（高速化）
function makeAgentMesh(agent) {
  if (HEADLESS) return;
  const g = new THREE.Group(), E = agent.eyeH0, k = agent.persona.key;
  const h = buildHuman(g, E, {
    top: agent.persona.color, pants: pickV(PANTS), skin: pickV(SKIN), hair: k === 'senior' ? pickV([0xb9bcc0, 0xd6d8da, 0x8d9196]) : pickV(HAIR),
  });
  Object.assign(agent, { hipY: h.hipY, torsoPivot: h.torsoPivot, legs: h.legs, shins: h.shins, arms: h.arms, fores: h.fores, headPivot: h.headPivot, mesh: g });
  const bag = (geo, col, x, y, z, par) => h.mesh(geo, flatMat(col), x, y, z, par);
  if (k === 'student' || k === 'inbound') bag(shared('ruck', () => new THREE.BoxGeometry(0.27, 0.36, 0.13)), k === 'student' ? 0x2f3f55 : 0xb5562f, 0, h.tH * 0.60, -0.175, h.torsoPivot);
  if (k === 'commuter') bag(shared('brief', () => new THREE.BoxGeometry(0.06, 0.25, 0.34)), 0x2b2723, 0, -h.A - 0.10, 0, h.fores[0]);
  // 買い物カゴ（右手）。買うほど中身が増える
  const bk = new THREE.Group(); bk.position.set(0.02, -h.A * 0.95, 0.04); h.fores[1].add(bk); bk.visible = false;
  h.mesh(shared('basket', () => new THREE.BoxGeometry(0.27, 0.17, 0.36).translate(0, -0.17, 0)), shared('bkm', () => new THREE.MeshLambertMaterial({ color: 0x2f9aae, transparent: true, opacity: 0.82 })), 0, 0, 0, bk);
  agent.goods = [0, 1, 2, 3].map(i => { const m = h.mesh(shared('good', () => new THREE.BoxGeometry(0.10, 0.12, 0.12)), flatMat([0xe0a03c, 0xc23b40, 0x3f8fd0, 0x5f9a4c][i]), (i % 2 ? .06 : -.06), -0.085, (i < 2 ? .08 : -.08), bk); m.visible = false; return m; });
  agent.basketMesh = bk;
  // 手に取った商品
  agent.held = h.mesh(shared('held', () => new THREE.BoxGeometry(0.085, 0.13, 0.06)), flatMat(0xe0a03c), 0, -h.A - 0.06, 0.05, h.fores[0]); agent.held.visible = false;
  agent.bodyParts = h.parts.filter(m => agent.goods.indexOf(m) < 0 && m !== agent.held).concat([bk]);

  if (agent.adExposed) {
    const r = new THREE.Mesh(shared('adring', () => new THREE.TorusGeometry(0.19, 0.016, 8, 24)), shared('adm', () => new THREE.MeshBasicMaterial({ color: 0xd55181 })));
    r.rotation.x = Math.PI / 2; r.position.y = 0.03; r.scale.setScalar(1.55); g.add(r); agent.bodyParts.push(r);
  }
  const det = new THREE.Mesh(shared('det', () => new THREE.SphereGeometry(0.085, 10, 8)), new THREE.MeshBasicMaterial({ color: 0x31c5f0 }));
  det.position.y = 0.2; det.visible = false; h.headPivot.add(det); agent.detDot = det;
  const cone = new THREE.Mesh(shared('cone', () => new THREE.ConeGeometry(0.95, 2.4, 20, 1, true)), new THREE.MeshBasicMaterial({ color: agent.persona.color, transparent: true, opacity: 0.10, depthWrite: false, side: THREE.DoubleSide }));
  // 円錐の頂点を目に置き、底面を視線の先へ向ける
  cone.rotation.x = -Math.PI / 2; cone.position.set(0, 0.12, 1.2);
  const ch = new THREE.Group(); ch.add(cone); ch.visible = false; h.headPivot.add(ch); agent.coneHolder = ch;
  const ring = new THREE.Mesh(shared('nring', () => new THREE.TorusGeometry(0.25, 0.022, 8, 24)), shared('nrm', () => new THREE.MeshBasicMaterial({ color: 0xc98500 })));
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.05; ring.visible = false; g.add(ring); agent.ring = ring;
  const dd = new THREE.Mesh(shared('dd', () => new THREE.SphereGeometry(0.045, 8, 8)), shared('ddm', () => new THREE.MeshBasicMaterial({ color: 0x0f9fba })));
  dd.position.y = E + 0.30; dd.visible = false; g.add(dd); agent.dwellDot = dd;
  scene.add(g);

  const tGeo = new THREE.BufferGeometry(), tPos = new Float32Array(40 * 3);
  tGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
  const tl = new THREE.Line(tGeo, new THREE.LineBasicMaterial({ color: agent.persona.color, transparent: true, opacity: 0.55 }));
  tl.frustumCulled = false; tl.visible = false; scene.add(tl);
  agent.trailLine = tl; agent.trailPos = tPos; agent.trailLen = 0;
}
/* 1フレームぶんの姿勢。脚は「股関節の高さ」から膝の角度を解くので、足が床から離れない */
function poseAgent(a, realDt) {
  a.mesh.position.set(a.x, 0, a.z); a.mesh.rotation.y = a.heading;
  const sp = Math.max(0, a.v || 0), bend = a.bend || 0, want = a.state === 'dwell' && a.phase === 'pick' && a.phaseT < (a.phaseDur.pick || 0) * 0.75 ? 1 : 0;
  a.reachVis = (a.reachVis || 0) + clamp(want - (a.reachVis || 0), -realDt * 2.4, realDt * 2.4);
  const reach = a.reachVis;
  a.walkPhase = (a.walkPhase || 0) + realDt * (S.paused ? 0 : 2.4 + sp * 4.6);
  const amp = Math.min(0.52, sp * 0.50), drop = bend * 0.34;
  const fold = Math.acos(clamp((a.hipY - drop) / a.hipY, 0, 1));
  [0, 1].forEach(i => {
    const ph = a.walkPhase + i * Math.PI, sw = Math.sin(ph) * amp;
    const lift = Math.max(0, Math.cos(ph)) * amp * 1.35;       // 前へ振り出す脚だけ膝が曲がる
    a.legs[i].position.y = a.hipY - drop;
    a.legs[i].rotation.x = -sw - fold - lift * 0.35;
    a.shins[i].rotation.x = fold * 2 + lift;
  });
  a.torsoPivot.position.y = a.hipY - drop + (sp > 0.05 ? Math.abs(Math.sin(a.walkPhase)) * 0.018 : 0);
  a.torsoPivot.rotation.x = bend * 0.50 + sp * 0.045;
  const sw = Math.sin(a.walkPhase) * amp * 0.85, hasB = a.basket && (a.basket.length > 0 || a.persona.key === 'homemaker') && !a.paid;
  a.arms[0].rotation.x = lerp(sw, -1.35 + bend * 0.35, reach); a.fores[0].rotation.x = lerp(-0.18 - amp * 0.4, -0.28, reach);
  a.arms[1].rotation.x = hasB ? -0.10 - sw * 0.25 : -sw; a.fores[1].rotation.x = hasB ? -0.95 : -0.18 - amp * 0.4;
  if (a.basketMesh) {
    a.basketMesh.rotation.x = 1.05 + bend * -0.5; a.basketMesh.visible = hasB && !(window.CLOUD && CLOUD.on);
    a.goods.forEach((m, i) => { m.visible = i < a.basket.length; });
    a.held.visible = reach > 0.05 && reach < 0.92 && !(window.CLOUD && CLOUD.on);
  }
  let hy = (a.headYaw == null ? a.heading : a.headYaw) - a.heading;
  while (hy > Math.PI) hy -= 2 * Math.PI; while (hy < -Math.PI) hy += 2 * Math.PI;
  a.headPivot.rotation.set(-(a.headPitch || 0) - a.torsoPivot.rotation.x, hy, 0, 'YXZ');
}
function mkStaff(x, z, ry) {
  const g = new THREE.Group(), dep = FKEY === 'depato';
  const h = buildHuman(g, 1.56, { top: dep ? 0xf2efe9 : 0x2f8fa3, pants: 0x2b3038, skin: pickV(SKIN), hair: pickV(HAIR) });
  h.mesh(shared('apron', () => new THREE.BoxGeometry(0.25, 0.52, 0.02)), flatMat(dep ? 0x3a4a3f : 0x24606e), 0, h.tH * 0.32, 0.115, h.torsoPivot);
  h.mesh(shared('cap', () => new THREE.CylinderGeometry(0.108, 0.114, 0.06, 14)), flatMat(dep ? 0xf7f5f0 : 0x24606e), 0, 0.225, -0.01, h.headPivot);
  h.arms.forEach((p, i) => { p.rotation.x = -0.45; h.fores[i].rotation.x = -0.75; });
  g.position.set(x, 0, z); g.rotation.y = ry || 0; storeGroup.add(g);
}
