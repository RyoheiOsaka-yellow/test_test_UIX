// 3D の質（12/22）: 材質（めっき・溶接・床）、溶接ビードの形とつながり、H 形鋼の R、背景と階調、止まったときの仕上げ（多重サンプル）
const log = (k, v) => console.log(k + ':', typeof v === 'string' ? v : JSON.stringify(v));
const chk = (name, ok) => console.log('CHECK ' + JSON.stringify({ name, ok: !!ok }));
const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (/shader error|WebGL: INVALID|Program Info Log/i.test(m.text())) errs.push(m.text().slice(0, 200)); });
await page.waitForFunction(() => window.app && app.model, null, { timeout: 60000 });
await page.evaluate(async () => { document.querySelectorAll('.modal-back,.guide-ov').forEach(m => m.remove()); if (app.v3) app.v3.hideEntry?.(); if (app.shell) app.shell.enterApp(4); await app.startSample(() => app.loadDemo()); if (app.shell) app.shell.goStep(4); }); await page.waitForTimeout(1000);

// ===== (1) ビードのつながりと形 =====
const g = await page.evaluate(async () => { const THREE = await import('three'); const W = await import('./js/geo/welds.js'); const V = (...a) => new THREE.Vector3(...a);
  // 板（法線 +Y）の上に立つ角柱のまわり: 辺 1 は z 方向（壁の法線 +X）、辺 2 は x 方向（壁の法線 +Z）。角 (0,0,100) で出隅
  const w1 = { from: [0, 0, 0], to: [0, 0, 100], n1: [1, 0, 0], n2: [0, 1, 0] }, w2 = { from: [0, 0, 100], to: [-80, 0, 100], n1: [0, 0, 1], n2: [0, 1, 0] }, inn = { from: [0, 0, 0], to: [60, 0, 0], n1: [0, 0, 1], n2: [0, 1, 0] };
  const show = e => e.map(x => x.map(v => typeof v === 'string' ? v : 'wrap:' + v.wrap.toArray().map(Math.round).join())); const e1 = W.beadEnds([w1, w2]), e2 = W.beadEnds([w1, inn]), e3 = W.beadEnds([w1, { ...w1, from: [0, 0, 100], to: [0, 0, 180] }]), e4 = W.beadEnds([w1]);
  const mk = (w, ends, lod = 400) => W.filletBead({ from: V(...w.from), to: V(...w.to), n1: V(...w.n1), n2: V(...w.n2), size: 6, lod, ends }); const vol = m => { const p = m.geometry.attributes.position, ix = m.geometry.index; const a = V(), b = V(), c = V(); let s = 0; for (let i = 0; i < ix.count; i += 3) { a.fromBufferAttribute(p, ix.getX(i)); b.fromBufferAttribute(p, ix.getX(i + 1)); c.fromBufferAttribute(p, ix.getX(i + 2)); s += a.dot(b.clone().cross(c)) / 6; } return s; }; const box = m => { m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox; return [...b.min.toArray(), ...b.max.toArray()].map(v => +v.toFixed(2)); };
  const flat = mk(w1, ['flat', 'flat']), tap = mk(w1, null), wrap = mk(w1, e1[0]), flipd = W.filletBead({ from: V(0, 0, 100), to: V(0, 0, 0), n1: V(1, 0, 0), n2: V(0, 1, 0), size: 6, lod: 400, ends: ['flat', 'flat'] }), butt = W.buttBead({ from: V(0, 0, 0), to: V(0, 0, 100), n: V(0, 1, 0), t: 6, lod: 400 }), short = mk({ ...w1, to: [0, 0, 5] }, null); const nan = m => [...m.geometry.attributes.position.array, ...m.geometry.attributes.normal.array].some(v => !Number.isFinite(v));
  return { e1: show(e1), e2: show(e2), e3: show(e3), e4: show(e4), vFlat: vol(flat), vTap: vol(tap), vWrap: vol(wrap), vFlip: vol(flipd), vButt: vol(butt), bFlat: box(flat), bTap: box(tap), bWrap: box(wrap), nan: [flat, tap, wrap, flipd, butt, short].some(nan), mass: [flat.userData.mass, tap.userData.mass, wrap.userData.mass], len: wrap.userData.length, tris: tap.geometry.index.count / 3 }; });
