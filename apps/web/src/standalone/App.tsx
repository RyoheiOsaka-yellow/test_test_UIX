import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  bendingDistribution, checkEnvelope, computeHydrostatics, shearDistribution, simulateRoll, tankState,
  type EquilibriumState, type FloodingResult, type KnCurve, type L1Result, type ShipFormParams, type StrengthResult,
  type SubdivisionResult, type TankEntityData, type WeatherResult,
} from '@dock/shared';
import {
  DockScene, fluidKey, type CutAxis, type EnvironmentKind, type FloodZone, type GizmoMode, type HoverInfo,
  type HullStyle, type LayerVisibility, type TankBox, type ViewPreset,
} from '../scene.js';
import {
  breachableTanks, cargoWeightsOf, envelopeIssues, floatingState, grainHoldsOf, hasAsymmetricZone, initialModel,
  inspectHeel, ruleDefaults, runDamage, runFreeboardCalc, runGrain, runKnCurves, runL0, runPowering, runStability,
  runStrengthCalc, runSubdivision, runTransient, runWeather, stowOf, withCrossFlooding, withForm, withTank,
  zonesForSpaces, type CargoLoads, type Model,
} from './store.js';
import { GrainCard, SubdivisionCard, TransientChart } from './regPanels.js';
import {
  applyCondition, cargoMass, evaluateCondition, loadSavedConditions, persistConditions, presetConditions,
  snapshotCondition, type ConditionRow, type LoadingCondition,
} from './conditions.js';
import { DisplacementChart, GzChart, StatTile, fmt, hydroTiles } from './charts.js';
import { BodyPlan, ProfileAndPlan, computeLines } from './lines.js';
import { HydroTable, LoadingTable, hydroRows } from './tables.js';
import { GzOverlay, KnChart, StrengthCharts, WeatherFigure } from './advanced.js';
import { ComparisonTable, ConditionManager } from './conditionsPanel.js';
import { FreeboardBreakdown, LoadLineMark } from './freeboardPanel.js';
import { FormDetail, FormEditor } from './formPanel.js';
import { PropulsionDetail, PropulsionRail } from './propulsionPanel.js';
import { RollCard, type RollSettings } from './rollPanel.js';
import { ReportDoc } from './report.js';
import { csvBlob, embedded, findSaver, host, reportHtml, type Saver } from './exporter.js';

type Module =
  | 'form' | 'design' | 'lines' | 'hydro' | 'stability' | 'roll' | 'strength' | 'damage' | 'freeboard'
  | 'propulsion' | 'loading' | 'report';

const GROUPS: { label: string; items: { id: Module; label: string }[] }[] = [
  { label: '設計', items: [{ id: 'form', label: '船型' }, { id: 'design', label: '区画・タンク' }, { id: 'lines', label: '線図' }] },
  { label: '積付', items: [{ id: 'loading', label: '積付条件' }] },
  {
    label: '性能', items: [
      { id: 'hydro', label: '静水性能' }, { id: 'stability', label: '復原性' }, { id: 'roll', label: '横揺れ' },
      { id: 'strength', label: '縦強度' }, { id: 'propulsion', label: '推進性能' },
    ],
  },
  { label: '規則', items: [{ id: 'damage', label: '損傷時' }, { id: 'freeboard', label: '乾舷' }] },
  { label: '文書', items: [{ id: 'report', label: '計算書' }] },
];
const MODULES = GROUPS.flatMap((g) => g.items);

const STYLES: { id: HullStyle; label: string }[] = [
  { id: 'solid', label: '外観' }, { id: 'xray', label: '透視' }, { id: 'cutaway', label: '断ち割り' }, { id: 'lines', label: '線' },
];
const ENVS: { id: EnvironmentKind; label: string }[] = [
  { id: 'day', label: '海上' }, { id: 'dusk', label: '夕景' }, { id: 'dock', label: 'ドック' }, { id: 'studio', label: '暗室' },
];
const VIEWS: { id: ViewPreset; label: string }[] = [
  { id: 'iso', label: '船首斜め' }, { id: 'quarter', label: '船尾斜め' }, { id: 'side', label: '右舷' }, { id: 'port', label: '左舷' },
  { id: 'front', label: '船首' }, { id: 'aft', label: '船尾' }, { id: 'top', label: '平面' }, { id: 'bottom', label: '船底' },
  { id: 'bridge', label: '船橋から' },
];
const LAYER_DEFS: { key: keyof LayerVisibility; label: string }[] = [
  { key: 'hull', label: '船殻' }, { key: 'outfit', label: '艤装' }, { key: 'frames', label: '内部構造' }, { key: 'tanks', label: 'タンク' },
  { key: 'cargo', label: '貨物' }, { key: 'labels', label: '名札' }, { key: 'dims', label: '寸法' }, { key: 'water', label: '水面' },
];

type Look = { style: HullStyle; env: EnvironmentKind };
/** what each task needs to see first; the user's own choice then sticks per module */
const LOOKS: Partial<Record<Module, Look>> = {
  form: { style: 'solid', env: 'dock' },
  design: { style: 'cutaway', env: 'day' },
  loading: { style: 'cutaway', env: 'day' },
  stability: { style: 'xray', env: 'day' },
  strength: { style: 'solid', env: 'day' },
  damage: { style: 'xray', env: 'day' },
};

const FLUID_LABEL: Record<string, string> = { ballast: 'バラスト水', fuel: '燃料油', fresh: '清水', other: 'その他' };

interface Design { model: Model; cargo: CargoLoads; condId: string | null }

function startDesign(): Design {
  const m = initialModel();
  const c = presetConditions(m)[0];
  return { model: applyCondition(m, c), cargo: c.cargo, condId: c.id };
}

interface Results { stability: L1Result; weather: WeatherResult; strength: StrengthResult }

/** Everything a page reload would otherwise lose, as plain JSON. */
interface Saved {
  form?: ShipFormParams; tanks?: Record<string, Partial<TankEntityData>>; cargo?: CargoLoads; condId?: string | null; module?: Module;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const reportRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<DockScene | null>(null);

  const [module, setModuleRaw] = useState<Module>('loading');
  const [design, setDesign] = useState<Design>(startDesign);
  const { model, cargo } = design;
  const designRef = useRef(design);
  const history = useRef({ undo: [] as Design[], redo: [] as Design[], tag: '', at: 0 });
  const [, bump] = useState(0);
  const baseline = useRef(initialModel());

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [gizmoMode, setGizmoMode] = useState<GizmoMode>('off');
  const [layers, setLayers] = useState<LayerVisibility>({
    hull: true, outfit: true, frames: true, tanks: true, cargo: true, labels: false, dims: false, water: true,
  });
  const [looks, setLooks] = useState(LOOKS);
  const look: Look = looks[module] ?? { style: 'solid', env: 'day' };
  const [cut, setCut] = useState<{ on: boolean; axis: CutAxis; at: Record<CutAxis, number>; flip: boolean }>({
    on: false, axis: 'x', at: { x: 48, y: 0, z: 5 }, flip: false,
  });
  const [measuring, setMeasuring] = useState(false);
  const [turning, setTurning] = useState(false);
  const [hover, setHover] = useState<HoverInfo | null>(null);
  const [cursor, setCursor] = useState<{ x: number; y: number; z: number } | null>(null);
  const [issue, setIssue] = useState<string | null>(null);
  const [dockH, setDockH] = useState(300);
  const [dockOpen, setDockOpen] = useState(true);
  const [treeOpen, setTreeOpen] = useState(() => window.innerWidth > 900);
  const [saver, setSaver] = useState<Saver | null>(null);
  const [shot, setShot] = useState<string | null>(null);

