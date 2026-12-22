// ================= 実物 3D モデル =================
// ・NVIDIA SimReady（CC BY 4.0、codepawl/simready-glb 経由）：実行時にネットワークから読込、距離別 LOD
// ・同梱モデル（models/）：Sketchfab CC BY 4.0 の工作機械・ロボット（Objaverse 収録分を最適化）
// 手続き生成の工場に、実在のフォークリフト・パレット・ラック・工具・安全設備などの GLB を重ねる。
// 読込は非同期：先に手続きモデル（fallback）を見せ、届いた順に差し替える。オフラインでも手続きモデルで成立する。
const HF = "https://huggingface.co/datasets/codepawl/simready-glb/resolve/main/";
const ASSET_CATALOG = {   // key: { a: asset 名, n: 表示名, tris: 元の三角形数(k) }
  forklift:   { a:"vehicle_forklift_orange_a01",          n:"フォークリフト（リーチ式）", tris:330 },
  forklift2:  { a:"vehicle_forklift_blue_a01",            n:"フォークリフト（待機）",     tris:330 },
  palletJack: { a:"palletJack_lowProfile_a01",            n:"ハンドパレット",             tris:181 },
  handTruck:  { a:"handTruck_convertible_steel_orange_a01", n:"台車（ハンドトラック）",  tris:109 },
  tiltTruck:  { a:"tiltTruck_gray_a01",                   n:"ダンプカート",               tris:146 },
  palletA:    { a:"pallet_assembly_a05",                  n:"パレット（箱積み）",         tris:89 },
  palletB:    { a:"pallet_assembly_b01",                  n:"パレット（部品）",           tris:53 },
  palletC:    { a:"pallet_assembly_yellow_a02",           n:"パレット（コンテナ）",       tris:260 },
  crate:      { a:"crate_plywood_b02",                    n:"木箱（出荷梱包）",           tris:20 },
  rack:       { a:"rack_large_empty_a01",                 n:"パレットラック 4 m",         tris:44 },
  ladder:     { a:"ladder_rolling_yellow_a02",            n:"移動式踏台",                 tris:269 },
  dockGate:   { a:"barrier_gate_safetyDock_a02",          n:"ドック安全ゲート",           tris:75 },
  floorSign:  { a:"sign_floor_movable_a01",               n:"フロアサイン",               tris:174 },
  extinguisher:{ a:"fireProtection_extinguisher_portable_b01", n:"消火器",               tris:50 },
  firstAid:   { a:"safety_firstAidCabinet_wallMounted_a01", n:"救急箱（壁付）",           tris:39 },
  eyewash:    { a:"safety_eyewashStation_stand_selfContained_a01", n:"洗眼器",           tris:228 },
  locker:     { a:"storage_locker_double_bench_b01",      n:"ロッカー（ベンチ付）",       tris:34 },
  welding:    { a:"powerTool_welding_station_a01",        n:"溶接機",                     tris:287 },
  toolCab:    { a:"equipment_rolling_tool_cabinet_a01",   n:"ツールキャビネット",         tris:500 },
  toolCart:   { a:"equipment_mechanic_tool_cart_g01",     n:"工具カート",                 tris:676 },
  cabinet:    { a:"furniture_workbench_modular_a01",      n:"工具保管キャビネット",       tris:90 },
  vise:       { a:"equipment_bench_vise_a01",             n:"万力",                       tris:106 },
  liftTable:  { a:"equipment_liftTable_scissorMobile_a01", n:"リフトテーブル",            tris:443 },
  partsWasher:{ a:"equipment_parts_washer_cabinet_b01",   n:"部品洗浄機",                 tris:180 },
  compressor: { a:"equipment_airCompressor_a01",          n:"空気圧縮機",                 tris:538 },
  airDryer:   { a:"equipment_airDryer_b01",               n:"エアドライヤ",               tris:207 },
  drum:       { a:"drum_steel_a01",                       n:"ドラム缶",                   tris:100 },
  drumBlue:   { a:"drum_plastic_blue_a02",                n:"ドラム缶（樹脂）",           tris:40 },
  ibc:        { a:"ibcTank_a02",                          n:"IBC タンク",                 tris:136 },
  sprayBooth: { a:"equipment_sprayBooth_painting_a01",    n:"塗装ブース",                 tris:1025 },
  conveyor:   { a:"conveyor_belt_a05",                    n:"ローラーコンベヤ",           tris:229 },
  cobot:      { a:"robotic_system_arm_b01",               n:"移動式協働ロボット",         tris:786 },
  fan:        { a:"climate_shopFan_floorAxial_a01",       n:"工場扇",                     tris:229 },
  trash:      { a:"trashCan_wheeled_black_a01",           n:"ごみ箱（車輪付）",           tris:88 },
  sofa:       { a:"sofa_visitor_a01",                     n:"ソファ（来客）",             tris:334 },
  coffee:     { a:"furniture_counter_coffeeStation_a01",  n:"コーヒーステーション",       tris:282 },
  printer:    { a:"computer_printer_office_a01",          n:"複合機",                     tris:29 },
  printer3d:  { a:"equipment_3d_printer_b01",             n:"3D プリンタ",                tris:394 },
  scope:      { a:"testingTool_oscilloscope_b01",         n:"オシロスコープ",             tris:175 },
  chair:      { a:"chair_office_amf_black_a01",           n:"オフィスチェア",             tris:32 },
  spillKit:   { a:"fireProtection_spillKit_cabinet_wheeled_a01", n:"漏洩対策キット",          tris:227 },
  flamCab:    { a:"cabinet_drum_flammable_a02",           n:"危険物保管庫（ドラム用）",   tris:185 },
  recycle:    { a:"wasteManagement_recyclingBin_multiStream_a01", n:"分別ごみ箱",             tris:38 },
  packTable:  { a:"table_packing_heavyduty_c01",          n:"梱包作業台",                 tris:98 },
  stepLadder: { a:"ladder_step_aluminium_b02",            n:"脚立",                       tris:29 },
  workbench:  { a:"furniture_workbench_modular_b01",      n:"作業台（モジュール式）",     tris:35 },
  toolbox:    { a:"storage_toolbox_carry_hardCase_b01",   n:"工具箱",                     tris:194 },
  barricade:  { a:"environment_barricade_a01",            n:"バリケード",                 tris:110 },
  // ---- リポジトリ同梱モデル（models/、Sketchfab CC BY 4.0／Objaverse 収録分を最適化）----
  mcMill:     { url:"models/mill.glb",  n:"マシニングセンタ", ry0:-Math.PI/2, tris:64, tint:1.7,  credit:{ t:"Cutter Machine", by:"Francesco Coldesina", lic:"CC BY 4.0", link:"https://sketchfab.com/models/ea44a8bafd6e4beb87e3258e5e308007" } },
  cncLathe:   { url:"models/turn.glb",  n:"CNC 旋盤",         ry0:Math.PI,    tris:216, credit:{ t:"CNC Machine", by:"canhoto.appu", lic:"CC BY 4.0", link:"https://sketchfab.com/models/c4adbed644704e378779b610127e2e97" } },
  punchPress: { url:"models/punch.glb", n:"タレットパンチプレス", ry0:0, anim:true, tris:176, credit:{ t:"EMZ 3612 MII", by:"vexhibition", lic:"CC BY 4.0", link:"https://sketchfab.com/models/08c38d43b01f4840887ff8495062b715" } },
  manualLathe:{ url:"models/lathe.glb", n:"汎用旋盤（治具製作用）", ry0:0, tris:44, credit:{ t:"Lathe Machine", by:"Centurion University", lic:"CC BY 4.0", link:"https://sketchfab.com/models/ff59679ac00248868e8236f39848eb55" } },
  irb:        { url:"models/irb.glb",   n:"産業用ロボット（展示）", ry0:0, tris:92, credit:{ t:"IRB 2400 Industrial Robot (UPDATED)", by:"RJGonzalez23", lic:"CC BY 4.0", link:"https://sketchfab.com/models/7d43d485dbc342cb9359cb68a9dfa93a" } },
};
// ---- FabKit（https://fabkit.dev/、CC BY 4.0、ブランドは架空）：実寸・動き付きの産業機械。Hugging Face から読込（Draco 圧縮）----
// 正面は +Z。動きは「All」クリップを稼働中に再生する。区画に合わせた表示倍率は 0.8〜1.25 に抑える（実寸を大きく崩さない）。
const FK_BASE = "https://huggingface.co/datasets/alaaeldakrory/fabkit/resolve/main/assets/";
const FK_MODELS = {   // key: [FabKit id, サイズ, 表示名, 英語名]
  fkLathe:   ["cnc_slant_bed_turning_centre", "large", "CNC 旋盤（スラントベッド）", "CNC slant-bed turning centre"],
  fkVmc:     ["cnc_vertical_machining_centre", "default", "立形マシニングセンタ", "CNC vertical machining centre"],
  fkHmc:     ["horizontal_machining_centre_pallet_changer", "default", "横形マシニングセンタ（APC 付）", "Horizontal machining centre with pallet changer"],
  fkEdm:     ["wire_edm_machine", "large", "ワイヤ放電加工機", "Wire EDM machine"],
  fkGrinder: ["surface_grinder", "large", "平面研削盤", "Surface grinder"],
  fkTending: ["robotic_machine_tending_cell", "large", "ロボット段取りセル", "Robotic machine tending cell"],
  fkWasher:  ["spray_tunnel_parts_washer", "large", "トンネル式部品洗浄機", "Spray tunnel parts washer"],
  fkLaser:   ["fibre_laser_cutting_machine", "default", "ファイバーレーザー切断機", "Fibre laser cutting machine"],
  fkBrake:   ["press_brake", "default", "プレスブレーキ", "Press brake"],
  fkWeld:    ["robotic_arc_welding_cell_two_station", "large", "ロボットアーク溶接セル（2 ステーション）", "Two-station robotic arc welding cell"],
  fkOven:    ["batch_curing_oven", "large", "バッチ式乾燥炉", "Batch curing oven"],
  fkCmm:     ["coordinate_measuring_machine", "large", "三次元測定機", "Coordinate measuring machine"],
  fkAmrJack: ["autonomous_pallet_jack_amr", "default", "自律パレットジャッキ AMR", "Autonomous pallet jack AMR"],
  fkAmrLift: ["lifting_amr", "large", "リフト型 AMR", "Lifting AMR"],
  // ---- 組立・検査・保管・出荷まわり ----
  fkFlowRack:["flow_rack", "default", "流動ラック（完成品ストア）", "Flow rack"],
  fkBench:   ["modular_manual_assembly_workstation", "large", "手組立ワークステーション", "Modular manual assembly workstation"],
  fkCrimp:   ["wire_crimping_machine", "default", "ワイヤ切断・圧着機", "Automatic wire cut-strip-crimp machine"],
  fkHipot:   ["battery_module_hipot_tester_station", "large", "耐電圧（ハイポット）試験ステーション", "Hipot tester station"],
  fkDowndraft:["downdraft_grinding_table", "large", "ダウンドラフト研磨テーブル", "Downdraft grinding table"],
  fkPresetter:["tool_presetter", "default", "ツールプリセッタ", "Tool presetter"],
  fkLiftAssist:["lift_assist_manipulator", "default", "助力装置（リフトアシスト）", "Lift assist manipulator"],
  fkTracker: ["laser_tracker", "default", "レーザートラッカー", "Laser tracker"],
  fkNightshift:["nightshift_dual_arm_robot", "default", "双腕ロボット（展示）", "Nightshift dual-arm robot"],
  fkGranite: ["granite_surface_plate_with_height_gauge", "default", "石定盤＋ハイトゲージ", "Granite surface plate with height gauge"],
  fkWrapper: ["pallet_stretch_wrapper", "default", "パレットストレッチ包装機", "Pallet stretch wrapper"],
  fkScale:   ["floor_platform_scale", "large", "台はかり（出荷計量）", "Floor platform scale"],
};
for (const k in FK_MODELS){ const [id, preset, n, en] = FK_MODELS[k];
  ASSET_CATALOG[k] = { url:`${FK_BASE}${id}/${id}_${preset}.glb`, n, fk:id, anim:true, tris:0, credit:{ t:en, by:"FabKit", lic:"CC BY 4.0", link:`https://fabkit.dev/asset?id=${id}` } }; }