log('bead', g);
chk('つながり: 出隅は片方が回り込み（もう片方は突き当て）、入隅と一直線の続きは突き当て、相手のない端は絞る', g.e1[0].join('|') === 'taper|wrap:0,0,1' && g.e1[1][0] === 'flat' && g.e1[1][1] === 'taper' && g.e2[0][0] === 'flat' && g.e2[0][1] === 'taper' && g.e2[1][0] === 'flat' && g.e3[0][1] === 'flat' && g.e3[1][0] === 'flat' && g.e4[0].join() === 'taper,taper');
chk('ビードは閉じた立体で、面はすべて外向き（体積が正）。体積は脚長 6 mm の三角形 1,800 mm³ より少し多い（凸の余盛り）。向きを逆に引いても同じ', g.vFlat > 1800 && g.vFlat < 2250 && Math.abs(g.vFlip - g.vFlat) < 120 && g.vButt > 0 && !g.nan);
chk('絞った端は細くなり（体積が減る）、長さは変わらない。回り込みは角の先へ脚長ぶん出る', g.vTap < g.vFlat && g.vTap > g.vFlat * 0.85 && g.bTap[2] === 0 && g.bTap[5] === 100 && g.bWrap[5] > 105.5 && g.bWrap[5] < 106.6 && g.vWrap > g.vTap);
chk('形を変えても、溶接の長さと質量（数量・見積に入る値）は変わらない', g.len === 100 && new Set(g.mass.map(m => m.toFixed(9))).size === 1);

// ===== (2) 架台の中の溶接・材質・表示スタイル =====
const m = await page.evaluate(async () => { const M = await import('./js/geo/materials.js'); const P = await import('./js/geo/profiles.js'); const v = app.viewer; const welds = () => { const o = []; v.modelRoot.traverse(x => { if (x.isMesh && x.userData.part?.kind === 'weld') o.push(x); }); return o; };
  v.setDisplayStyle('shaded-edges'); const w0 = welds(); const a = { n: w0.length, fin: [...new Set(w0.map(x => (x.userData._tb || x.material).userData.finish))], coat: [...new Set(w0.map(x => x.userData.coat || '-'))], bg: !!v.scene.background?.isTexture, tone: v.renderer.toneMapping, grid: v.grid.visible, floor: v.floor.visible };
  v.setDisplayStyle('realistic'); const w1 = welds(); const b = { fin: [...new Set(w1.map(x => x.material.userData.finish))], coat: w1.filter(x => x.material.userData.coat).length, ripple: w1.every(x => x.material.normalMap === M.weldNormalMap()), floor: v.floor.visible, grid: v.grid.visible, lazy: !!v.floor.material.userData.lazyTex, fade: v.floor.material.userData.uniforms.fadeR.value.toArray().map(Math.round), bg: !!v.scene.background?.isTexture };
  v.setDisplayStyle('shaded-edges'); const w2 = welds(); const back = w2.every(x => (x.userData._tb || x.material).userData.finish === 'WELD');
  const hb = P.buildMember({ spec: 'H-100x100x6x8', length: 500, lod: 400 }), hl = P.buildMember({ spec: 'H-100x100x6x8', length: 500, lod: 200 }); const fil = hb.children.filter(c => c.userData.fillet); const out = fil.map(c => { const p = c.geometry.attributes.position, n = c.geometry.attributes.normal; let s = 0; for (let i = 0; i < p.count; i += 3) { const e = (k, q) => p.array[(i + k) * 3 + q] - p.array[i * 3 + q]; const cx = e(1, 1) * e(2, 2) - e(1, 2) * e(2, 1), cy = e(1, 2) * e(2, 0) - e(1, 0) * e(2, 2), cz = e(1, 0) * e(2, 1) - e(1, 1) * e(2, 0); s += (cx * p.getX(i) + cy * p.getY(i) + cz * p.getZ(i)) / 6; } return +(s / 500).toFixed(2); });
  const ch = P.buildMember({ spec: 'C-100x50x5x7.5', length: 500, lod: 400 }).children.filter(c => c.userData.fillet).length;
  return { a, b, back, fil: out, filLow: hl.children.filter(c => c.userData.fillet).length, ch }; });
