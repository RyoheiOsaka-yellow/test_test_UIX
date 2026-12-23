// B案の冒頭のイラスト「研究の街と社会の街をつなぐ橋」。図形だけで描く（画像は使わない）
const C = { y: '#FFD400', y2: '#FFE373', y3: '#F5B800', w: '#fff', c: '#FFF6D6', ink: '#1c1a17', r: '#F2502E', r2: '#C93A1C', b: '#57B4E3', b2: '#2C86BD', g: '#2E9E68', g2: '#1F7A4E', s: '#E9DFC4', gl: '#DDF1FA' };
const R = (x, y, w, h, f, rx, a) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}"${rx ? ` rx="${rx}"` : ''}${a || ''}/>`;
const O = (x, y, r, f, a) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"${a || ''}/>`;
const P = (d, f, a) => `<path d="${d}" fill="${f}"${a || ''}/>`;
const L = (d, s, w, a) => `<path d="${d}" fill="none" stroke="${s}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${a || ''}/>`;
const G = (s, a) => `<g${a ? ' ' + a : ''}>${s}</g>`;
const seq = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const wins = (x, y, c, r, w, h, gx, gy, f) => seq(r, j => seq(c, i => R(x + i * gx, y + j * gy, w, h, typeof f === 'function' ? f(i, j) : f, 1)));
const tree = (x, y, s) => R(x - 2.5 * s, y - 20 * s, 5 * s, 20 * s, '#8A5A33') + `<ellipse cx="${x}" cy="${y - 34 * s}" rx="${15 * s}" ry="${21 * s}" fill="${C.g}"/>` + P(`M${x} ${y - 55 * s}a${15 * s} ${21 * s} 0 0 1 0 ${42 * s}z`, C.g2);
const cloud = (x, y, s) => G(P('M0 0h118a20 20 0 0 0 0-40 14 14 0 0 0-12 3 34 34 0 0 0-62-8 24 24 0 0 0-34 14A16 16 0 0 0 0 0z', C.w), `transform="translate(${x} ${y}) scale(${s})"`);
// 人（頭・体・足・持ち物）
const man = (x, y, body, item, flip) => G(O(0, -33, 5.6, '#F3C49B') + P('M-5.8-34a5.8 5.8 0 0 1 11.6 0q-3-3-11.6 0z', C.ink) + P('M-6.5-26h13l1 16h-15z', body) + L('M-3-10L-5 0M3-10L6 0', C.ink, 3.4) + (item || ''), `transform="translate(${x} ${y})${flip ? ' scale(-1 1)' : ''}"`);
const GY = 412;                                     // 地面と橋の高さ
const ay = x => 424 - 312 * (1 - Math.pow((x - 800) / 372, 2));   // アーチの形（放物線）

