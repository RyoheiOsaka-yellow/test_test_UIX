// ================= 描画品質：空の環境光・接地の陰（AO）・寄る影・凹凸のある素材・仕上げ =================
// 素材は Poly Haven（CC0）を tools/make_textures.py で加工したもの（img/tex/）。読めない環境では従来の見え方のまま動く。
const RQ = { level:"auto", eff:"high", composer:null, ao:null, bloom:null, grade:null, env:{}, sky:{}, pend:[], fails:0, ft:[], lastTune:0,
  fade:{ value:0 }, fadeY:{ value:4.3 } };
const TEXSRC = {   // [色むら, 法線＋粗さ]
  floor:["img/tex/floor_d.jpg","img/tex/floor_n.jpg"], concrete:["img/tex/concrete_d.jpg","img/tex/concrete_n.jpg"], asphalt:["img/tex/asphalt_d.jpg","img/tex/asphalt_n.jpg"],
  paving:["img/tex/paving_d.jpg","img/tex/paving_n.jpg"], grass:["img/tex/grass_d.jpg","img/tex/grass_n.jpg"], timber:["img/tex/timber_d.jpg","img/tex/timber_n.jpg"],
  woodfloor:["img/tex/woodfloor_d.jpg","img/tex/woodfloor_n.jpg"], plaster:["img/tex/plaster_d.jpg","img/tex/plaster_n.jpg"], veneer:["img/tex/veneer_d.jpg","img/tex/veneer_n.jpg"],
  carpet:["img/tex/carpet_d.jpg","img/tex/carpet_n.jpg"], bark:["img/tex/bark_d.jpg","img/tex/bark_n.jpg"] };
const SKYSRC = { day:["img/tex/env_day.hdr","img/tex/sky_day.jpg", 0.5952], dusk:["img/tex/env_dusk.hdr","img/tex/sky_dusk.jpg", 0.6050] };   // 3 つ目は写真内の太陽の方位（横位置）
const _flatD = new THREE.DataTexture(new Uint8Array([188,188,188,255]), 1, 1), _flatN = new THREE.DataTexture(new Uint8Array([128,128,128,255]), 1, 1); _flatD.colorSpace = THREE.SRGBColorSpace; _flatD.needsUpdate = _flatN.needsUpdate = true;
const PTEX = {};
function ptex(k){ if (PTEX[k]) return PTEX[k]; const o = PTEX[k] = { d:{ value:_flatD }, n:{ value:_flatN } }; const L = new THREE.TextureLoader();
  const go = (src, u, srgb) => RQ.pend.push(L.loadAsync(src).then(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; u.value = t; }).catch(() => { RQ.fails++; }));
  go(TEXSRC[k][0], o.d, true); go(TEXSRC[k][1], o.n, false); return o; }

