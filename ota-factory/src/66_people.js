// ================= 人物モデル（Microsoft Rocketbox Avatar Library, MIT）：歩行・待機・作業・着席 =================
// 元データを tools/convert_rocketbox.mjs で軽量化（1 人 約 4〜6 千三角形・200 KB）。動きは男女別の 1 ファイルを全員で共有する。
// 読込前・読込失敗時は従来の手続き人形（fallback）を表示する。
const CHAR_FILES = { rb_work_m1:"models/rb_work_m1.glb", rb_work_m2:"models/rb_work_m2.glb", rb_work_m3:"models/rb_work_m3.glb", rb_work_f1:"models/rb_work_f1.glb",
  rb_off_m1:"models/rb_off_m1.glb", rb_off_m2:"models/rb_off_m2.glb", rb_off_m3:"models/rb_off_m3.glb", rb_off_f1:"models/rb_off_f1.glb", rb_off_f2:"models/rb_off_f2.glb", rb_off_f3:"models/rb_off_f3.glb" };
const CHAR_ANIM = { m:"models/rb_anim_m.glb", f:"models/rb_anim_f.glb" };
const CHAR_ALIAS = { worker_m:"rb_work_m3", worker_f:"rb_work_f1", casual_m:"rb_off_m1", casual_f:"rb_off_f1" };   // Space のアバター種別
const CAST = { hall:{ m:["rb_work_m1","rb_work_m3","rb_work_m2","rb_work_m3"], f:["rb_work_f1"] }, office:{ m:["rb_off_m1","rb_off_m2","rb_off_m3"], f:["rb_off_f1","rb_off_f2","rb_off_f3"] } };
const CHAR_K = 0.955;   // 元データは欧米人の体格なので少し小さくする
const PEOPLE = { cache:{}, anim:{}, list:[], seated:[], count:0, baked:0 };
function loadChar(k0){ const k = CHAR_ALIAS[k0] || k0; if (PEOPLE.cache[k]) return PEOPLE.cache[k]; const sex = k.split("_")[2][0]; const an = PEOPLE.anim[sex] || (PEOPLE.anim[sex] = assetLoader().loadAsync(CHAR_ANIM[sex]));
  return PEOPLE.cache[k] = Promise.all([assetLoader().loadAsync(CHAR_FILES[k]), an]).then(([g, a]) => { g.scene.updateMatrixWorld(true);
    g.scene.traverse(o => { if (!o.isMesh) return; const m = o.material; m.envMapIntensity = 0.9; if (m.normalScale) m.normalScale.setScalar(0.9); patchMat(m); o.castShadow = true; o.receiveShadow = true; o.computeBoundingSphere(); });
    return { key:k, scene:g.scene, anims:a.animations, k:CHAR_K, clip:n => a.animations.find(c => c.name === n) }; }); }
