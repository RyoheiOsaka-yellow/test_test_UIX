// ================= FabKit 仮想工場（試作） =================
// FabKit（https://fabkit.dev/、CC BY 4.0）の機械モデルだけで、受入から出荷までの製造ラインを組み、動かす。
// ・寸法はカタログの実寸（m）。GLB は Hugging Face から読み込み、各機械の動き（クリップ）を再生する。
// ・工程ごとに加工時間と台数を持つ簡易シミュレーション。工程間の搬送は AMR（自律搬送ロボット）が行う。
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

// FK（カタログの抜粋）はビルド時にこの前へ埋め込まれる
const HF = "https://huggingface.co/datasets/alaaeldakrory/fabkit/resolve/main/";
const SITE = "https://fabkit.dev/";
const Q = new URLSearchParams(location.search);
const NO_GLB = Q.has("noglb");                       // 検証用：寸法の箱だけで表示
const MAC = new Map(FK.machines.map(m => [m.id, m]));
const $ = id => document.getElementById(id);
const pe = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));

const CAT_JP = { "Machine tools":"工作機械", "Cutting & forming":"切断・成形", "Plastics & casting":"樹脂・鋳造", "Metrology":"計測・検査", "Lifting":"揚重", "Storage":"保管", "Material handling":"搬送", "Automation":"ロボット・自動化", "Packaging":"包装", "Additive":"積層造形", "Assembly tools":"組立", "Welding":"溶接", "Safety":"安全", "Facility":"設備" };
const JP = { dock_leveler:"ドックレベラー", pallet_rack:"パレットラック", vertical_lift_module:"垂直昇降式自動倉庫", flow_rack:"流動ラック",
  fibre_laser_cutting_machine:"ファイバーレーザー切断機", cnc_plasma_cutting_table:"CNC プラズマ切断機", horizontal_band_saw:"横型バンドソー",
  press_brake:"プレスブレーキ", three_roll_plate_bending_machine:"3 本ロール曲げ機", cnc_tube_bender:"CNC パイプベンダー",
  cnc_vertical_machining_centre:"立形マシニングセンタ", horizontal_machining_centre_pallet_changer:"横形マシニングセンタ（APC 付）", cnc_slant_bed_turning_centre:"CNC 旋盤（スラントベッド）", robotic_machine_tending_cell:"ロボット段取りセル",
  robotic_arc_welding_cell_two_station:"ロボットアーク溶接セル（2 ステーション）", weld_positioner:"溶接ポジショナー", column_boom_welding_manipulator:"コラム＆ブーム溶接機", fume_extraction_arm:"ヒューム吸引アーム",
  spray_tunnel_parts_washer:"トンネル式部品洗浄機", conveyor_curing_oven_tunnel:"コンベア式乾燥炉",
  modular_manual_assembly_workstation:"手組立ワークステーション", cobot_screwdriving_station:"協働ロボットねじ締めステーション", servo_press_fit_station:"サーボ圧入ステーション", four_post_freestanding_workstation_crane:"4 本柱ワークステーションクレーン", torque_reaction_arm:"トルク反力アーム",
  coordinate_measuring_machine:"三次元測定機", laser_tracker:"レーザートラッカー", vision_inspection_tunnel:"画像検査トンネル",
  robotic_palletizer_cell:"ロボットパレタイザー", rotary_arm_stretch_wrapper:"回転アーム式ストレッチ包装機", case_taping_sealer:"ケース封函機", powered_belt_conveyor_module:"ベルトコンベア",
  autonomous_pallet_jack_amr:"自律パレットジャッキ AMR", lifting_amr:"リフト型 AMR", tugger_amr_cart_train:"けん引 AMR（台車列）" };
const nameJP = m => JP[m.id] || m.name;

// 工程（流れの順）。proc＝加工を行う機械の数（並列台数）、ct＝1 台あたりの加工時間（デモ秒＝実時間の分）
const LINE = [
  { id:"recv",  name:"受入・保管",   color:0x6e7681, ct:4,  proc:1, mc:["dock_leveler", "pallet_rack", "vertical_lift_module", "flow_rack"] },
  { id:"cut",   name:"切断",         color:0xe36a2f, ct:9,  proc:2, mc:["fibre_laser_cutting_machine", "cnc_plasma_cutting_table", "horizontal_band_saw"] },
  { id:"form",  name:"曲げ・成形",   color:0xd9a12b, ct:8,  proc:2, mc:["press_brake", "three_roll_plate_bending_machine", "cnc_tube_bender"] },
  { id:"mach",  name:"機械加工",     color:0x3b82c4, ct:14, proc:3, mc:["cnc_vertical_machining_centre", "horizontal_machining_centre_pallet_changer", "cnc_slant_bed_turning_centre", "robotic_machine_tending_cell"] },
  { id:"weld",  name:"溶接",         color:0xc2453b, ct:16, proc:2, mc:["robotic_arc_welding_cell_two_station", "weld_positioner", "column_boom_welding_manipulator", "fume_extraction_arm"] },
  { id:"paint", name:"洗浄・乾燥",   color:0x8b5cf6, ct:10, proc:1, mc:["spray_tunnel_parts_washer", "conveyor_curing_oven_tunnel"] },
  { id:"asm",   name:"組立",         color:0x2f9e6b, ct:18, proc:3, mc:["modular_manual_assembly_workstation", "cobot_screwdriving_station", "servo_press_fit_station", "four_post_freestanding_workstation_crane", "torque_reaction_arm"] },
  { id:"insp",  name:"検査",         color:0x2dd4bf, ct:7,  proc:2, mc:["coordinate_measuring_machine", "laser_tracker", "vision_inspection_tunnel"] },
  { id:"ship",  name:"梱包・出荷",   color:0xf5b800, ct:5,  proc:2, mc:["robotic_palletizer_cell", "rotary_arm_stretch_wrapper", "case_taping_sealer", "powered_belt_conveyor_module"] },
];
const NORTH = 4;                 // 北側の列に並べる工程の数（残りは南側を東→西へ：U 字の流れ）
const AISLE = 9, GAP = 1.6, ZGAP = 3.0, ROWBACK = 1.2;
const ARRIVAL = 9;               // 素材の投入間隔（デモ秒）
const AMR_IDS = ["autonomous_pallet_jack_amr", "lifting_amr", "autonomous_pallet_jack_amr", "lifting_amr", "tugger_amr_cart_train", "autonomous_pallet_jack_amr", "lifting_amr", "lifting_amr"];