// 材質の拡張。素材は物体の座標で貼るので、箱の大きさによらず実寸の細かさになる（s＝1 枚の幅 m）。
// amt:色むら nrm:凹凸 rgh:粗さむら mac:広い範囲のむら rot:木目の向きを 90° 回す
const PBR = new WeakMap(), PATCHED = new WeakSet();   // userData に置くと Material.clone() で画像ごと複製されるので外に持つ
// 屋内の光：建物の中では空の青い環境光を照明の色に置き換える。uIn = [屋内の割合, 環境光の残し方, 照明の強さ, 夜の窓明かり]
const RIN = { b:{ value:new THREE.Vector4(BLD.x0, BLD.x1, BLD.z0, BLD.z1) }, v:{ value:new THREE.Vector4(1, 0.55, 0.9, 0) }, c:{ value:new THREE.Color(0xfff8ee) } };
function pbr(mat, set, o = {}){ const t = ptex(set); mat.map = null; PATCHED.delete(mat); PBR.set(mat, { t, u:{ s:{ value:1 / (o.s || 2) }, p:{ value:new THREE.Vector4(o.amt ?? 1, o.nrm ?? 1, o.rgh ?? 1, o.mac ?? 0.35) } }, rot:!!o.rot, facade:!!o.facade }); patchMat(mat); return mat; }
function patchMat(mat){ if (!mat || !mat.isMeshStandardMaterial || PATCHED.has(mat)) return mat; PATCHED.add(mat); const P = PBR.get(mat);
  mat.onBeforeCompile = sh => { sh.uniforms.uFade = RQ.fade; sh.uniforms.uFadeY = RQ.fadeY; sh.uniforms.uInB = RIN.b; sh.uniforms.uIn = RIN.v; sh.uniforms.uInC = RIN.c;
    if (P){ sh.uniforms.tPd = P.t.d; sh.uniforms.tPn = P.t.n; sh.uniforms.uPs = P.u.s; sh.uniforms.uPp = P.u.p; }
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vOP; varying vec3 vON; varying vec3 vWPf;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n{ vec4 op = vec4(position, 1.0); vec3 on = normal;\n#ifdef USE_INSTANCING\n op = instanceMatrix * op; on = mat3(instanceMatrix) * on;\n#endif\n vOP = op.xyz; vON = on; }").replace("#include <project_vertex>", "#include <project_vertex>\n{ vec4 wp = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n wp = instanceMatrix * wp;\n#endif\n vWPf = (modelMatrix * wp).xyz; }");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vOP; varying vec3 vON; varying vec3 vWPf; uniform float uFade; uniform float uFadeY; uniform vec4 uInB; uniform vec4 uIn; uniform vec3 uInC;" + (P ? "\nuniform sampler2D tPd; uniform sampler2D tPn; uniform float uPs; uniform vec4 uPp; uniform highp mat3 normalMatrix; vec3 pbrT; vec3 pbrB; vec3 pbrNR;" : ""))
      .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\n if (uFade > 0.0 && vWPf.y > uFadeY){ float fd = distance(vWPf, cameraPosition); float k = smoothstep(uFade * 0.985, uFade, fd); if (k < 0.999 && k <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard; }");
    sh.fragmentShader = sh.fragmentShader.replace("#include <lights_fragment_maps>", `#include <lights_fragment_maps>
#if defined( USE_ENVMAP ) && defined( STANDARD )
      { vec2 e2 = min(vWPf.xz - uInB.xz, uInB.yw - vWPf.xz); float ins = uIn.x * smoothstep(-0.15, 0.35, min(e2.x, e2.y)) * (1.0 - smoothstep(12.0, 14.5, vWPf.y)); const vec3 LW = vec3(0.2126, 0.7152, 0.0722);
        #if defined( RE_IndirectDiffuse )
        float li = dot(iblIrradiance, LW); float up = inverseTransformDirection(normal, viewMatrix).y * 0.5 + 0.5;
        iblIrradiance = mix(mix(iblIrradiance, vec3(li), 0.35), li * uIn.y * uInC + uInC * uIn.z * mix(0.55, 1.0, up), ins);
        #endif
        #if defined( RE_IndirectSpecular )
        float lr = dot(radiance, LW); radiance = mix(mix(radiance, vec3(lr), 0.2), mix(radiance, vec3(lr) * uInC, 0.85) * 0.6 + uInC * uIn.z * 0.1, ins);
        #endif
      }
#endif`);
    if (P) sh.fragmentShader = sh.fragmentShader
      .replace("#include <map_fragment>", `{ vec3 an = abs(vON); vec3 q = vOP * uPs; vec3 qx = dFdx(q), qy = dFdy(q); vec2 uv, gx, gy;
        if (an.y >= an.x && an.y >= an.z){ uv = q.xz; gx = qx.xz; gy = qy.xz; pbrT = vec3(1.,0.,0.); pbrB = vec3(0.,0.,1.); }
        else if (an.x >= an.z){ uv = q.zy; gx = qx.zy; gy = qy.zy; pbrT = vec3(0.,0.,1.); pbrB = vec3(0.,1.,0.); }
        else { uv = q.xy; gx = qx.xy; gy = qy.xy; pbrT = vec3(1.,0.,0.); pbrB = vec3(0.,1.,0.); }
        ${P.rot ? "uv = uv.yx; gx = gx.yx; gy = gy.yx; { vec3 tt = pbrT; pbrT = pbrB; pbrB = tt; }" : ""}
        vec3 pd = textureGrad(tPd, uv, gx, gy).rgb * 2.0; pbrNR = textureGrad(tPn, uv, gx, gy).rgb; float mc = textureGrad(tPd, uv * 0.137 + 0.31, gx * 0.137, gy * 0.137).g * 2.0;
        diffuseColor.rgb *= max(vec3(0.0), mix(vec3(1.0), pd, uPp.x)) * mix(1.0, mc, uPp.w); }
        ${P.facade ? `float fcW = 0.0, fcL = 0.0; { vec3 wn = abs(vON); if (wn.y < 0.5){ vec2 cl = vec2(wn.x > wn.z ? vOP.z : vOP.x, vOP.y) / vec2(2.9, 3.3); vec2 fw = max(fwidth(cl), vec2(1e-4)), f = fract(cl), id = floor(cl); vec2 a = smoothstep(vec2(0.16, 0.30) - fw, vec2(0.16, 0.30) + fw, f) * (1.0 - smoothstep(vec2(0.84, 0.76) - fw, vec2(0.84, 0.76) + fw, f)); float hs = fract(sin(dot(id + floor(vOP.xz * 0.02) , vec2(12.99, 78.23))) * 43758.5);
          float far = clamp(max(fw.x, fw.y) * 1.6 - 0.5, 0.0, 1.0); fcW = mix(a.x * a.y * step(0.22, hs), 0.24, far); fcL = fcW * step(0.72, hs) ; float mu = smoothstep(0.03, 0.0, abs(f.x - 0.5) - fw.x) * a.y * (1.0 - far); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.17, 0.21) * (0.7 + 0.6 * hs), fcW * 0.86 * (1.0 - mu * 0.7)); } }` : ""}`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = clamp(roughness * mix(1.0, pbrNR.b * 2.0, uPp.z), 0.04, 1.0);" + (P.facade ? " roughnessFactor = mix(roughnessFactor, 0.12, fcW);" : "")).replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>" + (P.facade ? "\n totalEmissiveRadiance += vec3(1.0, 0.78, 0.5) * fcL * uIn.w;" : ""))
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n { vec2 nx = (pbrNR.xy * 2.0 - 1.0) * uPp.y; normal = normalize(normal + normalize(normalMatrix * pbrT) * nx.x + normalize(normalMatrix * pbrB) * nx.y); }"); };
  mat.customProgramCacheKey = () => "xq" + (P ? (P.rot ? "R" : "P") + (P.facade ? "F" : "") : "0"); mat.needsUpdate = true; return mat; }

// ---- 材質への割り当て（色は設計色を保ち、むら・凹凸・粗さだけを素材から足す）----
{ const set = (k, tex, col, rough, o, metal) => { const m = M[k]; if (col !== null) m.color.set(col); if (rough !== null) m.roughness = rough; if (metal !== undefined) m.metalness = metal; pbr(m, tex, o); };
  set("epoxy", "floor", 0xa9aeb1, 0.42, { s:3.2, amt:0.7, nrm:0.5, rgh:0.9, mac:0.55 }, 0);
  set("concrete", "concrete", 0xa7a69f, 0.88, { s:2.4, nrm:0.8 }); set("concreteWhite", "concrete", 0xdedbd2, 0.85, { s:2.4, amt:0.45, nrm:0.5, mac:0.2 }); set("curb", "concrete", 0xb9b8b1, 0.9, { s:1.6 });
  set("asphalt", "asphalt", 0x53565a, 0.93, { s:2.6, nrm:1.4, mac:0.6 }); set("paving", "paving", 0xb3aea3, 0.86, { s:2.2 }); set("grass", "grass", 0x66803a, 1, { s:2.6, nrm:1.2, mac:0.7 });
  set("timber", "timber", 0xb98350, 0.62, { s:1.35, nrm:0.8 }); set("timberDark", "timber", 0x7a4a2a, 0.62, { s:1.35, nrm:0.8 }); set("woodFloor", "woodfloor", 0xb48f63, 0.5, { s:2.0, nrm:0.7 });
  set("desk", "veneer", 0xc9a877, 0.5, { s:1.2, nrm:0.4 }); set("carpet", "carpet", 0x55606b, 1, { s:0.9, nrm:1.3 }); set("gypsum", "plaster", 0xe9e7e1, 0.9, { s:2.2, amt:0.5, nrm:0.35, mac:0.12 });
  set("trunk", "bark", 0x6f5b48, 0.95, { s:0.7, nrm:1.4 }); set("pallet", "timber", 0xb58d5c, 0.85, { s:0.9 }); set("box", "plaster", null, null, { s:0.6, amt:0.6, nrm:0.4 });
  // 塗装・金属：ごく弱いむらを足して、のっぺりした面をなくす
  const paint = { s:0.9, amt:0.16, nrm:0.05, rgh:0.55, mac:0.12 }, metal = { s:0.7, amt:0.25, nrm:0.06, rgh:0.8, mac:0.15 };
  for (const k of ["white","machineWhite","machineDark","machineBlue","yellow","safetyYellow","robotYellow","robotWhite","rack","rackOrange","deskWhite","truckWhite","crate","pot","neighborRoof","pole","spandrel","mullion"]) set(k, "plaster", null, null, paint);
  for (const k of ["steel","darkSteel","duct","tray","fence"]) set(k, "plaster", null, null, metal);
  M.machineWhite.color.set(0xdcdedf); M.machineWhite.roughness = 0.4; M.yellow.color.set(0xe9b116); M.yellow.metalness = 0.05; M.steel.metalness = 0.85; M.steel.roughness = 0.4; M.steel.color.set(0xc3c7cb); M.duct.metalness = 0.85;
  M.solar.color.set(0x5a7ab8); M.solar.metalness = 0.35; M.solar.roughness = 0.16;
  for (const k of ["neighbor","neighbor2"]) set(k, "plaster", null, null, { s:3, amt:0.35, nrm:0.1, rgh:0.4, mac:0.3, facade:true });
  M.ground = std(0x6f726c, { roughness:1 }); pbr(M.ground, "asphalt", { s:4.5, amt:0.5, nrm:0.6, mac:0.9 }); M.slab = std(0xb7b3a9, { roughness:0.88 }); pbr(M.slab, "paving", { s:2.6, mac:0.45 }); M.plaza = std(0xc2bcb0, { roughness:0.84 }); pbr(M.plaza, "paving", { s:3.4, mac:0.3 });
  for (const k of ["glass","glassTint","glassIn"]){ M[k].roughness = 0.03; M[k].specularIntensity = 1; } M.glass.color.set(0xcfe3ea); }

// ---- 環境光と空 ----
const skyQ = { t:{ value:null }, on:{ value:0 }, az:{ value:0 }, gain:{ value:1 }, hz:{ value:new THREE.Color() } };
Object.assign(skyMat.uniforms, { tSky:skyQ.t, uOn:skyQ.on, uAz:skyQ.az, uGain:skyQ.gain, uHz:skyQ.hz });
skyMat.fragmentShader = `uniform vec3 top; uniform vec3 mid; uniform vec3 bot; uniform sampler2D tSky; uniform float uOn; uniform float uAz; uniform float uGain; uniform vec3 uHz; varying vec3 vW;
void main(){ vec3 d = normalize(vW - cameraPosition); float h = d.y; vec3 c = h > 0.0 ? mix(mid, top, pow(h, 0.55)) : mix(mid, bot, clamp(-h * 5.0, 0.0, 1.0));
  if (uOn > 0.5){ float el = asin(clamp(h, -1.0, 1.0)); vec2 uv = vec2(atan(d.z, d.x) / 6.2831853 + uAz, 1.0 - (1.5707963 - max(el, -0.04)) / 3.14159265 * (2048.0 / 1064.0)); vec3 s = textureLod(tSky, uv, 0.0).rgb * uGain; c = mix(uHz, s, smoothstep(-0.015, 0.09, el)); }
  gl_FragColor = vec4(c, 1.0);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`; skyMat.needsUpdate = true;
// 画面全体の材質に屋内光・手前消しを適用する。手で作った材質（paint=true）には塗装のごく弱いむらも足す
function patchAll(root, paint){ root.traverse(o => { if (!o.material) return; for (const m of Array.isArray(o.material) ? o.material : [o.material]){ if (!m.isMeshStandardMaterial || PATCHED.has(m)) continue; if (paint && !m.map && !m.transparent && !(m.emissiveIntensity > 0 && m.emissive.getHex()) && !o.isSkinnedMesh) pbr(m, "plaster", { s:0.9, amt:0.16, nrm:0.05, rgh:0.5, mac:0.12 }); else patchMat(m); } }); }
// 夜の光だまり：街灯・足元灯・ガラス面から外へ漏れる光を、地面に重ねる加算の板で表す（光源を増やさないので軽い）
const LPOOL = { g:new THREE.Group(), mats:[], tex:{} }; LPOOL.g.name = "lightPools"; LPOOL.g.userData.noCull = true; LPOOL.g.visible = false;
{ const mk = (k, w, h, f) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d"); f(x, w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; LPOOL.tex[k] = t; };
  mk("spot", 128, 128, (x, w) => { const g = x.createRadialGradient(w/2, w/2, 0, w/2, w/2, w/2); g.addColorStop(0, "#fff"); g.addColorStop(0.25, "#9a9a9a"); g.addColorStop(0.6, "#2c2c2c"); g.addColorStop(1, "#000"); x.fillStyle = g; x.fillRect(0, 0, w, w); });
  mk("spill", 256, 128, (x, w, h) => { const im = x.createImageData(w, h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++){ const e = Math.min(1, Math.min(i, w - 1 - i) / 22), v = 255 * Math.pow(1 - j / h, 2.2) * e; const o = (j * w + i) * 4; im.data[o] = im.data[o+1] = im.data[o+2] = v; im.data[o+3] = 255; } x.putImageData(im, 0, 0); }); }
function lightPool(kind, x, y, z, w, d, color, k, ry = 0){ const key = kind + color + k; let e = LPOOL.mats.find(m => m[2] === key); if (!e){ const m = new THREE.MeshBasicMaterial({ map:LPOOL.tex[kind], color, transparent:true, blending:THREE.AdditiveBlending, depthWrite:false, fog:false, opacity:0, polygonOffset:true, polygonOffsetFactor:-2 }); LPOOL.mats.push(e = [m, k, key]); } const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), e[0]); m.rotation.set(-Math.PI / 2, 0, ry); m.position.set(x, y, z); m.renderOrder = 2; LPOOL.g.add(m); }
const RDAY = {   // 光の組み立て（環境マップ使用時）。fog は遠景がなじむ地平線の色
  day:  { src:"day",  env:0.95, sun:4.3, sunC:0xfff1dc, hemi:0.12, exp:0.92, fog:0xb9c8d6, gain:1.55, bloom:0.10, led:1.02, win:0, near:260, far:1500 },
  dusk: { src:"dusk", env:0.44, sun:3.0, sunC:0xff9048, hemi:0.10, exp:0.95, fog:0xb59a92, gain:1.15, bloom:0.28, led:2.1, win:1.3, near:220, far:1300 },
  night:{ src:"dusk", env:0.13, sun:0.7,sunC:0x9db6e8, hemi:0.12, exp:1.25, fog:0x1a2130, gain:0.02, bloom:0.55, led:1.0, win:0.9, near:200, far:1200 } };
