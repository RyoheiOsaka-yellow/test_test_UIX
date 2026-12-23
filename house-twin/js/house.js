/* 住宅ジオメトリ：図面（1階・2階平面図、立面図）から読み取った寸法。
   座標は X1 通りを x=0（東へ＋）、Y1 通りを y=0（図面下方向＝玄関側へ＋）。単位 m。
   モジュールは 910mm、通り芯 X1〜X11（9,100）／Y1〜Y9（6,825）。
   node でもブラウザでも読み込める（熱モデルと3D表示が同じデータを使う）。 */
(function (root, f) { if (typeof module === 'object' && module.exports) module.exports = f(); else root.HOUSE = f(); })(this, function () {
  var U = 0.455; // 半モジュール。すべての壁芯はこの倍数に乗っている
  var H = {
    name: '木造2階建て住宅（図面再現）', W: 9.1, D: 6.825, cell: U, nx: 20, ny: 15,
    gl: 0.561,        // GL → 1階FL
    fl2: 2.95,        // 1階FL → 2階FL
    eave: 2.759,      // 2階FL → 軒高
    top: 8.468,       // 最高高さ（GLから）
    pitch: 0.6,       // 屋根勾配 6寸
    eaveOut: 0.3,     // 軒の出
    rot: 25,          // 図面の「下」方向は真南から西へ約25°振れている（真北マークより）
    tExt: 0.16, tInt: 0.11,
    area: { f1: 57.96, f2: 54.24, total: 112.20, build: 59.62 }
  };

  // ---- 室（ゾーン）。rects は [x1,y1,x2,y2]
  H.zones = [
    { id: 'ldk', name: 'LDK', full: 'リビング・ダイニング・キッチン', fl: 1, ch: 2.5, tatami: 19.1, rects: [[1.82, 2.73, 5.46, 6.825], [5.46, 1.82, 9.1, 6.37]], label: [5.2, 4.6] },
    { id: 'wa', name: '和室', full: '和室', fl: 1, ch: 2.5, tatami: 4.5, rects: [[2.73, 0, 5.46, 2.73], [2.275, 0, 2.73, 0.91]], label: [4.1, 1.4] },
    { id: 'hall1', name: '玄関ホール', full: '玄関・ホール・階段', fl: 1, ch: 2.5, rects: [[0, 1.82, 1.82, 5.46], [1.82, 1.82, 2.73, 2.73], [0.91, 0, 2.275, 0.91], [0.91, 0.91, 2.73, 1.82]], label: [0.95, 3.6] },
    { id: 'wc1', name: 'トイレ', full: 'トイレ1', fl: 1, ch: 2.4, rects: [[0, 0, 0.91, 1.82]], label: [0.46, 1.0] },
    { id: 'senmen', name: '洗面所', full: '洗面所（脱衣）', fl: 1, ch: 2.4, rects: [[5.46, 0, 7.28, 1.82]], label: [6.37, 0.95] },
    { id: 'bath', name: '浴室', full: '浴室', fl: 1, ch: 2.2, rects: [[7.28, 0, 9.1, 1.82]], label: [8.2, 0.95] },
    { id: 'r1', name: '洋室1', full: '洋室1（主寝室）', fl: 2, ch: 2.4, tatami: 8, rects: [[5.46, 1.365, 9.1, 5.005]], label: [7.3, 3.2] },
    { id: 'r2', name: '洋室2', full: '洋室2', fl: 2, ch: 2.4, tatami: 6, rects: [[2.73, 3.185, 5.46, 6.825]], label: [4.2, 5.2] },
    { id: 'r3', name: '洋室3', full: '洋室3', fl: 2, ch: 2.4, tatami: 6, rects: [[0, 2.73, 2.73, 6.37]], label: [1.2, 4.7] },
    { id: 'hall2', name: '2階ホール', full: '2階ホール・階段', fl: 2, ch: 2.4, rects: [[0.91, 0, 2.73, 1.82], [0, 1.82, 5.46, 2.73], [2.73, 2.73, 5.46, 3.185]], label: [3.4, 2.3] },
    { id: 'fcl', name: 'ファミリーCL', full: 'ファミリークローゼット', fl: 2, ch: 2.4, rects: [[2.73, 0, 5.46, 1.82]], label: [4.1, 0.9] },
    { id: 'cl', name: 'CL', full: 'クローゼット', fl: 2, ch: 2.4, rects: [[5.46, 0, 9.1, 1.365]], label: [7.3, 0.7] },
    { id: 'wc2', name: 'トイレ', full: 'トイレ2', fl: 2, ch: 2.4, rects: [[0, 0, 0.91, 1.82]], label: [0.46, 1.0] }
  ];
  // 屋外だが床・壁がある部分
  H.outer = [
    { id: 'porch', fl: 1, rect: [0, 5.46, 1.82, 6.37] },       // ポーチ（2階のオーバーハング下）
    { id: 'balc', fl: 2, rect: [5.46, 5.005, 9.1, 6.37] },     // バルコニー（手すり壁 H1150）
    { id: 'void', fl: 2, rect: [1.82, 6.37, 2.73, 6.825] }     // 図面で×印の箱（床面積に含まれない部分）
  ];

  // ---- 開口。壁芯上の2点 [x1,y1,x2,y2]、sill/top は各階FLからの高さ。位置は図面に目盛りを重ねて採寸
  //      記号は図面の建具符号。窓の呼称（例 16520）は 幅165cm×高さ200cm
  function w(fl, id, code, type, x1, y1, x2, y2, top, blind) { var h = +code.slice(3, 5) / 10; return { fl: fl, id: id, code: code, type: type, kind: 'win', x1: x1, y1: y1, x2: x2, y2: y2, sill: Math.round((top - h) * 1000) / 1000, top: top, blind: blind || '' }; }
  // hinge：0=始点側 1=終点側　swing：開く向き（N/S/E/W）　slideTo：引き込む向き
  function d(fl, id, kind, x1, y1, x2, y2, o) { o = o || {}; return { fl: fl, id: id, kind: kind, x1: x1, y1: y1, x2: x2, y2: y2, sill: 0, top: o.top || 2.035, hinge: o.hinge || 0, swing: o.swing || '', slideTo: o.slideTo || 0, open: !!o.open, fixed: !!o.fixed, name: o.name || '' }; }
  H.openings = [
    // 1階 窓（1AS1〜1AS11）
    w(1, '1AS1', '06007', '横すべり出し', 2.96, 0, 3.56, 0, 2.0, 'pleat'),
    w(1, '1AS2', '06007', '横すべり出し', 4.64, 0, 5.24, 0, 2.0, 'pleat'),
    w(1, '1AS3', '03607K', '縦すべり出し', 6.65, 0, 7.01, 0, 2.0),
    w(1, '1AS4', '07409K', 'ルーバー', 7.82, 0, 8.56, 0, 1.68),
    w(1, '1AS5', '06907K', '縦すべり出し', 9.1, 2.4, 9.1, 3.09, 2.03),
    w(1, '1AS6', '06907', '縦すべり出し', 9.1, 4.18, 9.1, 4.87, 2.03),
    w(1, '1AS7', '06907', '縦すべり出し', 9.1, 5.09, 9.1, 5.78, 2.03),
    w(1, '1AS8', '16520', '掃き出し（シャッター付）', 6.44, 6.37, 8.09, 6.37, 2.03, 'curtain'),
    w(1, '1AS9', '16520', '掃き出し（シャッター付）', 2.82, 6.825, 4.47, 6.825, 2.03, 'curtain'),
    w(1, '1AS10', '03607K', '縦すべり出し', 0, 2.11, 0, 2.47, 2.0),
    w(1, '1AS11', '03607K', '縦すべり出し', 0, 1.19, 0, 1.55, 2.0),
    // 1階 ドア
    d(1, '1AD1', 'entrance', 0.64, 5.46, 1.5, 5.46, { top: 2.3, hinge: 1, swing: 'S', name: '玄関ドア' }),
    d(1, '1WD1', 'door', 0.08, 1.82, 0.72, 1.82, { hinge: 0, swing: 'S', name: 'トイレ' }),
    d(1, '1WD2', 'door', 2.73, 1.93, 2.73, 2.62, { hinge: 0, swing: 'W', name: 'ホール⇔和室' }),
    d(1, '1WD3', 'closet', 2.73, 1.02, 2.73, 1.72, { name: '階段下収納', fixed: true }),
    d(1, '1WD4', 'slide', 2.86, 2.73, 5.34, 2.73, { open: true, slideTo: 1, name: '和室⇔リビング（3枚引戸）' }),
    d(1, '1WD5', 'door', 1.82, 2.88, 1.82, 3.57, { hinge: 0, swing: 'E', name: 'ホール⇔リビング' }),
    d(1, '1WD6', 'slide', 5.57, 1.82, 6.32, 1.82, { slideTo: 1, name: '洗面所' }),
    d(1, '1UB', 'door', 7.28, 0.98, 7.28, 1.7, { hinge: 1, swing: 'E', name: '浴室' }),
    // 2階 窓（2AS1〜2AS13）
    w(2, '2AS1', '06009K', 'FIX', 1.08, 0, 1.68, 0, 2.1),
    w(2, '2AS2', '07409K', '引違い', 3.74, 0, 4.48, 0, 2.1),
    w(2, '2AS3', '06907K', '縦すべり出し', 9.1, 0.57, 9.1, 1.26, 1.8),
    w(2, '2AS4', '06907', '縦すべり出し', 9.1, 2.41, 9.1, 3.1, 1.8, 'shade'),
    w(2, '2AS5', '06907', '縦すべり出し', 9.1, 3.29, 9.1, 3.98, 1.8, 'shade'),
    w(2, '2AS6', '16518', '掃き出し', 6.44, 5.005, 8.09, 5.005, 2.13, 'curtain'),
    w(2, '2AS7', '03609', '縦すべり出し', 5.46, 5.5, 5.46, 5.86, 2.1, 'shade'),
    w(2, '2AS8', '06013', '上下窓', 3.79, 6.825, 4.39, 6.825, 2.23, 'curtain'),
    w(2, '2AS9', '06013', '上下窓', 2.9, 6.825, 3.5, 6.825, 2.23, 'curtain'),
    w(2, '2AS10', '06011', '上下窓', 0.61, 6.37, 1.21, 6.37, 2.1, 'shade'),
    w(2, '2AS11', '16511', '引違い', 0, 3.77, 0, 5.42, 2.1, 'curtain'),
    w(2, '2AS12', '03607K', '縦すべり出し', 0, 2.11, 0, 2.47, 2.1),
    w(2, '2AS13', '03607K', '縦すべり出し', 0, 1.2, 0, 1.56, 2.1),
    // 2階 ドア
    d(2, '2WD1', 'door', 0.08, 1.82, 0.72, 1.82, { hinge: 0, swing: 'S', name: 'トイレ' }),
    d(2, '2WD2', 'door', 1.93, 2.73, 2.62, 2.73, { hinge: 1, swing: 'S', name: '洋室3' }),
    d(2, '2WD3', 'slide', 3.79, 1.82, 4.6, 1.82, { slideTo: 1, name: 'ファミリーCL' }),
    d(2, '2WD4', 'door', 3.75, 3.185, 4.43, 3.185, { hinge: 0, swing: 'S', name: '洋室2' }),
    d(2, '2WD5', 'door', 5.46, 2.16, 5.46, 2.84, { hinge: 1, swing: 'W', name: '洋室1' }),
    d(2, '2CL', 'open', 6.86, 1.365, 7.68, 1.365, { top: 2.2, open: true, fixed: true, name: 'クローゼット（下がり壁H200）' })
  ];

  // ---- 同じ室の中にある壁・腰壁・外の壁（ゾーン境界から自動生成されない分）  z0：下端
  H.extraWalls = [
    { fl: 1, x1: 0, y1: 2.73, x2: 0.8, y2: 2.73, h: 2.7 },               // ホールの袖壁（玄関収納の背）
    { fl: 1, x1: 1.82, y1: 1.82, x2: 2.73, y2: 1.82, h: 2.7 },           // 階段下収納の南壁
    { fl: 1, x1: 1.82, y1: 0.91, x2: 1.82, y2: 1.82, h: 2.7 },           // 階段の中壁
    { fl: 1, x1: 1.82, y1: 0.91, x2: 2.275, y2: 0.91, h: 1.45 },         // 階段下収納の北壁
    { fl: 1, x1: 2.73, y1: 0, x2: 2.73, y2: 0.91, z0: 1.1, h: 2.7 },     // 床の間の上（天井下がり CH1100）
    { fl: 1, x1: 8.1, y1: 4.06, x2: 9.1, y2: 4.06, h: 2.7 },             // コンロ横の壁
    { fl: 1, x1: 6.37, y1: 4.06, x2: 8.1, y2: 4.06, h: 1.1 },            // キッチン腰壁（笠木上端 FL+1100）
    { fl: 1, x1: 0, y1: 5.46, x2: 0, y2: 6.37, h: 2.7, ext: true, slot: [5.82, 6.08, 0.7, 2.0] }, // ポーチ袖壁（通風小窓 02513）
    { fl: 2, x1: 1.82, y1: 0.87, x2: 1.82, y2: 1.82, h: 1.0 },           // 2階：階段中央の手すり壁
    { fl: 2, x1: 0.91, y1: 1.82, x2: 1.82, y2: 1.82, h: 1.0 },           // 2階：手すり壁 H1000
    { fl: 2, x1: 5.46, y1: 6.37, x2: 9.1, y2: 6.37, h: 1.15, ext: true, balc: true }, // バルコニー手すり壁 H1150
    { fl: 2, x1: 9.1, y1: 5.005, x2: 9.1, y2: 6.37, h: 1.15, ext: true, balc: true }
  ];
  // 階段の下にもぐる壁は低くする（床の間まわり）
  H.lowWalls = [{ x1: 2.275, y1: 0, x2: 2.275, y2: 0.91, h: 1.45 }, { x1: 2.275, y1: 0.91, x2: 2.73, y2: 0.91, h: 1.45 }];

  // ---- 階段：踏面14（直進4＋回り6＋直進4）、蹴上15。多角形 [x,y]…
  (function () {
    var P = [1.82, 0.89], A = [0.91, 0], tr = [], i, y0 = 1.82, y1 = 0.89, n = 4, dy = (y0 - y1) / n;
    for (i = 0; i < n; i++) tr.push([[0.91, y0 - dy * i], [1.82, y0 - dy * i], [1.82, y0 - dy * (i + 1)], [0.91, y0 - dy * (i + 1)]]);
    var a30 = 0.91 * Math.tan(Math.PI / 6), b30 = 0.89 * Math.tan(Math.PI / 6), xL = 0.91, xR = 2.73;
    tr.push([P, [xL, P[1]], [xL, P[1] - a30]]); tr.push([P, [xL, P[1] - a30], [xL, 0], [P[0] - b30, 0]]); tr.push([P, [P[0] - b30, 0], [P[0], 0]]);
    tr.push([P, [P[0], 0], [P[0] + b30, 0]]); tr.push([P, [P[0] + b30, 0], [xR, 0], [xR, P[1] - a30]]); tr.push([P, [xR, P[1] - a30], [xR, P[1]]]);
    for (i = 0; i < n; i++) tr.push([[1.82, y1 + dy * i], [2.73, y1 + dy * i], [2.73, y1 + dy * (i + 1)], [1.82, y1 + dy * (i + 1)]]);
    H.treads = tr; H.riser = H.fl2 / 15;
  })();
  H.stairAt = function (x, y) { // 階段の踏面の高さ（1階FLから）。階段の外は null
    if (x < 0.91 || x > 2.73 || y < 0 || y > 1.82) return null;
    for (var i = 0; i < H.treads.length; i++) { var p = H.treads[i], inn = false; for (var a = 0, b = p.length - 1; a < p.length; b = a++) if ((p[a][1] > y) !== (p[b][1] > y) && x < (p[b][0] - p[a][0]) * (y - p[a][1]) / (p[b][1] - p[a][1]) + p[a][0]) inn = !inn; if (inn) return H.riser * (i + 1); }
    return x < 1.82 ? H.riser : H.fl2 - H.riser;
  };

  // ---- 設備・造作（図面に描かれているもの）  b:[x1,y1,x2,y2,z1,z2]  m:仕上げ
  H.fixtures = [
    { fl: 1, t: 'toilet', x: 0.45, y: 0.5 }, { fl: 2, t: 'toilet', x: 0.45, y: 0.45 },
    { fl: 1, t: 'vanity', b: [5.55, 0.06, 6.28, 0.58, 0, 0.8] },
    { fl: 1, t: 'washer', b: [6.56, 0.1, 7.2, 0.72, 0, 1.0] },
    { fl: 1, t: 'tub', b: [7.38, 0.09, 8.99, 0.86, 0, 0.5] },
    { fl: 1, t: 'kitchen', b: [6.44, 3.34, 9.02, 4.0, 0, 0.85], sink: [6.7, 3.42, 7.48, 3.92], ih: [8.28, 3.4, 8.88, 3.92] },
    { fl: 1, t: 'hood', b: [8.2, 3.4, 8.96, 4.0, 1.75, 2.5] },
    { fl: 1, t: 'fridge', b: [6.46, 1.92, 7.16, 2.58, 0, 1.8] },
    { fl: 1, t: 'box', n: 'カップボード（棚）', b: [7.24, 1.88, 8.12, 2.29, 0, 0.9], m: 'cab' },
    { fl: 1, t: 'box', n: 'カップボード', b: [8.12, 1.88, 9.01, 2.29, 0, 2.2], m: 'cab', tall: 1 },
    { fl: 1, t: 'box', n: '収納ユニット', b: [8.62, 4.13, 9.02, 6.27, 0, 0.85], m: 'cab' },
    { fl: 1, t: 'box', n: '玄関収納', b: [0.09, 2.83, 0.47, 5.38, 0, 2.2], m: 'cab', tall: 1 },
    { fl: 1, t: 'tokonoma', b: [2.33, 0.08, 2.76, 0.85, 0, 0.12] },
    { fl: 1, t: 'slit', b: [5.42, 2.8, 5.5, 3.46, 0, 2.5] },
    { fl: 2, t: 'box', n: '収納ユニット', b: [2.79, 0.09, 3.38, 1.76, 0, 2.2], m: 'cab', tall: 1 },
    { fl: 2, t: 'hanger', b: [4.63, 0.09, 5.4, 1.76, 0, 1.9] },
    { fl: 2, t: 'box', n: '収納ユニット', b: [5.52, 0.09, 9.01, 0.5, 0, 2.2], m: 'cab', tall: 1 },
    { fl: 2, t: 'box', n: 'デスク一体型収納', b: [2.05, 3.74, 2.67, 5.36, 0, 2.2], m: 'cab', tall: 1 },
    { fl: 2, t: 'desk', b: [2.07, 5.36, 2.67, 6.28, 0.68, 0.72] },
    { fl: 2, t: 'box', n: 'デスク一体型収納', b: [2.79, 3.26, 3.41, 4.9, 0, 2.2], m: 'cab', tall: 1 },
    { fl: 2, t: 'desk', b: [2.79, 4.9, 3.38, 5.88, 0.68, 0.72] }
  ];
  // ---- 外まわり（図面に点線・記号で示されているもの）
  H.outside = { outdoor: [5.57, 6.47, 6.36, 6.77], tank: [5.45, -0.82, 6.15, -0.14], heatpump: [6.4, -0.48, 7.17, -0.14], poles: [6.36, 8.16],
    hoods: [ // 外壁の給排気フード [面, 位置, 1FLからの高さ]
      ['N', 8.16, 2.36], ['N', 6.88, 2.42], ['N', 4.98, 2.5], ['W', 0.62, 2.28], ['W', 0.62, 5.2], ['E', 3.83, 2.38], ['E2', 5.55, 5.35] ] };

  // ---- 空調機（図面に機器の記載は無いので、畳数に合わせた想定）
  //      dir は吹出方向、pos は室内機の位置
  H.acUnits = [
    { zone: 'ldk', x: 5.9, y: 6.28, dir: [0, -1], capC: 5.6, capH: 6.7, label: 'LDK 5.6kW' },
    { zone: 'r1', x: 8.4, y: 1.55, dir: [0, 1], capC: 2.5, capH: 2.8, label: '洋室1 2.5kW' },
    { zone: 'r2', x: 5.28, y: 6.35, dir: [-1, 0], capC: 2.2, capH: 2.5, label: '洋室2 2.2kW' },
    { zone: 'r3', x: 0.6, y: 2.9, dir: [0, 1], capC: 2.2, capH: 2.5, label: '洋室3 2.2kW' }
  ];
  // 床暖房（図面：リビング・ダイニング・キッチンにシート式床暖房）
  H.floorHeat = [[2.71, 3.9, 4.49, 6.4], [6.44, 4.22, 8.23, 5.69], [6.86, 2.68, 8.65, 3.25]];

  // ---- セル → ゾーン
  H.zoneIndex = {}; H.zones.forEach(function (z, i) { H.zoneIndex[z.id] = i; });
  function inRect(r, x, y) { return x > r[0] && x < r[2] && y > r[1] && y < r[3]; }
  H.zoneAt = function (fl, x, y) {
    for (var i = 0; i < H.zones.length; i++) { var z = H.zones[i]; if (z.fl !== fl) continue; for (var k = 0; k < z.rects.length; k++) if (inRect(z.rects[k], x, y)) return i; }
    return -1;
  };
  H.outerAt = function (fl, x, y) { for (var i = 0; i < H.outer.length; i++) if (H.outer[i].fl === fl && inRect(H.outer[i].rect, x, y)) return H.outer[i].id; return null; };
  H.grid = function (fl) { // ny×nx のゾーン番号
    var g = [];
    for (var j = 0; j < H.ny; j++) { g.push([]); for (var i = 0; i < H.nx; i++) g[j].push(H.zoneAt(fl, (i + 0.5) * U, (j + 0.5) * U)); }
    return g;
  };
  // 壁線：ゾーンが変わる境界を 0.455 刻みで拾い、連続するものをまとめる
  H.walls = function (fl) {
    var g = H.grid(fl), out = [];
    function z(i, j) { return (i < 0 || j < 0 || i >= H.nx || j >= H.ny) ? -1 : g[j][i]; }
    function vd(i, j) { return H.outerAt(fl, (i + 0.5) * U, (j + 0.5) * U) === 'void'; }
    function scan(horizontal) {
      var n1 = horizontal ? H.ny : H.nx, n2 = horizontal ? H.nx : H.ny;
      for (var k = 0; k <= n1; k++) {
        var run = null;
        for (var t = 0; t <= n2; t++) {
          var a = -1, b = -1, va = false, vb = false;
          if (t < n2) { if (horizontal) { a = z(t, k - 1); b = z(t, k); va = vd(t, k - 1); vb = vd(t, k); } else { a = z(k - 1, t); b = z(k, t); va = vd(k - 1, t); vb = vd(k, t); } }
          var wall = t < n2 && (a !== b || (va !== vb)), ext = wall && (a < 0 || b < 0);
          if (run && (!wall || run.ext !== ext)) { out.push(run); run = null; }
          if (wall) {
            if (!run) run = horizontal ? { fl: fl, x1: t * U, y1: k * U, x2: 0, y2: k * U, ext: ext } : { fl: fl, x1: k * U, y1: t * U, x2: k * U, y2: 0, ext: ext };
            if (horizontal) run.x2 = (t + 1) * U; else run.y2 = (t + 1) * U;
          }
        }
      }
    }
    scan(true); scan(false);
    return out;
  };
  // 家具（図面に無い仮置き）。b:[x1,y1,x2,y2]
  H.furniture = [
    { fl: 1, t: 'sofa', b: [4.5, 4.1, 5.35, 6.0], face: 'W' }, { fl: 1, t: 'rug', b: [2.9, 3.95, 4.7, 6.1] }, { fl: 1, t: 'lowtable', b: [3.45, 4.55, 4.0, 5.55] },
    { fl: 1, t: 'tv', b: [1.92, 4.1, 2.25, 5.9] }, { fl: 1, t: 'table', b: [6.75, 4.6, 8.15, 5.4] },
    { fl: 1, t: 'chair', b: [6.95, 4.28, 7.37, 4.68], face: 'S' }, { fl: 1, t: 'chair', b: [7.55, 4.28, 7.97, 4.68], face: 'S' }, { fl: 1, t: 'chair', b: [6.95, 5.32, 7.37, 5.72], face: 'N' }, { fl: 1, t: 'chair', b: [7.55, 5.32, 7.97, 5.72], face: 'N' },
    { fl: 1, t: 'zataku', b: [3.65, 0.95, 4.65, 1.65] }, { fl: 1, t: 'plant', x: 2.15, y: 6.45, s: 1 },
    { fl: 2, t: 'bed', b: [7.0, 2.3, 9.0, 3.75], head: 'E', two: 1 }, { fl: 2, t: 'plant', x: 5.75, y: 4.7, s: 0.8 },
    { fl: 2, t: 'bed', b: [4.4, 3.3, 5.38, 5.3], head: 'N' }, { fl: 2, t: 'bed', b: [0.12, 4.25, 1.1, 6.25], head: 'S' },
    { fl: 2, t: 'chair', b: [3.45, 5.18, 3.87, 5.6], face: 'W' }, { fl: 2, t: 'chair', b: [1.55, 5.6, 1.97, 6.02], face: 'E' }
  ];
  H.zoneArea = function (i) { return H.zones[i].rects.reduce(function (s, r) { return s + (r[2] - r[0]) * (r[3] - r[1]); }, 0); };
  return H;
});