log('style', m);
chk('「陰影＋輪郭」では溶接は金属の地の色（工場溶接と分かる）。めっき品の溶接には、上に乗る仕上げ（HDZ）の印が付く', m.a.n > 20 && m.a.fin.join() === 'WELD' && m.a.coat.some(c => /^HDZ/.test(c)));
chk('「リアル」では、溶接にも部材と同じめっき・塗装が乗り、波目は残る。表示を戻すと、溶接も元の材質に戻る', m.b.coat > 0 && m.b.fin.some(f => /^HDZ/.test(f)) && m.b.ripple && m.back);
chk('「リアル」の床は計算で描くコンクリート（写真を取りに行かない）。外側は背景に溶ける。背景は階調のある無地', m.b.floor && !m.b.grid && !m.b.lazy && m.b.fade[1] > m.b.fade[0] && m.b.fade[0] > 500 && m.a.bg && m.b.bg && !m.a.floor && m.a.grid && m.a.tone === 7);
chk('H 形鋼の付け根に R が 4 か所付く（R8 で 1 か所 13.7 mm²、面は外向き）。詳細度 200 では付けない。溝形鋼は 2 か所のまま', m.fil.length === 4 && m.fil.every(v => v > 12.5 && v < 15) && m.filLow === 0 && m.ch === 2);

// ===== (3) 見ている大きさに合わせた陰影と輪郭線 =====
const t = await page.evaluate(async () => { const v = app.viewer; v.setDisplayStyle('shaded-edges'); const edge = () => [...v._edgeMats].find(([k]) => k.startsWith('shaded-edges'))[1].opacity; const ao = () => v.gtao?.gtaoMaterial.uniforms.radius.value; const inst = app.model.instances.find(i => i.mark === 'MF-1'); const g = app.groups.get(inst.id); let u = null; g.traverse(o => { if (!u && o.userData.part?.kind === 'ubolt') u = o; });
  v.fit(undefined, 3, { animate: false }); v.render(); const far = { e: edge(), ao: ao() }; v.focusOn(u, { animate: false, zoom: true, fill: 0.9 }); v.render(); const near = { e: edge(), ao: ao() }; v.fit(undefined, 1.25, { animate: false }); v.render(); return { far, near }; });
log('scale', t);
chk('引くと輪郭線が薄く（線が詰まって黒くならない）、寄ると濃い。陰影（AO）の届く長さは、引くと長く、寄ると短い', t.far.e < t.near.e - 0.1 && t.far.ao > t.near.ao * 2);