  const [draft, setDraft] = useState(7);
  const [results, setResults] = useState<Results | null>(null);
  const [stale, setStale] = useState(true);
  const [inspect, setInspect] = useState<number | null>(null);
  const [kn, setKn] = useState<KnCurve[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [girder, setGirder] = useState<'moment' | 'shear'>('moment');
  const [pressure, setPressure] = useState(false);

  const [dmgSel, setDmgSel] = useState<string[]>(['comp:CH1']);
  const [dmgMu, setDmgMu] = useState(0.7);
  const [crossFlood, setCrossFlood] = useState(true);
  const [dmg, setDmg] = useState<{ result: L1Result; pre: L1Result | null } | null>(null);
  const [perms, setPerms] = useState(() => permsOf(design.model));
  const [conditions, setConditions] = useState<LoadingCondition[]>(() => [
    ...presetConditions(design.model), ...loadSavedConditions(design.model),
  ]);
  const [storageOk, setStorageOk] = useState(true);
  const [cmpRows, setCmpRows] = useState<ConditionRow[] | null>(null);
  const [partly, setPartly] = useState<string[]>([]);
  const [grainSf, setGrainSf] = useState(1.3);
  const [subResult, setSubResult] = useState<SubdivisionResult | null>(null);
  const [tr, setTr] = useState({ tankId: 'tank:WB2.S', area: 0.5, duct: true, ductArea: 0.3 });
  const [trResult, setTrResult] = useState<FloodingResult | null>(null);
  const [speed, setSpeed] = useState(14);
  const [propDraft, setPropDraft] = useState(7);
  const [margin, setMargin] = useState(15);
  const [roll, setRoll] = useState<RollSettings>({ height: 2.5, period: 9, wind: 0.03, damping: 0.05, gmVar: 0 });

  const [replay, setReplay] = useState<{ kind: 'flood' | 'roll'; on: boolean } | null>(null);
  const [replayT, setReplayT] = useState(0);
  const clock = useRef(0);

  const weights = useMemo(() => cargoWeightsOf(model, cargo), [model, cargo]);
  const stow = useMemo(() => stowOf(model, cargo), [model, cargo]);
  const p = model.vessel.principal;

  // ---- design edits with undo ----------------------------------------------

  const put = useCallback((next: Design) => {
    designRef.current = next;
    setDesign(next);
  }, []);

  /** Apply an edit; consecutive edits with one tag (a slider drag) undo as one. */
  const edit = useCallback((tag: string, fn: (d: Design) => Design) => {
    const cur = designRef.current;
    const next = fn(cur);
    if (next === cur) return;
    const h = history.current;
    const now = performance.now();
    if (tag !== h.tag || now - h.at > 1200) h.undo = [...h.undo.slice(-59), cur];
    h.tag = tag;
    h.at = now;
    h.redo = [];
    put(next);
    setIssue(null);
  }, [put]);

  const step = useCallback((dir: 'undo' | 'redo') => {
    const h = history.current;
    const from = h[dir];
    const d = from[from.length - 1];
    if (!d) return;
    h[dir] = from.slice(0, -1);
    const other = dir === 'undo' ? 'redo' : 'undo';
    h[other] = [...h[other], designRef.current];
    h.tag = '';
    put(d);
    bump((n) => n + 1);
  }, [put]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return;
      const t = e.target as HTMLElement;
      if (t.tagName === 'INPUT' && (t as HTMLInputElement).type !== 'range') return;
      e.preventDefault();
      step(e.shiftKey ? 'redo' : 'undo');
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [step]);

  const patchTank = useCallback((id: string, patch: Partial<TankEntityData>, tag?: string): boolean => {
    const cur = designRef.current.model;
    const tank = cur.tanks.find((t) => t.id === id);
    if (!tank) return false;
    const problems = envelopeIssues(cur.vessel, { ...tank.data, ...patch });
    if (problems.length) {
      setIssue(`${id.replace(/^tank:/, '')} は船体の外に出ます — ${problems[0].message}`);
      return false;
    }
    edit(tag ?? `tank:${id}:${Object.keys(patch).join()}`, (d) => ({ ...d, model: withTank(d.model, id, patch), condId: null }));
    return true;
  }, [edit]);

  const setHold = (id: string, patch: Partial<{ mass: number; sf: number }>) =>
    edit(`hold:${id}`, (d) => ({
      ...d, condId: null, cargo: { ...d.cargo, [id]: { ...(d.cargo[id] ?? { mass: 0, sf: 1.3 }), ...patch } },
    }));

  const changeForm = useCallback((form: ShipFormParams) => {
    try {
      edit('form', (d) => ({ ...d, model: withForm(d.model, form) }));
    } catch (e) {
      setIssue(msg(e));
    }
  }, [edit]);

  // hull-dependent defaults follow the hull, not every tank edit
  const hullKey = model.hull.geometry;
  useEffect(() => {
    setPerms(permsOf(model));
    setKn(null);
    setPropDraft((v) => Math.min(v, p.depth - 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hullKey]);

  // ---- live analysis -------------------------------------------------------

  const floating: EquilibriumState | null = useMemo(() => floatingState(model, weights), [model, weights]);

  useEffect(() => {
    setStale(true);
    setDmg(null);
    setCmpRows(null);
    setSubResult(null);
    setTrResult(null);
    setReplay((r) => (r?.kind === 'flood' ? null : r));
    const id = window.setTimeout(() => {
      try {
        const stability = runStability(model, weights);
        setResults({ stability, weather: runWeather(model, stability), strength: runStrengthCalc(model, weights) });
      } catch (e) {
        setResults(null);
        setIssue(msg(e));
      }
      setStale(false);
    }, 170);
    return () => window.clearTimeout(id);
  }, [model, weights]);

  const { stability = null, weather = null, strength = null } = results ?? {};
  const freeboard = useMemo(() => {
    try {
      return runFreeboardCalc(model);
    } catch {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hullKey]);
  const l0 = useMemo(() => runL0(model, draft), [model, draft]);
  const envelope = useMemo(
    () => strength && checkEnvelope(strength.stations, p.lpp, perms.permHog, perms.permSag, perms.permShear),
    [strength, perms, p.lpp]);
  const util = envelope ? Math.max(envelope.saggingUtil, envelope.hoggingUtil, envelope.shearUtil) : 0;
  const grain = useMemo(
    () => (stability ? runGrain(model, stability, cargo, partly, grainSf) : null), [model, stability, cargo, partly, grainSf]);
  const dispCurve = useMemo(() => Array.from({ length: 28 }, (_, i) => {
    const t = (p.depth * (i + 1)) / 28;
    return {
      t, disp: computeHydrostatics(model.hull.geometry, { draft: t, rhoWater: model.vessel.rhoWater, kg: 7 }, { lpp: p.lpp, beam: p.beam }).displacement,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [hullKey]);
  const lines = useMemo(() => computeLines(model.hull.geometry, p), [hullKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const curve = useMemo(
    () => (module === 'propulsion' ? runPowering(model, propDraft, Array.from({ length: 21 }, (_, i) => 8 + i * 0.5)) : []),
    [module, hullKey, propDraft]); // eslint-disable-line react-hooks/exhaustive-deps
  const point = useMemo(() => {
    if (module !== 'propulsion') return null;
    return runPowering(model, propDraft, [speed])[0] ?? null;
  }, [module, hullKey, propDraft, speed]); // eslint-disable-line react-hooks/exhaustive-deps

  const rollResult = useMemo(() => {
    if (!stability || module !== 'roll') return null;
    const e = stability.equilibrium;
    const base = {
      gz: stability.gz, gm: stability.gm0, beam: p.beam, draft: e.draftMean, lwl: p.lpp, waveHeight: roll.height,
      wavePeriod: roll.period, slopeCoefficient: 0.75, damping: roll.damping, windLever: roll.wind, initialHeelDeg: 2,
    };
    const T = simulateRoll({ ...base, gmVariation: 0, gmPeriod: 9, duration: 0 }).naturalPeriod;
    return simulateRoll({ ...base, gmVariation: roll.gmVar, gmPeriod: T / 2, duration: 180 });
  }, [stability, roll, module, p]);

  /** Run a longer calculation after the busy state has painted. */
  const task = (name: string, fn: () => void) => {
    setBusy(name);
    window.setTimeout(() => {
      try {
        fn();
        setIssue(null);
      } catch (e) {
        setIssue(msg(e));
      } finally {
        setBusy(null);
      }
    }, 40);
  };

  // ---- 3D ------------------------------------------------------------------

  useEffect(() => {
    if (!mountRef.current) return;
    let scene: DockScene;
    try {
      scene = new DockScene(mountRef.current);
    } catch {
      setIssue('この環境では 3D 表示(WebGL)を使えません。計算と図表はそのまま利用できます。');
      return;
    }
    sceneRef.current = scene;
    scene.onSelect = setSelectedId;
    scene.onHover = setHover;
    scene.onCursor = setCursor;
    const drag = (id: string, box: TankBox) => {
      if (!patchTank(id, box, `drag:${id}`)) scene.resetDrag();
    };
    scene.onDragPreview = drag;
    scene.onDragCommit = drag;
    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
  }, [patchTank]);

  useEffect(() => sceneRef.current?.setModel(model.entities), [model]);
  useEffect(() => {
    sceneRef.current?.setHolds(stow.map((s) => ({ id: s.id, ...s.box, level: s.weight.mass > 0 ? s.level : -1 })));
  }, [stow]);
  useEffect(() => sceneRef.current?.setHullStyle(look.style), [look.style]);
  useEffect(() => sceneRef.current?.setEnvironment(look.env), [look.env]);
  useEffect(() => sceneRef.current?.setVisibility(layers), [layers]);
  useEffect(() => {
    sceneRef.current?.setCut(cut.on ? { axis: cut.axis, at: cut.at[cut.axis], flip: cut.flip } : null);
  }, [cut]);
  useEffect(() => sceneRef.current?.setMeasuring(measuring), [measuring]);
  useEffect(() => sceneRef.current?.setAutoRotate(turning), [turning]);
  useEffect(() => {
    sceneRef.current?.setGizmoMode(module === 'design' ? gizmoMode : 'off');
  }, [gizmoMode, selectedId, module]);
  useEffect(() => {
    sceneRef.current?.setSelected(selectedId);
    if (!selectedId) setGizmoMode('off');
  }, [selectedId]);

  // attitude: a replay owns it, then an inspected heel or a damage result,
  // then the level drafts of the hull modules, otherwise how the ship floats
  useEffect(() => {
    const s = sceneRef.current;
    if (!s || replay) return;
    s.setSwell(0, 0.1, 0);
    let a: EquilibriumState | null = floating;
    if (module === 'hydro') return s.setDraft(draft);
    if (module === 'form') return s.setDraft(p.designDraft);
    if (module === 'propulsion') return s.setDraft(propDraft);
    if (module === 'stability' && inspect !== null) a = inspectHeel(model, weights, inspect);
    if (module === 'damage' && dmg) a = dmg.result.equilibrium;
    if (a) s.setWaterAttitude(a);
    else s.setDraft(p.designDraft);
  }, [module, floating, inspect, dmg, draft, propDraft, replay, model, weights, p.designDraft]);

  useEffect(() => {
    const s = sceneRef.current;
    if (!s) return;
    const e = module !== 'stability' ? null : inspect !== null ? inspectHeel(model, weights, inspect) : floating;
    s.setMarkers(e && {
      b: { x: e.lcb, y: e.tcb, z: e.kb }, g: { x: e.lcg, y: e.tcg, z: e.kg }, gz: e.gz, heelDeg: e.heelDeg, trimDeg: e.trimDeg,
    });
  }, [module, floating, inspect, model, weights]);

  useEffect(() => {
    const s = sceneRef.current;
    if (!s) return;
    if (module !== 'strength' || !strength) {
      s.setGirderOverlay(null);
    } else {
      const m = girder === 'moment';
      s.setGirderOverlay({
        label: m ? '曲げモーメント' : 'せん断力', unit: m ? 't·m' : 't',
        points: strength.stations.filter((_, i, a) => i % 2 === 0 || i === a.length - 1).map((q) => {
          const v = m ? q.moment : q.shear;
          const f = Math.max(0.2, m ? bendingDistribution(q.x, p.lpp) : shearDistribution(q.x, p.lpp));
          const lim = m ? (v >= 0 ? perms.permSag : perms.permHog) : perms.permShear;
          return { x: q.x, value: v, util: v / (lim * f || 1) };
        }),
      });
    }
    s.setPressureColour(pressure && module === 'hydro');
  }, [module, strength, girder, perms, p.lpp, pressure]);

  useEffect(() => {
    const s = sceneRef.current;
    if (!s) return;
    if (module !== 'damage') return s.setDamageZone(null);
    if (replay?.kind === 'flood') return s.setDamageZone(floodZones(model, tr.tankId, tr.duct));
    let z = zonesForSpaces(model, dmgSel, dmgMu);
    if (crossFlood && hasAsymmetricZone(z) && dmg) z = withCrossFlooding(z);
    s.setDamageZone(z);
  }, [module, model, dmgSel, dmgMu, crossFlood, dmg, replay?.kind, tr.tankId, tr.duct]);

  // ---- replay --------------------------------------------------------------

  const showAt = useCallback((kind: 'flood' | 'roll', t: number) => {
    const s = sceneRef.current;
    if (!s) return;
    if (kind === 'flood' && trResult?.series.length) {
      const q = trResult.series;
      let i = q.findIndex((v) => v.t >= t);
      if (i < 0) i = q.length - 1;
      const [a, b] = [q[Math.max(0, i - 1)], q[i]];
      const f = b.t > a.t ? (t - a.t) / (b.t - a.t) : 1;
      const mix = (u: number, v: number) => u + (v - u) * f;
      const lv = (u: number | null, v: number | null) => (v === null ? null : u === null ? v : mix(u, v));
      s.setWaterAttitude({
        heelDeg: mix(a.heelDeg, b.heelDeg), trimDeg: mix(a.trimDeg, b.trimDeg), waterlineConstant: mix(a.waterlineConstant, b.waterlineConstant),
      }, true);
      s.setFloodLevels([lv(a.levelBreached, b.levelBreached), lv(a.levelDuct, b.levelDuct)]);
    }
    if (kind === 'roll' && rollResult && stability) {
      const q = rollResult.series;
      const i = Math.min(q.length - 1, Math.max(1, Math.ceil(t / 0.1)));
      const f = Math.min(1, Math.max(0, (t - q[i - 1].t) / (q[i].t - q[i - 1].t || 1)));
      const heel = q[i - 1].heelDeg + (q[i].heelDeg - q[i - 1].heelDeg) * f;
      const g = stability.gz;
      const h = Math.min(Math.abs(heel), g[g.length - 1].heelDeg);
      const k = Math.max(1, g.findIndex((v) => v.heelDeg >= h));
      const e = (h - g[k - 1].heelDeg) / (g[k].heelDeg - g[k - 1].heelDeg);
      const c = g[k - 1].waterlineConstant! + (g[k].waterlineConstant! - g[k - 1].waterlineConstant!) * e;
      s.setWaterAttitude({ heelDeg: heel, trimDeg: g[k - 1].trimDeg + (g[k].trimDeg - g[k - 1].trimDeg) * e, waterlineConstant: c }, true);
      const w = (2 * Math.PI) / roll.period;
      s.setSwell(roll.height / 2, (w * w) / 9.81, w * t);
    }
  }, [trResult, rollResult, stability, roll]);

  const duration = replay?.kind === 'flood' ? (trResult?.series.at(-1)?.t ?? 0) : (rollResult?.series.at(-1)?.t ?? 0);
  useEffect(() => {
    if (!replay) return;
    if (!replay.on) {
      showAt(replay.kind, clock.current);
      return;
    }
    let raf = 0;
    let last = performance.now();
    let painted = 0;
    const rate = replay.kind === 'flood' ? 30 : 1;
    const loop = (now: number) => {
      clock.current += (Math.min(100, now - last) / 1000) * rate;
      last = now;
      if (clock.current >= duration) {
        clock.current = replay.kind === 'roll' ? 0 : duration;
        if (replay.kind === 'flood') setReplay({ ...replay, on: false });
      }
      showAt(replay.kind, clock.current);
      if (now - painted > 90) {
        painted = now;
        setReplayT(clock.current);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [replay, duration, showAt]);

  const seek = (kind: 'flood' | 'roll', t: number) => {
    clock.current = t;
    setReplayT(t);
    setReplay({ kind, on: false });
    showAt(kind, t);
  };
  const toggleReplay = (kind: 'flood' | 'roll') => {
    if (replay?.kind === kind && replay.on) return setReplay({ kind, on: false });
    if (replay?.kind !== kind || clock.current >= duration - 0.01) clock.current = 0;
    setReplay({ kind, on: true });
  };

  // ---- navigation and persistence ------------------------------------------

  const setModule = useCallback((m: Module, keepSelection = false) => {
    if (m === 'report') setShot(sceneRef.current?.snapshot(true) ?? null);
    // a tank close-up belongs to the task it was opened from
    if (!keepSelection) {
      setSelectedId((id) => {
        if (id) sceneRef.current?.setView('iso');
        return null;
      });
    }
    setReplay(null);
    setInspect(null);
    setModuleRaw(m);
  }, []);

  useEffect(() => {
    void findSaver().then((s) => setSaver(() => s));
    const restore = (raw: unknown) => {
      const s = raw as Saved | null;
      if (!s || typeof s !== 'object') return;
      let m = designRef.current.model;
      if (s.form) m = withForm(m, s.form);
      for (const [id, d] of Object.entries(s.tanks ?? {})) if (m.tanks.some((t) => t.id === id)) m = withTank(m, id, d);
      put({ model: m, cargo: s.cargo ?? designRef.current.cargo, condId: s.condId ?? null });
      if (s.module && s.module !== 'report') setModuleRaw(s.module);
    };
    host()?.hot?.ready?.(restore);
  }, [put]);
  useEffect(() => {
    host()?.hot?.snapshot?.((): Saved => ({
      form: designRef.current.model.hull.form,
      tanks: Object.fromEntries(designRef.current.model.tanks.map((t) => [t.id, t.data])),
      cargo: designRef.current.cargo, condId: designRef.current.condId, module,
    }));
  }, [design, module]);

  // ---- loading conditions --------------------------------------------------

  const applyCond = (c: LoadingCondition) =>
    edit(`cond:${c.id}`, (d) => ({ model: applyCondition(d.model, c), cargo: c.cargo, condId: c.id }));
  const store = (next: LoadingCondition[]) => {
    setConditions(next);
    setStorageOk(persistConditions(next));
  };
  const compareAll = () => {
    setBusy('compare');
    setCmpRows(null);
    const rows: ConditionRow[] = [];
    const next = (i: number) => {
      if (i >= conditions.length) {
        setCmpRows(rows);
        setBusy(null);
        return;
      }
      window.setTimeout(() => {
        try {
          rows.push(evaluateCondition(designRef.current.model, conditions[i], perms, freeboard?.summerDraft ?? null));
        } catch (e) {
          setIssue(`条件「${conditions[i].name}」を評価できません: ${msg(e)}`);
        }
        next(i + 1);
      }, 15);
    };
    next(0);
  };

  const runDmg = () => task('damage', () => {
    const z = zonesForSpaces(model, dmgSel, dmgMu);
    if (!z.length) throw new Error('浸水させる区画・タンクを選んでください');
    const both = crossFlood && hasAsymmetricZone(z);
    setReplay(null);
    setDmg({
      result: runDamage(model, weights, both ? withCrossFlooding(z) : z, dmgSel),
      pre: both ? runDamage(model, weights, z, dmgSel) : null,
    });
  });

  const save = async (name: string, data: Blob) => {
    try {
      await saver?.(name, data);
    } catch {
      setIssue('保存は中止されました。');
    }
  };

  // ---- render --------------------------------------------------------------

  const selected = model.tanks.find((t) => t.id === selectedId) ?? null;
  const showView = module !== 'lines' && module !== 'report';
  const condName = conditions.find((c) => c.id === design.condId)?.name ?? '編集中の条件';
  const e = floating;
  const overfull = stow.find((s) => s.overflow);
  const checks: { label: string; ok: boolean | null; value: string; to: Module }[] = [
    { label: 'IMO 復原性', ok: stability?.allCriteriaPassed ?? null, value: stability ? `GM ${fmt(stability.gm0, 2)} m` : '—', to: 'stability' },
    { label: '気象基準', ok: weather ? weather.applicable && weather.passed : null, value: weather?.applicable ? `b/a ${Number.isFinite(weather.ratio) ? fmt(weather.ratio, 1) : '∞'}` : '評価不能', to: 'stability' },
    { label: '縦強度', ok: envelope?.passed ?? null, value: envelope ? `${fmt(util * 100, 0)}%` : '—', to: 'strength' },
    {
      label: '満載喫水', ok: freeboard && e ? e.draftMean <= freeboard.summerDraft : null,
      value: freeboard && e ? `${e.draftMean <= freeboard.summerDraft ? '余裕' : '超過'} ${fmt(Math.abs(freeboard.summerDraft - e.draftMean), 2)} m` : '—', to: 'freeboard',
    },
  ];

  const detail: ReactNode = (() => {
    switch (module) {
      case 'form': return <FormDetail model={model} baseline={baseline.current} speed={speed} />;
      case 'hydro': return (
        <>
          <DisplacementChart curve={dispCurve} draft={draft} current={l0?.displacement ?? 0} />
          <HydroTable model={model} highlightDraft={draft} />
        </>
      );
      case 'loading': return (
        <>
          {cmpRows && <ComparisonTable rows={cmpRows} summerDraft={freeboard?.summerDraft ?? null} />}
          <LoadingTable model={model} cargo={weights} />
        </>
      );
      case 'stability': return stability && (
        <>
          <GzChart result={stability} />
          <CriteriaCard r={stability} />
          {weather?.applicable && <WeatherFigure gz={stability.gz} weather={weather} />}
          <GrainCard
            holds={grainHoldsOf(model, cargo, partly)} partlyFilledIds={partly} stowageFactor={grainSf} result={grain}
            onTogglePartly={(id, on) => setPartly((q) => (on ? [...new Set([...q, id])] : q.filter((x) => x !== id)))}
            onStowageFactor={setGrainSf}
          />
          {kn ? <KnChart curves={kn} /> : (
            <section className="card">
              <h2>復原力交叉曲線(KN)</h2>
              <p className="muted">排水量と傾斜角ごとの KN。GZ = KN − KG·sinφ で任意の重心に換算できます。</p>
              <button className="solve" onClick={() => task('kn', () => setKn(runKnCurves(model)))} disabled={busy === 'kn'}>
                {busy === 'kn' ? '計算中…' : 'KN 曲線を計算'}
              </button>
            </section>
          )}
        </>
      );
      case 'roll': return null;
      case 'strength': return strength && <StrengthCharts result={strength} lpp={p.lpp} envelope={perms} />;
      case 'propulsion': return point && (
        <PropulsionDetail curve={curve} point={point} margin={margin} speed={speed} onSpeed={setSpeed} diameter={0.6 * p.designDraft} />
      );
      case 'freeboard': return freeboard && (
        <>
          <LoadLineMark fb={freeboard} depth={p.depth} currentDraft={e?.draftMean ?? null} />
          <FreeboardBreakdown fb={freeboard} />
        </>
      );
      case 'damage': return (
        <>
          {dmg && <GzOverlay intact={stability?.gz ?? null} damaged={dmg.result.gz} />}
          {trResult && <TransientChart result={trResult} time={replay?.kind === 'flood' ? replayT : null} onSeek={(t) => seek('flood', t)} />}
          <SubdivisionCard result={subResult} busy={busy === 'sub'} onCompute={() => task('sub', () => setSubResult(runSubdivision(model, weights)))} />
        </>
      );
      default: return null;
    }
  })();

  return (
    <div className="shell">
      <header className="masthead">
        <button className="iconbtn" onClick={() => setTreeOpen(!treeOpen)} aria-label="モデルツリーの表示" aria-pressed={treeOpen}>☰</button>
        <h1>Digital Dock</h1>
        <span className="dims num">{model.vessel.name} · {fmt(p.lpp, 0)} × {fmt(p.beam, 1)} × {fmt(p.depth, 1)} m</span>
        <label className="condpick">
          <span>積付</span>
          <select value={design.condId ?? ''} onChange={(ev) => {
            const c = conditions.find((q) => q.id === ev.target.value);
            if (c) applyCond(c);
          }}>
            {!design.condId && <option value="">編集中の条件</option>}
            {conditions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <div className="btnrow">
          <button className="iconbtn" onClick={() => step('undo')} disabled={!history.current.undo.length} aria-label="元に戻す" title="元に戻す (Ctrl+Z)">↶</button>
          <button className="iconbtn" onClick={() => step('redo')} disabled={!history.current.redo.length} aria-label="やり直す" title="やり直す (Ctrl+Shift+Z)">↷</button>
        </div>
        <div className={`checks${stale ? ' stale' : ''}`}>
          {checks.map((c) => (
            <button key={c.label} className={`check ${c.ok === null ? '' : c.ok ? 'ok' : 'bad'}`} onClick={() => setModule(c.to)}>
              <i aria-hidden="true">{c.ok === null ? '–' : c.ok ? '✓' : '✗'}</i>
              <span>{c.label}</span><b className="num">{c.value}</b>
            </button>
          ))}
        </div>
      </header>

      {(issue || overfull) && (
        <div className="alert" role="status">
          <span className="alert-mark" aria-hidden="true">!</span>
          <span>{issue ?? `${overfull!.name} の貨物が倉内容積を超えています(${fmt(overfull!.fillPercent, 0)}%)。`}</span>
          {issue && <button className="alert-close" onClick={() => setIssue(null)} aria-label="閉じる">×</button>}
        </div>
      )}

      <div className={`workspace${treeOpen ? '' : ' notree'}`}>
        <nav className="modules" aria-label="作業">
          {GROUPS.map((g) => (
            <div key={g.label} className="modgroup">
              <span>{g.label}</span>
              {g.items.map((m) => (
                <button key={m.id} className={module === m.id ? 'on' : ''} aria-current={module === m.id} onClick={() => setModule(m.id)}>{m.label}</button>
              ))}
            </div>
          ))}
        </nav>

        {treeOpen && (
          <aside className="tree">
            <h2 className="tree-head">貨物倉</h2>
            <ul className="tree-list">
              {stow.map((s) => (
                <li key={s.id} className="tree-row static">
                  <span className="swatch cargo" />
                  <span className="tree-id">{s.id.replace(/^comp:/, '')}</span>
                  <span className="gauge cargo"><span style={{ width: `${Math.min(100, s.fillPercent)}%` }} /></span>
                  <span className="tree-mass num">{fmt(s.weight.mass, 0)}t</span>
                </li>
              ))}
            </ul>
            <h2 className="tree-head">タンク</h2>
            <ul className="tree-list">
              {model.tanks.map((t) => {
                const key = fluidKey(t.data.fluid.name);
                return (
                  <li key={t.id}>
                    <button
                      className={t.id === selectedId ? 'tree-row on' : 'tree-row'} aria-pressed={t.id === selectedId} title={t.data.name}
                      onClick={() => {
                        const id = t.id === selectedId ? null : t.id;
                        setSelectedId(id);
                        if (id) {
                          if (module !== 'design' && module !== 'loading') setModule('design', true);
                          sceneRef.current?.focusTank(id);
                        }
                      }}
                    >
                      <span className={`swatch ${key}`} />
                      <span className="tree-id">{t.id.replace(/^tank:/, '')}</span>
                      <span className={`gauge ${key}`}><span style={{ width: `${t.data.fillPercent}%` }} /></span>
                      <span className="tree-mass num">{fmt(tankState(t.data, model.hull.geometry).fluidMass, 0)}t</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <h2 className="tree-head">表示するもの</h2>
            <ul className="layer-list">
              {LAYER_DEFS.map((l) => (
                <li key={l.key}>
                  <label className="layer-row">
                    <input type="checkbox" checked={layers[l.key]} onChange={(ev) => setLayers({ ...layers, [l.key]: ev.target.checked })} />
                    <span>{l.label}</span>
                  </label>
                </li>
              ))}
            </ul>
          </aside>
        )}

        <main className="centre">
          <div className="stage" style={{ display: showView ? undefined : 'none' }}>
            <div className="viewport" ref={mountRef} />
            <div className="viewbar">
              <Segments items={STYLES} value={look.style} label="船殻の見せ方" onPick={(style) => setLooks({ ...looks, [module]: { ...look, style } })} />
              <Segments items={ENVS} value={look.env} label="背景" onPick={(env) => setLooks({ ...looks, [module]: { ...look, env } })} />
              <select className="mini" value="" aria-label="視点" onChange={(ev) => ev.target.value && sceneRef.current?.setView(ev.target.value as ViewPreset)}>
                <option value="">視点…</option>
                {VIEWS.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
              </select>
              <button className={cut.on ? 'tool on' : 'tool'} aria-pressed={cut.on} onClick={() => setCut({ ...cut, on: !cut.on })}>断面</button>
              <button className={measuring ? 'tool on' : 'tool'} aria-pressed={measuring} onClick={() => setMeasuring(!measuring)}>計測</button>
              <button className={turning ? 'tool on' : 'tool'} aria-pressed={turning} onClick={() => setTurning(!turning)}>周回</button>
              {saver && (
                <button className="tool" onClick={() => {
                  const s = sceneRef.current;
                  if (s) void fetch(s.snapshot()).then((r) => r.blob()).then((b) => save('digital-dock.png', b));
                }} aria-label="3D 画像を保存">画像</button>
              )}
            </div>
            {cut.on && (
              <div className="cutbar">
                <Segments
                  items={[{ id: 'x', label: '横断面' }, { id: 'y', label: '縦断面' }, { id: 'z', label: '水平面' }]}
                  value={cut.axis} label="断面の向き" onPick={(axis) => setCut({ ...cut, axis })}
                />
                <input
                  type="range" aria-label="断面位置" step={0.1} value={cut.at[cut.axis]}
                  min={cut.axis === 'x' ? -4 : cut.axis === 'y' ? -p.beam / 2 + 0.2 : 0.2}
                  max={cut.axis === 'x' ? p.lpp + 3 : cut.axis === 'y' ? p.beam / 2 - 0.2 : p.depth - 0.1}
                  onChange={(ev) => setCut({ ...cut, at: { ...cut.at, [cut.axis]: Number(ev.target.value) } })}
                />
                <b className="num">{cut.axis} = {fmt(cut.at[cut.axis], 1)} m</b>
                <button className="tool" onClick={() => setCut({ ...cut, flip: !cut.flip })}>反対側</button>
              </div>
            )}
            {hover && <div className="tip" style={{ left: hover.x + 14, top: hover.y + 12 }}><b>{hover.text}</b><span className="num">{hover.sub}</span></div>}
            {measuring && <div className="hint">船体の 2 点をクリックすると距離と成分を表示します</div>}
            {module === 'strength' && strength && (
              <div className="keybar" aria-hidden="true"><span>許容値に対する割合</span><i /><span className="num">0</span><span className="num">50</span><span className="num">100%</span></div>
            )}
            {replay && (
              <div className="player">
                <button className="iconbtn" onClick={() => toggleReplay(replay.kind)} aria-label={replay.on ? '一時停止' : '再生'}>{replay.on ? '❚❚' : '▶'}</button>
                <input type="range" min={0} max={duration} step={replay.kind === 'flood' ? 1 : 0.1} value={replayT} aria-label="再生位置" onChange={(ev) => seek(replay.kind, Number(ev.target.value))} />
                <b className="num">{fmt(replayT, replay.kind === 'flood' ? 0 : 1)} / {fmt(duration, 0)} s</b>
                <button className="tool" onClick={() => setReplay(null)}>終了</button>
              </div>
            )}
          </div>

          {module === 'report' && (
            <div className="board" ref={reportRef}>
              <ReportDoc
                model={model} conditionName={condName} cargo={weights} stability={stability} weather={weather} strength={strength}
                envelope={envelope ? { check: envelope, ...perms } : null} freeboard={freeboard} image={shot}
                damage={dmg ? { zoneLabel: names(model, dmgSel), permeability: dmgMu, result: dmg.result } : null}
                grain={grain} subdivision={subResult} powering={runPowering(model, p.designDraft, [speed])[0] ?? null}
              />
            </div>
          )}
          {module === 'lines' && (
            <div className="board">
              <ProfileAndPlan data={lines} />
              <div className="lines-row">
                <BodyPlan data={lines} />
                <section className="card">
                  <h2>主要目</h2>
                  <dl className="kv one">
                    <div><dt>垂線間長 Lpp</dt><dd className="num">{fmt(p.lpp, 2)} m</dd></div>
                    <div><dt>型幅 B</dt><dd className="num">{fmt(p.beam, 2)} m</dd></div>
                    <div><dt>型深さ D</dt><dd className="num">{fmt(p.depth, 2)} m</dd></div>
                    <div><dt>計画喫水 d</dt><dd className="num">{fmt(p.designDraft, 2)} m</dd></div>
                    {l0 && <div><dt>方形係数 Cb(喫水 {fmt(draft, 1)} m)</dt><dd className="num">{fmt(l0.cb, 3)}</dd></div>}
                    {l0 && <div><dt>柱形係数 Cp</dt><dd className="num">{fmt(l0.cp, 3)}</dd></div>}
                    {l0 && <div><dt>浮心位置 LCB</dt><dd className="num">{fmt(l0.lcb, 2)} m</dd></div>}
                  </dl>
                  <p className="muted">計算に使うオフセット表({model.hull.geometry.stations.length} 断面)をそのまま描いています。</p>
                </section>
              </div>
            </div>
          )}

          {detail && showView && (
            <>
              <div
                className="splitter" role="separator" aria-orientation="horizontal" aria-label="図表の高さ" tabIndex={0}
                onKeyDown={(ev) => {
                  const d = ev.key === 'ArrowUp' ? 30 : ev.key === 'ArrowDown' ? -30 : 0;
                  if (d) setDockH((h) => clamp(h + d, 120, window.innerHeight - 260));
                }}
                onPointerDown={(ev) => {
                  ev.currentTarget.setPointerCapture(ev.pointerId);
                  setDockOpen(true);
                }}
                onPointerMove={(ev) => {
                  if (ev.buttons) setDockH(clamp(window.innerHeight - ev.clientY - 26, 120, window.innerHeight - 260));
                }}
              >
                <span />
                <button onClick={() => setDockOpen(!dockOpen)} onPointerDown={(ev) => ev.stopPropagation()}>{dockOpen ? '図表を閉じる' : '図表を開く'}</button>
              </div>
              {dockOpen && <div className={`detail${stale ? ' stale' : ''}`} style={{ height: dockH }}>{detail}</div>}
            </>
          )}
        </main>

        <aside className={`rail${stale ? ' stale' : ''}`}>
          {module === 'form' && model.hull.form && (
            <FormEditor form={model.hull.form} baseline={baseline.current.hull.form!} onChange={changeForm} />
          )}

          {module === 'design' && (selected ? (
            <TankEditor
              tank={selected} hull={model} gizmoMode={gizmoMode} onGizmo={setGizmoMode}
              onPatch={(patch) => patchTank(selected.id, patch)}
            />
          ) : (
            <section className="card">
              <h2>区画・タンク</h2>
              <p className="muted">
                3D か左の一覧でタンクを選ぶと、寸法と充填率を変えられます。タンクは外板に沿って切り取られ、
                容量・重心・自由表面はその形で計算します。
              </p>
              <dl className="kv one">
                {model.tanks.map((t) => (
                  <div key={t.id}><dt>{t.data.name}</dt><dd className="num">{fmt(tankState(t.data, model.hull.geometry).capacity, 0)} m³</dd></div>
                ))}
              </dl>
            </section>
          ))}

          {module === 'loading' && (
            <>
              <section className="card">
                <h2>貨物倉</h2>
                {stow.map((s) => (
                  <div key={s.id} className="holdrow">
                    <div className="slider-head"><span>{s.name}</span><b className={`num${s.overflow ? ' bad' : ''}`}>{fmt(s.fillPercent, 0)}%</b></div>
                    <input
                      type="range" min={0} max={Math.round(s.capacity / (cargo[s.id]?.sf ?? 1.3) / 50) * 50} step={50} value={cargo[s.id]?.mass ?? 0}
                      aria-label={`${s.name} の貨物重量`} onChange={(ev) => setHold(s.id, { mass: Number(ev.target.value) })}
                    />
                    <div className="fields two">
                      <NumField label="貨物重量" unit="t" value={cargo[s.id]?.mass ?? 0} step={50} min={0} onChange={(mass) => setHold(s.id, { mass })} />
                      <NumField label="載貨係数" unit="m³/t" value={cargo[s.id]?.sf ?? 1.3} step={0.05} min={0.3} onChange={(sf) => setHold(s.id, { sf })} />
                    </div>
                  </div>
                ))}
              </section>
              {selected && (
                <TankEditor tank={selected} hull={model} gizmoMode="off" onPatch={(patch) => patchTank(selected.id, patch)} />
              )}
              {e && <FloatCard e={e} />}
              <ConditionManager
                conditions={conditions} activeId={design.condId} busy={busy === 'compare'} storageOk={storageOk} onApply={applyCond}
                onSaveCurrent={(name) => {
                  const c = snapshotCondition(model, cargo, name);
                  store([...conditions, c]);
                  put({ ...designRef.current, condId: c.id });
                }}
                onDelete={(id) => {
                  store(conditions.filter((c) => c.id !== id));
                  if (design.condId === id) put({ ...designRef.current, condId: null });
                }}
                onCompare={compareAll}
              />
            </>
          )}

          {module === 'hydro' && (
            <section className="card">
              <h2>等喫水での静水性能</h2>
              <label className="slider">
                <span className="slider-head"><span>喫水 d</span><b className="num">{fmt(draft)} m</b></span>
                <input type="range" min={0.5} max={p.depth} step={0.05} value={draft} onChange={(ev) => setDraft(Number(ev.target.value))} />
              </label>
              {l0 && <div className="stats">{hydroTiles(l0).map((t) => <StatTile key={t.label} {...t} />)}</div>}
              <label className="clip-toggle"><input type="checkbox" checked={pressure} onChange={(ev) => setPressure(ev.target.checked)} /><span>外板を静水圧で塗り分ける(1 m ごとに等高線)</span></label>
              {saver && (
                <button className="ghost" onClick={() => save('hydrostatics.csv', csvBlob([
                  ['喫水 m', '排水量 t', 'Cb', 'LCB m', 'KMt m', 'TPC t/cm', 'MCT1cm t·m'],
                  ...hydroRows(model).map((r) => [r.condition.draft, r.displacement, r.cb, r.lcb, r.kmt, r.tpc, r.mct1cm]),
                ]))}>静水性能表を CSV で保存</button>
              )}
            </section>
          )}

          {module === 'stability' && stability && e && (
            <>
              <section className="card">
                <h2>{condName}</h2>
                <Verdict ok={stability.allCriteriaPassed}>IMO 復原性基準 {stability.allCriteriaPassed ? '適合' : '不適合'}</Verdict>
                <div className="stats">
                  <StatTile label="GM₀(自由表面修正後)" value={fmt(stability.gm0, 3)} unit="m" emphasis tone={stability.gm0 >= 0.15 ? 'ok' : 'bad'} />
                  <StatTile label="最大 GZ" value={fmt(stability.gzMax, 3)} unit="m" emphasis />
                  <StatTile label="自由表面修正" value={fmt(stability.fsc, 3)} unit="m" />
                  <StatTile label="最大 GZ 角" value={fmt(stability.gzMaxAngleDeg, 1)} unit="°" />
                </div>
                <label className="slider">
                  <span className="slider-head"><span>傾けて確かめる</span><b className="num">{inspect === null ? '釣合' : `${inspect}°`}</b></span>
                  <input type="range" min={-60} max={60} step={1} value={inspect ?? 0} onChange={(ev) => setInspect(Number(ev.target.value))} />
                </label>
                {inspect !== null && <button className="ghost" onClick={() => setInspect(null)}>釣合姿勢に戻す</button>}
              </section>
              <FloatCard e={e} />
            </>
          )}

          {module === 'roll' && (
            <RollCard
              settings={roll} result={rollResult} time={replayT} playing={replay?.kind === 'roll' && replay.on}
              onChange={setRoll} onPlay={() => toggleReplay('roll')} onSeek={(t) => seek('roll', t)}
            />
          )}

          {module === 'strength' && strength && envelope && (
            <>
              <section className="card">
                <h2>静水中の縦強度</h2>
                <Verdict ok={envelope.passed}>許容値に対し最大 {fmt(util * 100, 0)}%</Verdict>
                <Segments items={[{ id: 'moment', label: '曲げモーメント' }, { id: 'shear', label: 'せん断力' }]} value={girder} label="3D に重ねる量" onPick={setGirder} />
                <div className="stats">
                  <StatTile label="最大サギング" value={fmt(Math.max(0, strength.maxSagging.value), 0)} unit="t·m" emphasis />
                  <StatTile label="最大ホギング" value={fmt(Math.abs(Math.min(0, strength.maxHogging.value)), 0)} unit="t·m" emphasis />
                  <StatTile label="最大せん断力" value={fmt(Math.abs(strength.maxShear.value), 0)} unit="t" />
                  <StatTile label="その位置" value={fmt(strength.maxShear.x, 1)} unit="m" />
                </div>
                <p className="muted">積分の閉合誤差: せん断 {fmt(strength.closure.shearResidual * 100, 2)}%、曲げ {fmt(strength.closure.momentResidual * 100, 2)}%(補正前)。</p>
              </section>
              <section className="card">
                <h2>許容値</h2>
                <div className="fields">
                  <NumField label="サギング" unit="t·m" value={perms.permSag} step={500} min={1} onChange={(permSag) => setPerms({ ...perms, permSag })} />
                  <NumField label="ホギング" unit="t·m" value={perms.permHog} step={500} min={1} onChange={(permHog) => setPerms({ ...perms, permHog })} />
                  <NumField label="せん断力" unit="t" value={perms.permShear} step={50} min={1} onChange={(permShear) => setPerms({ ...perms, permShear })} />
                </div>
                <button className="ghost" onClick={() => setPerms(permsOf(model))}>既定値に戻す</button>
                <p className="muted">
                  曲げの既定値は IACS UR S7/S11 の波浪荷重と最小断面係数から逆算した値です。せん断力の既定値は規則式ではなく、
                  断面積を仮定した概算です。承認図書の値がある場合は入力してください。
                </p>
              </section>
            </>
          )}

          {module === 'propulsion' && (
            <PropulsionRail
              point={point} speed={speed} onSpeed={setSpeed} draft={propDraft} onDraft={setPropDraft} draftMax={p.depth - 1} margin={margin} onMargin={setMargin}
            />
          )}

          {module === 'freeboard' && (freeboard ? (
            <section className="card">
              <h2>満載喫水線</h2>
              <div className="stats">
                <StatTile label="夏期乾舷" value={fmt(freeboard.summerFreeboard, 3)} unit="m" emphasis />
                <StatTile label="夏期満載喫水" value={fmt(freeboard.summerDraft, 3)} unit="m" emphasis />
                <StatTile label="熱帯" value={fmt(freeboard.tropicalDraft, 3)} unit="m" />
                <StatTile label="冬期" value={fmt(freeboard.winterDraft, 3)} unit="m" />
                <StatTile label="淡水差 FWA" value={freeboard.fwa === null ? '—' : String(freeboard.fwa)} unit="mm" />
                <StatTile label="船首高さ" value={fmt(freeboard.bowHeightActual, 2)} unit="m" tone={freeboard.bowHeightPassed ? 'ok' : 'bad'} />
              </div>
              {e && (
                <Verdict ok={e.draftMean <= freeboard.summerDraft}>
                  平均喫水 {fmt(e.draftMean, 2)} m — {e.draftMean <= freeboard.summerDraft ? '余裕' : '超過'} {fmt(Math.abs(freeboard.summerDraft - e.draftMean), 2)} m
                </Verdict>
              )}
            </section>
          ) : <section className="card"><p className="muted">この長さは条約の乾舷表の範囲外です。</p></section>)}

          {module === 'damage' && (
            <>
              <section className="card">
                <h2>損傷時の復原性</h2>
                <div className="space-list" role="group" aria-label="浸水させる区画・タンク">
                  {model.entities.filter((q) => q.kind === 'compartment' || q.kind === 'tank')
                    .sort((a, b) => a.kind.localeCompare(b.kind)).map((q) => {
                    const d = q.data as { name: string; x0: number; x1: number; y0?: number; y1?: number };
                    const wing = d.y0 !== undefined && d.y1 !== undefined && Math.abs(d.y0 + d.y1) > 1e-9;
                    const on = dmgSel.includes(q.id);
                    return (
                      <label key={q.id} className={`space-row${on ? ' on' : ''}`}>
                        <input type="checkbox" checked={on} onChange={(ev) => {
                          setReplay(null);
                          setDmg(null);
                          setDmgSel((s) => (ev.target.checked ? [...s, q.id] : s.filter((x) => x !== q.id)));
                        }} />
                        <span className="space-name">{d.name}{wing && <em className="wing-tag">片舷</em>}</span>
                        <span className="space-extent num">{fmt(d.x0, 0)}–{fmt(d.x1, 0)} m</span>
                      </label>
                    );
                  })}
                </div>
                <label className="slider">
                  <span className="slider-head"><span>浸水率</span><b className="num">{fmt(dmgMu * 100, 0)}%</b></span>
                  <input type="range" min={0.4} max={1} step={0.05} value={dmgMu} onChange={(ev) => { setDmgMu(Number(ev.target.value)); setDmg(null); }} />
                </label>
                <label className="clip-toggle"><input type="checkbox" checked={crossFlood} onChange={(ev) => { setCrossFlood(ev.target.checked); setDmg(null); }} /><span>反対舷へも注水して傾斜を戻す</span></label>
                <button className="solve" onClick={runDmg} disabled={busy === 'damage'}>{busy === 'damage' ? '計算中…' : '損傷後の釣合を解く'}</button>
                {dmg && (
                  <>
                    <Verdict ok={dmg.result.gm0 > 0.05 && dmg.result.gzMax > 0.1}>
                      残存復原性の目安を{dmg.result.gm0 > 0.05 && dmg.result.gzMax > 0.1 ? '満たす' : '満たさない'}
                    </Verdict>
                    <div className="stats">
                      <StatTile label="GM₀" value={fmt(dmg.result.gm0, 3)} unit="m" emphasis />
                      <StatTile label="最大 GZ" value={fmt(dmg.result.gzMax, 3)} unit="m" emphasis />
                      <StatTile label="船尾喫水" value={fmt(dmg.result.equilibrium.draftAP, 2)} unit="m" />
                      <StatTile label="船首喫水" value={fmt(dmg.result.equilibrium.draftFP, 2)} unit="m" />
                      {dmg.pre && <StatTile label="注水前の傾斜" value={fmt(dmg.pre.equilibrium.heelDeg, 1)} unit="°" />}
                      <StatTile label="横傾斜" value={fmt(dmg.result.equilibrium.heelDeg, 1)} unit="°" />
                    </div>
                  </>
                )}
                <p className="muted">目安は GM &gt; 0.05 m、最大 GZ &gt; 0.1 m。船種ごとの正式な合否基準ではありません。</p>
              </section>
              <section className="card">
                <h2>浸水の時間変化</h2>
                <div className="fields two">
                  <label className="wide"><span>破口のあるタンク</span>
                    <select value={tr.tankId} onChange={(ev) => { setTr({ ...tr, tankId: ev.target.value }); setTrResult(null); setReplay(null); }}>
                      {breachableTanks(model).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                  </label>
                  <NumField label="破口面積" unit="m²" value={tr.area} step={0.1} min={0.05} onChange={(area) => setTr({ ...tr, area })} />
                  <NumField label="均圧管の断面積" unit="m²" value={tr.ductArea} step={0.05} min={0.01} onChange={(ductArea) => setTr({ ...tr, ductArea })} />
                </div>
                <label className="clip-toggle"><input type="checkbox" checked={tr.duct} onChange={(ev) => { setTr({ ...tr, duct: ev.target.checked }); setTrResult(null); setReplay(null); }} /><span>左右をつなぐ均圧管あり</span></label>
                <div className="btnrow">
                  <button className="solve" disabled={busy === 'tr'} onClick={() => task('tr', () => {
                    setReplay(null);
                    setTrResult(runTransient(model, weights, { tankId: tr.tankId, breachArea: tr.area, duct: tr.duct, ductArea: tr.ductArea }));
                  })}>{busy === 'tr' ? '計算中…' : '8 分間を計算'}</button>
                  {trResult && <button className="ghost" onClick={() => toggleReplay('flood')}>{replay?.kind === 'flood' && replay.on ? '一時停止' : '3D で再生'}</button>}
                </div>
              </section>
            </>
          )}

          {module === 'lines' && (
            <section className="card">
              <h2>線図の読み方</h2>
              <p className="muted">上から側面線図(バトックライン)、半幅平面図(水線)、正面線図(横断面)。正面線図は左が船尾側、右が船首側です。船型の変更は「船型」で行います。</p>
            </section>
          )}

          {module === 'report' && (
            <section className="card">
              <h2>計算書</h2>
              <p className="muted">「{condName}」の計算書です。損傷時と区画指標は「損傷時」で計算すると載ります。</p>
              {saver && (
                <button className="solve" onClick={() => reportRef.current && save(`${model.vessel.name.replace(/\W+/g, '-')}-report.html`, reportHtml(reportRef.current.firstElementChild as HTMLElement, `${model.vessel.name} 計算書`))}>HTML で保存</button>
              )}
              {!embedded() && <button className="ghost" onClick={() => window.print()}>印刷 / PDF</button>}
              {!saver && embedded() && <p className="muted">この表示環境ではファイル保存を使えません。</p>}
            </section>
          )}
        </aside>
      </div>

      <footer className="statusbar num">
        {e ? (
          <>
            <span>Δ {fmt(e.displacement, 0)} t</span><span>船尾 {fmt(e.draftAP)} m</span><span>船首 {fmt(e.draftFP)} m</span>
            <span>トリム {fmt(e.trimByStern)} m</span><span>傾斜 {fmt(e.heelDeg, 2)}°</span><span>貨物 {fmt(cargoMass(cargo), 0)} t</span>
          </>
        ) : <span className="bad">この積付では浮きません</span>}
        <span className="status-note">{cursor ? `x ${fmt(cursor.x, 2)}  y ${fmt(cursor.y, 2)}  z ${fmt(cursor.z, 2)} m` : MODULES.find((m) => m.id === module)?.label}</span>
      </footer>
    </div>
  );
}

// ---------------------------------------------------------------------------

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

function permsOf(m: Model) {
  try {
    const r = ruleDefaults(m);
    return { permHog: r.mPermHog, permSag: r.mPermSag, permShear: r.qPerm };
  } catch {
    return { permHog: 30000, permSag: 30000, permShear: 1000 };
  }
}

const names = (m: Model, ids: string[]) =>
  ids.map((id) => (m.entities.find((x) => x.id === id)?.data as { name?: string })?.name ?? id).join('、');

function floodZones(model: Model, tankId: string, duct: boolean): FloodZone[] {
  const mirror = duct ? breachableTanks(model).find((b) => b.id === tankId)?.mirror : null;
  return [tankId, mirror].flatMap((id) => {
    const t = model.tanks.find((q) => q.id === id)?.data;
    return t ? [{ x0: t.x0, x1: t.x1, y0: t.y0, y1: t.y1, z0: t.z0, z1: t.z1, level: null }] : [];
  });
}

function Segments<T extends string>(props: {
  items: { id: T; label: string }[]; value: T; label: string; onPick: (v: T) => void;
}) {
  return (
    <div className="segs" role="group" aria-label={props.label}>
      {props.items.map((i) => (
        <button key={i.id} className={i.id === props.value ? 'on' : ''} aria-pressed={i.id === props.value} onClick={() => props.onPick(i.id)}>{i.label}</button>
      ))}
    </div>
  );
}

function Verdict(props: { ok: boolean; children: ReactNode }) {
  return (
    <div className={`verdict ${props.ok ? 'ok' : 'bad'}`}>
      <span className="verdict-mark" aria-hidden="true">{props.ok ? '✓' : '✗'}</span><span>{props.children}</span>
    </div>
  );
}

/** Number input that lets a value be typed freely and applies only valid ones. */
function NumField(props: { label: string; unit?: string; value: number; step: number; min?: number; onChange: (v: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const min = props.min ?? -Infinity;
  return (
    <label>
      <span>{props.label}{props.unit && <em> {props.unit}</em>}</span>
      <input
        type="number" step={props.step} value={text ?? String(props.value)} onBlur={() => setText(null)}
        onChange={(e) => {
          setText(e.target.value);
          const v = Number(e.target.value);
          if (e.target.value !== '' && Number.isFinite(v) && v >= min) props.onChange(v);
        }}
      />
    </label>
  );
}

function FloatCard({ e }: { e: EquilibriumState }) {
  return (
    <section className="card">
      <h2>浮いている状態</h2>
      <div className="stats">
        <StatTile label="排水量" value={fmt(e.displacement, 0)} unit="t" emphasis />
        <StatTile label="平均喫水" value={fmt(e.draftMean, 2)} unit="m" emphasis />
        <StatTile label="船尾喫水" value={fmt(e.draftAP, 2)} unit="m" />
        <StatTile label="船首喫水" value={fmt(e.draftFP, 2)} unit="m" />
        <StatTile label="トリム(船尾へ +)" value={fmt(e.trimByStern, 2)} unit="m" />
        <StatTile label="重心高さ KG" value={fmt(e.kg, 2)} unit="m" />
      </div>
    </section>
  );
}

function TankEditor(props: {
  tank: { id: string; data: TankEntityData }; hull: Model; gizmoMode: GizmoMode;
  onGizmo?: (m: GizmoMode) => void; onPatch: (p: Partial<TankEntityData>) => void;
}) {
  const { data } = props.tank;
  const s = tankState(data, props.hull.hull.geometry);
  return (
    <section className="card">
      <h2>{data.name}</h2>
      <label className="slider">
        <span className="slider-head"><span>充填率</span><b className="num">{fmt(data.fillPercent, 0)}%</b></span>
        <input type="range" min={0} max={100} step={1} value={data.fillPercent} onChange={(e) => props.onPatch({ fillPercent: Number(e.target.value) })} />
      </label>
      {props.onGizmo && (
        <>
          <Segments
            items={[{ id: 'off', label: '選択のみ' }, { id: 'translate', label: '移動' }, { id: 'scale', label: '伸縮' }]}
            value={props.gizmoMode} label="3D での操作" onPick={props.onGizmo}
          />
          <div className="fields">
            {([['x0', '後端 x'], ['x1', '前端 x'], ['y0', '左 y'], ['y1', '右 y'], ['z0', '底 z'], ['z1', '頂 z']] as const).map(([k, l]) => (
              <NumField key={k} label={l} unit="m" step={0.5} value={data[k]} onChange={(v) => props.onPatch({ [k]: v })} />
            ))}
          </div>
        </>
      )}
      <dl className="kv one">
        <div><dt>内容物</dt><dd>{FLUID_LABEL[fluidKey(data.fluid.name)]}({data.fluid.density} t/m³)</dd></div>
        <div><dt>容量</dt><dd className="num">{fmt(s.capacity, 1)} m³</dd></div>
        <div><dt>重量</dt><dd className="num">{fmt(s.fluidMass, 1)} t</dd></div>
        <div><dt>重心 x / y / z</dt><dd className="num">{fmt(s.cx, 2)} / {fmt(s.cy, 2)} / {fmt(s.cz, 2)}</dd></div>
        <div><dt>自由表面モーメント</dt><dd className="num">{fmt(s.freeSurfaceMoment, 1)} t·m</dd></div>
      </dl>
    </section>
  );
}

function CriteriaCard({ r }: { r: L1Result }) {
  return (
    <section className="card">
      <h2>非損傷時復原性基準(IS Code 2008 Part A 2.2)</h2>
      <ul className="criteria">
        {r.criteria.map((c) => (
          <li key={c.id} className={c.passed ? 'ok' : 'bad'}>
            <span className="crit-mark" aria-hidden="true">{c.passed ? '✓' : '✗'}</span>
            <span className="crit-desc">{c.description}</span>
            <span className="crit-actual num">{fmt(c.actual, 3)} <em>{c.unit}</em></span>
            <span className="crit-req num">≥ {fmt(c.required, 3)}</span>
          </li>
        ))}
      </ul>
      <p className="muted">
        甲板端没水角 {r.deckImmersionAngleDeg === null ? '—' : `${fmt(r.deckImmersionAngleDeg, 1)}°`} · 復原力消失角{' '}
        {r.vanishingAngleDeg === null ? '75° 以上' : `${fmt(r.vanishingAngleDeg, 1)}°`} · 面積の上限は海水流入角 {r.floodingAngleDeg}° と仮定
      </p>
    </section>
  );
}