// ---------------------------------------------------------------- three.js
const renderer = new THREE.WebGLRenderer({ antialias:true, powerPreference:"high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0a1014); scene.fog = new THREE.Fog(0x0a1014, 120, 260);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.55;
const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.2, 600);
const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.maxPolarAngle = Math.PI * 0.49; controls.minDistance = 3; controls.maxDistance = 220;
scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x3a3f44, 0.9));
const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(-30, 60, 30); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
Object.assign(sun.shadow.camera, { left:-80, right:80, top:50, bottom:-50, near:1, far:200 }); scene.add(sun);
addEventListener("resize", () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

const loader = new GLTFLoader(); loader.setDRACOLoader(new DRACOLoader().setDecoderPath("https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/libs/draco/gltf/"));

// ---------------------------------------------------------------- 機械の配置
// FabKit の寸法は [幅 x, 奥行 y, 高さ z]（Z 上）。GLB は Y 上で、正面が +Z を向く。
const dimsOf = (m, preset = "default") => (m.presets.find(p => p.id === preset) || m.presets.find(p => p.id === "default") || m.presets[0]).dims;
const ROOT = new THREE.Group(); scene.add(ROOT);
const UNITS = [];                 // 置いた機械 { m, preset, holder, model, mixer, all, zone, proc, w, d, h }
const ZONES = LINE.map((z, i) => ({ ...z, idx:i, units:[], qin:0, qout:0, busy:[], doneCt:0, busyTime:0, row: i < NORTH ? "N" : "S", x0:0, x1:0 }));
function makeUnit(id, zone, preset = "default"){ const m = MAC.get(id); if (!m) return null;
  const u = { m, preset, zone, holder:new THREE.Group(), model:null, mixer:null, all:null, proc:false };
  u.holder.userData.unit = u; ROOT.add(u.holder); placeholder(u); UNITS.push(u); zone.units.push(u); return u; }
function placeholder(u){ const [w, d, h] = dimsOf(u.m, u.preset); u.w = w; u.d = d; u.h = h;
  if (u.box) u.holder.remove(u.box);
  const mat = new THREE.MeshStandardMaterial({ color: u.zone ? u.zone.color : 0x888888, transparent:true, opacity:0.28, roughness:0.8 });
  u.box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); u.box.position.y = h / 2; u.box.userData.unit = u;
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(u.box.geometry), new THREE.LineBasicMaterial({ color: u.zone ? u.zone.color : 0xaaaaaa })); u.box.add(edges);
  u.box.visible = !u.model; u.holder.add(u.box); }

// 工程の並び：北の列は西→東（正面は南＝通路側）、南の列は東→西（正面は北）
function layout(){
  const rowW = r => ZONES.filter(z => z.row === r).reduce((s, z) => s + z.units.reduce((a, u) => a + u.w, 0) + GAP * (z.units.length + 1), 0) + ZGAP * (ZONES.filter(z => z.row === r).length - 1);
  const W = Math.max(rowW("N"), rowW("S")); const half = AISLE / 2;
  for (const r of ["N", "S"]){ const zs = ZONES.filter(z => z.row === r); if (r === "S") zs.reverse();   // 南は東から：x の小さい順に並べ直す
    let x = -W / 2 + (W - rowW(r)) / 2;
    for (const z of zs){ z.x0 = x; x += GAP;
      for (const u of z.units){ const cx = x + u.w / 2; const cz = r === "N" ? -(half + ROWBACK + u.d / 2) : (half + ROWBACK + u.d / 2);
        u.holder.position.set(cx, 0, cz); u.holder.rotation.y = r === "N" ? 0 : Math.PI; x += u.w + GAP; }
      z.x1 = x; z.pick = new THREE.Vector3((z.x0 + z.x1) / 2, 0, r === "N" ? -half + 1.2 : half - 1.2); x += ZGAP; } }
  HALL.W = W; buildHall(); }