function assetCredit(key){ const c = ASSET_CATALOG[key]; return c.credit ? `「${c.credit.t}」 by ${c.credit.by}（${c.credit.lic}）` : "NVIDIA SimReady（CC BY 4.0）"; }
const FK_FAR = 80;
const FKS = { on: new URLSearchParams(location.search).get("fabkit") !== "off" };   // ?fabkit=off で FabKit の差し替えを止める
const AS = { on:true, quality:"lod1", loader:null, cache:{}, placed:[], loaded:0, total:0, failed:0, nearLoading:0, nearShown:0 };
function assetLoader(){ if (AS.loader) return AS.loader; const l = new GLTFLoader(); l.setMeshoptDecoder(MeshoptDecoder); l.setDRACOLoader(new DRACOLoader().setDecoderPath("https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/libs/draco/gltf/"));
  const k = new KTX2Loader().setTranscoderPath("https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/libs/basis/").detectSupport(renderer); l.setKTX2Loader(k); AS.loader = l; return l; }
{ const qp = new URLSearchParams(location.search).get("assets"); if (qp === "off") AS.on = false; else if (["lod1","lod2","glb"].includes(qp||"")) AS.quality = qp; }
// ---- 距離別 LOD：遠景用を先に読み、カメラが近づいた物だけ近景用を後から読み込んで差し替える ----
// 品質設定 → [遠景, 近景]。原型 30 万三角形超の重いモデルは近景を 1 段軽くする。
const LOD_SET = { lod2:["lod3","lod2"], lod1:["lod2","lod1"], glb:["lod2","glb"] };
const LOD_DOWN = { glb:"lod1", lod1:"lod2", lod2:"lod3", lod3:"lod3" };
function variantOf(c, which){ if (c.url) return "local"; const [far, near] = LOD_SET[AS.quality]; if (which === "far") return far; return c.tris > 300 ? LOD_DOWN[near] : near; }
function assetURL(c, v){ return c.url ? c.url : v === "glb" ? `${HF}glb/${c.a}.glb` : `${HF}lods/${c.a}/${c.a}_${v}.glb`; }
// 読込は同時 6 本まで。失敗（混雑による 429 や通信断）は 4 秒・12 秒・36 秒あけて 3 回までやり直す
const ALQ = { run:0, q:[] };
function queuedLoad(url){ return new Promise((res, rej) => { ALQ.q.push({ url, res, rej, n:0 }); alqPump(); }); }
function alqPump(){ while (ALQ.run < 6 && ALQ.q.length){ const j = ALQ.q.shift(); ALQ.run++;
    assetLoader().loadAsync(j.url).then(j.res, err => { if (j.n < 3){ const wait = 4000 * 3 ** j.n; j.n++; setTimeout(() => { ALQ.q.push(j); alqPump(); }, wait); } else j.rej(err); })
      .finally(() => { ALQ.run--; alqPump(); }); } }
