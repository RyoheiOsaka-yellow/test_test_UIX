/* 住宅の多数室 熱回路網モデル（概算）。
   各室＝「空気」と「躯体・家具（蓄熱）」の2節点。空気は準定常で毎ステップ連立して解き、蓄熱側を10分刻みで進める。
   1年=8760時間 × 6ステップ。結果は室ごとの時刻別温度・空調負荷・電力。
   すべて推計であり、設計計算（外皮計算・一次エネ計算）の代わりにはならない。 */
(function (root, f) { if (typeof module === 'object' && module.exports) module.exports = f(require('./house.js')); else root.MODEL = f(root.HOUSE); })(this, function (H) {
  var NZ = H.zones.length, DT = 600, SUB = 6, RHOC = 1206; // 空気の容積比熱 J/m3K
  var ORI = { N: H.rot, E: 90 + H.rot, S: 180 + H.rot, W: 270 + H.rot }; // 各面の法線方位（北から時計回り）

  // ------------------------------------------------------------ 仕様
  var INS = {
    std: { name: '図面仕様（GW16K 90mm／床XPS60mm）', wall: 0.50, roof: 0.40, floor: 0.48, door: 2.33, leak: 0.15 },
    g6: { name: '断熱等級6相当', wall: 0.32, roof: 0.17, floor: 0.34, door: 1.75, leak: 0.07 },
    g7: { name: '断熱等級7相当', wall: 0.20, roof: 0.12, floor: 0.24, door: 0.95, leak: 0.04 }
  };
  var WIN = {
    pair: { name: 'アルミ樹脂複合 Low-E複層（図面）', u: 2.33, eta: 0.32 },
    resin: { name: '樹脂 Low-E複層（ガス入）', u: 1.5, eta: 0.30 },
    triple: { name: '樹脂 トリプルLow-E', u: 0.9, eta: 0.25 }
  };
  var VENT = { ex3: { name: '第3種（図面）', eff: 0, fan: 10 }, hx1: { name: '第1種 熱交換', eff: 0.8, fan: 40 } };
  var HVAC = { room: { name: '各室エアコン（在室時）' }, roomfh: { name: '各室エアコン＋床暖房' }, whole: { name: '全館空調（24時間）' } };
  function defaults() { return { ins: 'std', win: 'pair', vent: 'ex3', hvac: 'room', setC: 26, setH: 21, doors: 'closed', price: 31 }; }

  // ------------------------------------------------------------ 形状 → 熱回路
  var NET = null;
  function buildNet() {
    if (NET) return NET;
    var U = H.cell, n = { ext: [], win: [], door: [], part: [], vert: [], roofA: [], floorG: [], floorX: [], area: [], vol: [], perim: [], idoors: [], extArea: 0 };
    for (var i = 0; i < NZ; i++) { n.ext.push({ N: 0, E: 0, S: 0, W: 0 }); n.win.push([]); n.door.push(0); n.part.push(new Float32Array(NZ)); n.vert.push(new Float32Array(NZ)); n.roofA.push(0); n.floorG.push(0); n.floorX.push(0); n.area.push(H.zoneArea(i)); n.vol.push(H.zoneArea(i) * H.zones[i].ch); n.perim.push(0); }
    var g = { 1: H.grid(1), 2: H.grid(2) };
    function z(fl, i, j) { return (i < 0 || j < 0 || i >= H.nx || j >= H.ny) ? -1 : g[fl][j][i]; }
    [1, 2].forEach(function (fl) {
      for (var j = 0; j <= H.ny; j++) for (var i = 0; i < H.nx; i++) { // 水平の境界
        var a = z(fl, i, j - 1), b = z(fl, i, j); if (a === b) continue;
        if (a >= 0) n.perim[a] += U; if (b >= 0) n.perim[b] += U;
        if (a >= 0 && b >= 0) { n.part[a][b] += U; n.part[b][a] += U; } else if (a >= 0) n.ext[a].S += U; else n.ext[b].N += U;
      }
      for (var i2 = 0; i2 <= H.nx; i2++) for (var j2 = 0; j2 < H.ny; j2++) {
        var c = z(fl, i2 - 1, j2), e = z(fl, i2, j2); if (c === e) continue;
        if (c >= 0) n.perim[c] += U; if (e >= 0) n.perim[e] += U;
        if (c >= 0 && e >= 0) { n.part[c][e] += U; n.part[e][c] += U; } else if (c >= 0) n.ext[c].E += U; else n.ext[e].W += U;
      }
    });
    for (var j3 = 0; j3 < H.ny; j3++) for (var i3 = 0; i3 < H.nx; i3++) { // 上下階の重なり
      var lo = g[1][j3][i3], up = g[2][j3][i3], A = U * U;
      if (lo >= 0) n.floorG[lo] += A;
      if (lo >= 0 && up >= 0) { n.vert[lo][up] += A; n.vert[up][lo] += A; }
      else if (lo >= 0) n.roofA[lo] += A;       // 上が屋外（バルコニー下など）
      else if (up >= 0) n.floorX[up] += A;      // 下が屋外（ポーチ上）
      if (up >= 0) n.roofA[up] += A;
    }
    H.openings.forEach(function (o) {
      var hz = Math.abs(o.y1 - o.y2) < 1e-6, mx = (o.x1 + o.x2) / 2, my = (o.y1 + o.y2) / 2, len = hz ? Math.abs(o.x2 - o.x1) : Math.abs(o.y2 - o.y1);
      var a = H.zoneAt(o.fl, hz ? mx : mx - 0.2, hz ? my - 0.2 : my), b = H.zoneAt(o.fl, hz ? mx : mx + 0.2, hz ? my + 0.2 : my), A = len * (o.top - o.sill);
      if (a >= 0 && b >= 0) { n.idoors.push({ a: a, b: b, A: A, o: o }); return; }
      var zi = a >= 0 ? a : b, ori = hz ? (a >= 0 ? 'S' : 'N') : (a >= 0 ? 'E' : 'W');
      o.zone = zi; o.ori = ori;
      if (o.kind === 'win') n.win[zi].push({ A: A, ori: ori, o: o }); else n.door[zi] += A;
    });
    NET = n; return n;
  }

  // 外皮平均熱貫流率 UA値（概算）
  function envelope(p) {
    var n = buildNet(), ins = INS[p.ins], win = WIN[p.win], q = 0, A = 0, parts = { wall: 0, win: 0, roof: 0, floor: 0, door: 0 };
    for (var i = 0; i < NZ; i++) {
      var ch = H.zones[i].fl === 1 ? H.fl2 : H.eave, wallA = (n.ext[i].N + n.ext[i].E + n.ext[i].S + n.ext[i].W) * ch, winA = 0;
      n.win[i].forEach(function (w) { winA += w.A; });
      var opaque = wallA - winA - n.door[i];
      parts.wall += opaque * ins.wall; parts.win += winA * win.u; parts.door += n.door[i] * ins.door; parts.roof += n.roofA[i] * ins.roof;
      parts.floor += (n.floorG[i] * 0.7 + n.floorX[i]) * ins.floor;
      A += wallA + n.roofA[i] + n.floorG[i] + n.floorX[i];
    }
    q = parts.wall + parts.win + parts.door + parts.roof + parts.floor;
    return { UA: q / A, q: q, A: A, parts: parts };
  }

  // ------------------------------------------------------------ 気象・太陽
  function weatherFromData(o) {
    var T = Float32Array.from(o.T), run = new Float32Array(8760), s = 0, mean = 0;
    for (var h = 0; h < 8760; h++) mean += T[h] / 8760;
    for (var k = 0; k < 24; k++) s += T[(8760 - 24 + k) % 8760];
    for (var h2 = 0; h2 < 8760; h2++) { s += T[h2] - T[(h2 - 24 + 8760) % 8760]; run[h2] = s / 24; }
    return { name: o.name, short: o.short || o.name, lat: o.lat, T: T, I: Float32Array.from(o.I), RH: Float32Array.from(o.RH), WS: Float32Array.from(o.WS), sky: Uint8Array.from(o.sky), run: run, mean: mean };
  }
  function sunPos(lat, doy, hour) { // 高度・方位（北から時計回り）ラジアン
    var d = 23.45 * Math.PI / 180 * Math.sin(2 * Math.PI * (284 + doy) / 365), L = lat * Math.PI / 180, w = (hour - 12) * 15 * Math.PI / 180;
    var sh = Math.sin(L) * Math.sin(d) + Math.cos(L) * Math.cos(d) * Math.cos(w), alt = Math.asin(Math.max(-1, Math.min(1, sh)));
    var az = Math.atan2(Math.sin(w), Math.cos(w) * Math.sin(L) - Math.tan(d) * Math.cos(L)) + Math.PI;
    return { alt: alt, az: az, sinAlt: sh };
  }
  function splitSolar(I, sinAlt, doy) { // 水平面全天 → 直達（法線面）・拡散（Erbs）
    if (I < 2 || sinAlt < 0.03) return { dn: 0, df: Math.max(0, I) };
    var I0 = 1367 * (1 + 0.033 * Math.cos(2 * Math.PI * doy / 365)) * sinAlt, kt = Math.min(1, I / I0), fd;
    if (kt <= 0.22) fd = 1 - 0.09 * kt; else if (kt <= 0.8) fd = 0.9511 - 0.1604 * kt + 4.388 * kt * kt - 16.638 * kt * kt * kt + 12.336 * kt * kt * kt * kt; else fd = 0.165;
    var df = I * fd; return { dn: Math.min(1100, (I - df) / Math.max(0.08, sinAlt)), df: df };
  }
  function vertIrr(sp, sun, ori) { // 鉛直面日射 W/m2
    var c = Math.cos(sun.alt) * Math.cos(sun.az - ORI[ori] * Math.PI / 180);
    return (sun.alt > 0 && c > 0 ? sp.dn * c : 0) + sp.df * 0.5 + (sp.dn * Math.max(0, sun.sinAlt) + sp.df) * 0.1;
  }

  // ------------------------------------------------------------ 暮らし方（4人家族の想定）
  function occupied(id, h, wd) {
    if (id === 'ldk') return wd ? ((h >= 6 && h < 8) || (h >= 17 && h < 23)) : (h >= 7 && h < 23);
    if (id === 'r1') return h >= 23 || h < 6;
    if (id === 'r2' || id === 'r3') return h >= 21 || h < 7;
    return false;
  }
  function gains(id, h, wd) { // 内部発熱 W
    var o = occupied(id, h, wd);
    if (id === 'ldk') return 130 + (o ? 4 * 65 + 260 + ((h === 18 || h === 7) ? 500 : 0) : 0);
    if (id === 'r1') return o ? 2 * 60 + 20 : 5;
    if (id === 'r2' || id === 'r3') return o ? 60 + ((h >= 21 && h < 23) ? 80 : 10) : 5;
    if (id === 'bath') return (h >= 19 && h < 22) ? 250 : 0;
    if (id === 'senmen') return (h >= 19 && h < 22) ? 60 : 10;
    return 8;
  }
  function copCool(To) { return Math.max(2.5, Math.min(6.5, 4.8 - 0.11 * (To - 27))); }
  function copHeat(To) { return Math.max(2.0, Math.min(5.5, 4.3 + 0.10 * (To - 7))) * (To < 4 ? 0.9 : 1); }

  // ------------------------------------------------------------ 年間シミュレーション
  function simulate(wx, p) {
    var n = buildNet(), ins = INS[p.ins], win = WIN[p.win], vent = VENT[p.vent], whole = p.hvac === 'whole', fh = p.hvac === 'roomfh';
    var Gout = new Float32Array(NZ), Gmo = new Float32Array(NZ), Gg = new Float32Array(NZ), Hm = new Float32Array(NZ), Cm = new Float32Array(NZ), solOp = [], K = [], capC = new Float32Array(NZ), capH = new Float32Array(NZ);
    var ids = H.zones.map(function (z) { return z.id; }), iLdk = H.zoneIndex.ldk;
    for (var i = 0; i < NZ; i++) {
      var z = H.zones[i], ch = z.fl === 1 ? H.fl2 : H.eave, e = n.ext[i], winA = 0;
      n.win[i].forEach(function (w) { winA += w.A; });
      var wallA = (e.N + e.E + e.S + e.W) * ch - winA - n.door[i];
      Gout[i] = winA * win.u + n.door[i] * ins.door + RHOC / 3600 * n.vol[i] * (0.5 * (1 - vent.eff) + ins.leak);
      Gmo[i] = wallA * ins.wall + (n.roofA[i] + n.floorX[i]) * ins.roof;
      Gg[i] = n.floorG[i] * ins.floor;
      Hm[i] = 3.0 * (2 * n.area[i] + n.perim[i] * z.ch);
      Cm[i] = n.area[i] * 60e3 + n.perim[i] * z.ch * 12e3;
      solOp.push({ N: e.N * ch * ins.wall * 0.4 / 25, E: e.E * ch * ins.wall * 0.4 / 25, S: e.S * ch * ins.wall * 0.4 / 25, W: e.W * ch * ins.wall * 0.4 / 25, R: n.roofA[i] * ins.roof * 0.8 / 25 * (z.fl === 2 ? 0.6 : 1) });
      var row = new Float32Array(NZ);
      for (var j = 0; j < NZ; j++) row[j] = n.part[i][j] * z.ch * 2.2 + n.vert[i][j] * 1.4;
      K.push(row);
    }
    n.idoors.forEach(function (dd) {
      var o = dd.o, open = o.fixed ? o.open : (p.doors === 'open' ? o.kind !== 'closet' : o.open), g;
      if (o.kind === 'closet') return;
      g = open ? (o.kind === 'slide' ? 70 * Math.min(3, dd.A / 1.6) : 90) : 2.2 * dd.A + 7;
      K[dd.a][dd.b] += g; K[dd.b][dd.a] += g;
    });
    var s1 = H.zoneIndex.hall1, s2 = H.zoneIndex.hall2; K[s1][s2] += 120; K[s2][s1] += 120; // 階段の吹き抜け
    if (whole) { // 全館：居室と廊下・洗面まで面積按分で吹き出す。トイレ・浴室・収納は通気で追従
      var tot = 0, cond = ['ldk', 'wa', 'hall1', 'senmen', 'r1', 'r2', 'r3', 'hall2', 'fcl'];
      cond.forEach(function (id) { tot += n.area[H.zoneIndex[id]]; });
      cond.forEach(function (id) { var k = H.zoneIndex[id]; capC[k] = 7100 * n.area[k] / tot; capH[k] = 8000 * n.area[k] / tot; });
      cond.forEach(function (ia) { cond.forEach(function (ib) { if (ia !== ib) K[H.zoneIndex[ia]][H.zoneIndex[ib]] += 260 * n.area[H.zoneIndex[ia]] * n.area[H.zoneIndex[ib]] / (tot * tot); }); }); // 循環風による室間の混合
      ['wc1', 'wc2', 'bath', 'cl'].forEach(function (id) { var k = H.zoneIndex[id], nb = id === 'wc1' ? s1 : id === 'wc2' ? s2 : id === 'bath' ? H.zoneIndex.senmen : H.zoneIndex.r1; K[k][nb] += 12; K[nb][k] += 12; });
    } else H.acUnits.forEach(function (u) { var k = H.zoneIndex[u.zone]; capC[k] = u.capC * 1000; capH[k] = u.capH * 1000; });
    var Ksum = new Float32Array(NZ); for (var a = 0; a < NZ; a++) for (var b = 0; b < NZ; b++) Ksum[a] += K[a][b];

    var Ta = new Float32Array(NZ), Tm = new Float32Array(NZ), q = new Float32Array(NZ), Qa = new Float32Array(NZ), Qm = new Float32Array(NZ);
    var R = { p: p, Ta: new Float32Array(8760 * NZ), Tm: new Float32Array(8760 * NZ), Q: new Float32Array(8760 * NZ), E: new Float32Array(8760), Eh: new Float32Array(8760), Ec: new Float32Array(8760), Ef: new Float32Array(8760), FH: new Uint8Array(8760), heat: new Uint8Array(8760) };
    var aux = vent.fan + (whole ? 60 : 0), copK = whole ? 0.88 : 1;
    for (var pass = 0; pass < 2; pass++) { // 1周目は助走（12月の状態を作る）
      var h0 = pass === 0 ? 8760 - 24 * 21 : 0;
      if (pass === 0) for (var c = 0; c < NZ; c++) { Tm[c] = 16; Ta[c] = 16; }
      for (var h = h0; h < 8760; h++) {
        var doy = Math.floor(h / 24), hr = h % 24, wd = (doy + 3) % 7 < 5, To = wx.T[h], run = wx.run[h], heatMode = run < 16;
        var Tg = 0.55 * run + 0.45 * wx.mean, sun = sunPos(wx.lat, doy + 1, hr + 0.5), sp = splitSolar(wx.I[h], sun.sinAlt, doy + 1), Iv = { N: vertIrr(sp, sun, 'N'), E: vertIrr(sp, sun, 'E'), S: vertIrr(sp, sun, 'S'), W: vertIrr(sp, sun, 'W') };
        var shade = run > 22 ? 0.55 : 1, eH = 0, eC = 0, eF = 0, fhOn = 0;
        for (var zI = 0; zI < NZ; zI++) {
          var sol = 0; n.win[zI].forEach(function (w) { sol += w.A * win.eta * Iv[w.ori] * shade; });
          var so = solOp[zI], op = so.N * Iv.N + so.E * Iv.E + so.S * Iv.S + so.W * Iv.W + so.R * wx.I[h], gn = gains(ids[zI], hr, wd);
          Qa[zI] = 0.4 * sol + 0.5 * gn; Qm[zI] = 0.6 * sol + 0.5 * gn + op;
        }
        var occL = occupied('ldk', hr, wd);
        if (fh && heatMode && occL && Tm[iLdk] < 23.5) { fhOn = 1; }
        var accQ = new Float32Array(NZ);
        for (var st = 0; st < SUB; st++) {
          for (var it = 0; it < 7; it++) for (var k = 0; k < NZ; k++) {
            var num = Gout[k] * To + Hm[k] * Tm[k] + Qa[k], den = Gout[k] + Hm[k] + Ksum[k], Kr = K[k];
            for (var m = 0; m < NZ; m++) if (Kr[m] > 0) num += Kr[m] * Ta[m];
            var Tf = num / den, qq = 0, on = whole ? true : occupied(ids[k], hr, wd);
            if (!whole && heatMode && (ids[k] === 'r1' || ids[k] === 'r2' || ids[k] === 'r3')) on = (hr >= 21 && hr < 23) || (hr >= 6 && hr < 7 && ids[k] === 'r1') || (hr === 6 && ids[k] !== 'r1'); // 冬の寝室は就寝前と起床時だけ暖房
            if (on && capH[k] > 0) {
              if (heatMode && Tf < p.setH) qq = Math.min(capH[k], den * (p.setH - Tf));
              else if (!heatMode && Tf > p.setC) qq = -Math.min(capC[k], den * (Tf - p.setC));
            }
            Ta[k] = Tf + qq / den; q[k] = qq;
          }
          for (var k2 = 0; k2 < NZ; k2++) {
            var qm = Hm[k2] * (Ta[k2] - Tm[k2]) + Gmo[k2] * (To - Tm[k2]) + Gg[k2] * (Tg - Tm[k2]) + Qm[k2] + (fhOn && k2 === iLdk ? 1500 : 0);
            Tm[k2] += qm * DT / Cm[k2]; accQ[k2] += q[k2] / SUB;
          }
        }
        if (pass === 0) continue;
        for (var k3 = 0; k3 < NZ; k3++) {
          R.Ta[h * NZ + k3] = Ta[k3]; R.Tm[h * NZ + k3] = Tm[k3]; R.Q[h * NZ + k3] = accQ[k3];
          var qa = accQ[k3]; if (qa > 1) { var plr = qa / capH[k3]; eH += qa / (copHeat(To) * copK * (0.78 + 0.22 * Math.min(1, plr / 0.3))); }
          else if (qa < -1) { var pl2 = -qa / capC[k3]; eC += -qa / 0.8 / (copCool(To) * copK * (0.78 + 0.22 * Math.min(1, pl2 / 0.3))); }
        }
        if (fhOn) eF = 1500;
        R.Eh[h] = eH / 1000; R.Ec[h] = eC / 1000; R.Ef[h] = eF / 1000; R.E[h] = (eH + eC + eF + aux) / 1000; R.FH[h] = fhOn; R.heat[h] = heatMode ? 1 : 0;
      }
    }
    R.sum = summarize(wx, R); R.env = envelope(p);
    return R;
  }

  function summarize(wx, R) {
    var s = { kwh: 0, heat: 0, cool: 0, fh: 0, aux: 0, months: [], shockN: 0, dShock: 0, senWin: 0, ldkWin: 0, wakeN: 0, wake: 0, wakeS: 0, wcMin: 99, hot2: 0, hot2N: 0, comfN: 0, comfAll: 0 };
    var iS = H.zoneIndex.senmen, iL = H.zoneIndex.ldk, i1 = H.zoneIndex.r1, i3 = H.zoneIndex.r3, iW = H.zoneIndex.wc1, md = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31], hI = 0;
    for (var m = 0; m < 12; m++) {
      var mk = 0;
      for (var d = 0; d < md[m] * 24; d++, hI++) {
        var hr = hI % 24, b = hI * NZ; mk += R.E[hI]; s.heat += R.Eh[hI]; s.cool += R.Ec[hI]; s.fh += R.Ef[hI];
        var winter = m === 11 || m < 2, summer = m === 6 || m === 7;
        if (winter && hr >= 19 && hr < 23) { s.shockN++; s.senWin += R.Ta[b + iS]; s.ldkWin += R.Ta[b + iL]; }
        if (winter && hr === 5) { s.wakeN++; s.wake += R.Ta[b + i1]; s.wakeS += R.Ta[b + iS]; }
        if (winter && R.Ta[b + iW] < s.wcMin) s.wcMin = R.Ta[b + iW];
        if (summer && hr === 20) { s.hot2N++; s.hot2 += R.Ta[b + i3]; }
        var ok = 1; for (var k = 0; k < NZ; k++) { var t = (R.Ta[b + k] + R.Tm[b + k]) / 2; if (t < 18 || t > 28) { ok = 0; break; } }
        s.comfAll += ok; s.comfN++;
      }
      s.months.push(mk); s.kwh += mk;
    }
    s.aux = s.kwh - s.heat - s.cool - s.fh; s.cost = s.kwh * R.p.price;
    s.senWin /= s.shockN; s.ldkWin /= s.shockN; s.dShock = s.ldkWin - s.senWin; s.wake /= s.wakeN; s.wakeS /= s.wakeN; s.hot2 /= s.hot2N; s.comf = s.comfAll / s.comfN;
    return s;
  }

  // ------------------------------------------------------------ 時刻の補間
  function stateAt(R, wx, t) { // t：年初からの時間（小数）
    var h = Math.floor(t) % 8760, f = t - Math.floor(t), h1 = (h + 1) % 8760, o = { Ta: new Float32Array(NZ), Tm: new Float32Array(NZ), Q: new Float32Array(NZ) };
    for (var k = 0; k < NZ; k++) {
      o.Ta[k] = R.Ta[h * NZ + k] * (1 - f) + R.Ta[h1 * NZ + k] * f; o.Tm[k] = R.Tm[h * NZ + k] * (1 - f) + R.Tm[h1 * NZ + k] * f;
      o.Q[k] = R.Q[(f < 0.5 ? h : h1) * NZ + k];
    }
    o.To = wx.T[h] * (1 - f) + wx.T[h1] * f; o.I = wx.I[h] * (1 - f) + wx.I[h1] * f; o.E = R.E[h]; o.fh = R.FH[f < 0.5 ? h : h1]; o.heat = R.heat[h];
    var doy = Math.floor(h / 24) + 1; o.sun = sunPos(wx.lat, doy, (t % 24)); o.sp = splitSolar(o.I, o.sun.sinAlt, doy);
    return o;
  }

  // ------------------------------------------------------------ 室内の温度ムラ（表示用の場）
  //   ゾーン温度を土台に、窓・外壁ぎわの冷え/暑さ、日だまり、吹き出し気流、床暖房、上下温度差を重ねる
  var FG = null;
  function fieldGrid() {
    if (FG) return FG;
    var c = 0.13, nx = Math.round(H.W / c), ny = Math.round(H.D / c) + 1, g = { c: c, nx: nx, ny: ny, zone: {}, dExt: {}, fh: null };
    [1, 2].forEach(function (fl) {
      var zn = new Int8Array(nx * ny), de = new Float32Array(nx * ny).fill(9);
      for (var j = 0; j < ny; j++) for (var i = 0; i < nx; i++) zn[j * nx + i] = H.zoneAt(fl, (i + 0.5) * c, (j + 0.5) * c);
      for (var j2 = 0; j2 < ny; j2++) for (var i2 = 0; i2 < nx; i2++) { // 外壁までの距離（簡易：4方向走査）
        if (zn[j2 * nx + i2] < 0) continue; var best = 9;
        for (var dd = 1; dd < 14; dd++) {
          if (i2 - dd < 0 || zn[j2 * nx + i2 - dd] < 0 && H.zoneAt(fl, (i2 - dd + 0.5) * c, (j2 + 0.5) * c) < 0) { best = Math.min(best, dd * c); }
          if (i2 + dd >= nx || zn[j2 * nx + i2 + dd] < 0) best = Math.min(best, dd * c);
          if (j2 - dd < 0 || zn[(j2 - dd) * nx + i2] < 0) best = Math.min(best, dd * c);
          if (j2 + dd >= ny || zn[(j2 + dd) * nx + i2] < 0) best = Math.min(best, dd * c);
          if (best < 9) break;
        }
        de[j2 * nx + i2] = best;
      }
      g.zone[fl] = zn; g.dExt[fl] = de;
    });
    var fhm = new Uint8Array(nx * ny);
    for (var j3 = 0; j3 < ny; j3++) for (var i3 = 0; i3 < nx; i3++) { var x = (i3 + 0.5) * c, y = (j3 + 0.5) * c; H.floorHeat.forEach(function (r) { if (x > r[0] && x < r[2] && y > r[1] && y < r[3]) fhm[j3 * nx + i3] = 1; }); }
    g.fh = fhm; FG = g; return g;
  }
  function gradient(R, st, k) { // 上下温度勾配 K/m（暖房時：エアコンは足元が冷え、床暖房は均一に近い）
    var A = buildNet().area[k], q = st.Q[k] / Math.max(4, A), g;
    if (q > 0) g = Math.min(2.2, 0.022 * q); else if (q < 0) g = Math.min(0.9, 0.006 * -q); else g = 0.15 + Math.min(0.6, Math.abs(st.Ta[k] - st.Tm[k]) * 0.2);
    var leak = INS[R.p.ins].wall / 0.5; g *= 0.55 + 0.45 * leak;
    if (st.fh && H.zones[k].id === 'ldk') g *= 0.45;
    return g;
  }
  // 立体の温度場：表示用。時間で変わらない「効き方の分布（カーネル）」を先に作り、毎回は係数を掛けて足すだけにする
  //   nz 層（床上 0.05m から 0.38m 刻み）。壁の中など室の無いセルは最寄りの室の値で埋める
  var NZL = 7, Z0 = 0.05, DZ = 0.38, VK = null;
  function volumeKernels() {
    if (VK) return VK; buildNet(); // 窓の所属室を先に決める
    var g = fieldGrid(), nx = g.nx, ny = g.ny, c = g.c, N = nx * ny, v = { nx: nx, ny: ny, nz: NZL, z0: Z0, dz: DZ, c: c, fl: {} };
    [1, 2].forEach(function (fl) {
      var zn = g.zone[fl], de = g.dExt[fl], k = { wall: new Float32Array(N), wc: [], wh: [], ah: [], ac: [], fh: [], wins: H.openings.filter(function (o) { return o.fl === fl && o.kind === 'win' && o.zone != null; }), src: new Int32Array(N), zone: new Int8Array(N), valid: [] };
      var units = {}; H.acUnits.forEach(function (u) { units[H.zoneIndex[u.zone]] = u; });
      for (var i = 0; i < N; i++) if (zn[i] >= 0) { k.wall[i] = 0.22 * Math.exp(-de[i] / 0.45); k.valid.push(i); }
      for (var L = 0; L < NZL; L++) {
        var zh = Z0 + DZ * L, wc = new Float32Array(N), wh = new Float32Array(N), ah = new Float32Array(N), ac = new Float32Array(N), fh = new Float32Array(N);
        k.valid.forEach(function (id) {
          var x = (id % nx + 0.5) * c, y = (Math.floor(id / nx) + 0.5) * c, z = zn[id];
          k.wins.forEach(function (o) {
            if (o.zone !== z) return;
            var mx = (o.x1 + o.x2) / 2, my = (o.y1 + o.y2) / 2, hz = o.y1 === o.y2, half = (hz ? o.x2 - o.x1 : o.y2 - o.y1) / 2;
            var du = Math.max(0, Math.abs(hz ? x - mx : y - my) - half), dv = Math.abs(hz ? y - my : x - mx), dist = Math.sqrt(du * du + dv * dv), Aw = (o.top - o.sill) * half * 2;
            var low = Math.max(0, 1 - Math.max(0, zh - o.sill) / 2.2), b = 0.075 * Math.sqrt(Aw) * Math.exp(-dist / 0.75); // 冷気は窓下から床へ落ちる
            wc[id] += b * (0.6 + 0.8 * low); wh[id] += b;
          });
          var un = units[z]; if (un) { // 吹き出し気流の当たるところ
            var rx = x - un.x, ry = y - un.y, s = rx * un.dir[0] + ry * un.dir[1], r = Math.abs(rx * un.dir[1] - ry * un.dir[0]);
            if (s >= 0) { var lat = Math.exp(-r * r / (0.25 + 0.12 * s * s)), w = 1.3 + 0.3 * s;
              ah[id] = 4.5 * (0.35 + 0.65 * Math.min(1, zh / 1.5)) * Math.exp(-Math.pow((s - 1.6 - 1.2 * zh) / w, 2)) * lat;
              ac[id] = -3.6 * (1 - 0.3 * Math.min(1, zh / 2)) * Math.exp(-Math.pow((s - 2.6) / w, 2)) * lat; }
          }
          if (fl === 1 && g.fh[id]) fh[id] = 5.5 * Math.exp(-zh / 0.35) + 0.4;
        });
        [wc, wh, ah, ac, fh].forEach(function (a) { for (var ps = 0; ps < 2; ps++) smoothIn(a, zn, nx, ny); });
        k.wc.push(wc); k.wh.push(wh); k.ah.push(ah); k.ac.push(ac); k.fh.push(fh);
      }
      for (var q = 0; q < N; q++) { // 室の無いセル → 最寄りの室のセル
        if (zn[q] >= 0) { k.src[q] = q; k.zone[q] = zn[q]; continue; }
        var X = q % nx, Y = Math.floor(q / nx), best = -1, bd = 1e9;
        for (var rj = -9; rj <= 9; rj++) for (var ri = -9; ri <= 9; ri++) { var xx = X + ri, yy = Y + rj; if (xx < 0 || yy < 0 || xx >= nx || yy >= ny || zn[yy * nx + xx] < 0) continue; var dd = ri * ri + rj * rj; if (dd < bd) { bd = dd; best = yy * nx + xx; } }
        k.src[q] = best; k.zone[q] = best >= 0 ? zn[best] : -1;
      }
      v.fl[fl] = k;
    });
    VK = v; return v;
  }
  function smoothIn(a, zn, nx, ny) { // 同じ室の中だけでなじませる
    var t = new Float32Array(a.length);
    for (var j = 0; j < ny; j++) for (var i = 0; i < nx; i++) {
      var q = j * nx + i, z = zn[q]; if (z < 0) continue; var s = a[q] * 2, n = 2;
      if (i > 0 && zn[q - 1] === z) { s += a[q - 1]; n++; } if (i < nx - 1 && zn[q + 1] === z) { s += a[q + 1]; n++; }
      if (j > 0 && zn[q - nx] === z) { s += a[q - nx]; n++; } if (j < ny - 1 && zn[q + nx] === z) { s += a[q + nx]; n++; }
      t[q] = s / n;
    }
    a.set(t);
  }
  function computeVolume(R, st, fl, out) {
    var V = volumeKernels(), k = V.fl[fl], zn0 = fieldGrid().zone[fl], nx = V.nx, N = nx * V.ny, p = R.p, uw = WIN[p.win].u, uwall = INS[p.ins].wall, c = V.c, zi, L, n, i, id;
    out = out || new Float32Array(N * NZL);
    var base = new Float32Array(NZ), grad = new Float32Array(NZ), dT = new Float32Array(NZ), qh = new Float32Array(NZ), qc = new Float32Array(NZ), zn = k.zone;
    for (zi = 0; zi < NZ; zi++) { base[zi] = 0.5 * (st.Ta[zi] + st.Tm[zi]); grad[zi] = gradient(R, st, zi); dT[zi] = st.To - st.Ta[zi]; }
    if (p.hvac !== 'whole') H.acUnits.forEach(function (u) { var z = H.zoneIndex[u.zone], q = st.Q[z]; if (Math.abs(q) < 30) return; if (q > 0) qh[z] = 0.35 + 0.65 * Math.min(1, q / (u.capH * 1000)); else qc[z] = 0.35 + 0.65 * Math.min(1, -q / (u.capC * 1000)); });
    for (L = 0; L < NZL; L++) {
      var zh = Z0 + DZ * L, o = L * N, wc = k.wc[L], wh = k.wh[L], ah = k.ah[L], ac = k.ac[L], fh = k.fh[L];
      for (n = 0; n < k.valid.length; n++) {
        id = k.valid[n]; zi = zn[id]; var d = dT[zi];
        out[o + id] = base[zi] + grad[zi] * (zh - H.zones[zi].ch / 2) + d * (uwall * k.wall[id] + uw * (d < 0 ? wc[id] : wh[id])) + qh[zi] * ah[id] + qc[zi] * ac[id] + (st.fh ? fh[id] : 0);
      }
    }
    // 日だまり：点から太陽へ向かう線が窓を通るか
    if (st.sun.alt > 0.03 && st.sp.dn > 40) {
      var sx = Math.sin(st.sun.az - H.rot * Math.PI / 180), sy = -Math.cos(st.sun.az - H.rot * Math.PI / 180), tanA = Math.tan(st.sun.alt), amp = st.sp.dn * 0.0085 * WIN[p.win].eta / 0.32 * ((!st.heat && st.To > 22) ? 0.55 : 1);
      var sunA = []; for (L = 0; L < NZL; L++) sunA.push(new Float32Array(N)); var hit = false;
      k.wins.forEach(function (w) {
        var hz = w.y1 === w.y2, mx = w.x1, my = w.y1, a1 = hz ? w.x1 : w.y1, a2 = hz ? w.x2 : w.y2;
        var out1 = w.ori === 'N' ? -sy : w.ori === 'S' ? sy : w.ori === 'E' ? sx : -sx; if (out1 <= 0.03) return;
        for (n = 0; n < k.valid.length; n++) { id = k.valid[n]; if (zn[id] !== w.zone) continue;
          var x = (id % nx + 0.5) * c, y = (Math.floor(id / nx) + 0.5) * c, tt = hz ? (my - y) / sy : (mx - x) / sx; if (tt < 0 || tt > 7) continue;
          var px = hz ? x + sx * tt : y + sy * tt; if (px < a1 || px > a2) continue;
          for (L = 0; L < NZL; L++) { var pz = Z0 + DZ * L + tt * tanA; if (pz > w.sill && pz < w.top) { sunA[L][id] = amp; hit = true; } } }
      });
      if (hit) for (L = 0; L < NZL; L++) { smoothIn(sunA[L], zn0, nx, V.ny); smoothIn(sunA[L], zn0, nx, V.ny); for (n = 0; n < k.valid.length; n++) { id = k.valid[n]; out[L * N + id] += sunA[L][id]; } }
    }
    for (L = 0; L < NZL; L++) { var oo = L * N; for (i = 0; i < N; i++) { var s = k.src[i]; if (s !== i) out[oo + i] = s >= 0 ? out[oo + s] : st.To; } }
    return out;
  }
  function sampleVolume(vol, x, y, zh) { // 任意の点の温度
    var V = volumeKernels(), nx = V.nx, N = nx * V.ny, i = Math.max(0, Math.min(nx - 1, Math.floor(x / V.c))), j = Math.max(0, Math.min(V.ny - 1, Math.floor(y / V.c))), f = Math.max(0, Math.min(NZL - 1.001, (zh - Z0) / DZ)), L = Math.floor(f), q = j * nx + i;
    return vol[L * N + q] * (1 - f + L) + vol[(L + 1) * N + q] * (f - L);
  }

  return { H: H, NZ: NZ, INS: INS, WIN: WIN, VENT: VENT, HVAC: HVAC, ORI: ORI, defaults: defaults, buildNet: buildNet, envelope: envelope, weatherFromData: weatherFromData, sunPos: sunPos, splitSolar: splitSolar,
    occupied: occupied, simulate: simulate, stateAt: stateAt, fieldGrid: fieldGrid, volumeKernels: volumeKernels, computeVolume: computeVolume, sampleVolume: sampleVolume, gradient: gradient, copCool: copCool, copHeat: copHeat };
});
