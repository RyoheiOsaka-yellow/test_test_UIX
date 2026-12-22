// Vcore 電源（多相降圧）の波形の概算。回路は次のとおりで、SPICE のネットリストと同じものを時間刻みで解く。
//   各相：スイッチ節点（三角波と制御電圧の比較でオン時 12V / オフ時 0V、相ごとに位相をずらす）→ 直列抵抗 → インダクタ → 出力
//   出力：バルクコンデンサ（容量＋ESR）と MLCC（容量＋ESR）の並列、負荷は電流源（途中で段階的に増やす）
// 制御：デューティ = 基準値 ＋ ゲイン ×（目標電圧 − 出力電圧）、0〜95% に制限。
//   目標電圧はロードライン（負荷電流が増えるぶんだけ下げる、既定 0.1mΩ）に従い、
//   制御の応答は 1 次遅れ（帯域 = スイッチング周波数の 1/2）で遅らせる。
//   AC ロードライン（電流が増えた瞬間だけ目標を下げ、時定数 8µs で戻す）も選べる。MP2884A の負荷急変の波形
//   （4 相・6400µF・0→150A、落ち込み約 68mV・約 18µs で回復）は、0.7mΩ・8µs とすると 60〜64mV・約 17µs になり、形もほぼ合う（資料にない L と ESR に幅を持たせた値。0.7mΩ は波形に合わせて選んだ）。
//   直流のロードライン 0.5mΩ の波形（75mV、行き過ぎ 76mV）は、この調整なしで一致する。
//   出力が目標より 15mV 以上下がったら全相を一斉にオンにする（資料にある「電圧の窓を外れたときの非線形応答」を単純化したもの）。
// 実機のコントローラそのものではないので、落ち込みの大きさは目安。
// 仮定の根拠：同じ系列のコントローラ MPS MP2884A（NVIDIA Open VReg 用）のデータシートでは、
//   スイッチング周波数は 200kHz〜5MHz で設定でき、特性例は 500kHz。ロードラインは設定式で 0mΩ（無効）と 0.5mΩ の例があり、
//   負荷急変の試験は 500A/µs。実機は非線形制御で、ここの線形モデルより速く応答する。
// 前提：スイッチング 500kHz、直列抵抗 = インダクタの DCR 0.3mΩ ＋ パワーステージ 1.2mΩ、
// バルク 1 個の ESR 6mΩ、MLCC は直流バイアスで容量 6 割・ESR 3mΩ、負荷は定格の 50% → 100% を 500A/µs で変化。
const num = (s, unit) => { const m = new RegExp('([0-9.]+)\\s*' + unit).exec(s || ''); return m ? parseFloat(m[1]) : null; };
export const PDN = { fsw: 500e3, vin: 12, vout: 1.0, rSeries: 1.5e-3, esrBulk: 6e-3, esrMlcc: 3e-3, derate: 0.6, tStep: 150e-6, tEnd: 400e-6, slew: 500e6, kp: 20, dMax: 0.95, rLL: 0.1e-3, bw: 0.5, win: 0.015, rAC: 0, tAC: 8e-6 };   // rAC, tAC: AC ロードライン（電流の変化分だけ一時的に目標電圧を下げる機能）の抵抗と減衰の時定数。0 で無効   // win: 誤差がこの電圧を超えたら全相を一斉にオンにする（非線形応答）   // bw: 制御帯域 ÷ スイッチング周波数