const SUN_DIR = new THREE.Vector3(-90, 160, 110).normalize();
function applyRenderDay(mode){ SUN_DIR.set(...DAY_PRESETS[mode].sun).normalize(); const r = RDAY[mode], e = RQ.env[r.src]; fitShadow(true); if (!e) return;
  scene.environment = e; scene.environmentIntensity = r.env; const th = (SKYSRC[r.src][2] - 0.5) * Math.PI * 2, ts = Math.atan2(SUN_DIR.z, SUN_DIR.x); scene.environmentRotation.set(0, th - ts, 0);
  RIN.v.value.set(1, mode === "night" ? 1 : 0.5, r.led, r.win); sun.intensity = r.sun; sun.color.set(r.sunC); hemi.intensity = r.hemi; fill.intensity = mode === "night" ? 0.05 : 0.12; renderer.toneMappingExposure = r.exp; scene.fog = new THREE.Fog(r.fog, r.near, r.far); scene.background = new THREE.Color(r.fog);
  const st = RQ.sky[r.src]; skyQ.t.value = st || null; skyQ.on.value = st && mode !== "night" ? 1 : 0; skyQ.gain.value = r.gain; skyQ.az.value = (th - ts) / (Math.PI * 2) + 0.5; skyQ.hz.value.set(r.fog);
  scene.traverse(o => { if (o.userData.cloud) o.visible = !skyQ.on.value && mode !== "night"; }); for (const [m, k] of LPOOL.mats) m.opacity = k * (mode === "night" ? 1 : mode === "dusk" ? 0.45 : 0); LPOOL.g.visible = mode !== "day"; if (RQ.bloom) RQ.bloom.strength = r.bloom; }
{ const L = new HDRLoader(); for (const k in SKYSRC){ RQ.pend.push(L.loadAsync(SKYSRC[k][0]).then(t => { t.mapping = THREE.EquirectangularReflectionMapping; RQ.env[k] = pmrem.fromEquirectangular(t).texture; t.dispose(); if (typeof dayMode !== "undefined" && RDAY[dayMode].src === k) setDay(dayMode); }).catch(() => { RQ.fails++; }));
    RQ.pend.push(new THREE.TextureLoader().loadAsync(SKYSRC[k][1]).then(t => { t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; RQ.sky[k] = t; if (RQ.env[k] && RDAY[dayMode].src === k) setDay(dayMode); }).catch(() => { RQ.fails++; })); } }