function loadAsset(key, v){ const c = ASSET_CATALOG[key]; const ck = key + "@" + v; if (AS.cache[ck]) return AS.cache[ck];
  AS.cache[ck] = queuedLoad(assetURL(c, v)).then(g => shareTextures(g).catch(() => {}).then(() => g)).then(g => { const root = new THREE.Group(); root.add(g.scene); g.scene.rotation.y = c.ry0 || 0; root.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(root); const size = bb.getSize(new THREE.Vector3()); const ctr = bb.getCenter(new THREE.Vector3());
    root.traverse(o => { if (o.isMesh){ o.castShadow = true; o.receiveShadow = true; if (o.material && o.material.transparent && o.material.opacity > 0.98) o.material.transparent = false; if (c.tint && o.material && o.material.color) o.material.color.multiplyScalar(c.tint);
        if (c.fk && o.material && o.material.transmission > 0){ o.material.transmission = 0; o.material.transparent = true; o.material.opacity = 0.3; o.material.depthWrite = false; o.castShadow = false; } } });   // 透過マテリアルは全体の再描画が要るので、半透明に置き換える
    try { bakeAsset(root, g.animations || []); } catch (e) { console.warn("asset bake skipped", key, e?.message || e); } patchAll(root);
    return { scene: root, bb, size, ctr, anims: g.animations || [] }; }); return AS.cache[ck]; }
// テクスチャの共有：機械どうしで同じ画像（ボルト・銘板・塗装など）が大量に重複しているので、画像データが一致するものは 1 枚にまとめる
const TEXPOOL = { img:new Map(), tex:new Map(), dup:0, uniq:0 };
function bytesKey(u8){ let a = 0x811c9dc5, b = 0x1000193 ^ u8.length; for (let i = 0; i < u8.length; i++){ a = Math.imul(a ^ u8[i], 16777619); b = Math.imul(b + u8[i], 2654435761) ^ (b >>> 13); } return u8.length + "_" + (a >>> 0).toString(36) + (b >>> 0).toString(36); }
async function shareTextures(g){ const P = g.parser, J = P.json; if (!J.images || !J.textures) return; const keys = await Promise.all(J.images.map(async im => im.bufferView === undefined ? null : bytesKey(new Uint8Array(await P.getDependency("bufferView", im.bufferView)).subarray(0)))); const done = new Set(), free = new Set(), used = new Set();
  g.scene.traverse(o => { if (!o.material) return; for (const m of [].concat(o.material)){ if (done.has(m)) continue; done.add(m); for (const slot in m){ const t = m[slot]; if (!t || !t.isTexture) continue; const td = J.textures[P.associations.get(t)?.textures]; const si = td && (td.source ?? td.extensions?.EXT_texture_webp?.source ?? td.extensions?.KHR_texture_basisu?.source); const k = keys[si]; if (!k) continue;
        const ik = k + (t.flipY ? "f" : "") + t.colorSpace; if (!TEXPOOL.img.has(ik)){ TEXPOOL.img.set(ik, t.source); TEXPOOL.uniq++; } else if (TEXPOOL.img.get(ik) !== t.source){ free.add(t.source); TEXPOOL.dup++; } used.add(TEXPOOL.img.get(ik));
        const tk = [ik, t.wrapS, t.wrapT, t.magFilter, t.minFilter, t.channel, t.offset.x, t.offset.y, t.repeat.x, t.repeat.y, t.rotation].join("|"); let c = TEXPOOL.tex.get(tk); if (!c){ t.source = TEXPOOL.img.get(ik); t.anisotropy = 4; t.needsUpdate = true; TEXPOOL.tex.set(tk, c = t); } m[slot] = c; } } });
  for (const s of free) if (!used.has(s) && s.data?.close) s.data.close(); }