const HALL = { W:100, group:null };

// ---------------------------------------------------------------- 建屋・床・工程表示
function label(text, sub, color){ const c = document.createElement("canvas"); const x = c.getContext("2d"); c.width = 512; c.height = 128;
  x.fillStyle = "rgba(10,16,20,.86)"; x.beginPath(); x.roundRect(4, 4, 504, 120, 16); x.fill(); x.fillStyle = "#" + color.toString(16).padStart(6, "0"); x.fillRect(4, 4, 14, 120);
  x.fillStyle = "#e9eff0"; x.font = "700 52px 'Noto Sans JP', sans-serif"; x.fillText(text, 36, 66); x.fillStyle = "#8a9a9e"; x.font = "500 28px 'IBM Plex Mono', monospace"; x.fillText(sub, 38, 106);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map:t, depthWrite:false })); s.scale.set(9, 2.25, 1); return s; }
function buildHall(){ if (HALL.group) scene.remove(HALL.group); const g = HALL.group = new THREE.Group(); scene.add(g);
  const W = HALL.W + 16, D = 2 * (AISLE / 2 + ROWBACK + 7) + 14;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ color:0x8f969c, roughness:0.85, metalness:0.05 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; g.add(floor);
  const grid = new THREE.GridHelper(Math.max(W, D), Math.round(Math.max(W, D) / 2), 0x7a8187, 0x80878d); grid.position.y = 0.003; grid.material.transparent = true; grid.material.opacity = 0.35; g.add(grid);
  const aisle = new THREE.Mesh(new THREE.PlaneGeometry(HALL.W + 8, AISLE), new THREE.MeshStandardMaterial({ color:0x5d656c, roughness:0.9 })); aisle.rotation.x = -Math.PI / 2; aisle.position.y = 0.006; aisle.receiveShadow = true; g.add(aisle);
  for (const s of [-1, 1]){ const ln = new THREE.Mesh(new THREE.PlaneGeometry(HALL.W + 8, 0.14), new THREE.MeshBasicMaterial({ color:0xf5b800 })); ln.rotation.x = -Math.PI / 2; ln.position.set(0, 0.01, s * AISLE / 2); g.add(ln); }
  for (let x = -HALL.W / 2; x < HALL.W / 2; x += 3){ const d = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.12), new THREE.MeshBasicMaterial({ color:0xe9eff0 })); d.rotation.x = -Math.PI / 2; d.position.set(x, 0.01, 0); g.add(d); }
  for (const z of ZONES){ const depth = 7.5, zc = z.row === "N" ? -(AISLE / 2 + depth / 2) : (AISLE / 2 + depth / 2);
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(z.x1 - z.x0, depth), new THREE.MeshBasicMaterial({ color:z.color, transparent:true, opacity:0.13, depthWrite:false })); pad.rotation.x = -Math.PI / 2; pad.position.set((z.x0 + z.x1) / 2, 0.008, zc); g.add(pad);
    const edge = new THREE.Mesh(new THREE.PlaneGeometry(z.x1 - z.x0, 0.1), new THREE.MeshBasicMaterial({ color:z.color })); edge.rotation.x = -Math.PI / 2; edge.position.set((z.x0 + z.x1) / 2, 0.012, z.row === "N" ? -AISLE / 2 - 0.06 : AISLE / 2 + 0.06); g.add(edge);
    const lb = label(`${z.idx + 1}  ${z.name}`, `${z.units.length} 台 ・ ${z.ct} 分/個 × ${z.proc}`, z.color); lb.position.set((z.x0 + z.x1) / 2, 8.2, z.row === "N" ? -AISLE / 2 - 3.5 : AISLE / 2 + 3.5); g.add(lb); z.labelSprite = lb;
    z.andon = andon(); z.andon.position.set(z.x0 + 0.6, 0, z.row === "N" ? -AISLE / 2 - 0.5 : AISLE / 2 + 0.5); g.add(z.andon); }
  // 柱（12 m 間隔）と壁の腰
  const colMat = new THREE.MeshStandardMaterial({ color:0x3b4248, roughness:0.6, metalness:0.4 });
  for (let x = -W / 2; x <= W / 2 + 0.1; x += 12) for (const zz of [-D / 2]){ const c = new THREE.Mesh(new THREE.BoxGeometry(0.5, 12, 0.5), colMat); c.position.set(x, 6, zz); c.castShadow = true; g.add(c); }
  const wallMat = new THREE.MeshStandardMaterial({ color:0x1b262d, roughness:0.9 });
  for (const [zz, hh] of [[-D / 2, 2.2], [D / 2, 0.6]]){ const w = new THREE.Mesh(new THREE.BoxGeometry(W, hh, 0.25), wallMat); w.position.set(0, hh / 2, zz); g.add(w); }   // 手前（南）は低くして見通す
  for (const xx of [-W / 2, W / 2]){ const w = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.2, D), wallMat); w.position.set(xx, 1.1, 0); g.add(w); }
  // 天井クレーンの走行レール（雰囲気）
  for (const zz of [-D / 2 + 1.5]){ const r = new THREE.Mesh(new THREE.BoxGeometry(W, 0.6, 0.5), new THREE.MeshStandardMaterial({ color:0xf5b800, roughness:0.5, metalness:0.3 })); r.position.set(0, 10.5, zz); g.add(r); }
  HALL.D = D; }