export function vrmParams(b) {
  const gpu = b.comps.find(c => c.part.family === 'gpu'); if (!gpu) return null;
  const ph = b.comps.filter(c => c.part.family === 'ind' && c.group === 'grp_vcore'); if (!ph.length) return null;
  const L = (num(ph[0].part.spec, 'nH') || 150) * 1e-9;
  let cBulk = 0, nBulk = 0, cMlcc = 0, nMlcc = 0;
  for (const c of b.comps) {
    if (c.part.cat !== 'cap' || !Object.values(c.padNet).includes('VCORE')) continue;
    const uF = num(c.part.spec, '[µu]F') || 0;
    if (c.part.family === 'mlcc') { cMlcc += uF * 1e-6 * PDN.derate; nMlcc++; } else { cBulk += uF * 1e-6; nBulk++; }
  }
  const iMax = (gpu.part.val || 0) / PDN.vout;
  return { N: ph.length, L, cBulk, nBulk, cMlcc, nMlcc, esrBulk: nBulk ? PDN.esrBulk / nBulk : 0, esrMlcc: nMlcc ? PDN.esrMlcc / nMlcc : 0, i1: iMax * 0.5, i2: iMax, ...PDN, rise: iMax * 0.5 / PDN.slew };
}

// over: 値を直接指定するとき（資料の試験条件との比較など）
export function vrmSim(b, over) {
  const p = over ? { ...PDN, cMlcc: 0, nMlcc: 0, esrMlcc: 0, ...over } : vrmParams(b); if (!p || (!p.cBulk && !p.cMlcc)) return null;
  const { N, L, fsw, vin, vout, rSeries: R } = p, T = 1 / fsw, D = (vout + p.i1 / N * R) / vin;   // 軽いほうの負荷で 1.0V になるデューティ
  const dt = T / 1000, steps = Math.round(p.tEnd / dt), iL = new Float64Array(N).fill(p.i1 / N);
  const hasB = p.cBulk > 0, hasM = p.cMlcc > 0, gB = hasB ? 1 / p.esrBulk : 0, gM = hasM ? 1 / p.esrMlcc : 0;
  let vB = vout, vM = vout, v = vout, dcF = D, slow = p.i1; const tau = 1 / (2 * Math.PI * fsw * p.bw);
  const every = 25, wave = new Float32Array(Math.ceil(steps / every));
  let rLo = 1e9, rHi = -1e9, vMin = 1e9, vEnd = 0, nEnd = 0;
  for (let s = 0; s < steps; s++) {
    const t = s * dt, load = t < p.tStep ? p.i1 : t < p.tStep + p.rise ? p.i1 + (p.i2 - p.i1) * (t - p.tStep) / p.rise : p.i2;
    let sum = 0; for (let k = 0; k < N; k++) sum += iL[k];
    v = (sum - load + vB * gB + vM * gM) / (gB + gM);
    slow += dt * (sum - slow) / p.tAC;
    const err = vout - p.rLL * (sum - p.i1) - p.rAC * (sum - slow) - v;
    dcF += dt * (D + p.kp * err - dcF) / tau;
    const trip = 0.5 * (1 + Math.tanh((err - p.win) / 1e-3));   // 電圧が窓を下回ったら全相オン
    const dc = trip * p.dMax + (1 - trip) * Math.min(p.dMax, Math.max(0, dcF));
    for (let k = 0; k < N; k++) { const tri = Math.abs(2 * ((t / T + k / N) % 1) - 1); iL[k] += dt * ((tri > 1 - dc ? vin : 0) - iL[k] * R - v) / L; }
    if (hasB) vB += dt * (v - vB) * gB / p.cBulk; if (hasM) vM += dt * (v - vM) * gM / p.cMlcc;
    if (t > p.tStep - 20 * T && t < p.tStep) { rLo = Math.min(rLo, v); rHi = Math.max(rHi, v); }
    if (t >= p.tStep) vMin = Math.min(vMin, v);
    if (t > p.tEnd - 10 * T) { vEnd += v; nEnd++; }
    if (s % every === 0) wave[s / every] = v;
  }
  const dIL = vout * (1 - vout / vin) / (L * fsw), C = p.cBulk + p.cMlcc;
  return { ...p, D, ripple: rHi - rLo, vBefore: (rHi + rLo) / 2, vMin, droop: (rHi + rLo) / 2 - vMin, vEnd: vEnd / nEnd, vTarget: vout - p.rLL * (p.i2 - p.i1), dIL, C, f0: 1 / (2 * Math.PI * Math.sqrt(L / N * C)), wave, waveDt: dt * every };
}