// ===== (4) 止まったときの仕上げ =====
const s = await page.evaluate(async () => { const v = app.viewer; if (!v.composer) return { skip: true }; const q0 = v.quality; v.setQuality(true); /* 試験用の画面は高品質を切って開くことがある */ await new Promise(r => setTimeout(r, 400)); v.cancelTween(); const auto = v.stillOn; const soft = /swiftshader|llvmpipe/i.test((() => { const gl = v.renderer.getContext(); const e = gl.getExtension('WEBGL_debug_renderer_info'); return gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER); })());
  v.fitShadow(); v.render(); const cam0 = v.camera.matrixWorld.toArray().join(), pr0 = v.camera.projectionMatrix.toArray().join(), sun0 = v.sun.position.toArray().join(); const gl = v.renderer.getContext(); const read = () => { const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight; const a = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, a); return a; };
  v._stillOk = true; v._ao = 1; v.render(); const A = read(); for (let i = 1; i <= 6; i++) v._stillSample(i, i === 6); const B = read(); let sum = 0, big = 0, ma = 0, mb = 0; for (let i = 0; i < A.length; i += 4) { const d = Math.abs(A[i] - B[i]); sum += d; if (d > 24) big++; ma += A[i]; mb += B[i]; } const n = A.length / 4;
  const r = { auto, soft, diff: +(sum / n).toFixed(3), bigPct: +(big / n * 100).toFixed(3), mean: [ma / n, mb / n].map(x => +x.toFixed(1)), cam: v.camera.matrixWorld.toArray().join() === cam0, proj: v.camera.projectionMatrix.toArray().join() === pr0, sun: v.sun.position.toArray().join() === sun0, smaa: v.smaa.enabled, screen: v.composer.renderToScreen, view: v.camera.view?.enabled || false };
  // 視点を変えずに描き直すと、まとめて重ねた絵に差し替わる。視点を変えると、ふつうの 1 枚に戻る
  v._stillDone = v._camKey(); v._still = null; v._stillRefT = 0; v._fast = false; v.render(); r.refresh = v._still?.n; v._stillRefT = 0; v.camera.position.x += 40; v.camera.updateMatrixWorld(); v.render(); r.moved = v._still; v.camera.position.x -= 40;
  v.setQuality(false); r.low = v.stillOn; v.setQuality(true); const u = v.screenshot(320, 200); r.shot = u.startsWith('data:image/png') && u.length > 3000; r.after = [v.renderer.domElement.clientWidth, v.container.clientWidth]; v._stillOk = null; v._stillReset(); v._stillDone = null; v.setQuality(q0); return r; });
log('still', s);
chk('ソフトウェア描画（GPU なし）では、仕上げは自動で切れる。高品質を切っても切れる', s.skip || (s.soft ? s.auto === false : true) && s.low === false);
chk('仕上げの絵は、明るさが変わらず（平均の差 1 以内）、変わるのは輪郭と影の縁だけ', s.skip || Math.abs(s.mean[0] - s.mean[1]) < 1 && s.diff > 0 && s.diff < 3 && s.bigPct < 4);
chk('重ねたあと、カメラ・太陽・描画の設定が元に戻る（選択や寸法の位置がずれない）', s.skip || s.cam && s.proj && s.sun && s.smaa && s.screen && !s.view);
chk('視点が同じままの描き直し（ホバー・選択）では、6 枚まとめた絵に差し替えて続ける（ちらつかない）。視点が動いたら、ふつうの 1 枚に戻る', s.skip || s.refresh === 6 && s.moved === null);
chk('画像の書き出しも仕上げた絵で出て、画面の大きさは元のまま', s.skip || s.shot && Math.abs(s.after[0] - s.after[1]) <= 1);
// ===== (5) 高品質の入り切り（切っている間に複製された材質があっても、入れ直して描ける）=====
const q = await page.evaluate(async () => { const v = app.viewer; const q0 = v.quality; v.setQuality(true); v.setQuality(false); const id = app.model.instances[0].id; app.select(id); await new Promise(r => setTimeout(r, 200)); let err = null; try { v.setQuality(true); v.render(); app.select(null); v.render(); } catch (e) { err = e.message; } let bad = 0, nm = 0; v.modelRoot.traverse(o => { const m = o.material; if (!m || Array.isArray(m)) return; for (const k of ['normalMap', 'roughnessMap']) if (m[k] && !m[k].isTexture) bad++; if (m.normalMap) nm++; }); v.setQuality(q0); return { err, bad, nm }; });
log('quality', q);
chk('高品質を切って、部材を選んでから入れ直しても、3D が描ける（質感の控えが壊れない）。外した質感は戻る', !q.err && q.bad === 0 && q.nm > 10);
chk('画面・シェーダーのエラーなし', errs.length === 0); if (errs.length) log('errs', errs);
await page.waitForTimeout(300);
