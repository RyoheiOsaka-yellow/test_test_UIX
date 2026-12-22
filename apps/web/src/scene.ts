import './scene3d/scene.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import {
  boxOf, fluidInSpace, formLandmarks, spaceGeometry, verticalInShip,
  type CompartmentEntityData, type DeckEntityData, type Entity, type HullEntityData, type SpaceGeometry,
  type TankEntityData, type VesselEntityData,
} from '@dock/shared';
import { Environment, disposeTree, noiseTexture, type EnvironmentKind } from './scene3d/environment.js';
import {
  buildBilgeKeels, buildOutfit, buildPropeller, buildRudder, buildStructure, shipMaterials,
  type ShipMaterials,
} from './scene3d/outfit.js';
import {
  boxSpace, buildDecal, buildPlate, buildShell, buildSpaceSolid, cutOutline, cutPatch, hullShape,
  surfaceStrip, type CutAxis, type HullShape, type SolidBox, type SpaceSolid,
} from './scene3d/surfaces.js';

export type { CutAxis, EnvironmentKind };

/** Box coordinates of a tank, in hull axes. */
export type TankBox = SolidBox;
export type GizmoMode = 'off' | 'translate' | 'scale';
export type ViewPreset =
  | 'iso' | 'side' | 'port' | 'front' | 'aft' | 'top' | 'bottom' | 'quarter' | 'bridge';
/** how the shell is drawn */
export type HullStyle = 'solid' | 'xray' | 'cutaway' | 'lines';
/** what the shell colour means */
export type HullColour = 'paint' | 'scalar' | 'pressure';

export interface LayerVisibility {
  hull: boolean;
  outfit: boolean;
  frames: boolean;
  tanks: boolean;
  cargo: boolean;
  labels: boolean;
  dims: boolean;
  water: boolean;
}

/** Attitude of the free-surface plane, as solved by the L1 engine. */
export interface WaterAttitude {
  heelDeg: number;
  trimDeg: number;
  /** waterplane constant in hull coordinates: immersed where u·p ≤ c */
  waterlineConstant: number;
}

/** Buoyancy/gravity centroids and the righting lever, all in hull coordinates. */
export interface EquilibriumMarkers {
  b: { x: number; y: number; z: number };
  g: { x: number; y: number; z: number };
  /** righting lever [m]; positive restores toward upright */
  gz: number;
  heelDeg: number;
  trimDeg: number;
}

export interface HoldLoad extends SolidBox {
  id: string;
  /** height of the levelled cargo surface [m] */
  level: number;
}

export interface FloodZone {
  x0: number; x1: number;
  y0?: number; y1?: number; z0?: number; z1?: number;
  /** internal water level as a plane constant; omitted = level with the sea */
  level?: number | null;
}

/** Values along the length, normalised so ±1 is the permissible limit. */
export interface GirderOverlay {
  label: string;
  unit: string;
  points: { x: number; value: number; util: number }[];
}

export interface HoverInfo { text: string; sub: string; x: number; y: number }

export const FLUID_COLORS: Record<string, number> = {
  ballast: 0x4d8df0, fuel: 0xc58330, fresh: 0x2fb39c, other: 0x8a93a6,
};

export function fluidKey(name: string): keyof typeof FLUID_COLORS {
  const n = name.toLowerCase();
  if (n.includes('ballast') || n.includes('sea')) return 'ballast';
  if (n.includes('fuel') || n.includes('oil') || n.includes('hfo')) return 'fuel';
  if (n.includes('fresh')) return 'fresh';
  return 'other';
}

const DEG = Math.PI / 180;
const uOf = (a: WaterAttitude) => verticalInShip(a.heelDeg * DEG, a.trimDeg * DEG);
type U = { x: number; y: number; z: number };

/** Liquid or cargo in a space: the solid clipped at its surface, plus the surface. */
class Contents {
  readonly group = new THREE.Group();
  readonly plane = new THREE.Plane();
  private local = new THREE.Plane();
  private body: THREE.Mesh;
  private top: THREE.Mesh;
  level = -Infinity;
  u: U = { x: 0, y: 0, z: 1 };

  constructor(readonly solid: SpaceSolid, readonly bodyMat: THREE.Material, readonly topMat: THREE.Material) {
    this.body = new THREE.Mesh(solid.geometry, bodyMat);
    this.top = new THREE.Mesh(new THREE.BufferGeometry(), topMat);
    this.raise(6);
    this.group.add(this.body, this.top);
  }

  /** Draw order relative to the sea and the see-through shell. */
  raise(order: number) {
    this.body.renderOrder = order;
    this.top.renderOrder = order + 1;
  }

  set(u: U, level: number, full = false) {
    this.level = level;
    this.u = u;
    this.group.visible = level > -Infinity;
    // three.js keeps the side where n·p + d ≥ 0
    this.local.set(new THREE.Vector3(-u.x, -u.z, -u.y), level);
    this.top.geometry.dispose();
    this.top.geometry = full ? new THREE.BufferGeometry() : surfaceStrip(this.solid, u, level);
  }

  sync(world: THREE.Matrix4) {
    this.plane.copy(this.local).applyMatrix4(world);
  }

  dispose() {
    this.top.geometry.dispose();
    this.bodyMat.dispose();
    this.topMat.dispose();
  }
}

interface TankVisual {
  id: string;
  data: TankEntityData;
  key: string;
  group: THREE.Group;
  shell: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  edges: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  contents: Contents;
  space: SpaceGeometry;
  label: CSS2DObject;
}