function andon(){ const g = new THREE.Group(); const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.4, 8), new THREE.MeshStandardMaterial({ color:0x2a3036 })); pole.position.y = 1.2; g.add(pole);
  g.lamps = ["#f2545b", "#f5b800", "#3fd07f"].map((c, i) => { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.16, 12), new THREE.MeshStandardMaterial({ color:c, emissive:c, emissiveIntensity:0.1 })); l.position.y = 2.5 + (2 - i) * 0.17; g.add(l); return l; }); return g; }

// ---------------------------------------------------------------- 読み込み（Hugging Face の FabKit データセットから）
const LOAD = { total:0, done:0, bytes:0, bytesDone:0, queue:[], running:0, cache:new Map() };
function glbUrl(m, preset){ const p = m.presets.find(x => x.id === preset) || m.presets.find(x => x.id === "default") || m.presets[0]; return { url: HF + p.glb, bytes: p.bytes }; }
function requestModel(u){ if (NO_GLB) return; const { url, bytes } = glbUrl(u.m, u.preset); LOAD.total++; LOAD.bytes += bytes; LOAD.queue.push({ u, url, bytes, preset:u.preset }); pump(); updateLoad(); }
function pump(){ while (LOAD.running < 4 && LOAD.queue.length){ const job = LOAD.queue.shift(); LOAD.running++;
    const p = LOAD.cache.get(job.url) || loader.loadAsync(job.url); LOAD.cache.set(job.url, p);
    p.then(gl => attach(job.u, gl, job.preset)).catch(err => { console.warn("FabKit load failed", job.url, err?.message || err); })
     .finally(() => { LOAD.running--; LOAD.done++; LOAD.bytesDone += job.bytes; updateLoad(); pump(); }); } }
function updateLoad(){ const el = $("load"); if (NO_GLB){ el.style.display = "none"; return; } const f = LOAD.bytes ? LOAD.bytesDone / LOAD.bytes : 1;
  $("loadT").textContent = LOAD.done < LOAD.total ? `FabKit から機械を読み込み中 ${LOAD.done}/${LOAD.total}（${(LOAD.bytesDone / 1e6).toFixed(0)} / ${(LOAD.bytes / 1e6).toFixed(0)} MB）` : `${LOAD.total} 台の FabKit モデルを読み込みました`;
  $("loadBar").style.width = (f * 100).toFixed(1) + "%"; if (LOAD.done >= LOAD.total) setTimeout(() => { if (LOAD.done >= LOAD.total) el.style.display = "none"; }, 2500); else el.style.display = "block"; }
function attach(u, gl, preset){ if (u.preset !== preset || !u.holder.parent) return;   // 読み込み中にサイズ変更・削除された
  // 同じ機械を 2 台以上置くときは複製する。機械の特定は holder.userData.unit で行う（モデル側の userData には入れない：clone が JSON 化するため）
  const src = gl.scene; const model = gl.used ? src.clone(true) : src; gl.used = true;
  model.position.set(0, 0, 0); model.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(model); const c = bb.getCenter(new THREE.Vector3());
  model.position.set(-c.x, -bb.min.y, -c.z); model.traverse(o => { if (o.isMesh){ o.castShadow = true; o.receiveShadow = true; } });
  if (u.model) u.holder.remove(u.model); u.model = model; u.holder.add(model); u.box.visible = false;
  u.mixer = new THREE.AnimationMixer(model); u.clips = gl.animations; u.all = gl.animations.find(a => a.name === "All") || null;
  if (u.all){ u.allAction = u.mixer.clipAction(u.all); u.allAction.play(); u.allAction.time = Math.random() * u.all.duration; } }

// ---------------------------------------------------------------- 工程の流れ（簡易シミュレーション）
const SIM = { t:0, speed:1, jobs:0, done:0, nextArrival:0, wipHist:[], doneTimes:[], amrBusy:0 };
function zoneProcUnits(z){ return z.units.filter(u => u.proc); }
function assignProc(){ for (const z of ZONES){ z.units.forEach(u => u.proc = false); const cand = z.units.filter(u => u.m.clips.length && !/rack|leveler|fume|reaction|crane/.test(u.m.id)); (cand.length ? cand : z.units).slice(0, Math.max(1, z.proc)).forEach(u => u.proc = true); } }
const AMRS = [];
function makeAMR(id, i){ const m = MAC.get(id); const u = { m, preset:"default", zone:null, holder:new THREE.Group(), model:null, isAmr:true };
  u.holder.userData.unit = u; ROOT.add(u.holder); placeholder(u); requestModel(u);
  const crate = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.9), new THREE.MeshStandardMaterial({ color:0xe36a2f, roughness:0.6 })); crate.position.y = (id === "lifting_amr" ? 0.55 : 0.95); crate.visible = false; crate.castShadow = true; u.holder.add(crate);
  const a = { u, crate, pos:new THREE.Vector3(-HALL.W / 2 + 6 + i * (HALL.W - 12) / AMR_IDS.length, 0, (i % 2 ? 1.6 : -1.6)), task:null, speed: id === "tugger_amr_cart_train" ? 4.5 : 6, util:0 };   // 時間を圧縮しているので速め
  u.holder.position.copy(a.pos); AMRS.push(a); return a; }
