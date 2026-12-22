// グラフィックスカード基板のパラメトリック生成（リファレンス配置＋ネットリスト）
import { Board, padWorld, snap } from './core.js';
import { PART } from './library.js';

export const PRESETS_NOTE = 'sensor は GPU 以外の構成（光学センサーをフレックスケーブルでつなぐ USB3 ブリッジ基板）';
export const PRESETS = {
  flagship: { label: 'フラッグシップ（RTX 5090 級）', gpu: 'gb202', vram: 'k4vaf28', nVram: 16, vcore: 24, vmem: 7, ctl: 'mp29816', memctl: 'up9512r', drmos: 'sic654a', ind: 'l_r15', bulk: 'c_t520', conn: 'j_12v2x6', nConn: 1 },
  highend: { label: 'ハイエンド（RTX 4090 級）', gpu: 'ad102', vram: 'mt61k21', nVram: 12, vcore: 20, vmem: 3, ctl: 'mp2891', memctl: 'up9529q', drmos: 'mp86957', ind: 'l_r22', bulk: 'c_tpe470', conn: 'j_12vhpwr', nConn: 1 },
  radeon: { label: 'Radeon ハイエンド（RX 7900 XTX 級）', gpu: 'navi31', vram: 'h56g42', nVram: 12, vcore: 16, vmem: 3, ctl: 'mp2891', memctl: 'mp2868a', drmos: 'mp87997', ind: 'l_r15', bulk: 'c_gx470', conn: 'j_8pin', nConn: 2 },
  mid: { label: 'ミドルレンジ（RX 7800 XT 級）', gpu: 'navi32', vram: 'k4zaf', nVram: 8, vcore: 10, vmem: 2, ctl: 'mp29816', memctl: 'up9529q', drmos: 'mp87993', ind: 'tpi9664', bulk: 'c_gx470', conn: 'j_8pin', nConn: 2 },
  sensor: { label: 'センサー基板（光学センサー＋フレックスケーブル）', kind: 'sensor' },
  sensorhead: { label: 'センサー側の基板（イメージセンサー＋フレックス端子）', kind: 'sensorhead' },
  entry: { label: 'エントリー（RX 9060 XT 級）', gpu: 'navi44', vram: 'k4zaf', nVram: 4, vcore: 6, vmem: 2, ctl: 'mp29816', memctl: 'up9529q', drmos: 'ncp302150', ind: 'amsla7050', bulk: 'c_gx470', conn: 'j_8pin', nConn: 1, routeFirst: ['HDMI_ML2', 'HDMI_ML3', 'PEX_RX3', 'PEX_RX2', 'PEX_RX1', 'PEX_RX0'] },
};

const GROUPS = [
  ['grp_gpu', 'GPU コア', 'core', '#f2a65a'],
  ['grp_mem', 'メモリ', 'core', '#5ec8f2'],
  ['grp_vcore', 'Vcore VRM', 'power', '#f26d6d'],
  ['grp_vmem', 'Vmem VRM', 'power', '#d98cf0'],
  ['grp_pin', '12V 入力', 'power', '#f0d264'],
  ['grp_aux', '補助レール', 'power', '#a3d977'],
  ['grp_ctrl', '制御・監視', 'analog', '#7fe0c3'],
  ['grp_disp', '映像出力', 'interface', '#8aa4ff'],
  ['grp_pcie', 'PCIe エッジ', 'fixed', '#c9ced6'],
  ['grp_misc', 'その他', 'misc', '#9aa3ad'],
];
export function addGroups(b) { for (const g of GROUPS) b.ensureGroup(...g); }

export function emptyBoard(w = 180, h = 100) {
  const b = new Board(w, h); addGroups(b); b.meta = { kind: 'empty' }; return b;
}