module.exports = function scene() {
  let s = '';
  // 空: 太陽と遠くの街
  s += O(800, 330, 262, C.y2) + O(800, 330, 196, '#FFEDA3');
  s += P('M0 430V330h46v-52h40v70h52v-96h34v60h50v-34h44v80h60v-44h38v60h70v-26h52v52h40V430zM1600 430V300h-40v-46h-44v70h-50v-60h-38v36h-46v-84h-40v110h-56v-46h-44v64h-62v-30h-48v56h-42V430z', C.y3, ' opacity=".55"');
  s += G(cloud(80, 120, .9) + cloud(1130, 92, .8), 'class="cl"') + G(cloud(430, 86, .62) + cloud(1390, 150, .62), 'class="cl c2"');
  // 衛星と電波（研究の側）
  s += G(R(-9, -11, 18, 22, C.w, 3) + R(-46, -8, 32, 16, C.b2, 2) + R(14, -8, 32, 16, C.b2, 2) + L('M-30-8v16M30-8v16', C.gl, 1.5) + O(0, 0, 4, C.r), 'transform="translate(356 128) rotate(-18)" class="sat"');
  s += L('M330 156Q270 178 238 214', C.w, 3, ' stroke-dasharray="1 11"');

  // ── 左: 研究の街
  s += P('M0 412H424q14 0 18 14l28 134H0z', C.c) + P('M424 412q14 0 18 14l28 134h-46z', C.s);
  // 大学（柱と時計）
  s += R(26, 300, 142, 112, C.w) + R(118, 300, 50, 112, '#F1E9D3') + P('M14 300L97 244l83 56z', C.w) + P('M97 244l83 56H97z', '#F1E9D3') + O(97, 280, 12, C.b) + L('M97 280v-7M97 280h5', C.w, 2.4);
  s += seq(5, i => R(38 + i * 26, 312, 11, 84, i > 2 ? '#DDD2B4' : '#EFE6CC')) + R(20, 396, 154, 16, C.s) + R(94, 208, 4, 38, C.ink) + P('M98 210h32l-8 9 8 9H98z', C.r);
  // 天文台
  s += R(196, 332, 92, 80, C.gl) + R(244, 332, 44, 80, '#BFE0F0') + P('M190 332a52 52 0 0 1 104 0z', C.b) + P('M242 280a52 52 0 0 1 52 52h-52z', C.b2) + G(R(-6, -58, 13, 60, C.w, 3) + R(-9, -62, 19, 12, C.ink, 2), 'transform="translate(246 312) rotate(24)"') + R(226, 366, 32, 46, C.b2, 3) + wins(204, 344, 2, 1, 12, 12, 64, 0, C.w);
  // 大きなフラスコ
  s += P('M338 238h34v52l40 100q6 22-16 22h-82q-22 0-16-22l40-100z', C.w, ' opacity=".95"') + P('M326 336h58l22 56q4 14-10 14h-82q-14 0-10-14z', C.r) + P('M356 336h28l22 56q4 14-10 14h-40z', C.r2) + R(331, 230, 48, 12, C.ink, 5) + O(342, 366, 7, '#FF9D82') + O(368, 382, 5, '#FF9D82') + O(352, 320, 5, C.r, ' class="bub"') + O(362, 304, 3.6, C.r, ' class="bub u2"');
  s += tree(182, 412, .9) + tree(302, 412, .75);

  // ── 右: 社会の街
  s += P('M1600 412H1176q-14 0-18 14l-28 134h470z', C.c) + P('M1176 412q-14 0-18 14l-28 134h46z', C.s);
  // 観覧車（体験）
  s += L('M1486 250L1446 412M1486 250l40 162', C.w, 7) + G(`<circle r="92" fill="none" stroke="#fff" stroke-width="6"/><circle r="74" fill="none" stroke="#fff" stroke-width="2.5"/>` + seq(8, i => L(`M0 0L${(92 * Math.cos(i * Math.PI / 4)).toFixed(1)} ${(92 * Math.sin(i * Math.PI / 4)).toFixed(1)}`, C.w, 2.6)) + seq(8, i => O((92 * Math.cos(i * Math.PI / 4)).toFixed(1), (92 * Math.sin(i * Math.PI / 4)).toFixed(1), 12, [C.r, C.b, C.g, C.ink][i % 4])), 'class="wheel"') + O(1486, 250, 8, C.ink);
  // 工場
  s += R(1196, 270, 20, 142, C.w) + R(1206, 270, 10, 142, '#E6DCC0') + R(1196, 282, 20, 10, C.r) + O(1212, 252, 11, C.w, ' class="smk"') + O(1226, 236, 15, C.w, ' class="smk k2"');
  s += P('M1186 412v-72l42-28v28l42-28v28l42-28v100z', C.b) + P('M1270 312v28l42-28v100h-42z', C.b2) + wins(1196, 356, 4, 1, 18, 16, 28, 0, C.w) + R(1232, 382, 34, 30, C.ink, 2);
  // 建設中の高いビルとクレーン
  s += G(G(R(-3, -66, 6, 66, C.r) + R(-62, -66, 106, 6, C.r) + R(30, -62, 14, 12, C.ink) + L('M0-82L-58-64M0-82L40-64M0-82v18', C.r, 2) + L('M-50-60v34', C.ink, 1.8) + R(-60, -26, 20, 12, C.w, 2), 'class="crane"'), 'transform="translate(1366 192)"');
  s += R(1326, 190, 78, 222, C.w) + R(1370, 190, 34, 222, '#EFE6CC') + wins(1336, 204, 4, 9, 11, 13, 16, 22, (i, j) => (i * 3 + j * 5) % 7 === 0 ? C.y : (i > 1 ? C.b2 : C.b));
  // スタジアム
  s += P('M1416 412q-14-66 10-74h150q24 8 12 74z', C.w) + P('M1502 338h74q24 8 12 74h-86z', '#EFE6CC') + `<ellipse cx="1501" cy="340" rx="76" ry="17" fill="${C.g}"/><ellipse cx="1501" cy="340" rx="76" ry="17" fill="none" stroke="#fff" stroke-width="5"/>` + L('M1501 326v28', C.w, 2) + seq(6, i => R(1432 + i * 25, 372, 13, 40, i > 2 ? C.b2 : C.b, 6));
  s += tree(1414, 412, .7) + tree(1590, 412, .9);

  // ── 川
  s += P('M424 440h752l-22 120H446z', C.b) + P('M600 440h400l40 120H560z', '#8FD0EF', ' opacity=".7"') + L('M520 476h46M640 504h70M880 482h54M1010 516h64M740 534h48M930 540h34', C.w, 4, ' opacity=".8" class="wav"');
  s += G(P('M-34 0h68l-12 17h-44z', C.w) + P('M0 0h34l-12 17H0z', C.s) + R(-10, -14, 24, 14, C.r, 2) + R(-5, -10, 6, 6, C.w) + R(5, -10, 6, 6, C.w), 'class="boat"');

  // ── 橋
  const pt = Array.from({ length: 63 }, (_, i) => 428 + i * 12), arch = 'M' + pt.map(x => x + ' ' + ay(x).toFixed(1)).join('L');
  s += L(arch, C.r2, 22, ' transform="translate(7 5)"') + seq(13, i => { const x = 494 + i * 51; return `<path d="M${x} ${ay(x).toFixed(1)}V${GY}" stroke="${C.w}" stroke-width="4"/>`; });
  s += R(400, GY, 800, 20, C.w) + R(400, GY + 20, 800, 8, C.s) + P('M412 432h46l-14 60h-30zM1188 432h-46l14 60h30z', C.w);
  // 電車
  s += G(seq(4, i => R(i * 92, -44, 88, 40, C.w, i === 3 ? 0 : 5) + R(i * 92, -17, 88, 7, C.r) + seq(4, k => R(i * 92 + 8 + k * 19, -36, 14, 13, C.b2, 2)) + O(i * 92 + 18, -3, 5, C.ink) + O(i * 92 + 70, -3, 5, C.ink)) + P('M364-44q34 2 40 40h-40z', C.w) + P('M364-17h37l2 7h-39z', C.r) + P('M370-36q16 2 22 13h-22z', C.b2), 'class="train"');
  s += L(arch, C.r, 20) + L(arch, '#FF8464', 4, ' transform="translate(-3 -6)"');
  // 橋を渡る人たち（図面・フラスコ・箱を持って、研究の側から社会の側へ）
  const flask = P('M7-24h5v6l5 9q1 3-2 3H4q-3 0-2-3l5-9z', C.w) + P('M5-13h9l3 4q1 3-2 3H4q-3 0-2-3z', C.g), plan = G(R(6, -27, 6, 24, C.w, 3) + R(6, -20, 6, 3, C.b2), 'transform="rotate(20 9 -15)"'), box = R(5, -22, 15, 13, C.y3, 1) + R(11, -22, 3, 13, C.r);
  s += G(man(560, GY + 1, C.b2, flask) + man(596, GY + 1, C.ink, plan) + man(742, GY + 1, C.g, box) + man(778, GY + 1, C.r, '') + man(930, GY + 1, C.ink, plan) + man(1012, GY + 1, C.b2, box) + man(1046, GY + 1, C.g, ''), 'class="folk"');
  // 看板
  const sign = (x, k, t, f) => `<g class="sg ${k}">` + R(x - 3, 432, 6, 78, C.ink) + G(R(-62, -30, 124, 56, f, 8) + `<text y="10" text-anchor="middle" font-size="32" font-weight="900" fill="#1c1a17" data-i18n="${k}">${t}</text>`, `transform="translate(${x} 462)"`) + '</g>';
  s += sign(330, 'b_research', '研究', C.w) + sign(1270, 'b_society', '社会', C.w);
  s += tree(60, 486, 1.25) + tree(118, 512, 1.5) + tree(1500, 500, 1.4) + tree(1562, 482, 1.1);
  return `<svg class="scene" viewBox="0 0 1600 560" preserveAspectRatio="xMidYMax slice" role="img" aria-label="研究の街と社会の街を、アーチ橋がつないでいる絵">${s}</svg>`;
};