function simStep(dt){ SIM.t += dt;
  // 投入
  if (SIM.t >= SIM.nextArrival){ SIM.nextArrival = SIM.t + ARRIVAL; ZONES[0].qin++; SIM.jobs++; }
  for (const z of ZONES){ const pu = zoneProcUnits(z);
    // 空いた機械に次の仕掛を割り当て（出口が詰まっていたら止める＝ブロック）
    for (let k = 0; k < pu.length; k++){ const b = z.busy[k];
      if (b && SIM.t >= b.end){ z.busy[k] = null; if (z.idx === ZONES.length - 1){ SIM.done++; SIM.doneTimes.push(SIM.t); } else z.qout++; z.doneCt++; }
      if (!z.busy[k] && z.qin > 0 && z.qout < 3){ z.qin--; const ct = z.ct * (0.85 + Math.random() * 0.3); z.busy[k] = { end: SIM.t + ct }; } }
    z.nBusy = z.busy.filter(Boolean).length; z.busyTime += dt * z.nBusy / Math.max(1, pu.length);
    z.state = z.nBusy ? (z.qout >= 3 ? "blocked" : "run") : (z.qin ? "run" : "starved"); }
  // 搬送：出口に仕掛がある工程を、空いている AMR が次工程へ運ぶ
  for (const a of AMRS){ if (a.task) continue; const score = z => a.pos.distanceTo(z.pick) - 6 * (z.qout - (z.claims || 0));   // 近くて、たまっている工程から
    const z = ZONES.filter(z => z.qout > (z.claims || 0)).sort((p, q) => score(p) - score(q))[0]; if (!z) continue;
    z.claims = (z.claims || 0) + 1; a.task = { from:z, to:ZONES[z.idx + 1], phase:"toPick" }; }
  let busyA = 0;
  for (const a of AMRS){ const tk = a.task; const target = !tk ? a.pos : tk.phase === "toPick" ? tk.from.pick : tk.to.pick;
    const v = target.clone().sub(a.pos); v.y = 0; const L = v.length(); const step = a.speed * dt;
    if (tk) busyA++;
    if (L > 0.05){ const mv = v.multiplyScalar(Math.min(1, step / L)); a.pos.add(mv); a.heading = Math.atan2(mv.x, mv.z); a.moving = true; }
    else { a.moving = false; if (tk){ if (tk.phase === "toPick"){ tk.from.qout--; tk.from.claims--; a.crate.visible = true; tk.phase = "toDrop"; }
      else { tk.to.qin++; a.crate.visible = false; a.task = null; } } } }
  SIM.amrBusy = SIM.amrBusy * 0.995 + (busyA / Math.max(1, AMRS.length)) * 0.005; }
function zoneVisuals(){ for (const z of ZONES){ const pu = zoneProcUnits(z);
    pu.forEach((u, k) => { if (u.allAction && !u.manual) u.allAction.timeScale = z.busy[k] ? 1 : 0.0; });
    z.units.forEach(u => { if (!u.proc && u.allAction && !u.manual) u.allAction.timeScale = 0.35; });   // 補助設備はゆっくり動かす
    if (z.andon){ const [r, y, g] = z.andon.lamps; r.material.emissiveIntensity = z.state === "blocked" ? 2.2 : 0.08; y.material.emissiveIntensity = z.state === "starved" ? 2.2 : 0.08; g.material.emissiveIntensity = z.state === "run" ? 2.2 : 0.08; } } }

// ---------------------------------------------------------------- 画面（工程一覧・KPI・機械の詳細・ライブラリ）
let SEL = null, SELZONE = null;
function kpis(){ const hrs = SIM.t / 60; const recent = SIM.doneTimes.filter(t => t > SIM.t - 120).length; const wip = ZONES.reduce((s, z) => s + z.qin + z.qout + (z.nBusy || 0), 0) + AMRS.filter(a => a.task && a.task.phase === "toDrop").length;
  const util = ZONES.map(z => SIM.t > 0 ? z.busyTime / SIM.t : 0); const bi = util.indexOf(Math.max(...util));
  const mass = UNITS.filter(u => !u.isAmr).reduce((s, u) => s + (u.m.mass || 0), 0);
  $("kpi").innerHTML = `<div><b>${SIM.done}</b><span>完成</span></div><div><b>${(recent / 2 * 60 / 60).toFixed(1)}</b><span>個/時（直近）</span></div><div><b>${wip}</b><span>仕掛</span></div>
    <div><b style="color:#f2545b">${pe(ZONES[bi].name)}</b><span>ボトルネック（稼働 ${(util[bi] * 100).toFixed(0)}%）</span></div><div><b>${(SIM.amrBusy * 100).toFixed(0)}%</b><span>AMR 稼働</span></div>
    <div><b>${UNITS.filter(u => !u.isAmr).length}</b><span>機械（FabKit）</span></div><div><b>${(mass / 1000).toFixed(0)} t</b><span>設備重量</span></div><div><b>${Math.floor(hrs)}:${String(Math.floor(SIM.t % 60)).padStart(2, "0")}</b><span>経過（時:分）</span></div>`;
  return { util, bi }; }