export class DockScene {
  private renderer: THREE.WebGLRenderer;
  private labels: CSS2DRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, 1, 9000);
  private controls: OrbitControls;
  private env: Environment;
  private cube: HTMLElement;
  private raycaster = new THREE.Raycaster();
  private resizeObs: ResizeObserver;
  private clock = new THREE.Clock();
  private raf = 0;
  private dirty = true;
  private reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  // ship graph
  private ship = new THREE.Group();
  private shellGroup = new THREE.Group();
  private outfitGroup = new THREE.Group();
  private structureGroup = new THREE.Group();
  private linesGroup = new THREE.Group();
  private tankGroup = new THREE.Group();
  private cargoGroup = new THREE.Group();
  private floodGroup = new THREE.Group();
  private markerGroup = new THREE.Group();
  private girderGroup = new THREE.Group();
  private cutGroup = new THREE.Group();
  private ghostGroup = new THREE.Group();
  private dimGroup = new THREE.Group();
  private measureGroup = new THREE.Group();
  private propeller: THREE.Object3D | null = null;
  private radars: THREE.Object3D[] = [];

  private shape: HullShape | null = null;
  private hullData: HullEntityData | null = null;
  private vessel: VesselEntityData | null = null;
  private outfitKey = '';
  private mats: ShipMaterials = shipMaterials();
  private shellMat: THREE.MeshPhysicalMaterial;
  private deckMat = new THREE.MeshStandardMaterial({ color: 0x6b4a3f, roughness: 0.85, side: THREE.DoubleSide });
  private decalMats: THREE.MeshStandardMaterial[] = [];
  private lineMats: LineMaterial[] = [];
  private paint = {
    uDraft: { value: 7 }, uMode: { value: 0 }, uXray: { value: 0 },
    uScalar: { value: null as THREE.Texture | null }, uScalarRange: { value: new THREE.Vector2(0, 120) },
    uUp: { value: new THREE.Vector4(0, 0, 1, 7) },
  };
  private tanks = new Map<string, TankVisual>();
  private holds: { load: HoldLoad; contents: Contents }[] = [];
  private floods: { zone: FloodZone; contents: Contents }[] = [];
  private loads: HoldLoad[] = [];
  private zones: FloodZone[] = [];

  // state
  private target: WaterAttitude = { heelDeg: 0, trimDeg: 0, waterlineConstant: 7 };
  private shown: WaterAttitude = { ...this.target };
  private levelledAt: WaterAttitude | null = null;
  private layers: LayerVisibility = {
    hull: true, outfit: true, frames: true, tanks: true, cargo: true, labels: true, dims: false, water: true,
  };
  private style: HullStyle = 'solid';
  private colour: HullColour = 'paint';
  private cut: { axis: CutAxis; at: number; flip: boolean } | null = null;
  private cutPlane = new THREE.Plane();
  private halfPlane = new THREE.Plane();
  private cutStale = false;
  private selectedId: string | null = null;
  private hoverId: string | null = null;
  private measuring = false;
  private measureFrom: THREE.Vector3 | null = null;
  private tween: { t: number; p0: THREE.Vector3; p1: THREE.Vector3; q0: THREE.Vector3; q1: THREE.Vector3 } | null = null;
  private homed = false;
  /** height kept in view for overlays drawn above the ship */
  private headroom = 0;
  /** direction being auto-framed; cleared once the user moves the camera */
  private auto: THREE.Vector3 | null = null;

  // drag editing
  private gizmo: TransformControls;
  private proxy = new THREE.Object3D();
  private gizmoMode: GizmoMode = 'off';
  private dragBase: TankBox | null = null;
  private dragging = false;

  onSelect: (id: string | null) => void = () => undefined;
  /** Fired continuously while dragging, so the panel can show live values. */
  onDragPreview: (id: string, box: TankBox) => void = () => undefined;
  /** Fired once when the drag ends, to turn the change into a transaction. */
  onDragCommit: (id: string, box: TankBox) => void = () => undefined;
  onHover: (info: HoverInfo | null) => void = () => undefined;
  /** ship coordinates under the pointer */
  onCursor: (p: { x: number; y: number; z: number } | null) => void = () => undefined;

  constructor(private container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.localClippingEnabled = true;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    container.appendChild(this.renderer.domElement);
    this.labels = new CSS2DRenderer();
    this.labels.domElement.className = 'label-layer';
    container.appendChild(this.labels.domElement);

    this.camera.position.set(190, 60, 130);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.09;
    this.controls.minDistance = 6;
    this.controls.maxDistance = 900;
    this.controls.zoomToCursor = true;
    this.controls.target.set(60, 5, 0);
    this.controls.addEventListener('start', () => {
      this.tween = null;
      this.auto = null;
    });

    this.env = new Environment(this.renderer, this.scene);
    this.shellMat = this.makeShellMaterial();
    this.ship.add(
      this.shellGroup, this.outfitGroup, this.structureGroup, this.linesGroup, this.tankGroup, this.cargoGroup,
      this.floodGroup, this.markerGroup, this.girderGroup, this.cutGroup, this.ghostGroup, this.dimGroup,
      this.measureGroup, this.proxy,
    );
    this.scene.add(this.ship);
    this.env.set('day', null);
    this.renderer.toneMappingExposure = this.env.exposure;

    this.gizmo = new TransformControls(this.camera, this.renderer.domElement);
    this.gizmo.setSize(0.8);
    this.gizmo.setSpace('local');
    this.scene.add(this.gizmo.getHelper());
    this.gizmo.addEventListener('dragging-changed', (e) => {
      this.dragging = Boolean((e as unknown as { value: boolean }).value);
      this.controls.enabled = !this.dragging;
      if (!this.dragging && this.selectedId) {
        const box = this.proxyBox();
        if (box) this.onDragCommit(this.selectedId, box);
      } else if (this.dragging && this.selectedId) {
        this.dragBase = this.tankBox(this.selectedId);
      }
    });
    this.gizmo.addEventListener('objectChange', () => {
      if (!this.dragging || !this.selectedId) return;
      const box = this.proxyBox();
      if (box) this.onDragPreview(this.selectedId, box);
    });

    this.cube = this.buildViewCube();
    this.bindPointer();
    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(container);
    this.resize();
    const loop = () => {
      this.raf = requestAnimationFrame(loop);
      if (!document.hidden && container.clientWidth > 0) this.frame();
    };
    loop();
  }

  // -------------------------------------------------------------------------
  // Model
  // -------------------------------------------------------------------------

  setModel(entities: Entity[]): void {
    const vessel = entities.find((e) => e.kind === 'vessel')?.data as VesselEntityData | undefined;
    const hull = entities.find((e) => e.kind === 'hull')?.data as HullEntityData | undefined;
    if (!vessel || !hull) return;
    const comps = entities.filter((e) => e.kind === 'compartment').map((e) => e.data as CompartmentEntityData);
    const decks = entities.filter((e) => e.kind === 'deck').map((e) => e.data as DeckEntityData);
    this.vessel = vessel;

    const hullChanged = hull.geometry !== this.hullData?.geometry;
    if (hullChanged) {
      this.hullData = hull;
      this.shape = hullShape(hull);
      this.env.setHull(this.shape);
      this.buildHull();
    }
    const key = JSON.stringify([vessel.name, vessel.erections, comps, decks]);
    if (hullChanged || key !== this.outfitKey) {
      this.outfitKey = key;
      this.buildFixed(comps, decks);
    }
    this.syncTanks(entities, hullChanged);
    if (hullChanged) {
      this.setHolds(this.loads);
      this.setDamageZone(this.zones.length ? this.zones : null);
    }
    this.levelledAt = null;
    this.applyStyle();
    if (!this.homed) this.setHome();
    this.dirty = true;
  }

  private makeShellMaterial(): THREE.MeshPhysicalMaterial {
    const m = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, roughness: 0.42, metalness: 0.08, clearcoat: 0.35, clearcoatRoughness: 0.4,
      side: THREE.DoubleSide,
    });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.paint);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vShip;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvShip=position;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', /* glsl */ `#include <common>
          varying vec3 vShip; uniform float uDraft; uniform int uMode; uniform float uXray;
          uniform sampler2D uScalar; uniform vec2 uScalarRange; uniform vec4 uUp;
          float h1(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453); }
          float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
            return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y); }
          // one blue ramp for magnitude; red is reserved for "over the limit"
          vec3 ramp(float t){
            vec3 a=vec3(.003,.017,.098),b=vec3(.011,.115,.42),c=vec3(.10,.46,.79),d=vec3(.69,.87,.97);
            vec3 k=t<.35?mix(a,b,t/.35):t<.65?mix(b,c,(t-.35)/.3):mix(c,d,min(1.,(t-.65)/.3));
            return mix(k,vec3(.65,.03,.02),step(1.,t)); }`)
        .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
          {
            float z=vShip.y; float aa=max(fwidth(z),.002);
            vec3 c;
            if(uMode==0){
              vec3 anti=vec3(.33,.058,.045), boot=vec3(.018,.022,.028), top=vec3(.016,.075,.135);
              float lo=uDraft+.05, hi=uDraft+.75;
              c=mix(anti,boot,smoothstep(lo-aa,lo+aa,z)); c=mix(c,top,smoothstep(hi-aa,hi+aa,z));
              float st=smoothstep(hi-aa,hi+aa,z)*(1.-smoothstep(hi+.16-aa,hi+.16+aa,z)); c=mix(c,vec3(.72),st);
              float w=n2(vShip.xy*vec2(.35,.9))*.6+n2(vShip.xy*vec2(1.7,4.))*.4;
              c*=mix(.86,1.1,w);
              // plate seams, faded out when they would alias
              vec2 q=vec2(vShip.x/9.,z/2.4); vec2 fw=fwidth(q); vec2 g=abs(fract(q-.5)-.5)/max(fw,1e-4);
              float seam=(1.-min(min(g.x,g.y),1.))*(1.-smoothstep(.02,.12,max(fw.x,fw.y)));
              c*=1.-.32*seam;
            } else if(uMode==1){
              float t=texture2D(uScalar,vec2((vShip.x-uScalarRange.x)/(uScalarRange.y-uScalarRange.x),.5)).r;
              c=ramp(t); float k=fract(t*10.); float bw=fwidth(t*10.);
              c*=1.-.35*(1.-smoothstep(0.,bw*1.5+.0001,min(k,1.-k)));
            } else {
              float d=uUp.w-dot(uUp.xyz,vec3(vShip.x,vShip.z,vShip.y));
              if(d<0.) c=vec3(.23,.26,.3);
              else { float t=min(.99,d/max(uUp.w*1.15,1.)); c=ramp(t); float k=fract(d); float bw=fwidth(d);
                c*=1.-.35*(1.-smoothstep(0.,bw*1.5,min(k,1.-k))); }
            }
            diffuseColor.rgb=c;
          }`)
        .replace('#include <opaque_fragment>', /* glsl */ `
          if(uXray>.5){
            float ndv=abs(dot(normalize(vViewPosition),normal)); float rim=pow(1.-ndv,2.2);
            outgoingLight=mix(diffuseColor.rgb*1.5+vec3(.02,.05,.08),vec3(.5,.75,1.),rim*.8);
            diffuseColor.a=(uMode==0?.09:.42)+.62*rim;
          }
          #include <opaque_fragment>`);
    };
    return m;
  }

  private buildHull() {
    const s = this.shape!;
    clear(this.shellGroup, [this.shellMat, this.deckMat]);
    clear(this.linesGroup);
    this.decalMats = [];
    this.lineMats = [];
    this.shellMat.clippingPlanes = null;
    const shell = new THREE.Mesh(buildShell(s), this.shellMat);
    shell.name = 'shell';
    shell.castShadow = shell.receiveShadow = true;
    const deck = new THREE.Mesh(
      buildPlate(s, s.xAft, s.bow(s.depth) - 0.05, s.depth, 0, 1, (x) => s.y(x, s.depth)), this.deckMat);
    deck.name = 'deck';
    deck.receiveShadow = true;
    this.shellGroup.add(shell, deck);
    this.paint.uDraft.value = this.vessel!.principal.designDraft;
    this.buildMarks();

    // lines-plan curves on the surface
    const thin = new THREE.LineBasicMaterial({ color: 0x7fb4ff, transparent: true, opacity: 0.75 });
    const seg: number[] = [];
    const poly = (pts: [number, number, number][]) => {
      for (let i = 1; i < pts.length; i++) seg.push(...pts[i - 1], ...pts[i]);
    };
    const L = this.vessel!.principal.lpp;
    for (let i = 0; i <= 20; i++) poly(closed(cutOutline(s, 'x', Math.min(s.xFwd - 0.5, (L * i) / 20 + (i ? 0 : 0.05)))));
    for (let z = 1; z < s.depth; z += 1) poly(cutOutline(s, 'z', z));
    const half = this.vessel!.principal.beam / 2;
    for (const y of [0, 0.25, 0.5, 0.75]) for (const q of y ? [y, -y] : [0]) poly(cutOutline(s, 'y', q * half));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(seg, 3));
    this.linesGroup.add(new THREE.LineSegments(g, thin));
    const dwl = cutOutline(s, 'z', this.vessel!.principal.designDraft);
    this.linesGroup.add(this.fat(closed(dwl), 0x47d6b8, 2));
  }

  /** Name, draft scales and the load-line mark, lying on the plating. */
  private buildMarks() {
    const s = this.shape!;
    const v = this.vessel!;
    if (!s.form) return;
    const p = v.principal;
    const add = (tex: THREE.Texture, geo: THREE.BufferGeometry) => {
      const m = new THREE.MeshStandardMaterial({
        map: tex, transparent: true, roughness: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
      });
      this.decalMats.push(m);
      const o = new THREE.Mesh(geo, m);
      o.name = 'decal';
      this.shellGroup.add(o);
    };
    const name = v.name.replace(/^M\/?V\s+/i, '').toUpperCase();
    const nameTex = canvasTexture(1024, 160, (c) => {
      c.font = '700 132px "Helvetica Neue",Arial,sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = '#f2f4f5';
      c.fillText([...name].join('\u2009'), 512, 86, 1000);
    });
    const n0 = Math.ceil(p.designDraft);
    const scale = canvasTexture(256, 1024, (c) => {
      c.textBaseline = 'middle';
      c.fillStyle = '#f4f4f0';
      const px = 1024 / (n0 + 1);
      for (let i = 1; i <= n0; i++) {
        const y = 1024 - i * px;
        c.font = `700 ${Math.round(px * 0.52)}px Arial,sans-serif`;
        c.fillText(String(i), 96, y);
        c.fillRect(10, y - 4, 70, 8);
        for (const d of [2, 4, 6, 8]) c.fillRect(10, y - (px * d) / 10 - 2, 34, 5);
      }
    });
    const mid = p.lpp / 2;
    const plimsoll = canvasTexture(512, 256, (c) => {
      c.strokeStyle = c.fillStyle = '#f4f4f0';
      c.lineWidth = 11;
      c.beginPath();
      c.arc(150, 128, 62, 0, 7);
      c.stroke();
      c.fillRect(52, 122, 196, 11);
      c.fillRect(330, 40, 10, 176);
      for (const [y, t] of [[96, 'T'], [122, 'S'], [150, 'W']] as const) {
        c.fillRect(340, y, 56, 9);
        c.font = '700 34px Arial';
        c.fillText(t, 408, y + 16);
      }
      c.fillRect(278, 40, 52, 9);
    });
    for (const side of [1, -1] as const) {
      add(nameTex, buildDecal(s, side, p.lpp * 0.905, p.lpp * 0.985, p.depth - 2.2, p.depth - 0.7));
      add(scale, buildDecal(s, side, p.lpp * 0.922, p.lpp * 0.922 + 2, 0, n0 + 1));
      add(scale, buildDecal(s, side, p.lpp * 0.2, p.lpp * 0.2 + 2, 0, n0 + 1));
      add(plimsoll, buildDecal(s, side, mid - 1.4, mid + 1.4, p.designDraft + 0.95, p.designDraft + 2.35));
    }
  }

  private buildFixed(comps: CompartmentEntityData[], decks: DeckEntityData[]) {
    const s = this.shape!;
    const v = this.vessel!;
    clear(this.outfitGroup, Object.values(this.mats));
    clear(this.structureGroup, Object.values(this.mats));
    const deckhouse = v.erections ?? [];
    this.outfitGroup.add(buildOutfit(s, deckhouse, this.mats));
    this.outfitGroup.add(buildRudder(s, this.mats), buildBilgeKeels(s, this.mats));
    this.radars = [];
    this.outfitGroup.traverse((o) => o.name === 'radar' && this.radars.push(o));
    this.propeller = null;
    if (s.form) {
      const m = formLandmarks(s.form);
      this.propeller = buildPropeller(m.propD, this.mats);
      this.propeller.position.set(m.propX, m.shaftZ, 0);
      this.outfitGroup.add(this.propeller);
    }
    const bulkheads = [...new Set(comps.flatMap((c) => [c.x0, c.x1]))].sort((a, b) => a - b);
    const er = comps.find((c) => c.purpose === 'machinery');
    this.structureGroup.add(buildStructure(s, {
      bulkheads,
      tankTop: decks.map((d) => d.z).filter((z) => z < s.depth * 0.5)[0] ?? s.depth * 0.15,
      engineRoom: er ? [er.x0, er.x1] : null,
    }, this.mats));
    for (const c of comps) {
      const l = this.label(c.name, 'space-label');
      l.position.set((c.x0 + c.x1) / 2, s.depth * 0.62, 0);
      this.structureGroup.add(l);
    }
    this.buildDimensions();
  }

  private buildDimensions() {
    const s = this.shape!;
    const p = this.vessel!.principal;
    clear(this.dimGroup);
    const col = 0xffd479;
    const dim = (a: [number, number, number], b: [number, number, number], text: string) => {
      this.dimGroup.add(this.fat([a, b], col, 1.6));
      const l = this.label(text, 'dim-label');
      l.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
      this.dimGroup.add(l);
      const d = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)).normalize();
      for (const [q, k] of [[a, 1], [b, -1]] as const) {
        const c = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.4, 10), new THREE.MeshBasicMaterial({ color: col }));
        c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().multiplyScalar(-k));
        c.position.set(...q).addScaledVector(d, k * 0.7);
        this.dimGroup.add(c);
      }
    };
    const o = p.beam / 2 + 7;
    dim([0, 0, o], [p.lpp, 0, o], `Lpp ${p.lpp.toFixed(2)} m`);
    dim([s.xAft, 0, o + 5], [s.xFwd, 0, o + 5], `全長 ${(s.xFwd - s.xAft).toFixed(1)} m`);
    dim([p.lpp + 14, 0, -p.beam / 2], [p.lpp + 14, 0, p.beam / 2], `B ${p.beam.toFixed(2)} m`);
    dim([p.lpp * 0.5, 0, o - 3], [p.lpp * 0.5, p.depth, o - 3], `D ${p.depth.toFixed(2)} m`);
    dim([p.lpp * 0.3, 0, o - 3], [p.lpp * 0.3, p.designDraft, o - 3], `d ${p.designDraft.toFixed(2)} m`);
    for (const x of [0, p.lpp]) this.dimGroup.add(this.fat([[x, -1, o + 1], [x, p.depth + 3, 0]], 0x9fb3c8, 1));
  }

  // ---- tanks ----

  private syncTanks(entities: Entity[], force: boolean) {
    const s = this.shape!;
    const seen = new Set<string>();
    for (const e of entities) {
      if (e.kind !== 'tank') continue;
      const d = e.data as TankEntityData;
      seen.add(e.id);
      const key = `${d.x0},${d.x1},${d.y0},${d.y1},${d.z0},${d.z1},${d.conformal},${d.fluid.name}`;
      const old = this.tanks.get(e.id);
      if (old && !force && old.key === key) {
        old.data = d;
        continue;
      }
      if (old) this.dropTank(old);
      const solid = buildSpaceSolid(d.conformal ? s : null, boxOf(d), 0.14);
      const color = FLUID_COLORS[fluidKey(d.fluid.name)];
      const shell = new THREE.Mesh(
        solid.geometry,
        new THREE.MeshStandardMaterial({
          color, transparent: true, opacity: 0.14, roughness: 0.6, depthWrite: false, side: THREE.DoubleSide,
        }),
      );
      shell.userData.tank = e.id;
      shell.renderOrder = 7;
      const edges = new THREE.LineSegments(
        solid.edges, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.8 }));
      edges.renderOrder = 8;
      const body = new THREE.MeshStandardMaterial({
        color, roughness: 0.35, metalness: 0.05, side: THREE.DoubleSide, transparent: true, opacity: 0.88,
      });
      const top = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.22), roughness: 0.14, side: THREE.DoubleSide,
        transparent: true, opacity: 0.94,
      });
      const contents = new Contents(solid, body, top);
      const label = this.label(e.id.replace(/^tank:/, ''), 'tank-label');
      label.position.set((d.x0 + d.x1) / 2, (d.z0 + d.z1) / 2, (d.y0 + d.y1) / 2);
      const group = new THREE.Group();
      group.add(contents.group, shell, edges, label);
      this.tankGroup.add(group);
      this.tanks.set(e.id, {
        id: e.id, data: d, key, group, shell, edges, contents, label,
        space: d.conformal ? spaceGeometry(s.hull, boxOf(d)) : boxSpace(boxOf(d)),
      });
    }
    for (const t of [...this.tanks.values()]) if (!seen.has(t.id)) this.dropTank(t);
    if (!this.dragging) this.attachGizmo();
    this.highlight();
  }

  private dropTank(t: TankVisual) {
    t.contents.dispose();
    this.tankGroup.remove(t.group);
    dropLabels(t.group);
    disposeTree(t.group);
    this.tanks.delete(t.id);
  }

  /** Hold cargo; each load is levelled at its own height in the ship frame. */
  setHolds(loads: HoldLoad[]): void {
    this.loads = loads;
    if (!this.shape) return;
    clear(this.cargoGroup);
    this.holds = loads
      .filter((l) => l.level > l.z0 + 0.01)
      .map((load) => {
        const solid = buildSpaceSolid(this.shape, load, 0.3);
        const tex = noiseTexture([188, 146, 84], 70);
        const contents = new Contents(
          solid,
          new THREE.MeshStandardMaterial({ color: 0xa57c42, roughness: 0.95, side: THREE.DoubleSide }),
          new THREE.MeshStandardMaterial({ map: tex, roughness: 1, side: THREE.DoubleSide }),
        );
        contents.set({ x: 0, y: 0, z: 1 }, load.level);
        this.cargoGroup.add(contents.group);
        return { load, contents };
      });
    this.applyClipping();
    this.cutStale = true;
    this.dirty = true;
  }

  /** Flooded spaces, filled to the sea or to an explicit internal level. */
  setDamageZone(zones: FloodZone[] | null): void {
    this.zones = zones ?? [];
    if (!this.shape) return;
    clear(this.floodGroup);
    const p = this.vessel!.principal;
    this.floods = this.zones.map((zone) => {
      const box = {
        x0: Math.max(zone.x0, this.shape!.xAft + 0.05), x1: Math.min(zone.x1, this.shape!.xFwd - 0.3),
        y0: zone.y0 ?? -p.beam, y1: zone.y1 ?? p.beam, z0: zone.z0 ?? 0, z1: zone.z1 ?? p.depth,
      };
      const solid = buildSpaceSolid(this.shape, box, 0.1);
      const contents = new Contents(
        solid,
        new THREE.MeshStandardMaterial({ color: 0xc2404f, transparent: true, opacity: 0.55, roughness: 0.4, side: THREE.DoubleSide, depthWrite: false }),
        new THREE.MeshPhysicalMaterial({ color: 0xf08a92, transparent: true, opacity: 0.8, roughness: 0.12, side: THREE.DoubleSide }),
      );
      contents.raise(9);
      const edges = new THREE.LineSegments(solid.edges, new THREE.LineBasicMaterial({ color: 0xff6b7d, transparent: true }));
      edges.renderOrder = 10;
      this.floodGroup.add(contents.group, edges);
      return { zone, contents };
    });
    this.applyClipping();
    this.levelledAt = null;
    this.dirty = true;
  }

  /** Update internal flood levels without rebuilding the spaces. */
  setFloodLevels(levels: (number | null)[]): void {
    this.floods.forEach((f, i) => (f.zone = { ...f.zone, level: levels[i] ?? -Infinity }));
    this.levelledAt = null;
    this.dirty = true;
  }

  private levelContents(a: WaterAttitude) {
    const u = uOf(a);
    for (const t of this.tanks.values()) {
      const fill = Math.min(100, Math.max(0, t.data.fillPercent)) / 100;
      if (fill < 1e-4) {
        t.contents.set(u, -Infinity);
      } else if (fill > 0.9999) {
        t.contents.set(u, 1e6, true);
      } else {
        t.contents.set(u, fluidInSpace(t.space, t.space.capacity * fill, u).level);
      }
    }
    for (const f of this.floods) {
      const l = f.zone.level;
      f.contents.set(u, l === undefined ? a.waterlineConstant : (l ?? -Infinity));
    }
    this.cutStale = true;
  }

  // -------------------------------------------------------------------------
  // View state
  // -------------------------------------------------------------------------

  setVisibility(v: Partial<LayerVisibility>): void {
    Object.assign(this.layers, v);
    this.applyStyle();
  }

  setHullStyle(style: HullStyle): void {
    this.style = style;
    this.applyStyle();
  }

  setEnvironment(kind: EnvironmentKind): void {
    this.env.set(kind, this.shape);
    this.renderer.toneMappingExposure = this.env.exposure;
    this.dirty = true;
  }

  /**
   * Colour the shell by a girder quantity (utilisation along the length) or by
   * static pressure head; also raises the value as a ribbon above the deck.
   */
  setGirderOverlay(o: GirderOverlay | null): void {
    clear(this.girderGroup);
    const had = this.headroom > 0;
    this.headroom = o ? this.shape!.depth + 37 : 0;
    this.colour = o ? 'scalar' : this.colour === 'scalar' ? 'paint' : this.colour;
    if (o && o.points.length > 1) {
      const N = 512;
      const x0 = o.points[0].x;
      const x1 = o.points[o.points.length - 1].x;
      const at = (x: number, f: (p: GirderOverlay['points'][number]) => number) => {
        let i = 1;
        while (i < o.points.length - 1 && o.points[i].x < x) i++;
        const [a, b] = [o.points[i - 1], o.points[i]];
        const t = Math.min(1, Math.max(0, (x - a.x) / (b.x - a.x || 1)));
        return f(a) + (f(b) - f(a)) * t;
      };
      const d = new Uint16Array(N);
      for (let i = 0; i < N; i++) {
        d[i] = THREE.DataUtils.toHalfFloat(Math.abs(at(x0 + ((x1 - x0) * (i + 0.5)) / N, (p) => p.util)));
      }
      const tex = new THREE.DataTexture(d, N, 1, THREE.RedFormat, THREE.HalfFloatType);
      tex.magFilter = tex.minFilter = THREE.LinearFilter;
      tex.needsUpdate = true;
      this.paint.uScalar.value?.dispose();
      this.paint.uScalar.value = tex;
      this.paint.uScalarRange.value.set(x0, x1);

      const base = this.shape!.depth + 25;
      const max = Math.max(...o.points.map((p) => Math.abs(p.value)), 1e-6);
      const H = 9;
      const pos: number[] = [];
      const col: number[] = [];
      const idx: number[] = [];
      const top: [number, number, number][] = [];
      o.points.forEach((p, i) => {
        const y = base + (p.value / max) * H;
        pos.push(p.x, base, 0, p.x, y, 0);
        const c = rampColor(Math.abs(p.util));
        col.push(...c, ...c);
        top.push([p.x, y, 0]);
        if (i) idx.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i);
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      const ribbon = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
      ribbon.renderOrder = 8;
      this.girderGroup.add(
        ribbon,
        this.fat(top, 0xffffff, 2.2),
        this.fat([[x0, base, 0], [x1, base, 0]], 0x9fb3c8, 1.2),
      );
      const peak = o.points.reduce((a, b) => (Math.abs(b.value) > Math.abs(a.value) ? b : a));
      const l = this.label(
        `${o.label} ${Math.round(peak.value).toLocaleString('ja-JP')} ${o.unit} · x=${peak.x.toFixed(1)} m`, 'girder-label');
      l.position.set(peak.x, base + (peak.value / max) * H + Math.sign(peak.value || 1) * 2.4, 0);
      this.girderGroup.add(l);
    }
    this.applyStyle();
    // make room for the ribbon the first time it appears
    if (o && !had) this.frameBox(this.camera.position.clone().sub(this.controls.target).setY(38).normalize());
  }

  setPressureColour(on: boolean): void {
    this.colour = on ? 'pressure' : this.colour === 'pressure' ? 'paint' : this.colour;
    this.applyStyle();
  }

  /** Cut the ship on one axis; the cut face is outlined and its contents filled. */
  setCut(cut: { axis: CutAxis; at: number; flip?: boolean } | null): void {
    this.cut = cut ? { axis: cut.axis, at: cut.at, flip: cut.flip ?? false } : null;
    this.applyClipping();
    this.cutStale = true;
    this.applyStyle();
  }

  /** @deprecated transverse cut only; kept for callers of the old API */
  setClipX(x: number | null): void {
    this.setCut(x === null ? null : { axis: 'x', at: x });
  }

  private applyStyle() {
    const l = this.layers;
    const xray = this.style === 'xray';
    const lines = this.style === 'lines';
    const cutaway = this.style === 'cutaway';
    const m = this.shellMat;
    this.paint.uXray.value = xray ? 1 : 0;
    this.paint.uMode.value = this.colour === 'paint' ? 0 : this.colour === 'scalar' ? 1 : 2;
    if (m.transparent !== xray) {
      m.transparent = xray;
      m.depthWrite = !xray;
      m.needsUpdate = true;
    }
    for (const c of this.shellGroup.children) {
      if (c.name === 'shell') {
        c.castShadow = !xray;
        c.renderOrder = xray ? 6 : 0;
      }
      if (c.name === 'decal') c.visible = !xray && this.colour === 'paint';
      if (c.name === 'deck') c.visible = !xray;
    }
    this.shellGroup.visible = l.hull && !lines;
    this.outfitGroup.visible = l.outfit && !lines;
    this.linesGroup.visible = lines && l.hull;
    // interiors only need drawing when something lets you see them
    const open = xray || cutaway || lines || !l.hull || this.cut !== null;
    this.structureGroup.visible = l.frames && open && !lines;
    this.tankGroup.visible = l.tanks && open;
    this.cargoGroup.visible = l.cargo && open;
    this.dimGroup.visible = l.dims;
    setLabels(this.tankGroup, l.labels && this.tankGroup.visible);
    setLabels(this.structureGroup, l.labels && this.structureGroup.visible);
    setLabels(this.dimGroup, l.dims);
    this.env.setWater(l.water);
    this.env.setClarity(this.colour === 'pressure' ? 0.2 : open ? 0.5 : 0.84);
    this.applyClipping();
    this.dirty = true;
  }

  private applyClipping() {
    const user = this.cut ? [this.cutPlane] : [];
    const half = this.style === 'cutaway' ? [this.halfPlane] : [];
    const set = (m: THREE.Material, p: THREE.Plane[]) => {
      const n = m.clippingPlanes?.length ?? 0;
      m.clippingPlanes = p;
      m.clipShadows = false;
      if (n !== p.length) m.needsUpdate = true;
    };
    set(this.shellMat, [...user, ...half]);
    set(this.deckMat, [...user, ...half]);
    for (const m of this.decalMats) set(m, [...user, ...half]);
    for (const m of Object.values(this.mats)) set(m, user);
    // covers and structure on the open side go too, so the holds read
    for (const m of [this.mats.hatch, this.mats.structure, this.mats.plate]) set(m, [...user, ...half]);
    for (const t of this.tanks.values()) {
      set(t.shell.material, user);
      set(t.edges.material, user);
      set(t.contents.bodyMat, [t.contents.plane, ...user]);
      set(t.contents.topMat, user);
    }
    for (const h of this.holds) {
      set(h.contents.bodyMat, [h.contents.plane, ...user, ...half]);
      set(h.contents.topMat, [...user, ...half]);
    }
    for (const f of this.floods) {
      set(f.contents.bodyMat, [f.contents.plane, ...user]);
      set(f.contents.topMat, user);
    }
  }

  private rebuildCut() {
    this.cutStale = false;
    clear(this.cutGroup);
    if (!this.cut || !this.shape) return;
    const { axis, at } = this.cut;
    const outline = cutOutline(this.shape, axis, at);
    if (outline.length > 2) this.cutGroup.add(this.fat(closed(outline), 0xffd479, 3));
    const patch = (c: Contents, color: number) => {
      if (!c.group.visible) return;
      const g = cutPatch(c.solid, axis, at, c.u, c.level);
      if (!g) return;
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.92 }));
      m.renderOrder = 11;
      this.cutGroup.add(m);
    };
    if (this.layers.tanks) {
      for (const t of this.tanks.values()) patch(t.contents, FLUID_COLORS[fluidKey(t.data.fluid.name)]);
    }
    if (this.layers.cargo) for (const h of this.holds) patch(h.contents, 0xb68b4c);
    for (const f of this.floods) patch(f.contents, 0xd8505f);
  }

  // -------------------------------------------------------------------------
  // Attitude
  // -------------------------------------------------------------------------

  /** Level draft: the L0 assumption. */
  setDraft(draft: number): void {
    this.setWaterAttitude({ heelDeg: 0, trimDeg: 0, waterlineConstant: draft });
  }

  /** Float the ship at an attitude; `immediate` skips the easing, for replays. */
  setWaterAttitude(a: WaterAttitude, immediate = false): void {
    this.target = { ...a };
    if (immediate || !this.homed) this.shown = { ...a };
    this.dirty = true;
  }

  /** Regular beam swell of the given amplitude [m], wave number and phase. */
  setSwell(amplitude: number, k: number, phase: number): void {
    this.env.setSwell(amplitude, k, phase);
    this.dirty = true;
  }

  private stepAttitude(dt: number) {
    const k = this.reduced ? 1 : 1 - Math.exp(-dt * 5.5);
    let moving = false;
    for (const f of ['heelDeg', 'trimDeg', 'waterlineConstant'] as const) {
      const d = this.target[f] - this.shown[f];
      if (Math.abs(d) > 1e-4) {
        this.shown[f] = Math.abs(d) < 2e-3 ? this.target[f] : this.shown[f] + d * k;
        moving = true;
      }
    }
    const dock = this.env.kind === 'dock';
    const a = dock ? { heelDeg: 0, trimDeg: 0, waterlineConstant: 0 } : this.shown;
    const u = uOf(a);
    const up = new THREE.Vector3(u.x, u.z, u.y);
    const fwd = new THREE.Vector3(1, 0, 0).addScaledVector(up, -up.x).normalize();
    const side = new THREE.Vector3().crossVectors(fwd, up);
    this.ship.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(fwd, up, side).transpose());
    // keep the ship centred on the scene while the waterplane stays at Y = 0
    this.ship.position.set(0, -a.waterlineConstant, 0);
    const cx = 60;
    const mid = new THREE.Vector3(cx, 0, 0).applyQuaternion(this.ship.quaternion);
    this.ship.position.x = cx - mid.x;
    this.ship.updateMatrixWorld(true);
    this.paint.uUp.value.set(u.x, u.y, u.z, dock ? -1 : a.waterlineConstant);

    const l = this.levelledAt;
    if (!l || Math.abs(l.heelDeg - a.heelDeg) + Math.abs(l.trimDeg - a.trimDeg) + Math.abs(l.waterlineConstant - a.waterlineConstant) > 0.004) {
      this.levelContents(a);
      this.levelledAt = { ...a };
    }
    return moving;
  }

  // -------------------------------------------------------------------------
  // Overlays
  // -------------------------------------------------------------------------

  setMarkers(m: EquilibriumMarkers | null): void {
    clear(this.markerGroup);
    this.dirty = true;
    if (!m) return;
    const u = verticalInShip(m.heelDeg * DEG, m.trimDeg * DEG);
    const up = new THREE.Vector3(u.x, u.z, u.y);
    const B = new THREE.Vector3(m.b.x, m.b.z, m.b.y);
    const G = new THREE.Vector3(m.g.x, m.g.z, m.g.y);
    const ball = (p: THREE.Vector3, color: number, text: string, cls: string) => {
      const o = new THREE.Mesh(new THREE.SphereGeometry(0.55, 20, 14), new THREE.MeshBasicMaterial({ color, depthTest: false }));
      o.position.copy(p);
      o.renderOrder = 20;
      const l = this.label(text, `marker-label ${cls}`);
      l.position.copy(p).addScaledVector(up, cls === 'g' ? 1.6 : -1.6);
      this.markerGroup.add(o, l);
    };
    const arrow = (from: THREE.Vector3, dir: THREE.Vector3, len: number, color: number) => {
      const a = new THREE.ArrowHelper(dir, from, len, color, 2, 1);
      for (const c of [a.line, a.cone]) {
        (c.material as THREE.Material).depthTest = false;
        c.renderOrder = 19;
      }
      this.markerGroup.add(a);
    };
    ball(B, 0x2fd6b4, 'B 浮心', 'b');
    ball(G, 0xffb454, 'G 重心', 'g');
    arrow(B, up, 13, 0x2fd6b4);
    arrow(G, up.clone().negate(), 9, 0xffb454);
    // the lever: from G to the buoyancy line of action
    const foot = B.clone().addScaledVector(up, G.clone().sub(B).dot(up));
    if (Math.abs(m.gz) > 0.02) {
      this.markerGroup.add(this.fat([G.toArray() as [number, number, number], foot.toArray() as [number, number, number]], 0xffffff, 3, false));
      const l = this.label(`GZ ${m.gz.toFixed(3)} m`, 'marker-label gz');
      l.position.copy(foot).addScaledVector(foot.clone().sub(G).normalize(), 5);
      this.markerGroup.add(l);
    }
  }

  setGhost(tank: TankEntityData | null): void {
    clear(this.ghostGroup);
    this.dirty = true;
    if (!tank || !this.shape) return;
    const s = buildSpaceSolid(tank.conformal ? this.shape : null, boxOf(tank), 0.05);
    this.ghostGroup.add(
      new THREE.Mesh(s.geometry, new THREE.MeshBasicMaterial({ color: 0xffd479, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide })),
      new THREE.LineSegments(s.edges, new THREE.LineBasicMaterial({ color: 0xffd479 })),
    );
  }

  setSelected(id: string | null): void {
    this.selectedId = id;
    this.attachGizmo();
    this.highlight();
    this.dirty = true;
  }

  private highlight() {
    for (const t of this.tanks.values()) {
      const sel = t.id === this.selectedId;
      const hov = t.id === this.hoverId;
      t.shell.material.opacity = sel ? 0.34 : hov ? 0.26 : 0.14;
      t.edges.material.color.set(sel ? 0xffffff : FLUID_COLORS[fluidKey(t.data.fluid.name)]);
      t.edges.material.opacity = sel ? 1 : 0.8;
      t.label.element.classList.toggle('on', sel);
    }
    this.dirty = true;
  }

  // ---- measuring ----

  setMeasuring(on: boolean): void {
    this.measuring = on;
    this.measureFrom = null;
    clear(this.measureGroup);
    this.renderer.domElement.style.cursor = on ? 'crosshair' : '';
    this.dirty = true;
  }

  private measureClick(p: THREE.Vector3) {
    if (!this.measureFrom) {
      clear(this.measureGroup);
      this.measureFrom = p;
      this.measureGroup.add(this.dot(p));
      return;
    }
    const a = this.measureFrom;
    this.measureFrom = null;
    const t = (v: THREE.Vector3) => v.toArray() as [number, number, number];
    this.measureGroup.add(this.dot(p), this.fat([t(a), t(p)], 0xffe08a, 2.5, false));
    const d = p.clone().sub(a);
    const l = this.label(
      `${d.length().toFixed(3)} m  (Δx ${d.x.toFixed(2)} · Δy ${d.z.toFixed(2)} · Δz ${d.y.toFixed(2)})`, 'measure-label');
    l.position.copy(a).lerp(p, 0.5);
    this.measureGroup.add(l);
  }

  private dot(p: THREE.Vector3) {
    const o = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 10), new THREE.MeshBasicMaterial({ color: 0xffe08a, depthTest: false }));
    o.position.copy(p);
    o.renderOrder = 21;
    return o;
  }

  // -------------------------------------------------------------------------
  // Drag editing
  // -------------------------------------------------------------------------

  setGizmoMode(mode: GizmoMode): void {
    this.gizmoMode = mode;
    this.attachGizmo();
    this.dirty = true;
  }

  resetDrag(): void {
    this.setGhost(null);
    this.attachGizmo();
  }

  tankBox(id: string): TankBox | null {
    const t = this.tanks.get(id);
    return t ? boxOf(t.data) : null;
  }

  private attachGizmo() {
    const b = this.selectedId ? this.tankBox(this.selectedId) : null;
    if (!b || this.gizmoMode === 'off') {
      this.gizmo.detach();
      return;
    }
    this.proxy.position.set((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, (b.y0 + b.y1) / 2);
    this.proxy.scale.set(1, 1, 1);
    this.dragBase = b;
    this.gizmo.setMode(this.gizmoMode === 'scale' ? 'scale' : 'translate');
    this.gizmo.setTranslationSnap(0.1);
    this.gizmo.attach(this.proxy);
  }

  private proxyBox(): TankBox | null {
    const b = this.dragBase;
    if (!b) return null;
    const p = this.proxy.position;
    const s = this.proxy.scale;
    const r = (v: number) => Math.round(v * 10) / 10;
    const h = [(b.x1 - b.x0) / 2 * Math.abs(s.x), (b.z1 - b.z0) / 2 * Math.abs(s.y), (b.y1 - b.y0) / 2 * Math.abs(s.z)];
    return {
      x0: r(p.x - h[0]), x1: r(p.x + h[0]), y0: r(p.z - h[2]), y1: r(p.z + h[2]), z0: r(p.y - h[1]), z1: r(p.y + h[1]),
    };
  }

  // -------------------------------------------------------------------------
  // Camera
  // -------------------------------------------------------------------------

  setView(view: ViewPreset): void {
    const s = this.shape;
    if (!s) return;
    const p = new THREE.Vector3();
    if (view === 'bridge') {
      const b = this.vessel?.erections?.find((e) => e.id === 'erection:bridge');
      const [bx, bz] = b ? [b.x1 + 1.2, b.z1 - 0.9] : [s.xAft + (s.xFwd - s.xAft) * 0.2, s.depth + 14];
      // from the starboard side of the bridge, clear of the cranes
      const w = (x: number, z: number, y: number) => new THREE.Vector3(x, z, y).applyMatrix4(this.ship.matrixWorld);
      this.flyTo(w(bx, bz, 5.5), w(s.xFwd, s.depth - 2, 3));
      return;
    }
    const DIR: Record<Exclude<ViewPreset, 'bridge'>, [number, number, number]> = {
      iso: [0.66, 0.27, 0.7], quarter: [-0.7, 0.24, 0.66], side: [0, 0, 1], port: [0, 0, -1],
      front: [1, 0, 0], aft: [-1, 0, 0], top: [0, 1, 0.0001], bottom: [0, -1, 0.0001],
    };
    p.set(...DIR[view]).normalize();
    this.frameBox(p);
  }

  /** Stand off along `dir` so the whole ship fills the view, then centre it. */
  private frameBox(dir: THREE.Vector3) {
    const s = this.shape!;
    const er = this.vessel?.erections ?? [];
    const top = Math.max(s.depth + 2, this.headroom, ...er.map((e) => e.z1 + (e.id.includes('bridge') ? 8 : 0)));
    const half = Math.max(this.vessel!.principal.beam / 2, 4);
    const pts: THREE.Vector3[] = [];
    // the masts stand aft, so the box is tall only there
    for (const [x, z] of [[s.xAft, 0], [s.xFwd, 0], [s.xAft, top], [s.xAft + (s.xFwd - s.xAft) * 0.25, top], [s.xFwd, Math.max(s.depth + 10, this.headroom)]]) {
      for (const y of [-half, half]) pts.push(new THREE.Vector3(x, z, y).applyMatrix4(this.ship.matrixWorld));
    }
    const cam = this.camera.clone();
    const c = new THREE.Box3().setFromPoints(pts).getCenter(new THREE.Vector3());
    cam.position.copy(c).add(dir);
    cam.lookAt(c);
    cam.updateMatrixWorld(true);
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
    const ty = Math.tan((cam.fov * DEG) / 2);
    const tx = ty * cam.aspect;
    let d = 0;
    for (let i = 0; i < 12; i++) {
      const q = pts.map((p) => {
        const v = p.clone().sub(c);
        return [v.dot(right), v.dot(up), v.dot(dir)];
      });
      // smallest stand-off at which every corner is inside the margins
      d = Math.max(...q.map(([a, b, w]) => w + Math.max(Math.abs(a) / (0.92 * tx), Math.abs(b) / (0.84 * ty))));
      const nx = q.map(([a, , w]) => a / (d - w));
      const ny = q.map(([, b, w]) => b / (d - w));
      c.addScaledVector(right, ((Math.min(...nx) + Math.max(...nx)) / 2) * d * 0.8);
      c.addScaledVector(up, ((Math.min(...ny) + Math.max(...ny)) / 2) * d * 0.8);
    }
    this.flyTo(c.clone().addScaledVector(dir, d), c);
    this.auto = dir.clone();
  }

  focusTank(id: string): void {
    const t = this.tanks.get(id);
    if (!t) return;
    const b = t.data;
    const c = new THREE.Vector3((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, (b.y0 + b.y1) / 2).applyMatrix4(this.ship.matrixWorld);
    const size = Math.max(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0, 12);
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    dir.y = Math.max(dir.y, 0.32);
    this.flyTo(c.clone().addScaledVector(dir.normalize(), size * 3.4), c);
  }

  setHome(): void {
    if (!this.shape) return;
    this.stepAttitude(1);
    this.setView('iso');
    if (!this.homed && this.tween) {
      this.camera.position.copy(this.tween.p1);
      this.controls.target.copy(this.tween.q1);
      this.tween = null;
    }
    this.homed = true;
  }

  setAutoRotate(on: boolean): void {
    this.controls.autoRotate = on;
    this.controls.autoRotateSpeed = 0.9;
  }

  private flyTo(p: THREE.Vector3, q: THREE.Vector3) {
    this.auto = null;
    this.tween = { t: 0, p0: this.camera.position.clone(), p1: p, q0: this.controls.target.clone(), q1: q };
    if (this.reduced) this.tween.t = 1;
    this.dirty = true;
  }

  /** PNG of the view; `whole` frames the entire ship for the shot only. */
  snapshot(whole = false): string {
    const keep = { p: this.camera.position.clone(), q: this.controls.target.clone(), tween: this.tween, auto: this.auto };
    if (whole && this.shape) {
      this.frameBox(new THREE.Vector3(0.66, 0.27, 0.7).normalize());
      const t = this.tween as { p1: THREE.Vector3; q1: THREE.Vector3 } | null;
      if (t) {
        this.camera.position.copy(t.p1);
        this.controls.target.copy(t.q1);
      }
      this.tween = null;
    }
    this.frame(true);
    const url = this.renderer.domElement.toDataURL('image/png');
    if (whole) {
      this.camera.position.copy(keep.p);
      this.controls.target.copy(keep.q);
      this.tween = keep.tween;
      this.auto = keep.auto;
      this.dirty = true;
    }
    return url;
  }

  resize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.labels.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    for (const m of this.lineMats) m.resolution.set(w, h);
    if (this.auto && this.shape) {
      this.frameBox(this.auto.clone());
      this.camera.position.copy(this.tween!.p1);
      this.controls.target.copy(this.tween!.q1);
      this.tween = null;
    }
    this.dirty = true;
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.resizeObs.disconnect();
    // r169: TransformControls.dispose() calls traverse on a non-Object3D and throws
    this.gizmo.detach();
    this.gizmo.disconnect();
    disposeTree(this.gizmo.getHelper());
    this.controls.dispose();
    for (const t of this.tanks.values()) t.contents.dispose();
    disposeTree(this.ship);
    this.env.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.labels.domElement.remove();
    this.cube.remove();
  }

  // -------------------------------------------------------------------------
  // Frame
  // -------------------------------------------------------------------------

  private frame(force = false) {
    const dt = Math.min(0.1, this.clock.getDelta());
    if (this.tween) {
      const w = this.tween;
      w.t = Math.min(1, w.t + dt / 0.9);
      const e = w.t < 0.5 ? 4 * w.t ** 3 : 1 - (-2 * w.t + 2) ** 3 / 2;
      this.controls.target.lerpVectors(w.q0, w.q1, e);
      // move along an arc, so opposite views do not fly through the ship
      const a = w.p0.clone().sub(w.q0);
      const b = w.p1.clone().sub(w.q1);
      const r = a.length() + (b.length() - a.length()) * e;
      const d = a.normalize().lerp(b.normalize(), e);
      if (d.lengthSq() < 0.02) d.add(new THREE.Vector3(0, 0.3, 0.3));
      this.camera.position.copy(this.controls.target).addScaledVector(d.normalize(), r);
      if (w.t >= 1) {
        this.camera.position.copy(w.p1);
        this.tween = null;
      }
      this.dirty = true;
    }
    if (this.controls.update(dt)) this.dirty = true;
    if (this.stepAttitude(dt)) this.dirty = true;
    const afloat = this.env.kind === 'day' || this.env.kind === 'dusk';
    const live = afloat && this.layers.water && !this.reduced;
    if (!live && !this.dirty && !force) return;
    this.dirty = false;

    const time = this.clock.elapsedTime;
    if (live) {
      if (this.propeller) this.propeller.rotation.x -= dt * 5;
      for (const r of this.radars) r.rotation.y += dt * 2.2;
    }
    this.syncPlanes();
    if (this.cutStale) this.rebuildCut();
    this.env.setCut(this.cut ? this.cutPlane : null);
    this.env.update(time, this.ship, this.camera);
    this.renderer.render(this.scene, this.camera);
    this.labels.render(this.scene, this.camera);
    this.turnCube();
  }

  private syncPlanes() {
    const w = this.ship.matrixWorld;
    for (const t of this.tanks.values()) t.contents.sync(w);
    for (const h of this.holds) h.contents.sync(w);
    for (const f of this.floods) f.contents.sync(w);
    if (this.cut) {
      const { axis, at, flip } = this.cut;
      const n = new THREE.Vector3(axis === 'x' ? -1 : 0, axis === 'z' ? -1 : 0, axis === 'y' ? -1 : 0);
      if (flip) n.negate();
      this.cutPlane.set(n, flip ? -at : at).applyMatrix4(w);
    }
    // open the side facing the camera
    const local = this.ship.worldToLocal(this.camera.position.clone());
    const open = local.z >= 0 ? 1 : -1;
    this.halfPlane.set(new THREE.Vector3(0, 0, -open), 0.02).applyMatrix4(w);
  }

  // -------------------------------------------------------------------------
  // Pointer
  // -------------------------------------------------------------------------

  private bindPointer() {
    const el = this.renderer.domElement;
    let down: [number, number] | null = null;
    let last = 0;
    const ray = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      this.raycaster.setFromCamera(
        new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera);
      return { px: e.clientX - r.left, py: e.clientY - r.top };
    };
    el.addEventListener('pointerdown', (e) => (down = [e.clientX, e.clientY]));
    el.addEventListener('pointerup', (e) => {
      const moved = down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5;
      down = null;
      if (moved || this.dragging) return;
      ray(e);
      if (this.measuring) {
        const h = this.surfaceHit();
        if (h) this.measureClick(this.ship.worldToLocal(h.point.clone()));
        this.dirty = true;
        return;
      }
      this.onSelect(this.tankHit());
    });
    el.addEventListener('pointermove', (e) => {
      const now = performance.now();
      if (now - last < 45 || e.buttons) return;
      last = now;
      const { px, py } = ray(e);
      const id = this.measuring ? null : this.tankHit();
      if (id !== this.hoverId) {
        this.hoverId = id;
        this.highlight();
      }
      if (!this.measuring) el.style.cursor = id ? 'pointer' : '';
      const t = id ? this.tanks.get(id) : null;
      this.onHover(t ? {
        text: t.data.name,
        sub: `${t.data.fillPercent.toFixed(0)}% · ${((t.space.capacity * t.data.fillPercent) / 100).toFixed(0)} / ${t.space.capacity.toFixed(0)} m³`,
        x: px, y: py,
      } : null);
      const h = this.surfaceHit();
      const p = h ? this.ship.worldToLocal(h.point.clone()) : null;
      this.onCursor(p ? { x: p.x, y: p.z, z: p.y } : null);
    });
    el.addEventListener('pointerleave', () => {
      this.hoverId = null;
      this.highlight();
      this.onHover(null);
      this.onCursor(null);
    });
  }

  private kept(p: THREE.Vector3): boolean {
    if (this.cut && this.cutPlane.distanceToPoint(p) < -0.01) return false;
    return !(this.style === 'cutaway' && this.halfPlane.distanceToPoint(p) < -0.01);
  }

  private tankHit(): string | null {
    if (!this.tankGroup.visible) return null;
    const hits = this.raycaster.intersectObjects([...this.tanks.values()].map((t) => t.shell), false);
    const h = hits.find((q) => !this.cut || this.cutPlane.distanceToPoint(q.point) > -0.01);
    return (h?.object.userData.tank as string) ?? null;
  }

  private surfaceHit(): THREE.Intersection | null {
    const objs: THREE.Object3D[] = [];
    if (this.shellGroup.visible) objs.push(...this.shellGroup.children.filter((c) => c.name === 'shell' || (c.name === 'deck' && c.visible)));
    if (this.tankGroup.visible) objs.push(...[...this.tanks.values()].map((t) => t.shell));
    return this.raycaster.intersectObjects(objs, false).find((h) => this.kept(h.point)) ?? null;
  }

  // -------------------------------------------------------------------------
  // Small builders
  // -------------------------------------------------------------------------

  private label(text: string, cls: string): CSS2DObject {
    const el = document.createElement('div');
    el.className = cls;
    el.textContent = text;
    return new CSS2DObject(el);
  }

  private fat(pts: [number, number, number][], color: number, width: number, depth = true): Line2 {
    const g = new LineGeometry();
    g.setPositions(pts.flat());
    const m = new LineMaterial({ color, linewidth: width, depthTest: depth, transparent: true });
    m.resolution.set(this.container.clientWidth || 800, this.container.clientHeight || 600);
    this.lineMats = this.lineMats.filter((q) => !q.userData.dead);
    m.addEventListener('dispose', () => (m.userData.dead = true));
    this.lineMats.push(m);
    const l = new Line2(g, m);
    l.renderOrder = depth ? 12 : 19;
    return l;
  }

  /** A cube of named faces that turns with the camera; clicking flies there. */
  private buildViewCube(): HTMLElement {
    const root = document.createElement('div');
    root.className = 'viewcube';
    const inner = document.createElement('div');
    inner.className = 'viewcube-in';
    const faces: [ViewPreset, string, string][] = [
      ['front', '船首', 'rotateY(90deg)'], ['aft', '船尾', 'rotateY(-90deg)'], ['side', '右舷', ''],
      ['port', '左舷', 'rotateY(180deg)'], ['top', '平面', 'rotateX(90deg)'], ['bottom', '船底', 'rotateX(-90deg)'],
    ];
    for (const [view, text, t] of faces) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.setAttribute('aria-label', `${text}から見る`);
      b.style.transform = `${t} translateZ(28px)`;
      b.addEventListener('click', () => this.setView(view));
      inner.appendChild(b);
    }
    root.appendChild(inner);
    this.container.appendChild(root);
    return root;
  }

  private turnCube() {
    const e = this.camera.matrixWorldInverse.elements;
    const f = (v: number) => v.toFixed(5);
    // CSS y runs down, so the second row and column change sign
    (this.cube.firstChild as HTMLElement).style.transform =
      `matrix3d(${f(e[0])},${f(-e[1])},${f(e[2])},0,${f(-e[4])},${f(e[5])},${f(-e[6])},0,${f(e[8])},${f(-e[9])},${f(e[10])},0,0,0,0,1)`;
  }
}