// 光学センサーをフレックスケーブルでつなぐ USB3 ブリッジ基板（60×40mm）。
// センサー側（別基板）は 3D 表示にだけ描く。この基板には FPC コネクタ・ブリッジ IC・USB-C・電源・水晶・フラッシュを載せる
export function generateSensor() {
  const b = new Board(60, 40);
  for (const g of [['grp_bridge', 'ブリッジ IC', 'core', '#f2a65a'], ['grp_cam', 'センサー接続', 'interface', '#5ec8f2'], ['grp_usb', 'USB', 'interface', '#8aa4ff'], ['grp_pwr', '電源', 'power', '#a3d977'], ['grp_ctrl', '水晶・フラッシュ', 'analog', '#7fe0c3'], ['grp_misc', 'その他', 'misc', '#9aa3ad']]) b.ensureGroup(...g);
  b.meta = { kind: 'sensor', prm: { kind: 'sensor' } };
  const put = (id, x, y, group, o = {}) => b.add(PART[id], x, y, { group, ...o });
  const PL = new Set(['GND', '+3V3']), pw = (c, pad, net) => b.connect(c, pad, net, PL.has(net) ? 'plane' : 'power');
  const u = put('cyusb3065', 29, 20, 'grp_bridge', { fixed: true });
  const fpc = put('j_fpc22', 5, 20, 'grp_cam', { rot: 90, fixed: true }), usb = put('j_usbc', 55.5, 20, 'grp_usb', { rot: 270, fixed: true });
  for (const [x, y] of [[4, 4], [56, 4], [4, 36], [56, 36]]) put('hole_m3', x, y, 'grp_misc', { fixed: true });
  // CSI-2：コネクタの並びと同じ順でブリッジ IC の左辺へ
  ['D0N', 'D0P', 'D1N', 'D1P', 'CKN', 'CKP', 'D2N', 'D2P', 'D3N', 'D3P'].forEach((s, i) => { const net = 'CSI_' + s.slice(0, 2) + '_' + s[2]; b.connect(fpc, s, net, 'diff'); b.connect(u, `${i}_0`, net, 'diff'); });
  for (const g of ['GND', 'GND2', 'GND3', 'GND4', 'GND5', 'GND6', 'GND7']) pw(fpc, g, 'GND');
  pw(fpc, '3V3', '+3V3');
  [['SCL', 'CAM_SCL', 1], ['SDA', 'CAM_SDA', 2], ['PWR_EN', 'CAM_PWR_EN', 3], ['LED', 'CAM_LED', 4]].forEach(([p, net, c]) => { b.connect(fpc, p, net, 'signal'); b.connect(u, `0_${c}`, net, 'signal'); });
  for (const [net, x] of [['CAM_SCL', 14], ['CAM_SDA', 16.5]]) { const r = put('r_0402', x, 6.5, 'grp_cam', { rot: 90 }); b.connect(r, '1', net, 'signal'); pw(r, '2', '+3V3'); }
  // USB：SuperSpeed 2 対と USB 2.0 の 1 対
  [['SSTXP', 'USB_SSTX_P', 2], ['SSTXN', 'USB_SSTX_N', 3], ['DP', 'USB_D_P', 4], ['DN', 'USB_D_N', 5], ['SSRXN', 'USB_SSRX_N', 6], ['SSRXP', 'USB_SSRX_P', 7]].forEach(([p, net, r]) => { b.connect(usb, p, net, 'diff'); b.connect(u, `${r}_9`, net, 'diff'); });
  pw(usb, 'GND', 'GND'); pw(usb, 'GND2', 'GND'); pw(usb, 'VBUS', '+5V'); pw(usb, 'VBUS2', '+5V');
  for (const [p, y] of [['CC1', 13.5], ['CC2', 27]]) { const r = put('r_0402', 50, y, 'grp_usb'); b.connect(r, '1', 'USB_' + p, 'signal'); b.connect(usb, p, 'USB_' + p, 'signal'); pw(r, '2', 'GND'); }
  // 電源：5V から 3.3V・1.8V・1.2V を作る
  [['+3V3', 37], ['+1V8', 43.5], ['+1V2', 50]].forEach(([rail, x], i) => {
    const l = put('ap2112', x, i === 2 ? 5.5 : 5, 'grp_pwr'), ci = put('c_0603', x - 0.5, 9, 'grp_pwr'), co = put('c_0603', x - 0.5, 11, 'grp_pwr');
    pw(l, 'VIN', '+5V'); pw(l, 'EN', '+5V'); pw(l, 'GND', 'GND'); pw(l, 'VOUT', rail); pw(ci, '1', '+5V'); pw(ci, '2', 'GND'); pw(co, '1', rail); pw(co, '2', 'GND');
  });
  // ブリッジ IC の電源ピンとパスコン
  for (const p of u.part.pads) { if (u.padNet[p.n] || p.ring === 0) continue; const [r, c] = p.n.split('_').map(Number); pw(u, p.n, p.ring === 1 ? ((r + c) % 2 ? 'GND' : '+3V3') : p.ring === 2 ? ((r + c) % 2 ? 'GND' : '+1V2') : (r + c) % 3 === 0 ? '+1V8' : 'GND'); }
  [['+3V3', 22, 11], ['+3V3', 33, 11], ['+1V2', 22, 29], ['+1V2', 36, 29], ['+1V8', 29, 11], ['+1V8', 29, 29]].forEach(([rail, x, y]) => { const c = put('c_0402', x, y, 'grp_bridge'); pw(c, '1', rail); pw(c, '2', 'GND'); });
  // 水晶とフラッシュ
  const y1 = put('x_19m2', 34, 34, 'grp_ctrl'), fl = put('w25q80', 22, 34.5, 'grp_ctrl');
  b.connect(y1, 'X1', 'XTAL_X1', 'signal'); b.connect(u, '9_6', 'XTAL_X1', 'signal'); b.connect(y1, 'X2', 'XTAL_X2', 'signal'); b.connect(u, '9_7', 'XTAL_X2', 'signal'); pw(y1, 'GND', 'GND'); pw(y1, 'GND2', 'GND');
  [['CS', 1], ['MISO', 2], ['MOSI', 3], ['CLK', 4]].forEach(([p, c]) => { b.connect(fl, p, 'SPI_' + p, 'signal'); b.connect(u, `9_${c}`, 'SPI_' + p, 'signal'); });
  pw(fl, 'VCC', '+3V3'); pw(fl, 'WP', '+3V3'); pw(fl, 'HOLD', '+3V3'); pw(fl, 'GND', 'GND');
  return b;
}