function renderZones(){ const { util, bi } = kpis();
  $("zones").innerHTML = ZONES.map((z, i) => `<div class="zone${SELZONE === z ? " on" : ""}${i === bi && util[i] > 0.6 ? " bn" : ""}" data-z="${i}"><div class="h"><span class="n">${i + 1}</span>${pe(z.name)}<span class="dot" style="background:${z.state === "blocked" ? "var(--red)" : z.state === "starved" ? "var(--yellow)" : "var(--green)"}"></span></div>
    <div class="m">${z.units.map(u => pe(nameJP(u.m))).join("・")}</div><div class="bar"><i style="width:${(util[i] * 100).toFixed(0)}%"></i></div>
    <div class="q"><span>待ち ${z.qin}・加工中 ${z.nBusy || 0}/${zoneProcUnits(z).length}・完了待ち ${z.qout}</span><span>稼働 ${(util[i] * 100).toFixed(0)}%</span></div></div>`).join("");
  document.querySelectorAll(".zone").forEach(el => el.onclick = () => focusZone(ZONES[+el.dataset.z])); }
function focusZone(z){ SELZONE = z; const c = new THREE.Vector3((z.x0 + z.x1) / 2, 1.2, z.row === "N" ? -AISLE / 2 - 3 : AISLE / 2 + 3); flyTo(c, c.clone().add(new THREE.Vector3(0, 9, z.row === "N" ? 16 : -16))); renderZones(); $("libTo").textContent = `追加先：${z.idx + 1} ${z.name}`; }
function showInfo(u){ SEL = u; const el = $("info"); if (!u){ el.style.display = "none"; return; } const m = u.m;
  const [w, d, h] = dimsOf(m, u.preset); const p = m.presets.find(x => x.id === u.preset) || m.presets[0];
  el.style.display = "block";
  el.innerHTML = `<button class="btn sm x" id="infoX">✕</button><h3>${u.isAmr ? "搬送 AMR" : u.zone ? `${u.zone.idx + 1} ${pe(u.zone.name)}` : ""}</h3>
    <img src="${SITE + (m.hero || "")}" alt="" loading="lazy" onerror="this.style.display='none'">
    <div class="nm">${pe(nameJP(m))}</div><div class="en">${pe(m.name)}</div>
    <div class="chips"><span class="tag">${pe(CAT_JP[m.cat] || m.cat)}</span>${m.plc ? `<span class="tag plc">PLC-Ready</span>` : ""}<span class="tag">CC BY 4.0</span>${u.proc ? `<span class="tag y">加工機</span>` : ""}</div>
    <table><tr><td>寸法（幅×奥行×高さ）</td><td class="mono">${w.toFixed(2)} × ${d.toFixed(2)} × ${h.toFixed(2)} m</td></tr>
      <tr><td>質量</td><td class="mono">${m.mass ? (m.mass >= 1000 ? (m.mass / 1000).toFixed(1) + " t" : m.mass.toFixed(0) + " kg") : "—"}</td></tr>
      <tr><td>部品数・三角形</td><td class="mono">${p.parts ?? "—"} 部品 ・ ${p.tris ? (p.tris / 1000).toFixed(0) + "k" : "—"}</td></tr>
      <tr><td>動く部分</td><td>${m.moving.length} か所</td></tr></table>
    ${m.presets.length > 1 ? `<div style="font-size:11.5px;color:var(--ink3)">サイズ（FabKit のパラメトリック生成：同じ設計から 3 サイズ）</div><div class="chips" id="sizes">${m.presets.map(x => `<button class="btn sm${x.id === u.preset ? " on" : ""}" data-p="${x.id}">${{ small:"小", default:"標準", large:"大" }[x.id] || x.id}</button>`).join("")}</div>` : ""}
    ${u.clips && u.clips.length ? `<div style="font-size:11.5px;color:var(--ink3);margin-top:6px">動きを再生</div><div class="chips" id="clips">${u.clips.filter(c => c.name !== "All").slice(0, 18).map(c => `<button class="btn sm" data-c="${pe(c.name)}">${pe(c.name)}</button>`).join("")}${u.all ? `<button class="btn sm on" data-c="All">すべて</button>` : ""}</div>` : ""}
    <p class="desc">${pe(m.desc)}</p>
    <div class="chips"><a class="btn sm" href="${SITE}asset?id=${encodeURIComponent(m.id)}" target="_blank" rel="noopener">FabKit で見る ↗</a>${u.zone ? `<button class="btn sm" id="rmBtn">この機械を外す</button>` : ""}</div>
    <div class="attr">${pe(m.attribution || "")}</div>`;
  $("infoX").onclick = () => { showInfo(null); highlight(null); };
  el.querySelectorAll("#sizes [data-p]").forEach(b => b.onclick = () => resize(u, b.dataset.p));
  el.querySelectorAll("#clips [data-c]").forEach(b => b.onclick = () => playClip(u, b.dataset.c));
  const rm = $("rmBtn"); if (rm) rm.onclick = () => removeUnit(u);
  highlight(u); }