// ---- 影：見ている範囲に合わせて影の範囲を寄せる（寄るほど細かい影になる）----
const _shC = new THREE.Vector3(); const SHF = { r:0, c:new THREE.Vector3(1e9,0,0) };
function fitShadow(force){ let r; if (walk.on){ camera.getWorldDirection(_shC).multiplyScalar(12).add(walk.pos); r = 26; } else { r = clamp(camState.dist * 1.15 + 6, 16, 135); _shC.copy(camState.target); if (camState.dist < 6){ camera.getWorldDirection(_shC).multiplyScalar(10).add(camera.position); r = 26; } }
  _shC.y = 0; if (r > 110) _shC.set(0, 0, 0); if (!force && Math.abs(r - SHF.r) / (SHF.r || 1) < 0.12 && _shC.distanceTo(SHF.c) < SHF.r * 0.12) return false;
  SHF.r = r; SHF.c.copy(_shC); const c = sun.shadow.camera; c.left = -r; c.right = r; c.top = r; c.bottom = -r; c.near = 10; c.far = 520; c.updateProjectionMatrix(); sun.target.position.copy(_shC); sun.position.copy(SUN_DIR).multiplyScalar(260).add(_shC); sun.target.updateMatrixWorld(); sun.shadow.normalBias = clamp(r * 0.0016, 0.02, 0.2); sun.shadow.bias = -0.0003; dirtyShadow(); return true; }