// フレックスケーブルの反対側：イメージセンサーを載せる基板（38×38mm）。
// 22 ピン端子の並びはブリッジ基板側と同じ（Raspberry Pi の 22 ピン配列）。センサーは型番を特定しない概念部品
export function generateSensorHead() {
  const b = new Board(38, 38);
  for (const g of [['grp_sensor', 'イメージセンサー', 'core', '#f2a65a'], ['grp_cam', 'フレックス端子', 'interface', '#5ec8f2'], ['grp_pwr', '電源', 'power', '#a3d977'], ['grp_ctrl', '基準クロック', 'analog', '#7fe0c3'], ['grp_misc', 'その他', 'misc', '#9aa3ad']]) b.ensureGroup(...g);
  b.meta = { kind: 'sensorhead', prm: { kind: 'sensorhead' } };
  const put = (id, x, y, group, o = {}) => b.add(PART[id], x, y, { group, ...o });
  const PL = new Set(['GND', '+3V3']), pw = (c, pad, net) => b.connect(c, pad, net, PL.has(net) ? 'plane' : 'power');
  const u = put('imgsens', 19, 16.5, 'grp_sensor', { fixed: true }), fpc = put('j_fpc22', 19, 33.5, 'grp_cam', { fixed: true, side: 'B' });   // 端子は裏面：表に置くと、まっすぐなケーブルで端子の並びが逆になる
  for (const [x, y] of [[4, 4], [34, 4], [4, 34], [34, 34]]) put('hole_m3', x, y, 'grp_misc', { fixed: true });
  ['D0N', 'D0P', 'D1N', 'D1P', 'CKN', 'CKP', 'D2N', 'D2P', 'D3N', 'D3P'].forEach((s, i) => { const net = 'CSI_' + s.slice(0, 2) + '_' + s[2]; b.connect(fpc, s, net, 'diff'); b.connect(u, `7_${9 - i}`, net, 'diff'); });
  for (const g of ['GND', 'GND2', 'GND3', 'GND4', 'GND5', 'GND6', 'GND7']) pw(fpc, g, 'GND');
  pw(fpc, '3V3', '+3V3');
  [['SCL', 'CAM_SCL', 4], ['SDA', 'CAM_SDA', 5], ['LED', 'CAM_LED', 6]].forEach(([p, net, r]) => { b.connect(fpc, p, net, 'signal'); b.connect(u, `${r}_0`, net, 'signal'); });
  // 電源：3.3V からアナログ 2.8V・入出力 1.8V・コア 1.2V。IO0（電源イネーブル）で一斉に入れる
  b.connect(fpc, 'PWR_EN', 'CAM_PWR_EN', 'signal');
  [['+2V8', 12], ['+1V8', 19], ['+1V2', 26]].forEach(([rail, x]) => {
    const l = put('ap2112', x, 4.5, 'grp_pwr', { fixed: true }), co = put('c_0603', x, 8, 'grp_pwr', { near: null });   // 電源 IC は上辺に固定（センサーと端子の間を高速信号のために空ける）
    pw(l, 'VIN', '+3V3'); b.connect(l, 'EN', 'CAM_PWR_EN', 'signal'); pw(l, 'GND', 'GND'); pw(l, 'VOUT', rail); pw(co, '1', rail); pw(co, '2', 'GND');
  });
  const osc = put('osc_24m', 31.5, 16.5, 'grp_ctrl'); b.connect(osc, 'X1', 'SENSOR_INCK', 'signal'); b.connect(u, '3_9', 'SENSOR_INCK', 'signal'); pw(osc, 'X2', '+1V8'); pw(osc, 'GND', 'GND'); pw(osc, 'GND2', 'GND');
  for (const p of u.part.pads) { if (u.padNet[p.n] || p.ring === 0) continue; const [r, c] = p.n.split('_').map(Number); pw(u, p.n, p.ring === 1 ? ((r + c) % 2 ? 'GND' : '+2V8') : p.ring === 2 ? ((r + c) % 2 ? 'GND' : '+1V8') : (r + c) % 2 ? 'GND' : '+1V2'); }
  [['+2V8', 10.5, 11.5], ['+2V8', 27.5, 11.5], ['+1V8', 7.5, 16.5], ['+1V2', 7.5, 20], ['+1V8', 10.5, 21.5]].forEach(([rail, x, y]) => { const c = put('c_0402', x, y, 'grp_sensor'); pw(c, '1', rail); pw(c, '2', 'GND'); });
  return b;
}