function playClip(u, name){ if (!u.mixer) return; u.mixer.stopAllAction(); const c = u.clips.find(x => x.name === name); if (!c) return;
  const a = u.mixer.clipAction(c); a.reset(); a.setLoop(THREE.LoopPingPong, Infinity); a.timeScale = 1; a.play(); if (name === "All") u.allAction = a; else u.allAction = null;
  document.querySelectorAll("#clips [data-c]").forEach(b => b.classList.toggle("on", b.dataset.c === name)); u.manual = name !== "All"; }
function resize(u, preset){ if (u.preset === preset) return; u.preset = preset; if (u.model){ u.holder.remove(u.model); u.model = null; u.mixer = null; u.all = null; u.allAction = null; u.clips = []; }
  placeholder(u); layout(); requestModel(u); showInfo(u); renderZones(); }
function removeUnit(u){ const z = u.zone; ROOT.remove(u.holder); UNITS.splice(UNITS.indexOf(u), 1); z.units.splice(z.units.indexOf(u), 1); assignProc(); layout(); showInfo(null); highlight(null); renderZones(); }
function addMachine(id){ const z = SELZONE || ZONES[0]; const u = makeUnit(id, z); if (!u) return; assignProc(); layout(); requestModel(u); renderZones(); $("lib").style.display = "none"; showInfo(u);
  const c = u.holder.position.clone().setY(1.2); flyTo(c, c.clone().add(new THREE.Vector3(0, 6, z.row === "N" ? 10 : -10))); }
const HL = new THREE.Box3Helper(new THREE.Box3(), 0xf5b800); HL.visible = false; scene.add(HL);
function highlight(u){ if (!u){ HL.visible = false; return; } HL.box.setFromObject(u.model || u.box); HL.visible = true; }

// ライブラリ（FabKit の全機械）
let LIBCAT = "";
function renderLib(){ const q = $("libQ").value.trim().toLowerCase();
  const cats = [...new Set(FK.machines.map(m => m.cat))];
  $("libCats").innerHTML = [`<button class="btn sm${LIBCAT ? "" : " on"}" data-c="">すべて（${FK.machines.length}）</button>`].concat(cats.map(c => `<button class="btn sm${LIBCAT === c ? " on" : ""}" data-c="${pe(c)}">${pe(CAT_JP[c] || c)}（${FK.machines.filter(m => m.cat === c).length}）</button>`)).join("");
  document.querySelectorAll("#libCats [data-c]").forEach(b => b.onclick = () => { LIBCAT = b.dataset.c; renderLib(); });
  const list = FK.machines.filter(m => (!LIBCAT || m.cat === LIBCAT) && (!q || (m.name + " " + m.id + " " + m.desc + " " + nameJP(m) + " " + (CAT_JP[m.cat] || "")).toLowerCase().includes(q)));
  $("libGrid").innerHTML = list.map(m => { const [w, d, h] = dimsOf(m); return `<div class="card" data-id="${m.id}"><img loading="lazy" src="${SITE + (m.hero || "")}" alt=""><b>${pe(nameJP(m))}</b><small>${pe(CAT_JP[m.cat] || m.cat)} ・ ${w.toFixed(1)}×${d.toFixed(1)} m${m.plc ? " ・ PLC" : ""}</small></div>`; }).join("") || `<div style="color:var(--ink3)">見つかりません</div>`;
  document.querySelectorAll("#libGrid .card").forEach(c => c.onclick = () => addMachine(c.dataset.id)); }
function renderCredits(){ const used = [...new Map(UNITS.concat(AMRS.map(a => a.u)).map(u => [u.m.id, u.m])).values()];
  $("credits").innerHTML = `<button class="btn sm x" id="credX">閉じる</button><h3 style="font:600 16px 'Barlow Condensed';letter-spacing:.08em">出典・ライセンス</h3>
    <p class="desc">この仮想工場の機械・ロボットは <a href="https://fabkit.dev/" target="_blank" rel="noopener">FabKit</a>（Open 3D Factory Models）のモデルです。CC BY 4.0 で配布され、ブランドはすべて架空です。モデルは <a href="${FK.meta.files}" target="_blank" rel="noopener">Hugging Face のデータセット</a> から読み込んでいます。シミュレーションの数値はデモ用の仮定で、実機の性能ではありません。</p>
    <ol>${used.map(m => `<li>${pe(m.attribution || m.name)}</li>`).join("")}</ol><p class="attr">カタログ生成日：${pe(FK.meta.generated)} ・ 収録 ${FK.meta.count} 機種（部品を除く）</p>`;
  $("credX").onclick = () => $("credits").style.display = "none"; }