// ---------------------------------------------------------------------------

const closed = <T,>(p: T[]): T[] => (p.length ? [...p, p[0]] : p);

/** Same scale as the shell shader. */
function rampColor(t: number): [number, number, number] {
  if (t >= 1) return [0.65, 0.03, 0.02];
  const s: [number, [number, number, number]][] = [
    [0, [0.003, 0.017, 0.098]], [0.35, [0.011, 0.115, 0.42]], [0.65, [0.1, 0.46, 0.79]], [0.95, [0.69, 0.87, 0.97]], [1, [0.69, 0.87, 0.97]],
  ];
  const i = s.findIndex(([k]) => k > t);
  const [[k0, a], [k1, b]] = [s[i - 1], s[i]];
  const f = (t - k0) / (k1 - k0);
  return [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * f) as [number, number, number];
}

function dropLabels(g: THREE.Object3D) {
  g.traverse((o) => o instanceof CSS2DObject && o.element.remove());
}

function setLabels(g: THREE.Object3D, on: boolean) {
  g.traverse((o) => {
    if (o instanceof CSS2DObject) o.visible = on;
  });
}

/** Empty a group, releasing GPU resources except the shared materials. */
function clear(g: THREE.Group, keep: THREE.Material[] = []) {
  dropLabels(g);
  const shared = new Set(keep);
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose();
    for (const q of m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : []) {
      if (shared.has(q)) continue;
      const map = (q as THREE.MeshStandardMaterial).map;
      map?.dispose();
      q.dispose();
    }
  });
  g.clear();
}

function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