// ---- 後処理：AO → にじみ → 色変換 → 仕上げ ----
const GradeShader = { uniforms:{ tDiffuse:{ value:null }, uV:{ value:new THREE.Vector4(1.06, 1.06, 0.16, 0) } }, vertexShader:"varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
  fragmentShader:`uniform sampler2D tDiffuse; uniform vec4 uV; varying vec2 vUv; void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb; float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(l), c, uV.y); c = (c - 0.5) * uV.x + 0.5; vec2 q = vUv - 0.5; c *= 1.0 - uV.z * smoothstep(0.25, 0.95, dot(q, q) * 2.0);
  c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0; gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0); }` };
RQ.pend.push(import("n8ao").then(({ N8AOPass }) => { const c = new EffectComposer(renderer, new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type:THREE.HalfFloatType, depthBuffer:false }));
  const ao = new N8AOPass(scene, camera, innerWidth, innerHeight); ao.configuration.transparencyAware = false; ao.configuration.gammaCorrection = false; ao.configuration.screenSpaceRadius = false; ao.beautyRenderTarget.samples = 4; c.addPass(ao);
  const bl = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.1, 0.5, 1.0); c.addPass(bl); c.addPass(new OutputPass()); const gr = new ShaderPass(GradeShader); c.addPass(gr); RQ.ao = ao; RQ.bloom = bl; RQ.grade = gr; RQ.composer = c; if (typeof dayMode !== "undefined") bl.strength = RDAY[dayMode].bloom; applyQuality(); }).catch(err => { RQ.fails++; console.warn("post-processing unavailable", err?.message || err); }));