// ---------------------------------------------------------------- カメラ・操作
const FLY = { on:false };
function flyTo(target, pos){ FLY.on = true; FLY.t0 = performance.now(); FLY.fromT = controls.target.clone(); FLY.fromP = camera.position.clone(); FLY.toT = target; FLY.toP = pos; }
function view(v){ const W = HALL.W; document.querySelectorAll("#views .btn").forEach(b => b.classList.toggle("on", b.dataset.v === v));
  if (v === "all") flyTo(new THREE.Vector3(-W * 0.08, 0, 0), new THREE.Vector3(-W * 0.12, W * 0.42, W * 0.78));
  if (v === "top") flyTo(new THREE.Vector3(-W * 0.1, 0, 0.01), new THREE.Vector3(-W * 0.1, W * 0.95, 0.5));
  if (v === "flow"){ FLOW.on = true; FLOW.i = 0; FLOW.t = 0; focusZone(ZONES[0]); } else FLOW.on = false; }
const FLOW = { on:false, i:0, t:0 };
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(); let down = null;
function pick(e){ ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObject(ROOT, true).find(h => h.object.visible); if (!hit) return null; let o = hit.object; while (o && !o.userData.unit) o = o.parent; return o ? o.userData.unit : null; }
renderer.domElement.addEventListener("pointerdown", e => { down = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener("pointerup", e => { if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return; const u = pick(e); if (u){ showInfo(u); if (u.zone){ SELZONE = u.zone; renderZones(); } } });
let hoverT = 0; renderer.domElement.addEventListener("pointermove", e => { const now = performance.now(); if (now - hoverT < 60) return; hoverT = now; const u = pick(e); const tip = $("tip");
  if (u){ tip.style.display = "block"; tip.style.left = e.clientX + 14 + "px"; tip.style.top = e.clientY + 12 + "px"; tip.innerHTML = `<b>${pe(nameJP(u.m))}</b><br><span style="color:var(--ink3)">${pe(u.m.name)}${u.zone ? " ・ " + pe(u.zone.name) : ""}</span>`; renderer.domElement.style.cursor = "pointer"; }
  else { tip.style.display = "none"; renderer.domElement.style.cursor = ""; } });
document.querySelectorAll("#views .btn").forEach(b => b.onclick = () => view(b.dataset.v));
document.querySelectorAll("#speed .btn").forEach(b => b.onclick = () => { SIM.speed = +b.dataset.s; document.querySelectorAll("#speed .btn").forEach(x => x.classList.toggle("on", x === b)); });
$("libBtn").onclick = () => { const l = $("lib"); l.style.display = l.style.display === "flex" ? "none" : "flex"; if (l.style.display === "flex"){ showInfo(null); highlight(null); $("libTo").textContent = `追加先：${(SELZONE || ZONES[0]).idx + 1} ${(SELZONE || ZONES[0]).name}（左の工程を選ぶと変わります）`; renderLib(); $("libQ").focus(); } };
$("libX").onclick = () => $("lib").style.display = "none"; $("libQ").oninput = renderLib;
$("credBtn").onclick = () => { renderCredits(); $("credits").style.display = "block"; };
addEventListener("keydown", e => { if (e.key === "Escape"){ $("lib").style.display = "none"; $("credits").style.display = "none"; showInfo(null); highlight(null); } });

// ---------------------------------------------------------------- 起動
for (const z of ZONES) for (const id of z.mc) makeUnit(id, z);
assignProc(); layout();
// 工程の順に読み込む（AMR は最後）
for (const u of UNITS) requestModel(u);
AMR_IDS.forEach((id, i) => makeAMR(id, i));
camera.position.set(-HALL.W * 0.12, HALL.W * 0.42, HALL.W * 0.78); controls.target.set(-HALL.W * 0.08, 0, 0);
renderZones(); setInterval(renderZones, 700);
const clock = new THREE.Clock();
function loop(){ requestAnimationFrame(loop); const dt = Math.min(0.1, clock.getDelta());
  const sdt = dt * SIM.speed; if (sdt > 0){ const n = Math.ceil(sdt / 0.1); for (let i = 0; i < n; i++) simStep(sdt / n); }
  zoneVisuals();
  for (const u of UNITS) if (u.mixer) u.mixer.update(dt * Math.max(SIM.speed, u.manual ? 1 : 0));
  for (const a of AMRS){ a.u.holder.position.copy(a.pos); if (a.heading != null) a.u.holder.rotation.y = a.heading;
    if (a.u.mixer){ if (a.u.allAction) a.u.allAction.timeScale = a.moving ? 1 : 0; a.u.mixer.update(dt * SIM.speed); } }
  if (FLOW.on){ FLOW.t += dt; if (FLOW.t > 5){ FLOW.t = 0; FLOW.i = (FLOW.i + 1) % ZONES.length; focusZone(ZONES[FLOW.i]); } }
  if (FLY.on){ const k = Math.min(1, (performance.now() - FLY.t0) / 1400), e = k * k * (3 - 2 * k); controls.target.lerpVectors(FLY.fromT, FLY.toT, e); camera.position.lerpVectors(FLY.fromP, FLY.toP, e); if (k >= 1) FLY.on = false; }
  if (SEL && HL.visible) HL.box.setFromObject(SEL.model || SEL.box);
  controls.update(); renderer.render(scene, camera); }
loop(); updateLoad();
window.__fk = { SIM, ZONES, UNITS, AMRS, LOAD, HALL, view, addMachine, showInfo, simStep, kpis, renderer, scene, camera, controls };