function cloneChar(ch, s){ const root = SkeletonUtils.clone(ch.scene); root.scale.setScalar(s); root.traverse(o => { if (o.isMesh){ o.castShadow = true; o.receiveShadow = true; if (o.boundingSphere){ o.boundingSphere = o.boundingSphere.clone(); o.boundingSphere.radius *= 1.6; } } }); return root; }
// 服の色替え（Space のアバター）：上着・ベストの色相だけを選んだ色に置き換える。肌・髪・ズボンは変えない
const CHAR_DYE = { rb_work_m3:{ hue:0.168, w:0.036, sat:0.45, min:0.25, ref:0.62 }, rb_work_f1:{ hue:0.168, w:0.036, sat:0.45, min:0.25, ref:0.62 }, rb_off_m1:{ hue:0.565, w:0.09, sat:0.1, min:0.3, ref:0.66 }, rb_off_f1:{ hue:0.665, w:0.09, sat:0.13, min:0.12, ref:0.36 } };
function dyeChar(root, key, color){ const D = CHAR_DYE[CHAR_ALIAS[key] || key]; if (!D) return; root.traverse(o => { if (!o.isMesh || !/body/.test(o.material.name)) return; const m = o.material.clone(); PATCHED.delete(m); patchMat(m); const f0 = m.onBeforeCompile; const u = { value:new THREE.Color(color) }, p = { value:new THREE.Vector4(D.hue, D.w, D.sat, D.min) }, r = { value:D.ref };
    m.onBeforeCompile = sh => { f0(sh); sh.uniforms.uDye = u; sh.uniforms.uDyeP = p; sh.uniforms.uDyeR = r; sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec3 uDye; uniform vec4 uDyeP; uniform float uDyeR;").replace("#include <map_fragment>", `#include <map_fragment>
      { vec3 c = pow(diffuseColor.rgb, vec3(0.4545)); float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), dl = mx - mn; float h = dl < 1e-4 ? 0.0 : (mx == c.r ? mod((c.g - c.b) / dl, 6.0) : mx == c.g ? (c.b - c.r) / dl + 2.0 : (c.r - c.g) / dl + 4.0) / 6.0; float s = dl / max(mx, 1e-4);
        float k = (1.0 - smoothstep(uDyeP.y * 0.8, uDyeP.y * 1.25, abs(h - uDyeP.x))) * smoothstep(uDyeP.z * 0.7, uDyeP.z * 1.1, s) * smoothstep(uDyeP.w * 0.8, uDyeP.w * 1.1, mx); diffuseColor.rgb = mix(diffuseColor.rgb, uDye * pow(mx / uDyeR, 2.0), k); }`); };
    m.customProgramCacheKey = () => "xqDye"; o.material = m; }); }

// ---- 動く人物：手続き人形の Group を holder にして、読込後に差し替える ----
function makePerson(kind = "hall"){
  const g = makeWorker(kind); const idx = PEOPLE.count++; const rnd = sRand("person" + idx); const set = CAST[kind] || CAST.office; const arr = rnd() < (kind === "hall" ? 0.25 : 0.45) ? set.f : set.m; const key = arr[idx % arr.length];
  g.userData.person = { kind, key, blend:0, ready:false }; g.userData.layer = "people";
  loadChar(key).then(ch => { const root = cloneChar(ch, ch.k * (0.97 + rnd() * 0.05)); g.children.forEach(c => { c.visible = false; }); g.add(root);
    const still = g.userData.moving === undefined, near = g.userData.extra; const act = near ? (rnd() < 0.45 ? "Work" : rnd() < 0.6 ? "WorkMid" : "Idle") : still ? (rnd() < 0.6 ? "Talk" : "IdleB") : rnd() < 0.5 ? "Idle" : "IdleB";
    const mx = new THREE.AnimationMixer(root); const idle = mx.clipAction(ch.clip(act)); const walk = mx.clipAction(ch.clip("Walk"));
    idle.play(); walk.play(); idle.time = rnd() * idle.getClip().duration; idle.timeScale = 0.92 + rnd() * 0.16; walk.setEffectiveWeight(0); mx.update(0);
    Object.assign(g.userData.person, { mx, idle, walk, root, ready:true, act }); PEOPLE.list.push(g); dirtyShadow(); }).catch(err => console.warn("character load failed", key, err?.message || err));
  return g;
}
const _pwp = new THREE.Vector3(), _pdir = new THREE.Vector3();
function updatePeople(dt){ const cp = camera.position; camera.getWorldDirection(_pdir);
  for (let i = PEOPLE.list.length - 1; i >= 0; i--){ const g = PEOPLE.list[i]; const p = g.userData.person; let vis = true, top = g; for (let o = g; o; o = o.parent){ if (!o.visible) vis = false; top = o; } if (top !== scene){ PEOPLE.list.splice(i, 1); continue; } if (!vis) continue;
    g.getWorldPosition(_pwp); const d2 = _pwp.distanceToSquared(cp); p.root.visible = d2 < 130 * 130; if (d2 > 90 * 90) continue; p.acc = (p.acc || 0) + dt;   // 遠景は表示や更新を省く
    const behind = d2 > 25 && _pwp.sub(cp).dot(_pdir) < 0; const step = behind ? 0.5 : d2 > 40 * 40 ? 0.1 : d2 > 18 * 18 ? 0.045 : 0; if (p.acc < step) continue; const h = p.acc; p.acc = 0;
    const target = g.userData.moving ? 1 : 0; p.blend += (target - p.blend) * Math.min(1, h * 6); p.walk.setEffectiveWeight(p.blend); p.idle.setEffectiveWeight(1 - p.blend);
    p.walk.timeScale = clamp((g.userData.speed || 0.9) / 0.98, 0.7, 1.8); p.mx.update(h); } }

// ---- 着席者：座った姿勢を静的な形に焼き、同じ人物・姿勢はインスタンスでまとめて描く ----
// clip を時刻 t（0〜1）で止めた形を返す。anchor＝腰の位置、minY＝足裏の高さ
function bakePose(ch, clipName, t = 0.999){ const root = SkeletonUtils.clone(ch.scene); const mx = new THREE.AnimationMixer(root); const clip = ch.anims.find(a => a.name === clipName); const act = mx.clipAction(clip); act.setLoop(THREE.LoopOnce); act.clampWhenFinished = true; act.play(); mx.setTime(clip.duration * t);
  root.updateMatrixWorld(true); const anchor = new THREE.Vector3(); root.traverse(o => { if (o.isBone && /Pelvis$/.test(o.name)) o.getWorldPosition(anchor); });
  const parts = []; const v = new THREE.Vector3(), n = new THREE.Vector3(), acc = new THREE.Vector3(), bm = new THREE.Matrix4(), m3 = new THREE.Matrix3(); let minY = Infinity;
  root.traverse(o => { if (!o.isSkinnedMesh) return; o.skeleton.update(); const src = o.geometry, P = src.attributes.position, N = src.attributes.normal, SI = src.attributes.skinIndex, SW = src.attributes.skinWeight, out = new Float32Array(P.count * 3), no = new Float32Array(P.count * 3);
    const mats = o.skeleton.bones.map((b, i) => new THREE.Matrix3().setFromMatrix4(bm.multiplyMatrices(b.matrixWorld, o.skeleton.boneInverses[i]).multiply(o.bindMatrix)));
    for (let i = 0; i < P.count; i++){ o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld).toArray(out, i * 3); if (v.y < minY) minY = v.y; acc.set(0, 0, 0); for (let c = 0; c < 4; c++){ const w = SW.getComponent(i, c); if (w > 0) acc.addScaledVector(n.fromBufferAttribute(N, i).applyMatrix3(mats[SI.getComponent(i, c)]), w); } acc.normalize().toArray(no, i * 3); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(out, 3)); geo.setAttribute("normal", new THREE.BufferAttribute(no, 3)); if (src.attributes.uv) geo.setAttribute("uv", src.attributes.uv); if (src.index) geo.setIndex(src.index); parts.push({ geo, mat:o.material }); });
  return { parts, anchor, minY }; }
const PEOPLE_FB_MATS = () => [M.skin, M.shirt, M.uniform2, M.uniform];
const _seatPose = {}; const SEAT_VAR = [["rb_off_m1","SitDesk",0.2],["rb_off_f1","SitIdle",0.3],["rb_off_m2","SitDesk",0.5],["rb_off_f3","SitDesk",0.35],["rb_off_m3","SitIdle",0.6],["rb_off_f2","SitDesk",0.7],["rb_off_m2","SitIdle",0.15],["rb_off_m1","SitIdle",0.75]];
function seatPose(i){ return _seatPose[i] || (_seatPose[i] = loadChar(SEAT_VAR[i][0]).then(ch => bakePose(ch, SEAT_VAR[i][1], SEAT_VAR[i][2]))); }
function bakeSeated(){ if (!PEOPLE.seated.length) return;
  Promise.all(SEAT_VAR.map((_, i) => seatPose(i))).then(poses => { const mtx = new THREE.Matrix4(), tmp = new THREE.Matrix4();
    for (const grp of PEOPLE.seated){ if (grp.done || !grp.parent) continue; const rnd = sRand("seated" + grp.seats.length + grp.parent.name); const by = new Map(); const holder = new THREE.Group(); holder.name = "seatedPeople"; holder.userData.layer = "people"; let last = -1;
      for (const [x, z, ry] of grp.seats){ let k = Math.floor(rnd() * poses.length); if (k === last) k = (k + 3) % poses.length; last = k; const pose = poses[k], s = CHAR_K * (0.97 + rnd() * 0.05);
        mtx.makeRotationY(ry + (rnd() - 0.5) * 0.12).setPosition(x, 0, z); mtx.multiply(tmp.makeScale(s, s, s)).multiply(tmp.makeTranslation(-pose.anchor.x, -pose.minY, -pose.anchor.z + 0.1)); if (!by.has(k)) by.set(k, []); by.get(k).push(mtx.clone()); }
      for (const [k, ms] of by) for (const part of poses[k].parts){ const im = new THREE.InstancedMesh(part.geo, part.mat, ms.length); ms.forEach((m, i) => im.setMatrixAt(i, m)); im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); holder.add(im); }
      const fb = grp.parent.children.filter(c => c.isMesh && PEOPLE_FB_MATS().includes(c.material)); if (fb.length) holder.position.y = fb[0].position.y; fb.forEach(c => { c.visible = false; c.userData.layer = null; });
      holder.visible = (typeof layerState === "undefined") || layerState.people !== false; grp.parent.add(holder); grp.done = true; PEOPLE.baked += grp.seats.length; }
    dirtyShadow(); }).catch(err => console.warn("seated bake failed", err?.message || err)); }
