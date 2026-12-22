// 3D ビューワ: 加須工場モデル同等の描画品質（ACES・PMREM環境光・ソフトシャドウ・エッジ線）＋ Revit 的ビュー操作
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import { floorMaterial, wakeTextures, weldCoatMaterial } from '../geo/materials.js';
const HDRI_URL = 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/studio_small_09_1k.hdr';
// 環境光プリセット（Poly Haven CC0）
// 輪郭線の形は元の形（geometry）ごとに 1 つだけ作って使い回す。元の形が捨てられたら一緒に捨てる
const EDGE_CACHE = new WeakMap();
export function edgesOf(geo, thr) { let m = EDGE_CACHE.get(geo); if (!m) { m = new Map(); EDGE_CACHE.set(geo, m); geo.addEventListener('dispose', () => { for (const e of m.values()) e.dispose(); m.clear(); }); } let e = m.get(thr); if (!e) { e = new THREE.EdgesGeometry(geo, thr); m.set(thr, e); } return e; }
export const ENVIRONMENTS = { studio: { label: 'スタジオ', url: HDRI_URL }, warehouse: { label: '倉庫（工場）', url: 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/empty_warehouse_01_1k.hdr' }, workshop: { label: '工作機械室', url: 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/machine_shop_01_1k.hdr' }, overcast: { label: '屋外（曇天）', url: 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/kloofendal_48d_partly_cloudy_puresky_1k.hdr' } };

// CAD 図面色（元デモの図面ビューの配色）: 役割ごとのフラットカラー。暗背景＋明るいエッジで図面と照合しやすくする
const CAD_COLORS = { column: 0x3b5bdb, beam: 0x2fa84f, base: 0x14b8a6, gusset: 0xa855f7, brace: 0xeab308, support: 0xf97316, pipe: 0x22d3ee, ubolt: 0xf97316, anchor: 0xef4444, bolt: 0xf43f5e, rod: 0xf472b6, weld: 0xfb923c, band: 0x38bdf8, plate: 0x8b9db5, steel: 0x60a5fa };
export function cadRole(pt) {
  if (!pt) return 'steel'; if (pt.cadRole && pt.cadRole !== 'auto' && CAD_COLORS[pt.cadRole]) return pt.cadRole; if (pt.role && CAD_COLORS[pt.role]) return pt.role; const n = `${pt.group || ''} ${pt.name || ''}`;
  if (pt.kind === 'pipe' || pt.finish === 'PIPE' || pt.ref) return 'pipe'; if (pt.kind === 'weld') return 'weld'; if (pt.kind === 'ubolt') return 'ubolt'; if (pt.kind === 'anchor') return 'anchor'; if (pt.kind === 'rod') return 'rod'; if (['bolt', 'nut', 'washer'].includes(pt.kind)) return 'bolt'; if (pt.kind === 'custom') return 'band';
  if (/ベース|base/i.test(n)) return 'base'; if (/ガセット|接合板|リブ|gusset/i.test(n)) return 'gusset'; if (/斜|方杖|ブレース/.test(n)) return 'brace'; if (/柱|支柱|脚|ポール|縦材|立上り/.test(n)) return 'column'; if (/梁|横架|腕|枠|桁|横材|横桟/.test(n)) return 'beam'; if (/支持|サポート|金物|帯|チャンネル|フリー/.test(n)) return 'support';
  if (pt.kind === 'plate') return 'plate'; return 'steel';
}
const _cadCache = new Map();
export function cadMaterial(pt) { const role = cadRole(pt); if (_cadCache.has(role)) return _cadCache.get(role); const c = new THREE.Color(CAD_COLORS[role] || CAD_COLORS.steel); const m = new THREE.MeshLambertMaterial({ color: c, emissive: c.clone().multiplyScalar(0.22), transparent: role === 'pipe', opacity: role === 'pipe' ? 0.55 : 1, side: THREE.DoubleSide }); _cadCache.set(role, m); return m; }
export const CAD_LEGEND = [['column', '柱・支柱'], ['beam', '梁・横架材・腕'], ['base', 'ベースプレート'], ['gusset', 'ガセット・接合板'], ['brace', '方杖・斜材'], ['support', '配管支持金物'], ['pipe', '配管（参照）'], ['ubolt', 'Uボルト'], ['anchor', 'アンカー'], ['bolt', 'ボルト・ナット'], ['rod', '吊ボルト'], ['weld', '溶接'], ['band', 'バンド・加工品'], ['plate', 'その他の板'], ['steel', 'その他の鋼材']].map(([k, l]) => ({ role: k, label: l, hex: '#' + CAD_COLORS[k].toString(16).padStart(6, '0') }));
// 背景: 上から下へのごくなだらかな階調（撮影用の背景紙のような無地）
const bgCache = new Map();
// 高品質を切ったときに外した質感の控え。材質の userData には置かない（材質を複製すると userData は JSON で写されるので、画像が壊れた控えになり、入れ直したときに描けなくなる）
const HQ_KEEP = new WeakMap();
function gradientBg(top, mid, bot) { const k = top + mid + bot; if (bgCache.has(k)) return bgCache.get(k); const c = document.createElement('canvas'); c.width = 4; c.height = 512; const g = c.getContext('2d'); const l = g.createLinearGradient(0, 0, 0, 512); l.addColorStop(0, top); l.addColorStop(0.55, mid); l.addColorStop(1, bot); g.fillStyle = l; g.fillRect(0, 0, 4, 512); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; bgCache.set(k, t); return t; }
// 止まったときの仕上げ（多重サンプル）: 視点が止まったら、1 画素より小さくずらした絵と、太陽の位置を少しずつ変えた影を重ねて平均する。輪郭がなめらかになり、影は遠いほどぼける
const STILL_N = 48;
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
// ソフトウェア描画（GPU なし）かどうか。1 枚に時間がかかるので、仕上げはしない
function isSoftwareGL(gl) { try { const e = gl.getExtension('WEBGL_debug_renderer_info'); const n = String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); return /swiftshader|llvmpipe|software|basic render/i.test(n); } catch { return false; } }
// 選択の輪郭: 選んだ部材のまとまりを 1 つの影絵として描き、その外側だけを青い縁でなぞる（面を染めないので、塗装・めっき・溶接がそのまま見える）
const OUTLINE_LAYER = 31;
class SelectionOutlinePass extends Pass {
  constructor(viewer) { super(); this.v = viewer; this.rt = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: true }); this.mask = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, toneMapped: false, fog: false });
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { a: { value: null }, m: { value: null }, px: { value: new THREE.Vector2() }, w: { value: 2 }, col: { value: new THREE.Vector3(0.11, 0.38, 0.93) } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: `uniform sampler2D a; uniform sampler2D m; uniform vec2 px; uniform float w; uniform vec3 col; varying vec2 vUv;
void main(){ vec4 c = texture2D(a, vUv); float s = texture2D(m, vUv).r, n = 0.0; for (int i = 0; i < 12; i++) { float t = 6.2831853 * float(i) / 12.0; vec2 d = vec2(cos(t), sin(t)); n = max(n, texture2D(m, vUv + d * px * w).r); n = max(n, 0.45 * texture2D(m, vUv + d * px * w * 1.9).r); } float e = n * (1.0 - s); gl_FragColor = vec4(mix(c.rgb, col, e * 0.95), c.a); }`, depthTest: false, depthWrite: false, toneMapped: false })); }
  setSize(w, h) { this.rt.setSize(w, h); }
  targets() { return this.v.modelRoot.children.filter(g => g.visible && g.userData._tints && (g.userData._tints.sel || g.userData._tints.multi)); }
  render(R, writeBuffer, readBuffer) { const v = this.v, sc = v.scene, cam = v.activeCamera; const list = []; for (const g of this.targets()) g.traverse(o => { if (o.isMesh) { o.layers.enable(OUTLINE_LAYER); list.push(o); } });
    const bg = sc.background, ov = sc.overrideMaterial, lm = cam.layers.mask, cc = R.getClearColor(new THREE.Color()), ca = R.getClearAlpha(), ac = R.autoClear; this.mask.clippingPlanes = v.sectionPlanes?.length ? v.sectionPlanes : null;
    try { sc.background = null; sc.overrideMaterial = this.mask; cam.layers.set(OUTLINE_LAYER); R.setRenderTarget(this.rt); R.setClearColor(0x000000, 0); R.autoClear = true; R.clear(); R.render(sc, cam); } finally { sc.background = bg; sc.overrideMaterial = ov; cam.layers.mask = lm; R.setClearColor(cc, ca); R.autoClear = ac; for (const o of list) o.layers.disable(OUTLINE_LAYER); }
    const u = this.quad.material.uniforms; u.a.value = readBuffer.texture; u.m.value = this.rt.texture; u.px.value.set(1 / this.rt.width, 1 / this.rt.height); u.w.value = 1.6 * R.getPixelRatio(); R.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.quad.render(R); }
  dispose() { this.rt.dispose(); this.mask.dispose(); this.quad.material.dispose(); this.quad.dispose(); }
}
let sectionOwner = null, sectionUsed = false; /* 断面の切り取りを最後に合わせた 3D の画面 */
export class Viewer {
  constructor(container, opts = {}) {
    this.container = container; this.opts = opts;
    const W = container.clientWidth || 800, H = container.clientHeight || 600;
    this.scene = new THREE.Scene();
    this.theme = opts.theme || 'light'; // light: Revit 風白背景 / dark: 工場モデル風
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false, logarithmicDepthBuffer: false });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); this.renderer.setSize(W, H);
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping; this.renderer.toneMappingExposure = 1.0; /* 色を変えない階調（Khronos PBR Neutral）。以前の ACES は、白い背景が灰色に沈み、塗装の色がくすんだ */
    this.renderer.localClippingEnabled = true;
    this.renderer.domElement.classList.add('gl'); container.appendChild(this.renderer.domElement);
    this.labelRenderer = new CSS2DRenderer(); this.labelRenderer.setSize(W, H); Object.assign(this.labelRenderer.domElement.style, { position: 'absolute', top: '0', left: '0', pointerEvents: 'none', overflow: 'hidden', isolation: 'isolate' }); container.appendChild(this.labelRenderer.domElement);
    // 環境光（PMREM）: 金属質感の要
    this.pmrem = new THREE.PMREMGenerator(this.renderer); this.scene.environment = this.pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    if (opts.hdri !== false) this.loadHDRI();
    this.camera = new THREE.PerspectiveCamera(42, W / H, 1, 60000); this.camera.position.set(2200, 1700, 2600);
    this.ortho = new THREE.OrthographicCamera(-1000, 1000, 750, -750, -50000, 50000);
    this.activeCamera = this.camera;
    this.controls = new OrbitControls(this.camera, this.renderer.domElement); this.controls.enableDamping = true; this.controls.dampingFactor = 0.085; this.controls.zoomToCursor = true; this.controls.zoomSpeed = 0.9; this.controls.target.set(0, 600, 0); this.controls.maxPolarAngle = Math.PI * 0.95;
    this.orthoControls = new OrbitControls(this.ortho, this.renderer.domElement); this.orthoControls.enableRotate = false; this.orthoControls.enabled = false; this.orthoControls.enableDamping = true; this.orthoControls.zoomToCursor = true;
    // ライト
    this.amb = new THREE.AmbientLight(0xffffff, 0.25); this.scene.add(this.amb);
    this.hemi = new THREE.HemisphereLight(0xdfe8f2, 0x5a5650, 0.55); this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff8ee, 1.6); this.sun.position.set(1800, 3200, 1400); this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096); this.sun.shadow.bias = -0.00035; this.sun.shadow.normalBias = 1.2; this.sun.shadow.camera.near = 100; this.sun.shadow.camera.far = 12000;
    this.scene.add(this.sun); this.scene.add(this.sun.target);
    this.fill = new THREE.DirectionalLight(0xdfe7f5, 0.45); this.fill.position.set(-2200, 1200, -1800); this.scene.add(this.fill);
    // 地面・グリッド・レベル
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000), new THREE.ShadowMaterial({ opacity: 0.22 })); this.ground.rotation.x = -Math.PI / 2; this.ground.receiveShadow = true; this.ground.userData.helper = true; this.scene.add(this.ground);
    this.grid = new THREE.GridHelper(6000, 60, 0x9aa3ad, 0xd3d8de); this.grid.position.y = 0.5; this.grid.material.transparent = true; this.grid.material.opacity = 0.65; this.grid.userData.helper = true; this.scene.add(this.grid);
    this.axes = new THREE.AxesHelper(300); this.axes.userData.helper = true; this.scene.add(this.axes);
    this.modelRoot = new THREE.Group(); this.modelRoot.name = 'model'; this.scene.add(this.modelRoot);
    this.overlayRoot = new THREE.Group(); this.overlayRoot.name = 'overlay'; this.scene.add(this.overlayRoot);
    this.edgeRoot = new THREE.Group(); this.edgeRoot.name = 'edges'; this.scene.add(this.edgeRoot); this.selRoot = new THREE.Group(); this.selRoot.name = 'selection'; this.scene.add(this.selRoot); this.ghostRoot = new THREE.Group(); this.ghostRoot.name = 'ghost'; this.scene.add(this.ghostRoot); this._selMat = new THREE.LineBasicMaterial({ color: 0x1d4ed8, transparent: true, opacity: 0.9, depthTest: true }); this._selMatBack = new THREE.LineBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.22, depthTest: false });
    this.gizmo = new TransformControls(this.camera, this.renderer.domElement); this.gizmo.setTranslationSnap(5); this.gizmo.setRotationSnap(THREE.MathUtils.degToRad(15)); this.gizmo.setSize(0.8);
    this.gizmo.addEventListener('dragging-changed', e => { this._enableControls(!e.value); if (!e.value && this.onTransformEnd) this.onTransformEnd(this.gizmo.object); });
    this.gizmo.addEventListener('objectChange', () => { if (this.onTransformChange) this.onTransformChange(this.gizmo.object); });
    const gizmoHelper = this.gizmo.getHelper ? this.gizmo.getHelper() : this.gizmo; gizmoHelper.userData.helper = true; this.scene.add(gizmoHelper);
    this.raycaster = new THREE.Raycaster(); this.pointer = new THREE.Vector2();
    this.displayStyle = 'shaded-edges'; this.selected = null; this.hovered = null; this.sectionPlanes = []; this.exploded = 0;
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000), floorMaterial()); this.floor.renderOrder = -2; this.floor.rotation.x = -Math.PI / 2; this.floor.position.y = -0.5; this.floor.receiveShadow = true; this.floor.visible = false; this.floor.userData.helper = true; this.floor.userData.noPick = true; this.scene.add(this.floor);
    this.quality = opts.quality !== false; this._buildComposer();
    this.setTheme(this.theme);
    this.noAnim = !!(globalThis.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) || !!globalThis.__anglexNoAnim; this._bindPointer(); this._resizeObs = new ResizeObserver(() => this.resize()); this._resizeObs.observe(container);
    // オンデマンド描画: 変化があったフレームだけ描画（GPU/バッテリー節約）。テクスチャ・環境光の到着は読み込みの知らせで描き直す
    // 影: 太陽は固定なので、視点を動かすだけなら影の画像は描き直さない（invalidate(n, true) = 視点だけの変化）
    this.renderer.shadowMap.autoUpdate = false; this.renderer.shadowMap.needsUpdate = true;
    this._dirty = 2; this._lastRender = 0; this.invalidate = (n = 2, cameraOnly = false) => { this._dirty = Math.max(this._dirty, n); if (!cameraOnly) this.renderer.shadowMap.needsUpdate = true; };
    // 読み込みの知らせ・画面の表示切替・窓のフォーカスは、この Viewer が生きている間だけ受ける（dispose() で外す。タイプ編集の小さな 3D を開くたびに積み上がらないように）
    { const mgr = THREE.DefaultLoadingManager; const prev = mgr.onProgress; const prevL = mgr.onLoad; const onP = (...a) => { if (!this._disposed) this.invalidate(2); prev?.(...a); }; const onL = (...a) => { if (!this._disposed) this.invalidate(2); prevL?.(...a); }; mgr.onProgress = onP; mgr.onLoad = onL; this._unhookLoad = () => { if (mgr.onProgress === onP) mgr.onProgress = prev; if (mgr.onLoad === onL) mgr.onLoad = prevL; }; }
    this._onVis = () => { if (!document.hidden) this.invalidate(2); }; this._onWinFocus = () => this.invalidate(1, true); document.addEventListener('visibilitychange', this._onVis); addEventListener('focus', this._onWinFocus);
    this.controls.addEventListener('change', () => this.invalidate(2, true)); this.controls.addEventListener('start', () => { this._userDrag = true; }); this.controls.addEventListener('end', () => { this._userDrag = false; clearTimeout(this._kivT); this._kivT = setTimeout(() => this.keepInView(), 520); }); this._bindOrbitCross(); this.orthoControls.addEventListener('change', () => this.invalidate(2, true)); this.gizmo.addEventListener('change', () => this.invalidate());
    this._zGoal = 0; this._zNdc = new THREE.Vector2(); this._zPivot = null; this._ao = 1; this.container.addEventListener('wheel', ev => { if (ev.target === this.renderer.domElement || ev.target.closest?.('.v-label')) this._onWheel(ev); }, { capture: true, passive: false }); /* 3D の上の札（溶接・確認の旗など）の上でホイールを回しても効くよう、入れ物で受ける */
    this._raf = (t) => { this._frame = requestAnimationFrame(this._raf); const dt = Math.min(50, Math.max(1, t - (this._tPrev ?? t - 16))); this._tPrev = t; if (this._tween) this._stepTween(); const zoomed = this._stepZoom(dt); const moved = this.controls.update() | this.orthoControls.update() | zoomed; if (moved) this.invalidate(2, true); if (this.selRoot.children.length && (moved || this._dirty > 0)) this.syncSelection();
      if (moved || this._tween || this.gizmo?.dragging) this._motionT = t; const fast = t - (this._motionT ?? -1e9) < 180; if (this._fast && !fast) this.invalidate(1, true); this._fast = fast;
      // 陰影（AO）は、動き始めたらすっと消し、止まったらふわっと戻す（急に付いたり消えたりして見えるのを防ぐ）
      { const aoT = fast ? 0 : 1; if (this.gtao && Math.abs(aoT - this._ao) > 0.004) { this._ao += (aoT - this._ao) * (1 - Math.exp(-dt / (fast ? 60 : 210))); if (Math.abs(aoT - this._ao) < 0.012) this._ao = aoT; this.invalidate(1, true); } }
      // 自動回転（見どころ表示）だけで動いているときは秒 30 枚に抑える。手で回しているときは毎フレーム描く
      const idleSpin = this.controls.autoRotate && !this._tween && !this.gizmo?.dragging && !this._userDrag; if (this._dirty > 0 && !(idleSpin && t - this._lastRender < 32)) { this._dirty = Math.max(0, this._dirty - 1); this._lastRender = t; this.render(); } else this._stillStep(t); }; this._raf(0);
  }
  // 回転中心の十字: 回している間だけ目標点（回転の中心）の位置に小さな十字を出し、離すと消える。部材を掴んだ直後はその部材に乗る
  _bindOrbitCross() { const el = document.createElement('div'); el.className = 'orbit-cross'; el.setAttribute('aria-hidden', 'true'); el.innerHTML = '<i></i><i></i><b></b>'; this.container.append(el); this.orbitCross = el; let on = false, hideT = null; const v2 = new THREE.Vector3();
    const place = () => { const cam = this.activeCamera; v2.copy(this.controls.target).project(cam); if (v2.z > 1) { el.style.opacity = '0'; return; } const r = this.container.clientWidth, b = this.container.clientHeight; el.style.transform = `translate(${((v2.x + 1) / 2 * r).toFixed(1)}px, ${((1 - v2.y) / 2 * b).toFixed(1)}px)`; };
    const isRotate = () => { const st = this.controls.state; return st === 0 || st === 3 || st === 6; /* ROTATE / TOUCH_ROTATE / TOUCH_DOLLY_ROTATE */ };
    this.controls.addEventListener('start', () => { clearTimeout(hideT); if (!isRotate()) return; on = true; place(); el.classList.add('on'); el.style.opacity = ''; });
    this.controls.addEventListener('change', () => { if (on || el.classList.contains('on')) place(); });
    this.controls.addEventListener('end', () => { if (!on) return; on = false; hideT = setTimeout(() => el.classList.remove('on'), 420); });
    this.showOrbitCross = (ms = 900) => { clearTimeout(hideT); place(); el.classList.add('on'); el.style.opacity = ''; hideT = setTimeout(() => { if (!on) el.classList.remove('on'); }, ms); }; }
  // ---- 視点の履歴: 中央へ・寄る・全体へ・ミニマップ移動の直前の視点を積む。back/forward で行き来（Alt+← / Alt+→）
  _viewState() { return { p: this.camera.position.clone(), t: this.controls.target.clone(), f: this._focusObj || null, m: this.focusMode || null }; }
  pushView() { if (this._restoring) return; const st = this._viewState(); const last = this._hist?.[this._hist.length - 1]; if (last && last.p.distanceTo(st.p) < 1 && last.t.distanceTo(st.t) < 1) return; (this._hist ||= []).push(st); if (this._hist.length > 40) this._hist.shift(); this._fwd = []; this.onHistoryChange?.(); }
  get canBack() { return !!(this._hist && this._hist.length); } get canForward() { return !!(this._fwd && this._fwd.length); }
  _restoreView(st) { this._restoring = true; try { const f = st.f; let ok = false; if (f) { for (let p = f; p; p = p.parent) if (p === this.modelRoot) { ok = true; break; } } this._setFocus(ok ? f : null, ok ? st.m : null); this.animateTo(st.p, st.t, { ms: 360 }); this._moveOrtho(st.t); } finally { this._restoring = false; } this.onHistoryChange?.(); }
  viewBack() { if (!this.canBack) return false; const st = this._hist.pop(); (this._fwd ||= []).push(this._viewState()); this._restoreView(st); return true; }
  viewForward() { if (!this.canForward) return false; const st = this._fwd.pop(); (this._hist ||= []).push(this._viewState()); this._restoreView(st); return true; }
  // ---- 自動回り込み（ターンテーブル）: 寄った状態で 3 秒操作がなければ、その部材を中心にゆっくり自転。何か操作すると止まり、また 3 秒後に再開
  setTurntable(on) { this.turntable = !!on; if (!on) { this.controls.autoRotate = false; clearTimeout(this._ttT); } else this.armTurntable(); }
  armTurntable(ms = 3000) { clearTimeout(this._ttT); this.controls.autoRotate = false; if (!this.turntable || this.noAnim) return; this._ttT = setTimeout(() => { if (!this.turntable || this._tween || this.gizmo.dragging) { this.armTurntable(ms); return; } this.controls.autoRotateSpeed = 0.9; this.controls.autoRotate = true; this.invalidate(2); this.onTurntable?.(true); }, ms); }
  stopTurntable(rearm = true) { const was = this.controls.autoRotate; this.controls.autoRotate = false; clearTimeout(this._ttT); if (was) this.onTurntable?.(false); if (rearm && this.turntable) this.armTurntable(); }
  setTheme(t) { if (this.invalidate) this.invalidate();
    this.theme = t; this.scene.backgroundBlurriness = 0;
    if (t === 'dark') { this.scene.background = new THREE.Color(0x1b222c); this.scene.fog = new THREE.Fog(0x1b222c, 9000, 30000); this.grid.material.color.set(0x30363d); this.grid.material.opacity = 0.5; this.ground.material.opacity = 0.45; this.hemi.color.set(0x9fb8d8); this.hemi.groundColor.set(0x2a2f36); this.renderer.toneMappingExposure = 1.12; }
    else { this.scene.background = gradientBg('#dde3ea', '#eef1f4', '#f7f8f9'); this.scene.fog = null; this.grid.material.color.set(0xb9c1ca); this.grid.material.opacity = 0.55; this.ground.material.opacity = 0.3; this.hemi.color.set(0xdfe8f2); this.hemi.groundColor.set(0x6a665f); this.renderer.toneMappingExposure = 1.0; }
  }
  resize() { const W = this.container.clientWidth, H = this.container.clientHeight; if (!W || !H) return; this.camera.aspect = W / H; this.camera.updateProjectionMatrix(); const a = W / H, s = this.ortho.top; this.ortho.left = -s * a; this.ortho.right = s * a; this.ortho.updateProjectionMatrix(); this.renderer.setSize(W, H); this.labelRenderer.setSize(W, H); this.invalidate(); if (this.composer) { this.composer.setSize(W, H); this.gtao?.setSize(W, H); } }
  // 選択の示し方: 高品質のときは外周の縁、そうでないとき（後処理なし）は角の線
  _syncOutline(on = true) { const use = !!(on && this.quality && this.composer && this.outline); if (this.outline) this.outline.enabled = use && this.outline.targets().length > 0; this._selLines = !use; }
  // 1 mm が画面で何画素か（注視点の距離で）
  _pxPerMm() { const H = this.container.clientHeight || 600; const cam = this.activeCamera; if (cam.isOrthographicCamera) return H * cam.zoom / Math.max(1, cam.top - cam.bottom); const d = cam.position.distanceTo(this.controls.target) || 1; return H / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * d); }
  // 見ている大きさに合わせる: 陰影（AO）の届く長さは画面で約 34 画素ぶん、輪郭線は引いて見るほど薄く（線が詰まって黒く見えるのを防ぐ）
  _tuneToScale() { const k = this._pxPerMm(); if (this._tuneK && Math.abs(Math.log(k / this._tuneK)) < 0.06) return; this._tuneK = k; if (this.gtao) { const r = Math.min(110, Math.max(9, 34 / k)); this.gtao.updateGtaoMaterial({ radius: r, thickness: r * 0.55 }); } const e = Math.min(1, Math.max(0, (k - 0.12) / 0.75)); for (const [key, m] of this._edgeMats || []) if (key.startsWith('shaded-edges')) m.opacity = 0.2 + 0.32 * e; }
  // ---- 止まったときの仕上げ ----
  get stillOn() { if (this._stillOk == null) { const q = new URLSearchParams(globalThis.location?.search || '').get('still'); this._stillOk = q === '1' ? true : q === '0' ? false : !isSoftwareGL(this.renderer.getContext()); } return this._stillOk && this.quality && !!this.composer && !this._stillSlow; }
  _stillReset() { this._still = null; }
  _camKey() { const c = this.activeCamera, p = c.position, q = c.quaternion; return [p.x, p.y, p.z, q.x, q.y, q.z, q.w, c.zoom, c.isOrthographicCamera ? c.top : c.fov].map(v => v.toFixed(4)).join(); }
  // 視点を変えずに中身だけ変わったとき（ホバーの色・選択・札など）: 仕上げた絵が、かたい影の 1 枚に戻ってちらつかないよう、6 枚をまとめて重ねた絵に差し替え、続きを重ねる
  _stillRefresh() { const now = performance.now(); if (!this._stillDone || this._fast || this._ao < 1 || this._tween || this.gizmo?.dragging || !this.stillOn || now - (this._stillRefT || 0) < 120 || this._stillDone !== this._camKey()) return false; this._stillRefT = now; for (let i = 1; i <= 6; i++) this._stillSample(i, i === 6); this._still = { n: 6, last: 0, slow: 0, go: true }; return true; }
  _stillTargets(w, h) { const t = this._stillT; if (t && t.a.width === w && t.a.height === h) return t; t?.a.dispose(); t?.b.dispose(); const mk = () => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); const q = t?.quad || new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { a: { value: null }, b: { value: null }, k: { value: 1 } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'uniform sampler2D a; uniform sampler2D b; uniform float k; varying vec2 vUv; void main(){ gl_FragColor = vec4(mix(texture2D(a, vUv).rgb, texture2D(b, vUv).rgb, k), 1.0); }', depthTest: false, depthWrite: false, toneMapped: false })); return (this._stillT = { a: mk(), b: mk(), quad: q }); }
  // i 枚目（1 から）を描いて、これまでの平均に足す。toScreen = 画面にも出す
  _stillSample(i, toScreen = true) {
    const R = this.renderer, C = this.composer, cam = this.activeCamera; const rt = C.readBuffer, w = rt.width, h = rt.height; const T = this._stillTargets(w, h);
    if (this.gtao) { this.gtao.enabled = true; this.gtao.blendIntensity = this._ao = 1; } if (this.smaa) this.smaa.enabled = false; this._tuneToScale(); this._syncOutline(!this._shooting); const lv = this.selRoot.visible; if (!this._selLines) this.selRoot.visible = false;
    cam.setViewOffset(w, h, halton(i, 2) - 0.5, halton(i, 3) - 0.5, w, h);
    if (this._sunHome && this.renderer.shadowMap.enabled) { const a = i * 2.399963, q = Math.sqrt(halton(i, 5)) * this._sunR * 0.055; const d = this._sunHome.clone().sub(this.sun.target.position).normalize(), x = new THREE.Vector3().crossVectors(d, new THREE.Vector3(0, 1, 0)).normalize(), y = new THREE.Vector3().crossVectors(d, x); this.sun.position.copy(this._sunHome).addScaledVector(x, Math.cos(a) * q).addScaledVector(y, Math.sin(a) * q); R.shadowMap.needsUpdate = true; }
    try { C.renderToScreen = false; C.render(); } finally { C.renderToScreen = true; this.selRoot.visible = lv; cam.clearViewOffset(); if (this._sunHome) this.sun.position.copy(this._sunHome); if (this.smaa) this.smaa.enabled = true; }
    const m = T.quad.material; m.uniforms.a.value = T.a.texture; m.uniforms.b.value = C.readBuffer.texture; m.uniforms.k.value = 1 / i; R.setRenderTarget(T.b); T.quad.render(R); [T.a, T.b] = [T.b, T.a];
    if (toScreen) { m.uniforms.a.value = T.a.texture; m.uniforms.k.value = 0; R.setRenderTarget(null); T.quad.render(R); }
    if (i >= STILL_N) this.renderer.shadowMap.needsUpdate = true; /* 次に動かしたときの影は、太陽を元の位置に戻して描き直す */
  }
  // 描き直しの繰り返しから毎回呼ばれる。止まってから 0.25 秒後に始め、1 枚ずつ重ねる。1 枚に 70 ミリ秒より長くかかる機械では、その表示では早めに切り上げる
  _stillStep(t) {
    if (this._dirty > 0 || this._fast || this._ao < 1 || this._tween || this.gizmo?.dragging || this._userDrag || document.hidden || !this.stillOn || (t - this._lastRender < 250 && !this._still?.go)) return false; const S = this._still || (this._still = { n: 0, last: 0, slow: 0 }); if (S.n >= STILL_N) return false;
    if (S.n > 1 && t - S.last > 70) S.slow++; if (S.slow >= 4) { S.n = STILL_N; this.renderer.shadowMap.needsUpdate = true; this._stillSlowN = (this._stillSlowN || 0) + 1; if (this._stillSlowN >= 3) this._stillSlow = true; return false; }
    S.last = t; this._stillSample(++S.n); if (S.n >= STILL_N) this._stillDone = this._camKey(); return true; }
  render() { this._sectionTurn(); this._tuneToScale(); this._syncOutline(); if (this._stillRefresh()) { this._declutter(); this.labelRenderer.render(this.scene, this.activeCamera); return; } this._stillReset(); if (this.gtao) { this.gtao.enabled = this._ao > 0.012; this.gtao.blendIntensity = this._ao; } if (this.smaa) this.smaa.enabled = true; /* 輪郭のなめらかさ（SMAA）は動いている間も保つ。重い陰影（AO）だけを動いている間は切る */ const lv = this.selRoot.visible; if (!this._selLines) this.selRoot.visible = false; if (this.quality && this.composer) this.composer.render(); else this.renderer.render(this.scene, this.activeCamera); this.selRoot.visible = lv; this._declutter(); this.labelRenderer.render(this.scene, this.activeCamera); }
  // 重なるラベルを間引く（userData.declutter の印が付いたものだけ。部品の番号など）。先に置いたもの（番号の小さい方、prio の高い方）を残し、寄ると出てくる
  _declutter() { const ls = this.overlayRoot.children.filter(o => o.userData.declutter); if (ls.length < 2) return; const cam = this.activeCamera; const W = this.container.clientWidth, H = this.container.clientHeight; if (!W || !H) return; const D = 23; const cells = new Map(); const v = this._dv || (this._dv = new THREE.Vector3());
    for (const o of ls.sort((a, b) => (b.userData.prio || 0) - (a.userData.prio || 0))) { v.copy(o.position).project(cam); const x = (v.x + 1) / 2 * W, y = (1 - v.y) / 2 * H; const cx = Math.floor(x / D), cy = Math.floor(y / D); let hit = false;
      for (let i = -1; i <= 1 && !hit; i++) for (let j = -1; j <= 1 && !hit; j++) { const arr = cells.get((cx + i) + ',' + (cy + j)); if (arr) for (const p of arr) if (Math.abs(p[0] - x) < D && Math.abs(p[1] - y) < D) { hit = true; break; } }
      o.visible = !hit; if (!hit) { const k = cx + ',' + cy; let arr = cells.get(k); if (!arr) cells.set(k, arr = []); arr.push([x, y]); } } }
  // ポストプロセス: GTAO（接触陰影）+ SMAA（AA）+ Output（トーンマップ/色空間）
  _buildComposer() {
    const W = this.container.clientWidth || 800, H = this.container.clientHeight || 600;
    let rt = null; try { if (this.renderer.capabilities.isWebGL2 && !globalThis.__anglexNoPBR) rt = new THREE.WebGLRenderTarget(W, H, { samples: 4, type: THREE.HalfFloatType }); } catch { rt = null; } // MSAA 4x（WebGL2）
    this.composer = new EffectComposer(this.renderer, rt || undefined); this.composer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); this.composer.setSize(W, H);
    this.renderPass = new RenderPass(this.scene, this.activeCamera); this.composer.addPass(this.renderPass);
    try { this.gtao = new GTAOPass(this.scene, this.activeCamera, W, H); this.gtao.output = GTAOPass.OUTPUT.Default; this.gtao.updateGtaoMaterial({ radius: 28, distanceExponent: 1.2, thickness: 12, scale: 1.0, samples: 12, distanceFallOff: 1.0, screenSpaceRadius: false }); this.gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 4, radiusExponent: 1, rings: 2, samples: 8 }); this.gtao.blendIntensity = 0.85; this.composer.addPass(this.gtao);
      /* 陰影（AO）の計算では、線と点のほかに、userData.noAO の付いた重ね書き（骨組みの図の帯など、半透明の面）も外す。入れると、帯が黒い影として写る */
      const ov = this.gtao._overrideVisibility.bind(this.gtao); this.gtao._overrideVisibility = () => { ov(); const cache = this.gtao._visibilityCache; this.scene.traverse(o => { if (o.userData && o.userData.noAO && o.visible) { o.visible = false; cache.push(o); } }); }; } catch (e) { console.warn('GTAO unavailable', e); this.gtao = null; }
    this.composer.addPass(new OutputPass()); this.smaa = new SMAAPass(); this.composer.addPass(this.smaa); this.outline = new SelectionOutlinePass(this); this.outline.enabled = false; this.composer.addPass(this.outline);
  }
  setQuality(on) { this.quality = on; this.invalidate(); // 低品質時はクリアコート/異方性/法線マップを外してシェーダ負荷を下げる（内蔵GPU・ソフトウェアGL向け）
    const mats = new Set(); this.scene.traverse(o => { if (o.isMesh && o.material) mats.add(o.material); if (o.userData?._mat) mats.add(o.userData._mat); });
    for (const m of mats) { if (!m.isMeshPhysicalMaterial && !m.isMeshStandardMaterial) continue; let h = HQ_KEEP.get(m); if (!h) { if (on) continue; /* 切ったことのない材質は、もともと高品質のまま */ h = { clearcoat: m.clearcoat, anisotropy: m.anisotropy, normalMap: m.normalMap, roughnessMap: m.roughnessMap }; HQ_KEEP.set(m, h); } if (on) { if (m.isMeshPhysicalMaterial) { m.clearcoat = h.clearcoat; m.anisotropy = h.anisotropy; } m.normalMap = h.normalMap; m.roughnessMap = h.roughnessMap; } else { if (m.isMeshPhysicalMaterial) { m.clearcoat = 0; m.anisotropy = 0; } m.normalMap = null; m.roughnessMap = null; } m.needsUpdate = true; } }
  _syncCamera() { if (this.renderPass) this.renderPass.camera = this.activeCamera; if (this.gtao) { this.gtao.camera = this.activeCamera; } }
  async setEnvironment(name) { if (globalThis.__anglexOffline) name = 'studio'; /* オフライン版は同梱の 1 種類だけ（外部へ取りに行かない） */ const e = ENVIRONMENTS[name] || ENVIRONMENTS.studio; this.envName = name; await this.loadHDRI(e.url); this.applyDisplayStyle(); }
  async loadHDRI(url = HDRI_URL) { try { const hdr = await new RGBELoader().loadAsync(url); hdr.mapping = THREE.EquirectangularReflectionMapping; this.hdri = hdr; this.scene.environment = this.pmrem.fromEquirectangular(hdr).texture; this.scene.environmentIntensity = 1.0; this.applyDisplayStyle(); } catch (e) { console.warn('HDRI 読込失敗（RoomEnvironment を使用）', e.message); } }
  // シェーダーの先読み: 仕上げごとの材質を、見えない小さな場面で先にコンパイルしておく（GPU の並列コンパイルが使えるときは待たずに進む）
  async warmShaders(materials) { if (this._warmed || !this.renderer.compileAsync) return 0; this._warmed = true; const tmp = new THREE.Scene(); const geo = new THREE.BoxGeometry(1, 1, 1); for (const m of materials) { const mesh = new THREE.Mesh(geo, m); mesh.castShadow = mesh.receiveShadow = true; tmp.add(mesh); } const t = performance.now(); try { await this.renderer.compileAsync(tmp, this.camera, this.scene); } catch (e) { console.warn('warmShaders', e.message); } geo.dispose(); return performance.now() - t; }
  // 片付け: 描画の繰り返し・待ち時間・窓への登録を止め、GPU の描画先（WebGL コンテキスト）を返す。返さないと、開閉を繰り返すうちにブラウザが古い 3D（本体の画面）から消していく
  dispose() { if (this._disposed) return; this._disposed = true; cancelAnimationFrame(this._frame); this._raf = () => { }; clearTimeout(this._kivT); clearTimeout(this._lpT); this._resizeObs.disconnect(); document.removeEventListener('visibilitychange', this._onVis); removeEventListener('focus', this._onWinFocus); this._unhookLoad?.(); try { this.controls?.dispose?.(); this.orthoControls?.dispose?.(); this.gizmo?.dispose?.(); } catch { } try { this.composer?.dispose?.(); this.pmrem?.dispose?.(); this._stillT?.a.dispose(); this._stillT?.b.dispose(); this._stillT?.quad.dispose(); this.outline?.dispose(); } catch { } this.renderer.dispose(); try { this.renderer.forceContextLoss(); } catch { } this.renderer.domElement?.remove(); }

  // ---- モデル操作 ----
  clear() { this.invalidate(); this.exploded = 0; this.explodeTarget = null; this._exK = 0; while (this.modelRoot.children.length) this.modelRoot.remove(this.modelRoot.children[0]); this.clearEdges(); this.clearOverlays(); this.select(null); this.clearSelection(); while (this.ghostRoot.children.length) this.ghostRoot.remove(this.ghostRoot.children[0]); }
  add(obj) { this.modelRoot.add(obj); this.applyDisplayStyle(obj); this.invalidate(); return obj; }
  remove(obj) { this.modelRoot.remove(obj); this.removeEdgesOf(obj); this.invalidate(); }
  clearOverlays() { this.invalidate(); while (this.overlayRoot.children.length) { const c = this.overlayRoot.children[0]; this.overlayRoot.remove(c); c.traverse?.(o => { if (o.element?.parentNode) o.element.parentNode.removeChild(o.element); }); } }
  clearEdges() { while (this.edgeRoot.children.length) this.edgeRoot.remove(this.edgeRoot.children[0]); }
  // obj（部材のまとまり）に属する輪郭線だけを外す
  removeEdgesOf(obj) { const inObj = o => { for (let p = o; p; p = p.parent) if (p === obj) return true; return false; }; for (const ln of [...this.edgeRoot.children]) if (!ln.userData.src || inObj(ln.userData.src)) this.edgeRoot.remove(ln); }
  _edgeMaterial(s) { const k = s + '|' + this.theme; const c = (this._edgeMats ||= new Map()); let m = c.get(k); if (!m) { m = new THREE.LineBasicMaterial({ color: s === 'hidden-line' ? 0x111827 : s === 'cad' ? 0xe8e4d6 : (this.theme === 'dark' ? 0x0b0f14 : 0x1f2937), transparent: true, opacity: s === 'hidden-line' ? 1 : s === 'cad' ? 0.45 : 0.55 }); m.clippingPlanes = this.sectionPlanes?.length ? this.sectionPlanes : null; c.set(k, m); } return m; }
  // 影カメラをモデルに合わせる
  fitShadow() { const box = new THREE.Box3().setFromObject(this.modelRoot); if (box.isEmpty()) return; const c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length() * 0.6 + 200; const sc = this.sun.shadow.camera; sc.left = sc.bottom = -r; sc.right = sc.top = r; sc.updateProjectionMatrix(); this.sun.target.position.copy(c); this.sun.position.copy(c).add(new THREE.Vector3(1800, 3200, 1400).normalize().multiplyScalar(r * 2.2)); this.sun.shadow.camera.far = r * 6; this._sunR = r; this._sunHome = this.sun.position.clone(); const u = this.floor.material.userData.uniforms; if (u) { u.fadeC.value.set(c.x, c.z); u.fadeR.value.set(r * 1.6 + 400, r * 5 + 3000); } }
  // 平面・正面・側面の視点を、向きを保ったまま動かす（目標点だけを動かすと、視線が斜めになって図が傾く）
  _moveOrtho(c) { const d = c.clone().sub(this.orthoControls.target); this.ortho.position.add(d); this.orthoControls.target.copy(c); this.ortho.updateMatrixWorld(true); }
  // 3D（遠近）のカメラで fn を行い、終わったら元の視点へ戻す。書類の画像はいつもこのカメラで撮る（平面・正面のまま撮ると、空や欠けた絵になる）
  withPerspective(fn) { const o = this.ortho, k = this.orthoControls, cam = this.camera; const was = this.activeCamera, st = [o.position.clone(), o.quaternion.clone(), k.target.clone(), o.left, o.right, o.top, o.bottom, o.zoom, cam.near, cam.far], tw = this._tween; this.activeCamera = cam; this._syncCamera(); try { return fn(); } finally { o.position.copy(st[0]); o.quaternion.copy(st[1]); k.target.copy(st[2]); [o.left, o.right, o.top, o.bottom, o.zoom] = st.slice(3, 8); o.updateProjectionMatrix(); o.updateMatrixWorld(true); cam.near = st[8]; cam.far = st[9]; cam.updateProjectionMatrix(); this.activeCamera = was; this._syncCamera(); this._tween = tw; this.invalidate(2); } }
  // 今の見方に合う操作だけを効かせる（部材を動かし終えたときに、隠れている 3D 側のカメラまで動き出さないように）
  _enableControls(on) { this.controls.enabled = !!on && this.activeCamera === this.camera; this.orthoControls.enabled = !!on && this.activeCamera === this.ortho; }
  fit(obj = this.modelRoot, pad = 1.35, { animate = null, ms = 420 } = {}) { this.invalidate(); if (obj === this.modelRoot) { this.pushView(); this._setFocus(null); } clearTimeout(this._kivT);
    const box = new THREE.Box3().setFromObject(obj); if (box.isEmpty()) return; const c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3()); const r = Math.max(size.x, size.y, size.z) * 0.5 * pad + 50;
    const dir = new THREE.Vector3().subVectors(this.camera.position, this.controls.target).normalize(); const dist = r / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const p1 = c.clone().add(dir.multiplyScalar(dist)); const near = Math.max(1, dist / 500), far = dist * 50;
    const a = this.container.clientWidth / this.container.clientHeight; this.ortho.top = r; this.ortho.bottom = -r; this.ortho.left = -r * a; this.ortho.right = r * a; this.ortho.zoom = 1; this.ortho.updateProjectionMatrix(); this._moveOrtho(c);
    this.grid.position.x = Math.round(c.x / 100) * 100; this.grid.position.z = Math.round(c.z / 100) * 100;
    this.fitShadow();
    const anim = animate == null ? (this._lastRender > 0 && this.activeCamera === this.camera && !this.noAnim) : animate;
    if (!anim) { this._tween = null; this.camera.position.copy(p1); this.controls.target.copy(c); this.camera.near = near; this.camera.far = far; this.camera.updateProjectionMatrix(); this.controls.update(); return; }
    // 近・遠クリップは先に広げておき、移動後に最終値へ
    this.camera.near = Math.min(this.camera.near, near); this.camera.far = Math.max(this.camera.far, far); this.camera.updateProjectionMatrix();
    this.animateTo(p1, c, { ms, onDone: () => { this.camera.near = near; this.camera.far = far; this.camera.updateProjectionMatrix(); } });
  }
  // カメラのスムーズ移動（位置・注視点を同時に補間）。操作中は中断される
  // 慣性の残りを捨てる: アニメーション（中央へ・全体表示）の開始時に、直前のドラッグの減衰分が目標点を引きずらないようにする
  // ---- なめらかな拡大・縮小: ホイールの 1 刻みごとに飛ばず、目標まで指数的に近づける。カーソルの下の点を中心に寄る ----
  _onWheel(ev) { if (this.noSmoothZoom) return; ev.preventDefault(); ev.stopImmediatePropagation(); this._tween = null; this.stopTurntable?.(true); const r = this.renderer.domElement.getBoundingClientRect(); this._zNdc.set((ev.clientX - r.left) / r.width * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1); let dy = ev.deltaY * (ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? 400 : 1); dy = Math.max(-240, Math.min(240, dy)); this._zGoal = Math.max(-2.4, Math.min(2.4, this._zGoal - dy * (ev.ctrlKey ? 0.006 : 0.0016))); this._zPivot = null; this.invalidate(2, true); }
  zoomStep(dir, amount = 0.42) { this._tween = null; this._zNdc.set(0, 0); this._zGoal = Math.max(-2.4, Math.min(2.4, this._zGoal + dir * amount)); this._zPivot = null; this.invalidate(2, true); }
  _stepZoom(dt) { const g = this._zGoal; if (!g) return false; let st = g * (1 - Math.exp(-dt / 85)); if (Math.abs(g - st) < 0.002) st = g; this._zGoal = g - st; const f = Math.exp(-st); const cam = this.activeCamera;
    if (cam.isOrthographicCamera) { const ctl = this.orthoControls; const before = new THREE.Vector3(this._zNdc.x, this._zNdc.y, 0).unproject(cam); cam.zoom = Math.min(ctl.maxZoom && Number.isFinite(ctl.maxZoom) ? ctl.maxZoom : 80, Math.max(ctl.minZoom || 0.01, cam.zoom / f)); cam.updateProjectionMatrix(); const d = before.sub(new THREE.Vector3(this._zNdc.x, this._zNdc.y, 0).unproject(cam)); cam.position.add(d); ctl.target.add(d); }
    else { const ctl = this.controls, tgt = ctl.target; const dist = cam.position.distanceTo(tgt) || 1; const nd = Math.min(Number.isFinite(ctl.maxDistance) ? ctl.maxDistance : 1e9, Math.max(ctl.minDistance || 1, dist * f)); const ff = nd / dist; if (Math.abs(ff - 1) < 1e-7) { this._zGoal = 0; return false; }
      if (!this._zPivot) { const fwd = cam.getWorldDirection(new THREE.Vector3()); const ray = new THREE.Raycaster(); ray.setFromCamera(this._zNdc, cam); const den = ray.ray.direction.dot(fwd); const tt = den > 1e-4 ? tgt.clone().sub(ray.ray.origin).dot(fwd) / den : dist; this._zPivot = ray.ray.origin.clone().addScaledVector(ray.ray.direction, tt); }
      const P = this._zPivot; cam.position.sub(P).multiplyScalar(ff).add(P); tgt.sub(P).multiplyScalar(ff).add(P); }
    if (!this._zGoal) { clearTimeout(this._kivT); this._kivT = setTimeout(() => this.keepInView(), 520); } return true; }
  flushInertia() { for (const c of [this.controls, this.orthoControls]) { const d = c.dampingFactor; c.dampingFactor = 1; try { c.update(); } catch { } c.dampingFactor = d; } }
  animateTo(pos, target, { ms = 420, onDone = null, ortho = null } = {}) { this.flushInertia();
    const cam = this.camera, ctl = this.controls; this._tween = { t0: performance.now(), ms, p0: cam.position.clone(), t0v: ctl.target.clone(), p1: pos.clone(), t1: target.clone(), onDone, ortho: ortho ? { p0: this.ortho.position.clone(), t0: this.orthoControls.target.clone(), p1: ortho.pos.clone(), t1: ortho.target.clone() } : null }; this.invalidate(2);
  }
  _stepTween() { const tw = this._tween; if (!tw) return; /* RAF のタイムスタンプは開始時刻より前のことがある（k<0 で逆向きに跳ねる）ので performance.now() で進行度を測り 0..1 に収める */ const k = Math.max(0, Math.min(1, (performance.now() - tw.t0) / tw.ms)); const e = 1 - Math.pow(1 - k, 3); this.camera.position.lerpVectors(tw.p0, tw.p1, e); this.controls.target.lerpVectors(tw.t0v, tw.t1, e); if (tw.ortho) { this.ortho.position.lerpVectors(tw.ortho.p0, tw.ortho.p1, e); this.orthoControls.target.lerpVectors(tw.ortho.t0, tw.ortho.t1, e); } this.invalidate(2, true); if (k >= 1) { this._tween = null; tw.onDone && tw.onDone(); } }
  // アニメーション中か（テスト・UI が完了を待つため）
  get animating() { return !!this._tween; }
  cancelTween() { this._tween = null; }
  // ビュープリセット: 3d | plan | front | side | back | left | iso
  setView(name) { this.invalidate(3);
    const box = new THREE.Box3().setFromObject(this.modelRoot); const c = box.isEmpty() ? new THREE.Vector3(0, 500, 0) : box.getCenter(new THREE.Vector3()); const r = box.isEmpty() ? 2000 : box.getSize(new THREE.Vector3()).length();
    if (name === '3d' || name === 'iso') { this.activeCamera = this.camera; this._syncCamera(); this.controls.enabled = true; this.orthoControls.enabled = false; this.gizmo.camera = this.camera; if (name === 'iso') { const p1 = c.clone().add(new THREE.Vector3(1, 0.82, 1).normalize().multiplyScalar(r * 1.3)); if (this._lastRender > 0 && !this.noAnim) { this.animateTo(p1, c, { ms: 380, onDone: () => this.fit(undefined, undefined, { animate: true, ms: 260 }) }); return; } this.camera.position.copy(p1); this.controls.target.copy(c); } this.fit(); return; }
    const d = r * 2 + 1000; const dirs = { plan: [0, 1, 0], front: [0, 0, 1], back: [0, 0, -1], side: [1, 0, 0], right: [1, 0, 0], left: [-1, 0, 0], bottom: [0, -1, 0] };
    const v = new THREE.Vector3(...(dirs[name] || dirs.front)); this.ortho.position.copy(c).add(v.multiplyScalar(d)); this.ortho.up.set(0, name === 'plan' || name === 'bottom' ? -1 : 1, name === 'plan' ? -1 : 0); if (name === 'plan') this.ortho.up.set(0, 0, -1); if (name === 'bottom') this.ortho.up.set(0, 0, 1);
    this.ortho.lookAt(c); this.activeCamera = this.ortho; this._syncCamera(); this.controls.enabled = false; this.orthoControls.enabled = true; this.orthoControls.target.copy(c); this.gizmo.camera = this.ortho; this.fit(undefined, undefined, { animate: false });
  }
  // 表示スタイル: realistic | shaded | shaded-edges | hidden-line | wireframe | ghost
  setDisplayStyle(s) { this.displayStyle = s; this.applyDisplayStyle(); }
  // root を渡すと、その部材の分だけ（輪郭線の作り直しを画面全体に広げない）
  applyDisplayStyle(root = null) {
    this.invalidate(); const s = this.displayStyle; const part = !!root && root !== this.modelRoot; if (part) this.removeEdgesOf(root); else this.clearEdges();
    const tinted = (part ? [root] : this.modelRoot.children).filter(g => g.userData && (g.userData._tints || g.userData._ptints)); tinted.forEach(g => this._stripTint(g)); // 色の重ねを外してから材質を入れ替える（色付きの写しを「元の材質」として覚えない）
    (part ? root : this.modelRoot).traverse(o => {
      if (!o.isMesh) return; const m = o.material; if (!m) return;
      if (!o.userData._mat) o.userData._mat = m;
      const base = o.userData._mat; if (base.userData?.lazyTex) wakeTextures(base);
      if (s === 'realistic' && o.userData.coat) o.material = weldCoatMaterial(o.userData.coat);
      else if (s === 'realistic' || s === 'shaded' || s === 'shaded-edges') o.material = base;
      else if (s === 'hidden-line') { o.material = o.userData._white || (o.userData._white = new THREE.MeshBasicMaterial({ color: 0xffffff, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })); }
      else if (s === 'wireframe') { o.material = o.userData._wire || (o.userData._wire = new THREE.MeshBasicMaterial({ color: 0x334155, wireframe: true })); }
      else if (s === 'ghost') { o.material = o.userData._ghost || (o.userData._ghost = new THREE.MeshStandardMaterial({ color: 0x9aa6b2, transparent: true, opacity: 0.35, depthWrite: false })); }
      else if (s === 'cad') { o.material = cadMaterial(this._partOf(o)); }
      if ((s === 'shaded-edges' || s === 'hidden-line' || s === 'cad') && !o.userData.noEdges && !o.geometry?.userData?.noEdges) {
        const eg = edgesOf(o.geometry, s === 'hidden-line' ? 12 : 22);
        const ln = new THREE.LineSegments(eg, this._edgeMaterial(s));
        o.updateWorldMatrix(true, false); ln.matrixAutoUpdate = false; ln.matrix.copy(o.matrixWorld); ln.userData.src = o; this.edgeRoot.add(ln);
      }
    });
    tinted.forEach(g => this._applyTint(g)); this._syncSection(part ? root : this.modelRoot);
    if (part) return;
    this.floor.visible = (s === 'realistic'); this.sun.intensity = s === 'realistic' ? 1.95 : 1.6; this.hemi.intensity = s === 'realistic' ? 0.4 : 0.55; this.ground.visible = !this.floor.visible; this.grid.visible = this.gridOn !== false && s !== 'realistic';
    if (s === 'realistic' && this.hdri && this.theme === 'light' && this.envName && this.envName !== 'studio') { this.scene.background = this.hdri; this.scene.backgroundBlurriness = 0.55; this.scene.backgroundIntensity = 0.9; } else this.setTheme(this.theme);
    if (s === 'cad') { this.scene.background = new THREE.Color(0x24241e); this.scene.fog = null; this.grid.material.color.set(0x3a3a30); this.grid.material.opacity = 0.55; this.ground.visible = false; this.sun.intensity = 1.1; this.hemi.intensity = 0.9; this.hemi.color.set(0xffffff); this.hemi.groundColor.set(0x666666); this.renderer.toneMappingExposure = 1.0; }
    if (this.onStyleApplied) this.onStyleApplied(s);
  }
  // 部品（parts）の参照: メッシュ → 祖先の userData.part
  _partOf(o) { let p = o; while (p && p !== this.modelRoot) { if (p.userData && p.userData.part) return p.userData.part; p = p.parent; } return null; }
  // 任意のオブジェクトを画面中央へ（距離は維持・アニメーション）
  // オブジェクトの画面上の外接矩形（コンテナ座標、px）。UI をその外側に置くために使う
  screenRect(obj) { const box = new THREE.Box3().setFromObject(obj); if (box.isEmpty()) return null; const cam = this.activeCamera; const w = this.container.clientWidth, h = this.container.clientHeight; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const v = new THREE.Vector3(); for (let i = 0; i < 8; i++) { v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(cam); const sx = (v.x + 1) / 2 * w, sy = (1 - v.y) / 2 * h; x0 = Math.min(x0, sx); y0 = Math.min(y0, sy); x1 = Math.max(x1, sx); y1 = Math.max(y1, sy); } return { x0, y0, x1, y1, w, h }; }
  // 「見ている部材」を記録して UI に知らせる（ピル表示・境界チェックの基準）
  _setFocus(obj, mode = null) { const m = obj ? (mode || 'center') : null; if (this._focusObj === obj && this.focusMode === m) return; this._focusObj = obj || null; this.focusMode = m; this.onFocusChange?.(this._focusObj, m); }
  get focusObj() { return this._focusObj || null; }
  focusOn(obj, { animate = true, ms = 380, zoom = false, fill = 0.6 } = {}) {
    if (!obj) return; this.flushInertia(); clearTimeout(this._kivT); const box = new THREE.Box3().setFromObject(obj); if (box.isEmpty()) return; const c = box.getCenter(new THREE.Vector3()); this.pushView(); this._setFocus(obj, zoom ? 'zoom' : 'center'); /* 以後の境界チェックはこの部材を基準にする（全体ではなく、見たい部材が画面から外れたら戻す） */
    const ctl = this.controls, cam = this.camera; let p1 = cam.position.clone().add(c.clone().sub(ctl.target)); const op1 = this.ortho.position.clone().add(c.clone().sub(this.orthoControls.target));
    if (zoom) { /* ズーム: その部材が画面の fill（既定 6 割）を占める距離まで寄る（向きは維持） */ const size = box.getSize(new THREE.Vector3()); const r = Math.max(size.x, size.y, size.z, 20) * 0.5 / fill; const dist = r / Math.sin(THREE.MathUtils.degToRad(cam.fov / 2)); const dir = cam.position.clone().sub(ctl.target).normalize(); p1 = c.clone().add(dir.multiplyScalar(dist)); const a = this.container.clientWidth / Math.max(1, this.container.clientHeight); this.ortho.top = r; this.ortho.bottom = -r; this.ortho.left = -r * a; this.ortho.right = r * a; this.ortho.updateProjectionMatrix(); cam.near = Math.min(cam.near, Math.max(1, dist / 500)); cam.updateProjectionMatrix(); }
    if (!animate) { this._tween = null; ctl.target.copy(c); cam.position.copy(p1); this.orthoControls.target.copy(c); this.ortho.position.copy(op1); ctl.update(); this.orthoControls.update(); this.invalidate(2); return; }
    // 全体表示と同じ 1 本のトゥイーンで動かす（2 つのアニメーションが目標点を取り合わないように）
    this.animateTo(p1, c, { ms, ortho: { pos: op1, target: c } }); this.showOrbitCross?.(ms + 700); /* 寄せた先が回転中心だと目で分かるように十字を少し出す */
  }
  // 任意の点を画面中央へ（距離は指定 or 現状維持）
  focusPoint(pt, { dist = null, ms = 380 } = {}) { this.flushInertia(); this.pushView(); const ctl = this.controls, cam = this.camera; const dir = cam.position.clone().sub(ctl.target).normalize(); const d = dist || cam.position.distanceTo(ctl.target); const p1 = pt.clone().add(dir.multiplyScalar(d)); this._moveOrtho(pt); this.animateTo(p1, pt, { ms }); }
  // 境界: 掴んで動かしてモデルが画面外に出たら、自動で画面内へ戻す（中心が視野の 1.05 倍の外に出たとき）
  keepInView() { if (this.keepInViewOff || this._tween || this.gizmo.dragging) return; let ref = this._focusObj; if (ref) { let ok = false; for (let p = ref; p; p = p.parent) if (p === this.modelRoot) { ok = true; break; } if (!ok || !ref.visible) { ref = null; this._setFocus(null); } } const box = new THREE.Box3().setFromObject(ref || this.modelRoot); if (box.isEmpty()) return; const c = box.getCenter(new THREE.Vector3()); const cam = this.activeCamera; const p = c.clone().project(cam); const out = Math.abs(p.x) > 1.05 || Math.abs(p.y) > 1.05 || p.z > 1; if (!out) return;
    // 中心が画面の端（0.8）に来る位置まで戻す: 目標点を中心へ寄せる
    const ctl = this.controls; const t0 = ctl.target.clone(); const dir = c.clone().sub(t0); const k = 1 - 0.8 / Math.max(Math.abs(p.x), Math.abs(p.y), 1e-6); const tNew = t0.clone().add(dir.multiplyScalar(Math.min(1, Math.max(0.2, k)))); const pNew = this.camera.position.clone().add(tNew.clone().sub(t0)); this.animateTo(pNew, tNew, { ms: 360 }); this.onKeepInView?.(); }
  // 手のひら（パン）モード: 左ドラッグで画面を掴んで移動
  // 既定の左ドラッグ: 'pan'（掴む）か 'rotate'（回す）。localStorage に保存
  static dragDefault() { try { return localStorage.getItem('anglex.dragDefault') || 'rotate'; } catch { return 'rotate'; } }
  applyDragDefault() { this.setPanMode(this.constructor.dragDefault() === 'pan'); }
  setPanMode(on) { this.panMode = !!on; const M = THREE.MOUSE; for (const c of [this.controls, this.orthoControls]) { c.mouseButtons = { LEFT: on ? M.PAN : M.ROTATE, MIDDLE: M.DOLLY, RIGHT: on ? M.ROTATE : M.PAN }; c.touches = { ONE: on ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE, TWO: on ? THREE.TOUCH.DOLLY_ROTATE : THREE.TOUCH.DOLLY_PAN }; /* タッチ: 掴むモードは 1 本指で掴む・2 本指で回す／ズーム */ c.screenSpacePanning = true; } this.renderer.domElement.style.cursor = on ? 'grab' : ''; }
  syncEdges() { this.invalidate(); this.syncSelection(); for (const ln of this.edgeRoot.children) { const o = ln.userData.src; if (o) { o.updateWorldMatrix(true, false); ln.matrix.copy(o.matrixWorld); ln.visible = o.visible && this._visibleUp(o); } } }
  _visibleUp(o) { let p = o; while (p) { if (!p.visible) return false; p = p.parent; } return true; }
  // 断面ボックス（6面クリッピング）
  setSectionBox(box) { this.invalidate(); // THREE.Box3 | null
    if (!box) { this.sectionPlanes = []; this._syncSection(); this.sectionBoxHelper && (this.sectionBoxHelper.visible = false); return; }
    const p = [new THREE.Plane(new THREE.Vector3(-1, 0, 0), box.max.x), new THREE.Plane(new THREE.Vector3(1, 0, 0), -box.min.x), new THREE.Plane(new THREE.Vector3(0, -1, 0), box.max.y), new THREE.Plane(new THREE.Vector3(0, 1, 0), -box.min.y), new THREE.Plane(new THREE.Vector3(0, 0, -1), box.max.z), new THREE.Plane(new THREE.Vector3(0, 0, 1), -box.min.z)];
    this.sectionPlanes = p; this._syncSection();
    if (!this.sectionBoxHelper) { this.sectionBoxHelper = new THREE.Box3Helper(box, 0xd97706); this.sectionBoxHelper.userData.helper = true; this.scene.add(this.sectionBoxHelper); } else { this.sectionBoxHelper.box = box; this.sectionBoxHelper.visible = true; }
  }
  // 分解表示: 各インスタンスを重心から放射状に
  // 分解: target（インスタンス group）があればその部品を部品単位でバラす。無ければインスタンス単位
  // 部品を「理由つき」で隠す（1 = 分解中の溶接、2 = 単独表示）。理由がすべて外れたときに、隠す前の表示へ戻す。
  // 以前は分解と単独表示がそれぞれ「隠す前の表示」を覚えていて、両方を使うと部品が隠れたまま戻らなかった
  hidePart(ch, bit, on) { const u = ch.userData; if (on) { if (!u._hmask) { u._hmask = 0; u._vis0 = ch.visible; } u._hmask |= bit; ch.visible = false; } else if (u._hmask) { u._hmask &= ~bit; if (!u._hmask) { ch.visible = u._vis0; delete u._hmask; delete u._vis0; } } }
  setExplode(k, target = null) { this.invalidate();
    this.exploded = k; if (target && !target.parent) target = null;
    // 以前の部品分解を戻す
    for (const inst of this.modelRoot.children) { for (const ch of inst.children) if (ch.userData._phome) { ch.position.copy(ch.userData._phome); this.hidePart(ch, 1, false); } }
    const center = new THREE.Box3().setFromObject(this.modelRoot).getCenter(new THREE.Vector3());
    const fresh = !(this._exK > 0); /* 分解していない間に動かした部材は、いまの位置を「元の位置」として覚え直す */ for (const inst of this.modelRoot.children) { if (fresh || !inst.userData._home) inst.userData._home = inst.position.clone(); if (target) { inst.position.copy(inst.userData._home); continue; } const c = new THREE.Box3().setFromObject(inst).getCenter(new THREE.Vector3()); const off = c.sub(center).multiplyScalar(k * 0.9); inst.position.copy(inst.userData._home).add(k > 0 ? off : new THREE.Vector3()); }
    if (target && k > 0) { const ic = new THREE.Box3().setFromObject(target).getCenter(new THREE.Vector3()); target.worldToLocal(ic); const size = new THREE.Box3().setFromObject(target).getSize(new THREE.Vector3()).length();
      for (const ch of target.children) { const pt = ch.userData.part; if (!pt || ch.userData.ref) continue; if (!ch.userData._phome) ch.userData._phome = ch.position.clone(); if (pt.kind === 'weld') { this.hidePart(ch, 1, true); continue; } const b = new THREE.Box3().setFromObject(ch); if (b.isEmpty()) continue; const c = b.getCenter(new THREE.Vector3()); target.worldToLocal(c); let dir = c.clone().sub(ic); if (dir.length() < 1) dir.set(0, 1, 0); dir.normalize(); const small = ['bolt', 'ubolt', 'anchor', 'rod', 'nut', 'washer'].includes(pt.kind); const amp = k * (small ? 0.35 : 0.6) * size; ch.position.copy(ch.userData._phome).add(dir.multiplyScalar(amp)); } }
    this.explodeTarget = k > 0 ? target : null; this._exK = k; this.syncEdges();
  }
  // ラベル（CSS2D）
  label(text, pos, cls = 'tag', html = false) { this.invalidate(); const el = document.createElement('div'); el.className = 'v-label ' + cls; /* 既定は文字として入れる（名前やコメントに書かれたタグを動かさない）。html は、作る側が中身を保証できるときだけ */ if (html) el.innerHTML = text; else el.textContent = text; if (/\b(alert|balloon-lbl|hotspot)\b/.test(cls)) this._forwardDrag(el); const o = new CSS2DObject(el); o.position.copy(pos); this.overlayRoot.add(o); return o; }
  // クリックできるラベル（旗・バルーン・ホットスポット）の上からドラッグを始めても、画面の回転・パンが効くように canvas へ転送する（4px 動いたらドラッグ扱い、クリックは抑止）
  _forwardDrag(el) {
    el.addEventListener('pointerdown', e => { const sx = e.clientX, sy = e.clientY, id = e.pointerId; let fwd = false; const canvas = this.renderer.domElement;
      const mv = ev => { if (fwd || ev.pointerId !== id) return; if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return; fwd = true; el.__drag = true; const init = { bubbles: true, cancelable: true, pointerId: id, pointerType: e.pointerType || 'mouse', button: e.button, buttons: e.buttons || 1, clientX: sx, clientY: sy, screenX: e.screenX, screenY: e.screenY, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, metaKey: e.metaKey, isPrimary: true }; canvas.dispatchEvent(new PointerEvent('pointerdown', init)); canvas.dispatchEvent(new PointerEvent('pointermove', { ...init, clientX: ev.clientX, clientY: ev.clientY })); };
      const up = () => { document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); setTimeout(() => { el.__drag = false; }, 0); };
      document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up); });
    el.addEventListener('click', e => { if (el.__drag) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  }
  // 寸法線（3D ライン + ラベル）
  dimension(a, b, offset = new THREE.Vector3(0, 0, 0), text = null) {
    const g = new THREE.Group(); const A = a.clone().add(offset), B = b.clone().add(offset); const mat = new THREE.LineBasicMaterial({ color: 0x2e5c8a });
    const pts = [a, A, B, b]; g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([A, B]), mat)); g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, A]), mat)); g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([b, B]), mat));
    const mid = A.clone().add(B).multiplyScalar(0.5); const lbl = this.label(text ?? Math.round(a.distanceTo(b)), mid, 'dim'); g.add(lbl); this.overlayRoot.add(g); return g;
  }
  // ---- ピッキング ----
  _bindPointer() {
    const el = this.renderer.domElement; let down = null;
    // 直接ドラッグ: 選択中の部材を左ボタンで掴んでそのまま動かす（水平面上、5mm スナップ、Shift で主軸ロック）。4px 動くまでは通常のクリック
    let drag = null; const plane = new THREE.Plane(), ray = new THREE.Raycaster(), pt = new THREE.Vector3(), ndc = new THREE.Vector2();
    const rayAt = (ev) => { const r = el.getBoundingClientRect(); ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, this.activeCamera); return ray.ray.intersectPlane(plane, pt) ? pt.clone() : null; };
    el.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; this._tween = null; this.stopTurntable(true); drag = null;
      if (e.button === 0 && !this.gizmo.axis && !this.gizmo.dragging && this.canDirectDrag) { /* 掴むモードでも、選択中の部材の上なら部材を動かす */ const hit = this.pick(e); const beginDrag = () => { const g = hit.instance; const p0 = new THREE.Vector3().setFromMatrixPosition(g.matrixWorld); plane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), hit.point ? hit.point.clone() : p0); const start = rayAt(e); if (start) drag = { g, start, home: g.position.clone(), moving: false, pointerId: e.pointerId }; };
        if (hit && this.canDirectDrag(hit)) beginDrag();
        else if (hit && e.pointerType === 'touch' && this.onLongPress) { // タッチ: 長押し（450 ms、8 px 以内）でその部材を選んで掴む
          clearTimeout(this._lpT); const sx = e.clientX, sy = e.clientY; const mv = ev => { if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8) { clearTimeout(this._lpT); el.removeEventListener('pointermove', mv); } }; el.addEventListener('pointermove', mv); el.addEventListener('pointerup', () => { clearTimeout(this._lpT); el.removeEventListener('pointermove', mv); }, { once: true });
          this._lpT = setTimeout(() => { el.removeEventListener('pointermove', mv); if (!this.onLongPress(hit)) return; if (this.canDirectDrag(hit)) { beginDrag(); if (drag) { drag.moving = true; this._enableControls(false); try { el.setPointerCapture(e.pointerId); } catch { } } } }, 450); } } });
    el.addEventListener('pointermove', e => {
      if (drag && drag.pointerId === e.pointerId) { const dx = e.clientX - down[0], dy = e.clientY - down[1]; if (!drag.moving && dx * dx + dy * dy < 16) return; if (!drag.moving) { drag.moving = true; this._enableControls(false); el.style.cursor = 'grabbing'; try { el.setPointerCapture(e.pointerId); } catch { } } const cur = rayAt(e); if (!cur) return; let d = cur.sub(drag.start); if (e.shiftKey) { if (Math.abs(d.x) >= Math.abs(d.z)) d.z = 0; else d.x = 0; } d.y = 0; const np = drag.home.clone().add(d); np.x = Math.round(np.x / 5) * 5; np.z = Math.round(np.z / 5) * 5; drag.g.position.copy(np); this.syncEdges(); this.invalidate(); if (this.onDirectDragMove) this.onDirectDragMove(drag.g); return; }
      if (this.opts.hover === false) return; const hit = this.pick(e); this.setHover(hit ? hit.instance : null); if (this.onHover) this.onHover(hit, e); });
    const endDrag = e => { if (!drag) return; const d = drag; drag = null; if (d.moving) { this._enableControls(true); el.style.cursor = this.panMode ? 'grab' : ''; try { el.releasePointerCapture(e.pointerId); } catch { } if (this.onTransformEnd) this.onTransformEnd(d.g); return true; } return false; };
    el.addEventListener('pointerup', e => { const wasDrag = endDrag(e); if (!down) return; const dx = e.clientX - down[0], dy = e.clientY - down[1]; down = null; if (wasDrag || dx * dx + dy * dy > 16) return; const hit = this.pick(e); if (this.onPick) this.onPick(hit, e); });
    el.addEventListener('pointercancel', e => { endDrag(e); down = null; });
    el.addEventListener('wheel', () => { this._tween = null; this.stopTurntable(true); }, { passive: true });
    // ダブルクリック: 部材ならその部材を中央へ、空白なら全体を中央へ（掴んで動かした画面を戻す）
    el.addEventListener('dblclick', e => { const hit = this.pick(e); if (!hit) { this.fit(this.modelRoot, 1.35, { animate: true }); return; } if (this.onDblClick) this.onDblClick(hit); else this.focusOn(hit.instance); });
  }
  pick(e) {
    const r = this.renderer.domElement.getBoundingClientRect(); this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.activeCamera); const hits = this.raycaster.intersectObjects(this.modelRoot.children, true).filter(h => !h.object.userData.noPick && this._visibleUp(h.object) && !(this.sectionPlanes?.length && this.sectionPlanes.some(q => q.distanceToPoint(h.point) < -0.5)));
    if (!hits.length) return null; const h = hits[0]; let inst = h.object; while (inst.parent && inst.parent !== this.modelRoot) inst = inst.parent; return { object: h.object, instance: inst, point: h.point, face: h.face, distance: h.distance };
  }
  setHover(inst) { if (this.hovered === inst) return; this.invalidate(); this._tint(this.hovered, null, 0, 'hover'); this.hovered = inst; if (inst && inst !== this.selected) this._tint(inst, 0x22, 0.35, 'hover'); this.renderer.domElement.style.cursor = inst ? 'pointer' : ''; }
  select(inst) { this.invalidate(); if (this.selected) this._tint(this.selected, null); this.selected = inst; if (inst) this._tint(inst, 0x2563eb, 0.03); /* 選択は青い輪郭線が主で、面はうっすら青くするだけ。以前は強く染めていて、塗装・めっきの色と溶接が見えなくなっていた */ this.buildSelection(inst); if (this.onSelect) this.onSelect(inst); }
  // 選択部材のアウトライン（角部品のエッジを強調色で。隠れている側は薄く透過表示）
  buildSelection(inst) { this.clearSelection(); if (!inst) return; let n = 0; inst.traverse(o => { if (!o.isMesh || !o.geometry || n > 600 || o.userData.fillet) return; /* 以前は 60 で打ち切り、大きな架台では途中の部材までしか線が付かなかった */ const pt = o.userData.part || (o.parent && o.parent.userData.part); const kind = pt ? pt.kind : ''; if (['bolt', 'nut', 'washer', 'weld', 'anchor', 'rod'].includes(kind)) return; const cnt = o.geometry.attributes.position ? o.geometry.attributes.position.count : 0; if (!cnt || cnt > 40000) return; let eg = o.geometry.userData._selEdges; if (!eg) { eg = new THREE.EdgesGeometry(o.geometry, 28); o.geometry.userData._selEdges = eg; } const ln = new THREE.LineSegments(eg, this._selMat); ln.matrixAutoUpdate = false; ln.userData.src = o; ln.userData.noPick = true; ln.renderOrder = 5; const bk = new THREE.LineSegments(eg, this._selMatBack); bk.matrixAutoUpdate = false; bk.userData.src = o; bk.userData.noPick = true; bk.renderOrder = 4; this.selRoot.add(ln, bk); n++; }); this.syncSelection(); }
  syncSelection() { for (const ln of this.selRoot.children) { const o = ln.userData.src; if (!o) continue; o.updateWorldMatrix(true, false); ln.matrix.copy(o.matrixWorld); ln.visible = o.visible && this._visibleUp(o); } }
  ghostMaterial() { if (!this._ghostMat) this._ghostMat = new THREE.MeshBasicMaterial({ color: 0x2563eb, transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide }); return this._ghostMat; }
  clearSelection() { while (this.selRoot.children.length) this.selRoot.remove(this.selRoot.children[0]); }
  // 色の重ね（選択 > 複数選択 > ホバー）。層ごとに覚え、元の材質は書き換えない（色を付けるときは写しを作り、戻すときは元の材質へ差し戻す）。
  // 以前は、共有している材質の発光色を直接書き換えて戻していたので、選択の青が残る・モデル全体が青くなることがあった
  _tint(inst, color, k = 0.4, layer = 'sel') { if (!inst) return; const t = inst.userData._tints || (inst.userData._tints = {}); if (color == null) delete t[layer]; else t[layer] = [color, k]; this._applyTint(inst); }
  _stripTint(inst) { inst.traverse(o => { if (!o.isMesh || !o.userData._tm) return; if (o.material === o.userData._tm) o.material = o.userData._tb; o.userData._tm.dispose?.(); delete o.userData._tm; delete o.userData._tb; }); }
  // 部品だけの色（応力の色 heat・選んだ部品 hl）。入れ物ごとに [[見分ける関数, 色, 強さ], …] で持つ。元の材質は書き換えない
  setPartTint(inst, layer, list) { if (!inst) return; const t = inst.userData._ptints || (inst.userData._ptints = {}); if (list && list.length) t[layer] = list; else delete t[layer]; if (!Object.keys(t).length) delete inst.userData._ptints; this._applyTint(inst); this.invalidate(); }
  _applyTint(inst) { this._stripTint(inst); const t = inst.userData._tints || {}; const e = t.sel || t.multi || t.hover; if (!e) delete inst.userData._tints; const pt = inst.userData._ptints; if (!e && !pt) return; const rules = pt ? [...(pt.hl || []), ...(pt.heat || [])] : []; inst.traverse(o => { if (!o.isMesh || !o.material || !o.material.emissive) return; const r = rules.length ? rules.find(q => q[0](o)) : null; const c = r ? [r[1], r[2]] : e; if (!c) return; const m = o.material.clone(); m.emissive.setHex(c[0]); m.emissiveIntensity = c[1]; o.userData._tb = o.material; o.userData._tm = m; o.material = m; }); }
  // 色の重ねを外した状態で fn を行い、終わったら付け直す（材質を入れ替える処理・画像を撮る処理で使う）
  withoutTints(fn) { const gs = this.modelRoot.children.filter(g => g.userData._tints || g.userData._ptints); gs.forEach(g => this._stripTint(g)); try { return fn(); } finally { gs.forEach(g => { if (g.parent) this._applyTint(g); }); } }
  // 断面の切り取りを、いま表示している材質に合わせる（表示スタイルを替えても、断面の入り切りと食い違わない）
  // 部材の材質は 3D の画面どうし（本体・部品の編集画面など）で共有している。別の画面が切り替えたあとは、描く前に自分の設定へ合わせ直す（_sectionTurn）
  _syncSection(root) { const p = this.sectionPlanes && this.sectionPlanes.length ? this.sectionPlanes : null; const set = m => { if (!m || Array.isArray(m) || (m.clippingPlanes || null) === p) return; m.clippingPlanes = p; m.clipShadows = !!p; if (p && !m.isLineBasicMaterial) m.side = THREE.DoubleSide; m.needsUpdate = true; }; (root || this.modelRoot).traverse(o => { if (!o.isMesh) return; const u = o.userData; for (const m of [o.material, u._mat, u._tb, u._tm, u._white, u._wire, u._ghost]) set(m); }); for (const m of [...(this._edgeMats?.values() || []), this._selMat, this._selMatBack]) set(m); sectionOwner = this; if (p) sectionUsed = true; }
  _sectionTurn() { if (sectionUsed && sectionOwner !== this) this._syncSection(); }
  attachGizmo(inst, mode = 'translate', axis = 'all') { this.invalidate(); if (!inst) { this.gizmo.detach(); return; } this.gizmo.attach(inst); this.gizmo.setMode(mode); this.gizmo.showX = axis === 'all' || axis === 'x'; this.gizmo.showY = axis === 'all' || axis === 'y'; this.gizmo.showZ = axis === 'all' || axis === 'z'; }
  screenshot(w = 1600, h = 1000) { this._sectionTurn(); const oc = this.ortho, ol = oc.left, or = oc.right; { const half = (oc.top - oc.bottom) / 2 * w / h, mid = (ol + or) / 2; oc.left = mid - half; oc.right = mid + half; oc.updateProjectionMatrix(); } this.renderer.shadowMap.needsUpdate = true; this._fast = false; this._ao = 1; const sv = this.selRoot.visible; this.selRoot.visible = false; this._shooting = true; this._syncOutline(false); const gv = this.ghostRoot.visible; this.ghostRoot.visible = false; const pr = this.renderer.getPixelRatio(); const oldW = this.container.clientWidth, oldH = this.container.clientHeight; this.renderer.setPixelRatio(1); this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); if (this.quality && this.composer) { this.composer.setSize(w, h); this.gtao?.setSize(w, h); if (this.stillOn) { for (let i = 1; i <= 32; i++) this._stillSample(i, i === 32); this._stillReset(); } else this.composer.render(); } else this.renderer.render(this.scene, this.activeCamera); const url = this.renderer.domElement.toDataURL('image/png'); this.selRoot.visible = sv; this._shooting = false; this.ghostRoot.visible = gv; if (this.composer) { this.composer.setSize(oldW, oldH); this.gtao?.setSize(oldW, oldH); } this.renderer.setPixelRatio(pr); this.renderer.setSize(oldW, oldH); this.camera.aspect = oldW / oldH; this.camera.updateProjectionMatrix(); oc.left = ol; oc.right = or; oc.updateProjectionMatrix(); this.invalidate(2); return url; }
  setGrid(on) { this.invalidate(); this.gridOn = on; this.grid.visible = on && this.displayStyle !== 'realistic'; this.axes.visible = on; }
  setShadows(on) { this.invalidate(); this.renderer.shadowMap.enabled = on; this.sun.castShadow = on; this.modelRoot.traverse(o => { if (o.isMesh && o.material) o.material.needsUpdate = true; }); }
}