export function generateGPU(prm) {
  if (prm.kind === 'sensor') return generateSensor();
  if (prm.kind === 'sensorhead') return generateSensorHead();
  const gpuP = PART[prm.gpu], vramP = PART[prm.vram], indP = PART[prm.ind], dmP = PART[prm.drmos];
  const gw = gpuP.w, gh = gpuP.h;
  const H = 112;
  const gy = snap(Math.max(gh / 2 + 22, 50)), gx = snap(64 + gw / 2);
  const x0 = gx + gw / 2 + 20;                       // 右メモリ列の外側
  const pitchY = Math.max(indP.h, 6) + 1.5;
  const rows = Math.max(1, Math.floor((H - 26) / pitchY));
  const cols = Math.ceil(prm.vcore / rows);
  const colW = indP.w + 20;
  const stripW = 30 + 20 * (prm.nConn - 1);
  const W = snap(Math.max(x0 + 8 + cols * colW + stripW, 190));
  const b = new Board(W, H);
  addGroups(b);
  b.meta = { kind: 'gpu', prm: { ...prm } };
  if (prm.routeFirst) b.meta.routeFirst = prm.routeFirst.flatMap(n => [n + '_P', n + '_N']);

  const put = (id, x, y, group, o = {}) => b.add(PART[id], x, y, { group, ...o });
  // 大電流・多ピンのレールは内層プレーン、小電流のバイアス系（+5V, +3V3, +PEX）は配線で引く
  const PLANES = new Set(['GND', 'VCORE', 'VMEM', '+12V', '+12V_IN', '+1V8']);
  const pl = (c, pad, net) => b.connect(c, pad, net, PLANES.has(net) ? 'plane' : 'power');
  const two = (c, n1, n2) => { pl(c, '1', n1); pl(c, '2', n2); };
  const wp = (c, name) => padWorld(c, c.part.padMap[name]);

  // ── GPU ──
  const gpu = put(prm.gpu, gx, gy, 'grp_gpu', { fixed: true });
  const used = new Set();
  const sidePads = { top: [], bottom: [], left: [], right: [] };
  for (const p of gpuP.pads) {
    if (p.ring > 2) continue;
    const ax = p.x / (gw / 2), ay = p.y / (gh / 2);
    const side = Math.abs(ay) > Math.abs(ax) ? (ay < 0 ? 'top' : 'bottom') : (ax < 0 ? 'left' : 'right');
    sidePads[side].push(p);
  }
  // GPU の指定辺から、相手ピンの並び順に合わせてボールを割り当てる（交差を減らす）
  function attach(side, dests, cls) {
    const horiz = side === 'top' || side === 'bottom';
    const al = q => horiz ? q.x : q.y;
    const c = dests.reduce((s, d) => s + al(d.pos), 0) / dests.length;
    const free = sidePads[side].filter(p => !used.has(p.n))
      .map(p => [p, p.ring * 2.5 + Math.abs((horiz ? gx + p.x : gy + p.y) - c)]).sort((a, b2) => a[1] - b2[1])
      .slice(0, dests.length).map(a => a[0]).sort((a, b2) => (horiz ? a.x - b2.x : a.y - b2.y));
    dests.sort((a, b2) => al(a.pos) - al(b2.pos));
    dests.forEach((d, i) => {
      const p = free[i]; if (!p) return;
      used.add(p.n);
      b.connect(gpu, p.n, d.net, d.cls || cls); b.connect(d.c, d.pad, d.net, d.cls || cls);
    });
  }

  // ── メモリ ──
  const capH = Math.floor(gw / 12.5), capV = Math.floor(gh / 12.5);
  const plan = [['top', capH], ['right', capV], ['left', capV], ['bottom', capH]];
  let left = prm.nVram, k = 0;
  const vrams = [];
  for (const [side, cap] of plan) {
    const n = Math.min(cap, left); left -= n;
    for (let i = 0; i < n; i++) {
      const off = (i - (n - 1) / 2) * 13;
      const horiz = side === 'top' || side === 'bottom';
      const sgn = side === 'top' || side === 'left' ? -1 : 1;
      const x = horiz ? gx + off : gx + sgn * (gw / 2 + 10), y = horiz ? gy + sgn * (gh / 2 + 10) : gy + off;
      const m = put(prm.vram, x, y, 'grp_mem', { rot: horiz ? 0 : 90, near: gpu.id, nearR: Math.max(gw, gh) / 2 + 12 });
      vrams.push(m);
      const all = vramP.pads.map(p => ({ p, pos: padWorld(m, p) }));
      const dist = q => horiz ? Math.abs(q.pos.y - gy) : Math.abs(q.pos.x - gx);
      const dmin = Math.min(...all.map(dist));
      const row = all.filter(q => dist(q) < dmin + 0.1).sort((a, c2) => horiz ? a.pos.x - c2.pos.x : a.pos.y - c2.pos.y).slice(0, 10);
      const names = ['DQ0', 'DQ1', 'WCK_P', 'WCK_N', 'DQ2', 'DQ3', 'CK_P', 'CK_N', 'CA0', 'CA1'];
      const sig = new Set(row.map(q => q.p.n));
      attach(side, row.map((q, j) => ({ c: m, pad: q.p.n, pos: q.pos, net: `MEM${k}_${names[j]}`, cls: /CK_/.test(names[j]) ? 'diff' : 'signal' })), 'signal');
      for (const p of vramP.pads) if (!sig.has(p.n)) { const [r, c] = p.n.split('_'); pl(m, p.n, (+r + +c) % 2 ? 'VMEM' : 'GND'); }
      // デカップリング：外側に 0603×2、裏面に 0402×4
      for (let j = 0; j < 2; j++) {
        const d = (j - 0.5) * 4;
        const cx = horiz ? x + d : x + sgn * 8.5, cy = horiz ? y + sgn * 8.5 : y + d;
        two(put('c_0603', cx, cy, 'grp_mem', { rot: horiz ? 0 : 90, near: m.id, nearR: 9 }), 'VMEM', 'GND');
      }
      for (let j = 0; j < 4; j++) two(put('c_0402', x + (j % 2 - 0.5) * 4, y + (Math.floor(j / 2) - 0.5) * 4, 'grp_mem', { side: 'B', near: m.id, nearR: 5 }), 'VMEM', 'GND');
      k++;
    }
  }

  // ── 映像出力（左端ブラケット側）──
  const disp = ['j_dp', 'j_dp', 'j_dp', 'j_hdmi'];
  disp.forEach((id, i) => {
    const c = put(id, 2.5, 13 + i * 21.5, 'grp_disp', { rot: 270, fixed: true });   // ブラケット面に合わせて基板端から少し張り出す
    const nm = id === 'j_dp' ? `DP${i}` : 'HDMI';
    // 差動の 5 組（映像 4 レーン＋AUX）は GPU に近い側の列に P / N を隣どうしで並べ、残りの 1 本（HPD）は奥の列へ
    const at = c.part.pads.map(p => ({ c, pad: p.n, pos: padWorld(c, p) })), near = Math.max(...at.map(q => q.pos.x)), row = at.filter(q => q.pos.x > near - 0.1).sort((a, b2) => a.pos.y - b2.pos.y), sig = ['ML0', 'ML1', 'ML2', 'ML3', 'AUX'];
    attach('left', row.slice(0, 10).map((q, j) => ({ ...q, net: `${nm}_${sig[j >> 1]}_${j % 2 ? 'N' : 'P'}` })), 'diff');
    const back = at.filter(q => q.pos.x <= near - 0.1).sort((a, b2) => b2.pos.y - a.pos.y); attach('left', [{ ...back[0], net: `${nm}_HPD` }], 'signal');
    for (const p of c.part.pads) if (!c.padNet[p.n]) pl(c, p.n, 'GND');
  });

  // ── PCIe カードエッジ ──
  const xe = snap(Math.max(gx - 4, 62));
  b.tab = { x0: xe - 43.5, x1: xe + 43.5, h: 7 };
  // 端子の並びは PCIe CEM 規格の x16：部品面 B がカードの受信、裏面 A が送信。どちらでもない端子は GND か未接続
  const pe = put('pcie_b', xe, H + 3.5, 'grp_pcie', { fixed: true }), pa = put('pcie_a', xe, H + 3.5, 'grp_pcie', { fixed: true, side: 'B' });
  const edge = (c, n) => ({ c, pad: n, pos: padWorld(c, c.part.padMap[n]) }), lanes = [], RX = [14, 19, 23, 27, 33, 37, 41, 45, 50, 54, 58, 62, 66, 70, 74, 78], TX = [16, 21, 25, 29, 35, 39, 43, 47, 52, 56, 60, 64, 68, 72, 76, 80];
  for (let i = 0; i < 16; i++) for (const [s, o] of [['P', 0], ['N', 1]]) lanes.push({ ...edge(pe, 'B' + (RX[i] + o)), net: `PEX_RX${i}_${s}` }, { ...edge(pa, 'A' + (TX[i] + o)), net: `PEX_TX${i}_${s}` });
  lanes.sort((a, b2) => a.pos.x - b2.pos.x);
  for (let i = 0; i < 64; i += 16) attach('bottom', lanes.slice(i, i + 16), 'diff');
  attach('bottom', [{ ...edge(pa, 'A13'), net: 'REFCLK_P' }, { ...edge(pa, 'A14'), net: 'REFCLK_N' }], 'diff'); attach('bottom', [{ ...edge(pa, 'A11'), net: 'PERST#' }], 'signal');
  const V12 = ['B1', 'B2', 'B3', 'A2', 'A3'], V33 = ['B8', 'B10', 'A9', 'A10'], NC = new Set(['B5', 'B6', 'B9', 'B11', 'B12', 'B17', 'B30', 'B31', 'B48', 'B81', 'B82', 'A1', 'A5', 'A6', 'A7', 'A8', 'A19', 'A32', 'A33', 'A50']);
  for (const c of [pe, pa]) for (const p of c.part.pads) if (!c.padNet[p.n] && !NC.has(p.n)) pl(c, p.n, V12.includes(p.n) ? '+12V' : V33.includes(p.n) ? '+3V3' : 'GND');

  // ── Vcore VRM（GPU 右側）──
  const ctl = put(prm.ctl, snap(x0 + 8 + cols * colW / 2), H - 8, 'grp_ctrl');
  const nBulk = Math.min(Math.ceil(prm.vcore / 2), 11);
  for (let i = 0; i < nBulk; i++) {
    two(put(prm.bulk, x0 + 3, 10 + i * (H - 30) / Math.max(1, nBulk - 1), 'grp_vcore', { rot: 90, near: gpu.id, nearR: Math.max(gw, gh) / 2 + 30 }), 'VCORE', 'GND');
  }
  for (let i = 0; i < prm.vcore; i++) {
    const col = Math.floor(i / rows), r = i % rows;
    const xi = snap(x0 + 8 + col * colW + indP.w / 2), y = snap(10 + r * pitchY + pitchY / 2 - 3);
    const L = put(prm.ind, xi, y, 'grp_vcore', { near: gpu.id, nearR: Math.max(gw, gh) / 2 + 40 });
    const D = put(prm.drmos, xi + indP.w / 2 + 5.5, y, 'grp_vcore', { rot: 90 });
    b.connect(D, 'SW', `SW${i + 1}`, 'power'); b.connect(L, '1', `SW${i + 1}`, 'power'); pl(L, '2', 'VCORE');
    b.connect(D, 'PWM', `PWM${i + 1}`, 'signal');
    if (ctl.part.padMap['PWM' + (i + 1)]) b.connect(ctl, 'PWM' + (i + 1), `PWM${i + 1}`, 'signal');
    pl(D, 'VIN', '+12V'); pl(D, 'GND', 'GND'); pl(D, 'AGND', 'GND'); pl(D, 'VCC', '+5V');
    for (let j = 0; j < 2; j++) two(put('c_0805hv', D.x + 6.5, y + (j - 0.5) * 2.5, 'grp_vcore', { near: D.id, nearR: 6 }), '+12V', 'GND');
    for (let j = 0; j < 2; j++) two(put('c_0805', xi, y + (j - 0.5) * 3, 'grp_vcore', { side: 'B', near: L.id, nearR: 5 }), 'VCORE', 'GND');
  }
  pl(ctl, 'VCC', '+3V3'); pl(ctl, 'GND', 'GND');
  attach('right', ['VSEN', 'VRTN'].map(n => ({ c: ctl, pad: n, pos: wp(ctl, n), net: 'VCORE_' + n })), 'signal');
  for (let j = 0; j < 2; j++) two(put('c_0402', ctl.x - 7 , ctl.y + (j - 0.5) * 2, 'grp_ctrl', { near: ctl.id, nearR: 7 }), '+3V3', 'GND');

  // ── Vmem VRM（GPU 左側）──
  const mctl = put(prm.memctl, 24, Math.min(H - 30, 14 + prm.vmem * 9 + 3), 'grp_ctrl');
  for (let i = 0; i < prm.vmem; i++) {
    const y = 12 + i * 9;
    const D = put(prm.drmos, 23, y, 'grp_vmem', { rot: 270 });
    const L = put('amsla7050', 32.5, y, 'grp_vmem', { near: gpu.id, nearR: Math.max(gw, gh) / 2 + 45 });
    b.connect(D, 'SW', `MSW${i + 1}`, 'power'); b.connect(L, '1', `MSW${i + 1}`, 'power'); pl(L, '2', 'VMEM');
    b.connect(D, 'PWM', `MPWM${i + 1}`, 'signal');
    if (mctl.part.padMap['PWM' + (i + 1)]) b.connect(mctl, 'PWM' + (i + 1), `MPWM${i + 1}`, 'signal');
    pl(D, 'VIN', '+12V'); pl(D, 'GND', 'GND'); pl(D, 'AGND', 'GND'); pl(D, 'VCC', '+5V');
    two(put('c_0805hv', 16.5, y, 'grp_vmem', { near: D.id, nearR: 7 }), '+12V', 'GND');
    two(put('c_0805', 39, y, 'grp_vmem', { rot: 90, near: L.id, nearR: 8 }), 'VMEM', 'GND');
  }
  pl(mctl, 'VCC', '+3V3'); pl(mctl, 'GND', 'GND');

  // ── 12V 入力（右端）──
  const sx = W - stripW;
  const conns = [];
  for (let i = 0; i < prm.nConn; i++) {
    const c = put(prm.conn, W - 13 - i * 20, 8.5, 'grp_pin', { fixed: true });
    conns.push(c);
    for (const p of c.part.pads) if (p.n[0] === 'V') pl(c, p.n, '+12V_IN'); else if (p.n[0] === 'G') pl(c, p.n, 'GND');
  }
  for (let i = 0; i < 3; i++) two(put('r_shunt', sx + 6 + i * 9, 22, 'grp_pin', { rot: 90, near: conns[0].id, nearR: 22 }), '+12V_IN', '+12V');
  for (let i = 0; i < 2; i++) two(put('l_in', sx + 8 + i * 13, 34, 'grp_pin', { near: conns[0].id, nearR: 30 }), '+12V_IN', '+12V');
  for (let i = 0; i < 3; i++) two(put('c_can270', sx + 6 + i * 9, 46, 'grp_pin', { near: conns[0].id, nearR: 42 }), '+12V', 'GND');
  const mon = put('us5650q', sx + 8, 56, 'grp_ctrl');
  const mcu = put('it8915', sx + 19, 57, 'grp_ctrl');
  pl(mon, 'VCC', '+3V3'); pl(mon, 'GND', 'GND'); pl(mcu, 'VCC', '+3V3'); pl(mcu, 'GND', 'GND');
  b.connect(mon, 'ALERT', 'PWR_ALERT', 'signal'); b.connect(mcu, 'ALERT', 'PWR_ALERT', 'signal');
  for (const s of ['S1', 'S2', 'S3', 'S4']) if (conns[0].part.padMap[s]) { b.connect(conns[0], s, 'SENSE_' + s, 'signal'); b.connect(mcu, s, 'SENSE_' + s, 'signal'); }
  for (let i = 0; i < 3; i++) {
    const f = put('j_fan', W - 5, 70 + i * 12, 'grp_ctrl', { rot: 90, fixed: true });
    pl(f, 'GND', 'GND'); pl(f, 'V12', '+12V');
    b.connect(f, 'PWM', `FAN${i + 1}_PWM`, 'signal'); b.connect(mcu, `FAN_PWM${i + 1}`, `FAN${i + 1}_PWM`, 'signal');
    b.connect(f, 'TACH', `FAN${i + 1}_TACH`, 'signal'); b.connect(mcu, `FAN_TACH${i + 1}`, `FAN${i + 1}_TACH`, 'signal');
  }
  // I²C バス（GPU・各コントローラ・監視 IC・MCU）
  attach('bottom', ['SDA', 'SCL'].map(n => ({ c: ctl, pad: n, pos: wp(ctl, n), net: 'I2C_' + n })), 'signal');
  for (const c of [mctl, mon, mcu]) for (const n of ['SDA', 'SCL']) b.connect(c, n, 'I2C_' + n, 'signal');

  // ── 補助レール・BIOS・水晶 ──
  [['+1V8', H - 24], ['+PEX', H - 11]].forEach(([rail, y], i) => {
    const u = put(i ? 'up1666q' : 'rt6258', 19, y, 'grp_aux');
    const L = put('l_aux', 26, y, 'grp_aux');
    pl(u, 'VIN', '+12V'); pl(u, 'GND', 'GND'); pl(u, 'VCC', '+5V');
    b.connect(u, 'SW', `AUX${i + 1}_SW`, 'power'); b.connect(L, '1', `AUX${i + 1}_SW`, 'power'); pl(L, '2', rail);
    two(put('c_0805', 31.5, y, 'grp_aux', { rot: 90, near: L.id, nearR: 6 }), rail, 'GND');
    two(put('c_0805hv', 14, y, 'grp_aux', { rot: 90, near: u.id, nearR: 6 }), '+12V', 'GND');
  });
  const fl = put('w25q80', 40, H - 9, 'grp_gpu');
  pl(fl, 'VCC', '+1V8'); pl(fl, 'GND', 'GND');
  attach('bottom', ['CS', 'CLK', 'MOSI', 'MISO'].map(n => ({ c: fl, pad: n, pos: wp(fl, n), net: 'SPI_' + n })), 'signal');
  const xt = put('x_27m', gx - gw / 2 - 4, gy - gh / 2 - 4, 'grp_gpu', { near: gpu.id, nearR: Math.max(gw, gh) / 2 + 6 });
  pl(xt, 'GND', 'GND'); pl(xt, 'GND2', 'GND');
  attach('top', ['X1', 'X2'].map(n => ({ c: xt, pad: n, pos: wp(xt, n), net: 'XTAL_' + n })), 'signal');

  // ── 取り付け穴（空いている角） ──
  put('hole_m3', 4.5, H - 4.5, 'grp_pcie', { fixed: true });
  put('hole_m3', W - 13, H - 4.5, 'grp_pcie', { fixed: true });

  // ── GPU の電源ボールと裏面デカップリング ──
  for (const p of gpuP.pads) {
    if (gpu.padNet[p.n]) continue;
    const [r, c] = p.n.split('_').map(Number);
    pl(gpu, p.n, p.ring <= 2 ? 'GND' : p.ring === 3 ? ((r + c) % 2 ? '+1V8' : 'GND') : ((r + c) % 2 ? 'VCORE' : 'GND'));
  }
  const bw = gw - 14, bh = gh - 14, nxc = Math.floor(bw / 3.5), nyc = Math.floor(bh / 3);
  for (let j = 0; j < nyc; j++) for (let i = 0; i < nxc; i++) {
    const big = i % 4 === 3;
    two(put(big ? 'c_0603' : 'c_0402', gx + (i - (nxc - 1) / 2) * 3.5, gy + (j - (nyc - 1) / 2) * 3, 'grp_gpu', { side: 'B', near: gpu.id, nearR: Math.min(bw, bh) / 2 }), 'VCORE', 'GND');
  }
  return b;
}