// 描画回数の削減：動く部品（クリップが動かすノード）ごとに、その下の静止部品を材質別の 1 メッシュへまとめる。動きはそのまま再生できる
function bakeAsset(root, anims){ const moving = new Set(); for (const c of anims) for (const t of c.tracks) moving.add(THREE.PropertyBinding.parseTrackName(t.name).nodeName); const isMov = o => moving.has(o.name) || moving.has(o.uuid);
  root.updateMatrixWorld(true); const groups = new Map(), gone = []; const sig = m => [m.type, m.color?.getHex(), m.roughness?.toFixed(2), m.metalness?.toFixed(2), m.map?.uuid, m.normalMap?.uuid, m.roughnessMap?.uuid, m.metalnessMap?.uuid, m.aoMap?.uuid, m.emissiveMap?.uuid, m.alphaMap?.uuid, m.emissive?.getHex(), m.emissiveIntensity, m.transparent, m.opacity, m.alphaTest, m.side, m.vertexColors, m.depthWrite, m.clearcoat, m.map?.offset.toArray().join(), m.map?.repeat.toArray().join(), m.map?.rotation].join("|");
  root.traverse(o => { if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || Array.isArray(o.material) || (o.geometry.morphAttributes && Object.keys(o.geometry.morphAttributes).length)) return; let a = o; while (a !== root && !isMov(a)) a = a.parent; const k = a.uuid + "#" + sig(o.material) + o.castShadow; if (!groups.has(k)) groups.set(k, { a, mat:o.material, cast:o.castShadow, list:[] }); groups.get(k).list.push(o); });
  const v = new THREE.Vector3(), nm = new THREE.Matrix3(), rel = new THREE.Matrix4(), inv = new THREE.Matrix4();
  for (const { a, mat, cast, list } of groups.values()){ if (list.length < 2) continue; let nv = 0, ni = 0; const need = ["uv", "uv1", "color", "tangent"].filter(n => list.some(o => o.geometry.attributes[n])); for (const o of list){ nv += o.geometry.attributes.position.count; ni += o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), ex = {}; for (const n of need) ex[n] = new Float32Array(nv * (n === "uv" || n === "uv1" ? 2 : n === "tangent" ? 4 : 3)).fill(n === "color" ? 1 : 0); let bv = 0, bi = 0; inv.copy(a.matrixWorld).invert();
    for (const o of list){ const g = o.geometry, P = g.attributes.position; if (!g.attributes.normal) g.computeVertexNormals(); const N = g.attributes.normal; rel.multiplyMatrices(inv, o.matrixWorld); nm.getNormalMatrix(rel); const flip = rel.determinant() < 0;
      for (let i = 0; i < P.count; i++){ v.fromBufferAttribute(P, i).applyMatrix4(rel).toArray(pos, (bv + i) * 3); v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize().toArray(nor, (bv + i) * 3); }
      for (const n of need){ const A = g.attributes[n]; if (!A) continue; const w = n === "uv" || n === "uv1" ? 2 : n === "tangent" ? 4 : 3; for (let i = 0; i < P.count; i++) for (let c = 0; c < w; c++) ex[n][(bv + i) * w + c] = A.getComponent(i, c); if (n === "tangent") for (let i = 0; i < P.count; i++){ v.fromArray(ex[n], (bv + i) * 4).transformDirection(rel).toArray(ex[n], (bv + i) * 4); } }
      const I = g.index, c = I ? I.count : P.count; for (let i = 0; i < c; i += 3){ const q = [0, 1, 2].map(k => bv + (I ? I.getX(i + k) : i + k)); idx[bi++] = q[0]; idx[bi++] = flip ? q[2] : q[1]; idx[bi++] = flip ? q[1] : q[2]; } bv += P.count; gone.push(o); }
    const g = new THREE.BufferGeometry(); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); for (const n of need) g.setAttribute(n, new THREE.BufferAttribute(ex[n], n === "uv" || n === "uv1" ? 2 : n === "tangent" ? 4 : 3)); const m = new THREE.Mesh(g, mat); m.castShadow = cast; m.receiveShadow = true; m.name = "baked"; a.add(m); }
  // まとめ終えた部品と、空になった枝を外す（動くノードは残す）
  for (const o of gone){ if (o.children.length || isMov(o)){ const e = new THREE.Group(); e.name = o.name; e.position.copy(o.position); e.quaternion.copy(o.quaternion); e.scale.copy(o.scale); for (const c of [...o.children]) e.add(c); o.parent.add(e); } o.parent.remove(o); }
  (function prune(o){ for (const c of [...o.children]) prune(c); if (o !== root && !o.isMesh && !o.children.length && !isMov(o) && o.parent && !o.isLight) o.parent.remove(o); })(root); }
function makeInst(r, rec){ const { opts, key } = rec; const c = ASSET_CATALOG[key]; const inst = r.scene.clone(true); let s = opts.scale || 1;
  if (opts.fit){ const f = opts.fit; const sx = f.w ? f.w / r.size.x : Infinity, sz = f.d ? f.d / r.size.z : Infinity, sy = f.h ? f.h / r.size.y : Infinity; s = Math.min(sx, sz, sy); if (!isFinite(s)) s = 1; if (c.fk) s = clamp(s, 0.8, 1.25); }
  rec.scale = s;
  inst.scale.setScalar(s); inst.position.set(-r.ctr.x * s, -r.bb.min.y * s, -r.ctr.z * s); inst.userData.assetInst = true; if (opts.core) inst.userData.extra = true;
  rec.radius = 0.5 * Math.hypot(r.size.x, r.size.y, r.size.z) * s; rec.nearDist = 10 + 6 * rec.radius;
  if (c.anim && r.anims.length && !rec.mixer){ const mx = new THREE.AnimationMixer(inst); const clip = r.anims.find(a => a.name === "All") || r.anims[0]; const act = mx.clipAction(clip); act.play(); rec.clips = r.anims; rec.clipNow = clip.name; if (c.fk) act.time = (AS.placed.indexOf(rec) * 0.37) % clip.duration;
    rec.mixer = mx; rec.animEntry = { update(t, dt){ if (rec.far && rec.far.visible) mx.update(dt * (c.fk ? (rec.manual ? 1 : opts.mover ? 0 : 0.5) : 0.6)); } }; ANIM.push(rec.animEntry); }
  return inst; }