function applyQuality(){ const q = RQ.level === "auto" ? RQ.eff : RQ.level; RQ.now = q; const pr = Math.min(devicePixelRatio, q === "high" ? 2 : q === "mid" ? 1.5 : 1.25); renderer.setPixelRatio(RQ.forcePR || pr);
  if (RQ.composer){ RQ.ao.configuration.halfRes = q !== "high"; RQ.ao.configuration.aoSamples = q === "high" ? 16 : 10; RQ.ao.configuration.denoiseSamples = q === "high" ? 8 : 6; const s = q === "high" ? 4 : 2; if (RQ.ao.beautyRenderTarget.samples !== s){ RQ.ao.beautyRenderTarget.samples = s; RQ.ao.beautyRenderTarget.dispose(); } RQ.bloom.enabled = q === "high" || dayMode === "night"; RQ.composer.setPixelRatio(RQ.forcePR || pr); RQ.composer.setSize(innerWidth, innerHeight); }
  dirtyShadow(); }
function setQuality(q){ RQ.level = q; if (q === "auto") RQ.eff = "high"; RQ.ft.length = 0; applyQuality(); }
// 自動調整：コマ落ちが続いたら 高 → 標準 → 軽量 と下げる（上げ直しはしない）
function tuneQuality(ms){ if (RQ.level !== "auto" || RQ.eff === "low" || document.hidden) return; if (ms > 400) return; RQ.ft.push(ms); if (RQ.ft.length < 50) return; const a = RQ.ft.slice().sort((x, y) => x - y)[25]; RQ.ft.length = 0; const now = performance.now(); if (a > 42 && now - RQ.lastTune > 4000){ RQ.lastTune = now; RQ.eff = RQ.eff === "high" ? "mid" : "low"; applyQuality(); } }
// ---- 間引き：画面上で数ピクセルにしかならない物は描かない（遠くから見た屋内の小物など）----
const CULL = { list:[], at:-1e9, i:0, px:1.4, hidden:0 }; const _cv = new THREE.Vector3();
function updateCull(force){ const now = performance.now(); if (force || now - CULL.at > 2500){ CULL.at = now; CULL.list.length = 0; CULL.i = 0; (function w(o, inside){ if (!o.visible || o.isSprite || o.userData.noCull) return; if (o.name && o.name.startsWith("floor_")) inside = true; if (o.isMesh && o.material.isMeshStandardMaterial && !PATCHED.has(o.material)) patchAll(o, true);   // レーン再構成などで後から増えた材質
    if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh){ if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); CULL.list.push(o, inside); } for (const c of o.children) w(c, inside); })(scene, false); }
  const n = CULL.list.length / 2; if (!n) return; const k = innerHeight / 2 / Math.tan(camera.fov * Math.PI / 360), cp = camera.position, b = BLD; const out = cp.x < b.x0 - 12 || cp.x > b.x1 + 12 || cp.z < b.z0 - 12 || cp.z > b.z1 + 12 || cp.y > 26; const q = RQ.now === "high" ? 1 : RQ.now === "mid" ? 1.6 : 2.4; const ext = mode === "ext" && out && !walk.on;
  for (let c = force ? n : Math.min(n, 2500); c-- > 0;){ if (CULL.i >= n) CULL.i = 0; const o = CULL.list[CULL.i * 2], ins = CULL.list[CULL.i * 2 + 1]; CULL.i++; const bs = o.geometry.boundingSphere; _cv.copy(bs.center).applyMatrix4(o.matrixWorld); const d = Math.max(0.1, _cv.distanceTo(cp) - bs.radius); const px = bs.radius * o.matrixWorld.getMaxScaleOnAxis() * k / d; const lim = CULL.px * q * (ext && ins ? 5 : 1); const on = px > (o.layers.mask === 1 ? lim : lim * 1.15); o.layers.mask = on ? 1 : 1 << 9; } }