// 同じ回路の SPICE ネットリスト（ngspice で実行できる）
export function spiceNetlist(b) {
  const p = vrmParams(b); if (!p) return '* Vcore の電源回路が見つかりません\n';
  const T = 1 / p.fsw, D = (p.vout + p.i1 / p.N * p.rSeries) / p.vin, e = v => v.toExponential(6), o = [];
  o.push(`* GPU基板スタジオ：Vcore ${p.N} 相降圧（比例制御＋ロードライン＋応答の遅れ）`, `* L=${(p.L * 1e9).toFixed(0)}nH/相  fsw=${p.fsw / 1e3}kHz  バルク ${p.nBulk} 個  MLCC ${p.nMlcc} 個  負荷 ${p.i1.toFixed(0)}A → ${p.i2.toFixed(0)}A`);
  for (let k = 0; k < p.N; k++) {
    // 三角波（位相 k/N）と制御電圧を比べてスイッチ節点を 12V / 0V に切り替える（切り替わりは tanh でなめらかにする）
    const u = `(time*${p.fsw} + ${(k / p.N).toFixed(6)})`;
    o.push(`Bsw${k} sw${k} 0 V = ${p.vin / 2}*(1 + tanh(300*(abs(2*(${u} - floor(${u})) - 1) - 1 + v(ctl))))`, `R${k} sw${k} x${k} ${e(p.rSeries)}`, `L${k} x${k} sum ${e(p.L)} IC=${e(p.i1 / p.N)}`);
  }
  // 電流検出（0V 電源）、ロードラインつきの誤差、1 次遅れ、デューティの制限
  o.push('Vsense sum out 0', 'Bslow sraw 0 V = i(Vsense)', 'Rs sraw slow 1k', `Cs slow 0 ${e(p.tAC / 1000)} IC=${e(p.i1)}`, `Braw raw 0 V = ${e(D)} + ${p.kp}*(${p.vout} - ${e(p.rLL)}*(i(Vsense) - ${e(p.i1)}) - ${e(p.rAC)}*(i(Vsense) - v(slow)) - v(out))`, `Rf raw flt 1k`, `Cf flt 0 ${e(1 / (2 * Math.PI * p.fsw * p.bw) / 1000)} IC=${e(D)}`, `Btrip trip 0 V = 0.5*(1 + tanh((${p.vout} - ${e(p.rLL)}*(i(Vsense) - ${e(p.i1)}) - ${e(p.rAC)}*(i(Vsense) - v(slow)) - v(out) - ${p.win})/1m))`, `Bctl ctl 0 V = v(trip)*${p.dMax} + (1 - v(trip))*min(max(v(flt), 0), ${p.dMax})`);
  if (p.cBulk) o.push(`Rb out cb ${e(p.esrBulk)}`, `Cb cb 0 ${e(p.cBulk)} IC=${p.vout}`);
  if (p.cMlcc) o.push(`Rm out cm ${e(p.esrMlcc)}`, `Cm cm 0 ${e(p.cMlcc)} IC=${p.vout}`);
  o.push(`Iload out 0 PWL(0 ${e(p.i1)} ${e(p.tStep)} ${e(p.i1)} ${e(p.tStep + p.rise)} ${e(p.i2)})`,
    `.tran 2n ${e(p.tEnd)} 0 2n UIC`,
    `.meas tran vhi MAX v(out) FROM=${e(p.tStep - 20 * T)} TO=${e(p.tStep)}`, `.meas tran vlo MIN v(out) FROM=${e(p.tStep - 20 * T)} TO=${e(p.tStep)}`,
    `.meas tran vmin MIN v(out) FROM=${e(p.tStep)} TO=${e(p.tEnd)}`, `.meas tran vend AVG v(out) FROM=${e(p.tEnd - 10 * T)} TO=${e(p.tEnd)}`, '.end', '');
  return o.join('\n');
}