// opts: parent, x, y, z, ry, scale, fit:{w|d|h}, fallback(Group), core(true=設備本体の差し替え。箱計算は fallback を使い、クリックは設備として扱う)
function placeAsset(key, opts={}){
  const c = ASSET_CATALOG[key]; if (!c) return null; const holder = new THREE.Group(); holder.name = "asset_" + key; holder.position.set(opts.x||0, opts.y||0, opts.z||0); holder.rotation.y = opts.ry||0;
  holder.userData.layer = "assets"; if (opts.core) holder.userData.assetCore = key; else { holder.userData.extra = true; holder.userData.asset = key; }
  if (opts.fallback){ opts.fallback.userData.fallback = true; holder.add(opts.fallback); }
  (opts.parent || scene).add(holder); const rec = { holder, key, opts, far:null, near:null, nearReq:false, radius:1, nearDist:16 }; AS.placed.push(rec); AS.total++;
  if (AS.on) attachAsset(rec); return holder;
}
function attachAsset(rec){ const { holder, key, opts } = rec; const c = ASSET_CATALOG[key]; loadAsset(key, variantOf(c, "far")).then(r => { if (rec.far || rec.dead) return; const inst = makeInst(r, rec); holder.add(inst); rec.far = inst; inst.visible = AS.on;
    if (opts.fallback && opts.hideFallback !== false) opts.fallback.visible = !AS.on; AS.loaded++;
    if (c.fk && opts.core){ const e = EQ_OBJ[holder.parent?.userData.eqId]?.data; if (e && Math.abs(rec.scale - 1) > 0.02) e.spec["3D モデル"] = assetCredit(key) + `・表示倍率 ×${rec.scale.toFixed(2)}`; } assetStatus(); dirtyShadow(); })
  .catch(err => { AS.failed++; console.warn("asset load failed", key, err?.message || err); assetStatus(); }); }
const _awp = new THREE.Vector3();
function updateAssetLOD(){ if (!AS.on) return; const cp = camera.position; const far = mode === "ext" && !walk.on && (cp.x < BLD.x0 - 8 || cp.x > BLD.x1 + 8 || cp.z < BLD.z0 - 8 || cp.z > BLD.z1 + 8) ? 42 : FK_FAR;   // 外からガラス越しに見るときは手前だけ
  for (const rec of AS.placed){ if (!rec.far) continue; const c = ASSET_CATALOG[rec.key];
    // FabKit は部品数が多いので、近く（約 80 m 以内）だけ実物モデルを出し、遠景は手続きモデルに戻す
    if (c.fk){ rec.holder.getWorldPosition(_awp); const d = _awp.distanceTo(cp); const want = rec.far.visible ? d < far * 1.2 : d < far;   // 小物（fallback なし）は遠景では消す
      if (want !== rec.far.visible){ rec.far.visible = want; if (rec.opts.fallback) rec.opts.fallback.visible = !want; dirtyShadow(); } continue; }
    const nv = variantOf(c, "near"); if (c.url || nv === variantOf(c, "far")) continue;
    rec.holder.getWorldPosition(_awp); const d = _awp.distanceTo(cp);
    if (d < rec.nearDist){ let vis = true; for (let p = rec.holder; p; p = p.parent) if (!p.visible){ vis = false; break; } if (!vis) continue;
      if (rec.near){ if (!rec.near.visible){ rec.near.visible = true; rec.far.visible = false; AS.nearShown++; assetStatus(); } }
      else if (!rec.nearReq && AS.nearLoading < 4){ rec.nearReq = true; AS.nearLoading++; loadAsset(rec.key, nv).then(r => { if (rec.dead) return; const inst = makeInst(r, rec); inst.visible = false; rec.holder.add(inst); rec.near = inst; }).catch(() => {}).finally(() => { AS.nearLoading--; }); } }
    else if (d > rec.nearDist * 1.25 && rec.near && rec.near.visible){ rec.near.visible = false; rec.far.visible = true; AS.nearShown--; assetStatus(); } } }
function assetStatus(){ const el = document.getElementById("assetStatus"); if (!el) return; const done = AS.loaded + AS.failed; el.textContent = AS.on ? (done < AS.total ? `実物モデル ${AS.loaded}/${AS.total} 読込中…` : `実物モデル ${AS.loaded} 点${AS.nearShown? `（近景高精細 ${AS.nearShown}）`:""}${AS.failed? `（${AS.failed} 失敗）`:""}`) : "実物モデル OFF"; el.style.color = done < AS.total ? "var(--acc)" : "var(--sub)"; }
function setAssetsOn(on){ AS.on = on; for (const rec of AS.placed){ const nearOn = rec.near && rec.near.visible; if (rec.far) rec.far.visible = on && !nearOn; if (rec.near && !on){ rec.near.visible = false; AS.nearShown = Math.max(0, AS.nearShown - 1); } if (rec.opts.fallback) rec.opts.fallback.visible = !on || !rec.far; if (on && !rec.far) attachAsset(rec); } assetStatus(); dirtyShadow(); }
function setAssetQuality(q){ if (q === AS.quality) return; AS.quality = q; AS.loaded = 0; AS.failed = 0; AS.nearShown = 0;
  for (const rec of AS.placed){ if (ASSET_CATALOG[rec.key].url){ if (rec.far) AS.loaded++; continue; } for (const k of ["far","near"]) if (rec[k]){ rec.holder.remove(rec[k]); rec[k] = null; } rec.nearReq = false; if (rec.opts.fallback) rec.opts.fallback.visible = true; if (AS.on) attachAsset(rec); } assetStatus(); }
function removeAssetsOf(parent){ for (let i = AS.placed.length - 1; i >= 0; i--){ const rec = AS.placed[i]; let p = rec.holder.parent, inside = false; while (p){ if (p === parent){ inside = true; break; } p = p.parent; }
    if (inside){ rec.dead = true; rec.holder.parent?.remove(rec.holder); AS.placed.splice(i, 1); AS.total--; if (rec.far) AS.loaded--; if (rec.near && rec.near.visible) AS.nearShown--; if (rec.animEntry){ const k = ANIM.indexOf(rec.animEntry); if (k >= 0) ANIM.splice(k, 1); } } } assetStatus(); }
// 手続きモデルを fallback 用の Group にまとめる（Merger を使う既存関数を流用）
function fallbackGroup(fn){ const m = new Merger(); const g = new THREE.Group(); fn(m, g); m.flush(g); return g; }