const EYE = { k:1 };   // 目の慣れ：屋根のある屋内に入ったら少しずつ露出を上げる
function renderFrame(){ updateCull(); { const p = camera.position, ins = (mode === "ext" || walk.on) && p.x > BLD.x0 && p.x < BLD.x1 && p.z > BLD.z0 && p.z < BLD.z1 && p.y < 14 && RQ.env[RDAY[dayMode].src]; EYE.k += ((ins ? (dayMode === "day" ? 1.38 : 1.1) : 1) - EYE.k) * (window.__noAdapt ? 1 : 0.06); renderer.toneMappingExposure = (RQ.env[RDAY[dayMode].src] ? RDAY[dayMode].exp : DAY_PRESETS[dayMode].exp) * EYE.k; } const f = typeof mode === "number" && !walk.on && camState.dist >= 6; RQ.fade.value = f ? camState.dist * (0.5 + 0.64 * THREE.MathUtils.smoothstep(camState.dist, 24, 60)) : 0; RQ.fadeY.value = f ? BLD.lv[mode - 1] + (mode === 1 ? 4.2 : 2.7) : 0;
  if (RQ.composer && RQ.now !== "low"){ const d = walk.on ? 8 : camState.dist, c = RQ.ao.configuration; c.aoRadius = clamp(d * 0.05, 0.9, 5); c.distanceFalloff = clamp(d * 0.02, 0.5, 2); c.intensity = dayMode === "night" ? 2.0 : 2.8; RQ.composer.render(); } else renderer.render(scene, camera); }
addEventListener("resize", () => { if (RQ.composer) RQ.composer.setSize(innerWidth, innerHeight); });
function renderReady(){ return Promise.allSettled(RQ.pend); }