// ---------- 配置：固定什器・外構 ----------
function buildAssets(){
  const g1 = floorGroup(1), g2 = floorGroup(2), g3 = floorGroup(3), site = layer("site"); const { x0, x1, z0, zh, z1, lv } = BLD;
  // 受入置場（東端）：パレット・木箱・踏台・ハンドパレット・台車・待機フォークリフト
  [["palletA", 40.6, -28.2, 0.1], ["palletB", 40.6, -26.4, 0], ["palletA", 40.6, -24.6, -0.15], ["palletC", 40.6, -22.6, 0.05]].forEach(([k,x,z,ry]) => placeAsset(k, { parent:g1, x, z, ry }));
  placeAsset("crate", { parent:g1, x:42.6, z:-27.2 }); placeAsset("crate", { parent:g1, x:42.6, z:-26.0, ry:0.1 }); placeAsset("crate", { parent:g1, x:42.6, y:1.02, z:-27.2, ry:-0.05 });
  placeAsset("ladder", { parent:g1, x:40.4, z:-20.2, ry:Math.PI/2 }); placeAsset("palletJack", { parent:g1, x:42.0, z:-13.6, ry:-Math.PI/2 }); placeAsset("handTruck", { parent:g1, x:42.9, z:-19.3, ry:Math.PI/2 });
  placeAsset("forklift2", { parent:g1, x:40.8, z:-9.0, ry:Math.PI/2 });
  // ドック：安全ゲート・フロアサイン・ごみ箱・出荷木箱
  for (const e of EQUIP.filter(e => e.kind === "dock")) placeAsset("dockGate", { parent:g1, x:42.1, z:e.z, ry:Math.PI/2 });
  placeAsset("floorSign", { parent:g1, x:38.8, z:-14.2 }); placeAsset("floorSign", { parent:g1, x:-12.6, z:-14.6 });
  placeAsset("trash", { parent:g1, x:43.2, z:-9.6 }); placeAsset("crate", { parent:g1, x:40.2, z:-3.6 }); placeAsset("crate", { parent:g1, x:41.4, z:-3.6, ry:0.08 });
  // 各ベイ境界の柱脇：消火器・救急箱
  for (const x of [-12, 4, 20, 36]){ placeAsset("extinguisher", { parent:g1, x:x+0.55, z:zh-0.95 }); placeAsset("firstAid", { parent:g1, x:x+1.45, y:1.25, z:zh-0.42, ry:Math.PI/2 }); }
  for (const x of [-30, 10]) placeAsset("extinguisher", { parent:g1, x, z:z0+1.0 });
  // 組立ベイ前の工場扇
  placeAsset("fan", { parent:g1, x:-8, z:-2.6, ry:Math.PI }); placeAsset("fan", { parent:g1, x:16, z:-2.6, ry:Math.PI });
  // 電子ラボ：洗眼器・オシロスコープは L4 のレーンフックで
  placeAsset("eyewash", { parent:g1, x:-5.2, z:16.6, ry:Math.PI/2 });
  // 休憩・更衣：ロッカー（手続きロッカー列を置換）
  for (let i=0;i<8;i++) placeAsset("locker", { parent:g1, x:29.3 + i*0.66, z:16.9, ry:Math.PI, fallback: i===0 ? fallbackGroup(m => lockerRow(m, 0, 5.3, 0, 0)) : null });
  // ロビー：来客ソファ（手続きソファを置換）
  placeAsset("sofa", { parent:g1, x:-34, z:13.2, ry:Math.PI/2, fallback: fallbackGroup(m => sofaSet(m, 0, 0, 0, 0)) });
  placeAsset("sofa", { parent:g1, x:-34, z:5.2, ry:-Math.PI/2, fallback: fallbackGroup(m => sofaSet(m, 0, 0, 0, Math.PI)) });
  placeAsset("cobot", { parent:g1, x:-26.5, z:14.6, ry:0.6 });   // ショールームの移動式協働ロボット
  // 2F：複合機の横に 3D プリンタ（HIL 近く）、3F：コーヒーステーション・複合機・3D プリンタ・会議室の椅子
  placeAsset("printer3d", { parent:g2, x:-5.6, y:lv[1], z:16.6 });
  placeAsset("coffee", { parent:g3, x:21.5, y:lv[2], z:16.4, ry:Math.PI/2 }); placeAsset("printer", { parent:g3, x:-30, y:lv[2], z:3.9 }); placeAsset("printer3d", { parent:g3, x:-20.6, y:lv[2]+0.98, z:16.2 });
  for (const [xa, xb] of [[-10,-3],[-3,4]]){ const cx = (xa+xb)/2, L = Math.min(xb-xa-2, 4.5); for (let i=0;i<Math.floor(L/0.8);i++) for (const dz of [-1.0, 1.0]) placeAsset("chair", { parent:g3, x:cx-L/2+0.5+i*0.8, y:lv[2], z:10+dz, ry: dz>0 ? Math.PI : 0 }); }
  // 北側：圧縮機・エアドライヤ（コンプレッサ室脇）、ダンプカート（ごみ置場）、ごみ箱
  placeAsset("compressor", { parent:site, x:-47.4, z:-38.8, ry:0 }); placeAsset("airDryer", { parent:site, x:-45.3, z:-38.9 }); placeAsset("tiltTruck", { parent:site, x:-51.5, z:-25.5, ry:0.3 }); placeAsset("trash", { parent:site, x:10, z:-31.0 });
  placeAsset("eyewash", { parent:site, x:-15.2, z:-31.3, ry:-Math.PI/2 });
  // v1.0 追加：漏洩対策キット・危険物保管庫・分別ごみ箱・梱包台・脚立・作業台・工具箱・バリケード
  placeAsset("spillKit", { parent:g1, x:-42.6, z:-9.6, ry:Math.PI/2 }); placeAsset("spillKit", { parent:site, x:-15.4, z:-33.6, ry:-Math.PI/2 }); placeAsset("flamCab", { parent:site, x:-43.0, z:-39.0 });
  placeAsset("recycle", { parent:g1, x:35.2, z:6.5, ry:-Math.PI/2 }); placeAsset("recycle", { parent:g3, x:17.0, y:lv[2], z:4.2, ry:Math.PI/2 }); placeAsset("recycle", { parent:g2, x:-35.3, y:lv[1], z:8.0, ry:Math.PI/2 });
  placeAsset("packTable", { parent:g1, x:38.6, z:-1.4, ry:Math.PI }); placeAsset("stepLadder", { parent:g1, x:20.5, z:-27.9, ry:0.3 }); placeAsset("workbench", { parent:g1, x:15.3, z:14.2, ry:-Math.PI/2 });
  placeAsset("toolbox", { parent:g1, x:13.0, y:0.82, z:10.6, ry:0.4 }); placeAsset("barricade", { parent:g1, x:37.2, z:-9.8, ry:Math.PI/2 }); placeAsset("barricade", { parent:g1, x:37.2, z:-0.6, ry:Math.PI/2 });
  // 同梱モデル：工具室の汎用旋盤、ショールームの産業用ロボット
  placeAsset("manualLathe", { parent:g1, x:10.6, z:15.6, ry:Math.PI, fit:{ w:3.4 } });
  placeAsset("irb", { parent:g1, x:-19.0, z:12.6, ry:Math.PI, fit:{ w:3.0 } });
  { const d = g1.getObjectByName("showDemo"); if (d){ g1.remove(d); d.position.set(0, 0, 0); d.rotation.y = 0; placeAsset("cncLathe", { parent:g1, x:-23, y:0.4, z:10, ry:Math.PI, fallback:d, fit:{ w:3.9 } }); } }
}
// ---------- FabKit：動きを部分ごとに再生（詳細カードのボタンから）----------
function fkRecOf(holderOrGroup){ return AS.placed.find(r => ASSET_CATALOG[r.key].fk && r.mixer && (r.holder === holderOrGroup || (r.opts.core && r.holder.parent === holderOrGroup))) || null; }
function fkPlayClip(rec, name){ const clip = rec.clips.find(c => c.name === name); if (!clip) return; rec.mixer.stopAllAction(); const a = rec.mixer.clipAction(clip); a.reset(); a.setLoop(name === "All" ? THREE.LoopRepeat : THREE.LoopPingPong, Infinity); a.play(); rec.clipNow = name; rec.manual = name !== "All"; }
function fkClipButtons(rec){ if (!rec || !rec.clips || rec.clips.length < 2) return ""; const parts = rec.clips.filter(c => c.name !== "All").slice(0, 16);
  return `<div class="sep"></div><div class="sub">動きを再生（FabKit）${typeof playing !== "undefined" && !playing ? "・「稼働」を ON にすると動きます" : ""}</div><div id="fkClips" style="display:flex;flex-wrap:wrap;gap:4px;margin-top:5px">${parts.map(c => `<button class="btn sm${rec.clipNow === c.name ? " on" : ""}" data-clip="${pe(c.name)}">${pe(c.name)}</button>`).join("")}<button class="btn sm${rec.clipNow === "All" ? " on" : ""}" data-clip="All">すべて</button></div>`; }
function fkWireClips(rec){ document.querySelectorAll("#fkClips [data-clip]").forEach(b => b.onclick = () => { fkPlayClip(rec, b.dataset.clip); document.querySelectorAll("#fkClips [data-clip]").forEach(x => x.classList.toggle("on", x === b)); }); }
// ---------- FabKit：固定設備（計測室の三次元測定機、AGV → AMR）----------
function replaceEq(id, key, fit, ry = 0, extra = {}){ const o = EQ_OBJ[id]; if (!o || !FKS.on) return; const grp = o.group; const fb = new THREE.Group(); grp.children.filter(c => !c.isSprite && !c.userData.assetCore).forEach(c => fb.add(c)); grp.add(fb);
  placeAsset(key, { parent:grp, x:0, z:0, ry, fallback:fb, core:true, fit, ...extra }); o.data.spec["3D モデル"] = assetCredit(key); }
function buildFabkitFixed(){ if (!FKS.on) return; replaceEq("CM-01", "fkCmm", { w:3.2, d:4.6 }); replaceEq("AGV-1", "fkAmrJack", { w:2.2, d:2.2 }, 0, { mover:true }); replaceEq("AGV-2", "fkAmrLift", { w:1.6, d:1.6 }, 0, { mover:true });
  const g1 = floorGroup(1);
  placeAsset("fkGranite", { parent:g1, x:-8.0, z:9.5, ry:-Math.PI / 2 });          // 計測室：三次元測定機の東
  placeAsset("fkPresetter", { parent:g1, x:13.0, z:6.6, ry:-Math.PI / 2 });        // 工具・治具室（柱を避ける）
  placeAsset("fkNightshift", { parent:g1, x:-27.5, z:7.0, ry:0 });                 // ショールーム
  placeAsset("fkWrapper", { parent:g1, x:37.0, z:-6.2, ry:Math.PI / 2 });          // 出荷：パレット包装（AGV 経路とラックを避ける）
  placeAsset("fkScale", { parent:g1, x:36.6, z:-3.2, ry:Math.PI / 2 }); }          // 出荷：計量
// ---------- 配置：レーンの工程ごとの小物（生成・再生成のたびに呼ぶ）----------
const LANE_ASSETS = {   // kind → [asset, dx, dz, ry, opts]（局所座標：+z が正面＝通路側）
  load:   [["palletA", -1.4, 0, 0.2], ["palletB", 1.6, 0.2, 0]],
  mc5:    [["toolCab", 0, 1, 0, { front:true, dx:-0.45 }]],
  hmc:    [["toolCab", 0, 1, 0, { front:true, dx:0.45 }]],
  lathe:  [["toolCart", 0, 1, Math.PI/2, { front:true, dx:-0.4 }]],
  gantry: [["toolCab", 0, 1, 0, { front:true, dx:-0.5 }], ["ladder", 0, 1, 0, { front:true, dx:0.5 }]],
  wash:   [["partsWasher", 0, 1, Math.PI, { front:true, dx:0.5 }]],
  store:  [["handTruck", 0, 1, Math.PI, { front:true, dx:-0.4 }], ["crate", 0, 1, 0, { front:true, dx:0.5 }]],
  asmA:   [["liftTable", -7.6, 3.2, 0], ["toolCart", 5.6, -2.0, 0], ["crate", -7.6, -3.2, 0], ["palletB", -7.6, -1.4, 0.1]],
  asmB:   [["cabinet", 5.6, -3.0, 0], ["toolCab", 5.6, -1.6, 0], ["conveyor", -2.6, -3.3, Math.PI/2], ["vise", 5.5, 0.75, 0, { dz:2.6 }]],
  weld:   [["welding", -2.1, 2.0, 0], ["drum", 2.6, -2.6, 0]],
  finish: [["fan", 0, 1, Math.PI, { front:true, dx:-0.6 }], ["drumBlue", 0, 1, 0, { front:true, dx:0.6 }]],
  mask:   [["drum", -1.9, 0.8, 0], ["drum", -1.9, 0.1, 0.4], ["ibc", 0, 1, 0, { front:true, dx:0.8 }]],
  booth:  [["sprayBooth", 0, 0, Math.PI, { replace:true }]],
  wiring: [["scope", 0.6, 0.4, 0, { y:0.78 }]],
  panel:  [["toolCab", 0, 1, 0, { front:true, dx:0.6 }]],
  laser:  [["palletB", 0, 1, 0, { front:true, dx:-0.5 }]],
  brake:  [["handTruck", 0, 1, 0, { front:true, dx:0.6 }]],
  punch:  [["palletB", 0, 1, 0, { front:true, dx:0.7 }]],
  demo:   [["cobot", -0.2, 0.6, 0.4, { y:0.3 }]],
};
// FabKit 使用時の小物：溶接セルは溶接機を内蔵するので SimReady の溶接機を外す。組立ベイには作業台・助力装置・レーザートラッカーを足す
if (FKS.on){ LANE_ASSETS.weld = [];
  LANE_ASSETS.load = LANE_ASSETS.load.concat([["fkPresetter", 0, 1, 0, { front:true, dx:0 }]]);
  LANE_ASSETS.asmA = LANE_ASSETS.asmA.concat([["fkBench", 5.9, 3.5, 0], ["fkLiftAssist", -5.4, 3.6, 0], ["fkTracker", 6.4, -3.9, -0.6]]);
}
const LANE_MODELS = FKS.on   // 設備本体を実物モデルに差し替える工程（FabKit 優先。?fabkit=off なら同梱モデルのみ）
  ? { mc5:"fkVmc", lathe:"fkLathe", hmc:"fkHmc", edm:"fkEdm", grind:"fkGrinder", robotcell:"fkTending", wash:"fkWasher", laser:"fkLaser", brake:"fkBrake", weld:"fkWeld", oven:"fkOven", store:"fkFlowRack", panel:"fkBench", wiring:"fkCrimp", ptest:"fkHipot", finish:"fkDowndraft", punch:"punchPress" }
  : { mc5:"mcMill", lathe:"cncLathe", punch:"punchPress" };
function replaceCore(grp, key, s, ry, pad){ const fp = s.fp; const off = (typeof FP_OFF !== "undefined" && FP_OFF[s.type]) || [0, 0]; const fb = new THREE.Group(); const isFk = !!ASSET_CATALOG[key].fk;   // FabKit は周辺機器（クーラントタンク等）も含むので、手続きモデルの付属品も一緒に隠す
  grp.children.filter(c => !c.isSprite && !c.userData.asset && !c.userData.assetCore && (isFk ? !(c.userData.person || c.userData.legs) : !c.userData.extra)).forEach(c => fb.add(c)); grp.add(fb);
  placeAsset(key, { parent:grp, x:off[0], z:off[1], ry, fallback:fb, core:true, fit:{ w:fp[0] + pad[0], d:fp[1] + pad[1] } });
  const e = EQ_OBJ[grp.userData.eqId]?.data; if (e && ASSET_CATALOG[key].credit) e.spec["3D モデル"] = assetCredit(key); }
function laneAssets(obj){ removeAssetsOf(obj.group); for (const s of obj.sts.concat(obj.aux)){ const list = LANE_ASSETS[s.kind] || []; if (!s.units) continue;
    for (const u of s.units){ const grp = obj.group.children.find(c => c.userData.eqId && c.userData.eqId === `${obj.lane.id}-S${s.idx}${s.n>1? String.fromCharCode(97+u.k) : ""}`); if (!grp) continue; const fp = s.fp;
      if (LANE_MODELS[s.kind]) replaceCore(grp, LANE_MODELS[s.kind], s, 0, ASSET_CATALOG[LANE_MODELS[s.kind]].fk ? [-0.2, -0.2] : [-0.5, -0.5]);
      lanePeople(obj, grp, s);
      for (const [key, dx, dz, ry, o={}] of list){ const px = o.front ? (o.dx||0) * fp[0]*0.5 : dx, pz = o.front ? fp[1]/2 + 0.9 : (o.dz !== undefined ? o.dz : dz);
        if (o.replace) replaceCore(grp, key, s, ry, [0.4, 0.9]);
        else placeAsset(key, { parent:grp, x:px, y:o.y||0, z:pz, ry }); } } } }
// 工程の要員：手作業は最大 3 人、監視付き・自動は要員 0.3 人以上なら 1 人を機械の正面に立たせる
function lanePeople(obj, grp, s){ const n = s.auto === "manual" ? Math.min(3, Math.ceil(s.ppl)) : (s.ppl >= 0.3 ? 1 : 0); const fp = s.fp; const off = (typeof FP_OFF !== "undefined" && FP_OFF[s.type]) || [0, 0];
  for (let i = 0; i < n; i++){ const w = makePerson("hall"); w.userData.extra = true; w.position.set(off[0] + (n === 1 ? fp[0] * 0.24 : (i - (n - 1) / 2) * fp[0] * 0.3), 0, off[1] + fp[1] / 2 + 0.5); w.rotation.y = Math.PI + (i - (n - 1) / 2) * 0.35; grp.add(w); } }
// ---------- 動く物：フォークリフト（手続きモデルを fallback に）----------
function assetMover(key, fallback){ const holder = placeAsset(key, { parent:MOVERS, x:0, z:0, fallback }); return holder; }
// ---------- パレットラック：実物ラック 4 m × 2 ＋ パレット（手続きラックを fallback に）----------
function makeRackAsset(levels=3, bays=4){ const g = new THREE.Group(); const fb = makeRack(levels, bays);
  placeAsset("rack", { parent:g, x:-2, z:0, fallback:fb, core:true }); placeAsset("rack", { parent:g, x:2, z:0 });
  const rnd = sRand("rackAsset" + levels + bays); const floorKeys = ["palletA","palletC","palletA","palletB"];
  for (let i=0;i<4;i++){ const x = -3 + i*2; if (rnd() < 0.8) placeAsset(floorKeys[i % 4], { parent:g, x, z:-0.45, ry:(rnd()-0.5)*0.2 }); if (rnd() < 0.6) placeAsset("palletB", { parent:g, x, z:0.55, ry:(rnd()-0.5)*0.2 });
    if (rnd() < 0.7) placeAsset("palletB", { parent:g, x, y:2.1, z:-0.45, ry:(rnd()-0.5)*0.15 }); if (levels >= 4 && rnd() < 0.5) placeAsset("crate", { parent:g, x, y:2.1, z:0.55 }); }
  return g; }
