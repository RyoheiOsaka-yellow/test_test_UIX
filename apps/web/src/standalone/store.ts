/**
 * In-browser model store for the standalone viewer.
 *
 * The full product keeps authoritative state in PostgreSQL behind an
 * event-sourced transaction service. This page has no server, so it holds the
 * projection in memory and runs the same analysis engines client-side — the
 * geometry and the physics are identical, only the persistence is missing.
 */

import {
  computeFreeboard,
  forwardWaterplaneCoefficient,
  generateShipForm,
  holdBox,
  holtropInputOf,
  powering,
  solveFreeEquilibrium,
  spaceGeometry,
  stowHold,
  surfaceInertia,
  computeHydrostatics,
  computeStrength,
  crossCurves,
  defaultHeelAngles,
  defaultKnDisplacements,
  demoEntities,
  evaluateGrain,
  evaluateSubdivision,
  evaluateWeather,
  ruleEnvelope,
  runL1,
  simulateFlooding,
  solveAtHeel,
  tankState,
  weightsAt,
  type CompartmentEntityData,
  type DamageInput,
  type DeckEntityData,
  type HoldStow,
  type PoweringPoint,
  type ShipFormParams,
  type SpaceBox,
  type Entity,
  type EquilibriumState,
  type FloodSpace,
  type FloodingResult,
  type FloodingScenario,
  type FreeboardResult,
  type GrainHold,
  type GrainResult,
  type HullEntityData,
  type HydroResult,
  type KnCurve,
  type L1Input,
  type L1Result,
  type RuleEnvelope,
  type StrengthResult,
  type SubdivisionResult,
  type SubdivisionZone,
  type TankEntityData,
  type VesselEntityData,
  type WeatherResult,
  type WeightItem,
} from '@dock/shared';

export interface Model {
  entities: Entity[];
  vessel: VesselEntityData;
  hull: HullEntityData;
  tanks: { id: string; data: TankEntityData }[];
}

export function initialModel(): Model {
  return indexModel(demoEntities());
}

export function indexModel(entities: Entity[]): Model {
  return {
    entities,
    vessel: entities.find((e) => e.kind === 'vessel')!.data as VesselEntityData,
    hull: entities.find((e) => e.kind === 'hull')!.data as HullEntityData,
    tanks: entities
      .filter((e) => e.kind === 'tank')
      .map((e) => ({ id: e.id, data: e.data as TankEntityData })),
  };
}

/** Replace one tank's payload, returning a new model. */
export function withTank(model: Model, id: string, patch: Partial<TankEntityData>): Model {
  return indexModel(
    model.entities.map((e) =>
      e.id === id ? { ...e, data: { ...(e.data as TankEntityData), ...patch } } : e,
    ),
  );
}

// ---- holds and cargo -------------------------------------------------------

export interface HoldLoad {
  /** cargo mass [t] */
  mass: number;
  /** stowage factor [m³/t] */
  sf: number;
}
export type CargoLoads = Record<string, HoldLoad>;

export interface Hold {
  id: string;
  name: string;
  box: SpaceBox;
}

export function holdsOf(model: Model): Hold[] {
  const p = model.vessel.principal;
  const tankTop = model.entities
    .filter((e) => e.kind === 'deck')
    .map((e) => (e.data as DeckEntityData).z)
    .filter((z) => z < p.depth / 2)[0] ?? 0;
  return model.entities
    .filter((e) => e.kind === 'compartment' && (e.data as CompartmentEntityData).purpose === 'cargo')
    .map((e) => {
      const d = e.data as CompartmentEntityData;
      return { id: e.id, name: d.name, box: holdBox(d.x0, d.x1, p.beam, tankTop, p.depth) };
    });
}

export interface Stowed extends HoldStow, Hold {}

export function stowOf(model: Model, cargo: CargoLoads): Stowed[] {
  return holdsOf(model).map((h) => {
    const c = cargo[h.id] ?? { mass: 0, sf: 1.3 };
    return { ...h, ...stowHold(model.hull.geometry, h.box, h.id, h.name, Math.max(0, c.mass), Math.max(0.1, c.sf)) };
  });
}

export function cargoWeightsOf(model: Model, cargo: CargoLoads): WeightItem[] {
  return stowOf(model, cargo).filter((s) => s.weight.mass > 0).map((s) => s.weight);
}

// ---- hull form -------------------------------------------------------------

function bulkheadsOf(entities: Entity[]): number[] {
  const xs = entities
    .filter((e) => e.kind === 'compartment')
    .flatMap((e) => [(e.data as CompartmentEntityData).x0, (e.data as CompartmentEntityData).x1]);
  return [...new Set(xs)].sort((a, b) => a - b);
}

/**
 * Regenerate the hull from new parameters. When L, B or D change, everything
 * inside (tanks, bulkheads, decks, erections) is scaled with them and the
 * lightship follows the cubic number, so the design stays one consistent ship.
 */
export function withForm(model: Model, form: ShipFormParams): Model {
  const p = model.vessel.principal;
  const [kx, ky, kz] = [form.lpp / p.lpp, form.beam / p.beam, form.depth / p.depth];
  const same = Math.abs(kx - 1) + Math.abs(ky - 1) + Math.abs(kz - 1) < 1e-9;
  const r2 = (v: number) => Math.round(v * 1000) / 1000;
  const entities = model.entities.map((e): Entity => {
    if (e.kind === 'vessel') {
      const d = e.data as VesselEntityData;
      const l = d.lightship!;
      return {
        ...e,
        data: {
          ...d,
          principal: { lpp: form.lpp, beam: form.beam, depth: form.depth, designDraft: form.draft },
          kg: r2(d.kg * kz),
          lightship: { ...l, mass: Math.round(l.mass * kx * ky * kz), lcg: r2(l.lcg * kx), vcg: r2(l.vcg * kz) },
          erections: same ? d.erections : d.erections?.map((q) => ({
            ...q, x0: r2(q.x0 * kx), x1: r2(q.x1 * kx), z0: r2(form.depth + (q.z0 - p.depth)),
            z1: r2(form.depth + (q.z1 - p.depth)), halfBreadth: r2(q.halfBreadth * ky),
          })),
        },
      };
    }
    if (same) return e;
    if (e.kind === 'tank') {
      const d = e.data as TankEntityData;
      return {
        ...e,
        data: {
          ...d, x0: r2(d.x0 * kx), x1: r2(d.x1 * kx), y0: r2(d.y0 * ky), y1: r2(d.y1 * ky), z0: r2(d.z0 * kz), z1: r2(d.z1 * kz),
        },
      };
    }
    if (e.kind === 'compartment') {
      const d = e.data as CompartmentEntityData;
      return { ...e, data: { ...d, x0: r2(d.x0 * kx), x1: r2(d.x1 * kx) } };
    }
    if (e.kind === 'deck') {
      const d = e.data as DeckEntityData;
      return { ...e, data: { ...d, z: r2(d.z * kz) } };
    }
    return e;
  });
  const geometry = generateShipForm(form, bulkheadsOf(entities));
  return indexModel(
    entities.map((e) => (e.kind === 'hull' ? { ...e, data: { ...(e.data as HullEntityData), geometry, form } } : e)),
  );
}

/** Speed–power curve at a level draft; empty when the hull has no form data. */
export function runPowering(model: Model, draft: number, speeds: number[]): PoweringPoint[] {
  const form = model.hull.form;
  if (!form) return [];
  const p = model.vessel.principal;
  const input = holtropInputOf(
    model.hull.geometry, { lpp: p.lpp, beam: p.beam }, form, draft, model.vessel.rhoWater,
  );
  return speeds.map((v) => powering(input, v));
}

/** Immersed sectional area A(x) at a level draft [m²]. */
export function sectionalAreas(model: Model, draft: number): { x: number; y: number }[] {
  return model.hull.geometry.stations.map((s) => {
    const o = s.offsets;
    let a = 0;
    for (let i = 1; i < o.length; i++) {
      const z1 = Math.min(draft, o[i].z);
      if (z1 <= o[i - 1].z) break;
      const t = (z1 - o[i - 1].z) / (o[i].z - o[i - 1].z);
      a += (o[i - 1].y + o[i - 1].y + (o[i].y - o[i - 1].y) * t) * (z1 - o[i - 1].z);
    }
    return { x: s.x, y: a };
  });
}

/** Where this loading actually floats: one equilibrium solve, fast enough to run live. */
export function floatingState(model: Model, weights: WeightItem[]): EquilibriumState | null {
  try {
    const e = solveFreeEquilibrium(model.hull.geometry, l1InputOf(model, weights));
    return e.converged ? e : null;
  } catch {
    return null;
  }
}

export interface EnvelopeIssue {
  axis: 'x' | 'y' | 'z';
  message: string;
}

/**
 * The check the server performs on every transaction: the box may
 * run past the shell (the tank is cut there), but not past the vessel envelope.
 */
export function envelopeIssues(vessel: VesselEntityData, t: TankEntityData): EnvelopeIssue[] {
  const p = vessel.principal;
  const half = p.beam / 2;
  const out: EnvelopeIssue[] = [];
  const [xa, xf] = [-0.05 * p.lpp, 1.03 * p.lpp];
  if (t.x0 < xa || t.x1 > xf) {
    out.push({ axis: 'x', message: `船長方向 ${t.x0}…${t.x1} m が船体(${xa.toFixed(1)}…${xf.toFixed(1)} m)の外側` });
  }
  if (t.y0 < -half || t.y1 > half) {
    out.push({ axis: 'y', message: `船幅方向 ${t.y0}…${t.y1} m が ±${half} m の外側` });
  }
  if (t.z0 < 0 || t.z1 > p.depth) {
    out.push({ axis: 'z', message: `深さ方向 ${t.z0}…${t.z1} m が 0…${p.depth} m の外側` });
  }
  if (!(t.x1 > t.x0 && t.y1 > t.y0 && t.z1 > t.z0)) {
    out.push({ axis: 'x', message: '各軸の上限は下限より大きい必要があります' });
  }
  return out;
}

export function runL0(model: Model, draft: number): HydroResult | null {
  try {
    return computeHydrostatics(
      model.hull.geometry,
      { draft, rhoWater: model.vessel.rhoWater, kg: model.vessel.kg },
      {
        lpp: model.vessel.principal.lpp,
        beam: model.vessel.principal.beam,
        tanks: model.tanks.map((t) => t.data),
      },
    );
  } catch {
    return null;
  }
}

export function runStability(
  model: Model,
  extraWeights: WeightItem[],
  heelStepDeg = 2.5,
): L1Result {
  return runL1(
    model.hull.geometry,
    {
      rhoWater: model.vessel.rhoWater,
      lightship: model.vessel.lightship!,
      tanks: model.tanks,
      extraWeights,
      lpp: model.vessel.principal.lpp,
      beam: model.vessel.principal.beam,
    },
    { heelAngles: defaultHeelAngles(75, heelStepDeg) },
  );
}

export function l1InputOf(
  model: Model,
  extraWeights: WeightItem[],
  damage?: DamageInput,
): L1Input {
  return {
    rhoWater: model.vessel.rhoWater,
    lightship: model.vessel.lightship!,
    tanks: model.tanks,
    extraWeights,
    lpp: model.vessel.principal.lpp,
    beam: model.vessel.principal.beam,
    damage,
  };
}

export function runStrengthCalc(model: Model, extraWeights: WeightItem[]): StrengthResult {
  return computeStrength(model.hull.geometry, l1InputOf(model, extraWeights));
}

export function runDamage(
  model: Model,
  extraWeights: WeightItem[],
  damage: DamageInput,
  /** spaces open to the sea: their own contents are lost with the buoyancy */
  floodedIds: string[] = [],
): L1Result {
  let base = model;
  for (const id of floodedIds) {
    if (model.tanks.some((t) => t.id === id)) base = withTank(base, id, { fillPercent: 0 });
  }
  return runL1(base.hull.geometry, l1InputOf(base, extraWeights, damage), {
    heelAngles: defaultHeelAngles(75, 2.5),
  });
}

export function runWeather(model: Model, l1: L1Result): WeatherResult {
  return evaluateWeather({
    hull: model.hull.geometry,
    gz: l1.gz,
    equilibrium: l1.equilibrium,
    gm0: l1.gm0,
    lpp: model.vessel.principal.lpp,
    beam: model.vessel.principal.beam,
    kg: l1.equilibrium.kg,
    floodingAngleDeg: l1.floodingAngleDeg,
    erections: model.vessel.erections,
  });
}

export function runKnCurves(model: Model): KnCurve[] {
  const p = model.vessel.principal;
  // sweep to the displacement at ~90% depth draft
  const maxDisp = computeHydrostatics(
    model.hull.geometry,
    { draft: p.depth * 0.9, rhoWater: model.vessel.rhoWater, kg: model.vessel.kg },
    { lpp: p.lpp, beam: p.beam },
  ).displacement;
  const w = weightsAt(l1InputOf(model, []), 0, 0, model.hull.geometry);
  return crossCurves(model.hull.geometry, {
    rhoWater: model.vessel.rhoWater,
    lpp: p.lpp,
    beam: p.beam,
    lcg: w.x,
    displacements: defaultKnDisplacements(maxDisp),
    heelsDeg: [10, 20, 30, 40, 50, 60],
  });
}

/** ILLC freeboard for this hull, with the summer-draft hydro figures filled in. */
export function runFreeboardCalc(model: Model): FreeboardResult {
  const p = model.vessel.principal;
  const l0 = (draft: number) =>
    computeHydrostatics(
      model.hull.geometry,
      { draft, rhoWater: model.vessel.rhoWater, kg: model.vessel.kg },
      { lpp: p.lpp, beam: p.beam },
    );
  const cb85 = l0(0.85 * p.depth).cb;
  const cwf = forwardWaterplaneCoefficient(model.hull.geometry, p.lpp, p.beam, 0.85 * p.depth);
  const fcl = model.vessel.erections?.find((e) => e.id === 'erection:fcl');
  const forecastle = fcl
    ? { length: Math.max(0, p.lpp - fcl.x0), height: fcl.z1 - fcl.z0 }
    : undefined;
  // freeboard is independent of draft, so one pass suffices; the summer-draft
  // hydro figures for the FWA come from a second L0 run at that draft
  const first = computeFreeboard({
    lpp: p.lpp, beam: p.beam, depth: p.depth, cb85, cwf, forecastle,
    rhoWater: model.vessel.rhoWater,
  });
  const atSummer = l0(first.summerDraft);
  return computeFreeboard({
    lpp: p.lpp, beam: p.beam, depth: p.depth, cb85, cwf, forecastle,
    rhoWater: model.vessel.rhoWater,
    summerDisplacement: atSummer.displacement,
    summerTpc: atSummer.tpc,
  });
}

/** Class-rule envelope defaults for this hull (Cb at the design draft). */
export function ruleDefaults(model: Model): RuleEnvelope {
  const p = model.vessel.principal;
  const cb = computeHydrostatics(
    model.hull.geometry,
    { draft: p.designDraft, rhoWater: model.vessel.rhoWater, kg: model.vessel.kg },
    { lpp: p.lpp, beam: p.beam },
  ).cb;
  return ruleEnvelope({ lpp: p.lpp, beam: p.beam, cb });
}

// ---- damage zones ----------------------------------------------------------

export interface DamageZone {
  x0: number;
  x1: number;
  permeability: number;
  y0?: number;
  y1?: number;
  z0?: number;
  z1?: number;
}

/**
 * Flooded zones for a set of selected spaces. Compartments flood full-beam;
 * tanks flood only their own box, so a wing-tank damage is asymmetric and a
 * double-bottom breach leaves the hold above it dry.
 */
export function zonesForSpaces(model: Model, ids: string[], mu: number): DamageZone[] {
  const zones: DamageZone[] = [];
  for (const id of ids) {
    const e = model.entities.find((x) => x.id === id);
    if (!e) continue;
    if (e.kind === 'compartment') {
      const d = e.data as { x0: number; x1: number };
      zones.push({ x0: d.x0, x1: d.x1, permeability: mu });
    } else if (e.kind === 'tank') {
      const d = e.data as TankEntityData;
      zones.push({ x0: d.x0, x1: d.x1, y0: d.y0, y1: d.y1, z0: d.z0, z1: d.z1, permeability: mu });
    }
  }
  return zones;
}

/**
 * Model an open cross-flooding arrangement: every transversely-limited zone
 * gains its mirror image, restoring symmetry. Duplicates (a pair the user
 * already selected on both sides) are collapsed by extent.
 */
export function withCrossFlooding(zones: DamageZone[]): DamageZone[] {
  const byKey = new Map<string, DamageZone>();
  const key = (z: DamageZone) =>
    `${z.x0}|${z.x1}|${z.y0 ?? 'f'}|${z.y1 ?? 'f'}|${z.z0 ?? 'f'}`;
  for (const z of zones) byKey.set(key(z), z);
  for (const z of zones) {
    if (z.y0 === undefined || z.y1 === undefined) continue;
    if (Math.abs(z.y0 + z.y1) < 1e-9) continue; // already symmetric about CL
    const mirrored: DamageZone = { ...z, y0: -z.y1, y1: -z.y0 };
    byKey.set(key(mirrored), mirrored);
  }
  return [...byKey.values()];
}

/** True when any zone is off-centre (the case cross-flooding exists for). */
export function hasAsymmetricZone(zones: DamageZone[]): boolean {
  return zones.some(
    (z) => z.y0 !== undefined && z.y1 !== undefined && Math.abs(z.y0 + z.y1) > 1e-9,
  );
}

// ---- regulatory extensions -------------------------------------------------

/**
 * Grain surfaces of the cargo holds. A partly filled hold shifts over its full
 * plan at the surface; a filled and trimmed hold is taken to shift only inside
 * its hatchways. The voids under the side decks are not included.
 */
export function grainHoldsOf(model: Model, cargo: CargoLoads, partlyFilledIds: string[]): GrainHold[] {
  return holdsOf(model).map((h) => {
    const partlyFilled = partlyFilledIds.includes(h.id);
    if (partlyFilled) {
      const level = stowOf(model, cargo).find((s) => s.id === h.id)?.level ?? h.box.z1;
      const g = spaceGeometry(model.hull.geometry, h.box);
      const z = Math.min(Math.max(level, h.box.z0 + 0.1), h.box.z1 - 0.01);
      const inertia = surfaceInertia(g, z);
      const length = h.box.x1 - h.box.x0;
      // equivalent rectangle with the same second moment
      return { id: h.id, name: h.name, length, breadth: Math.cbrt((12 * inertia) / length), partlyFilled };
    }
    const hatches = (model.vessel.erections ?? []).filter(
      (e) => e.id.includes('hatch') && e.x0 >= h.box.x0 - 0.1 && e.x1 <= h.box.x1 + 0.1,
    );
    const length = hatches.reduce((a, e) => a + e.x1 - e.x0, 0) || h.box.x1 - h.box.x0;
    const b3 = hatches.reduce((a, e) => a + (e.x1 - e.x0) * (2 * e.halfBreadth) ** 3, 0);
    return {
      id: h.id, name: h.name, length,
      breadth: hatches.length ? Math.cbrt(b3 / length) : model.vessel.principal.beam, partlyFilled,
    };
  });
}

export function runGrain(
  model: Model,
  l1: L1Result,
  cargo: CargoLoads,
  partlyFilledIds: string[],
  stowageFactor: number,
): GrainResult {
  return evaluateGrain({
    holds: grainHoldsOf(model, cargo, partlyFilledIds),
    stowageFactor,
    displacement: l1.equilibrium.displacement,
    gz: l1.gz,
    gm0: l1.gm0,
    floodingAngleDeg: l1.floodingAngleDeg,
    deckImmersionAngleDeg: l1.deckImmersionAngleDeg,
  });
}

/** Watertight zones for the subdivision index: peaks + compartments. */
export function subdivisionZonesOf(model: Model): SubdivisionZone[] {
  const lpp = model.vessel.principal.lpp;
  const comps = model.entities
    .filter((e) => e.kind === 'compartment')
    .map((e) => e.data as { name: string; x0: number; x1: number; purpose?: string })
    .sort((a, b) => a.x0 - b.x0);
  const zones: SubdivisionZone[] = [];
  const first = comps[0]?.x0 ?? lpp / 3;
  if (first > 0.5) {
    zones.push({ id: 'zone:apt', name: '船尾ピーク', x0: model.hull.geometry.stations[0].x, x1: first, permeability: 0.95 });
  }
  for (const c of comps) {
    zones.push({
      id: `zone:${c.name}`,
      name: c.name,
      x0: c.x0,
      x1: c.x1,
      permeability: c.purpose === 'machinery' ? 0.85 : c.purpose === 'cargo' ? 0.7 : 0.95,
    });
  }
  const last = comps[comps.length - 1]?.x1 ?? (2 * lpp) / 3;
  if (last < lpp - 0.5) {
    zones.push({ id: 'zone:fpt', name: '船首ピーク', x0: last, x1: model.hull.geometry.stations.at(-1)!.x, permeability: 0.95 });
  }
  return zones;
}

export function runSubdivision(model: Model, extraWeights: WeightItem[]): SubdivisionResult {
  const zones = subdivisionZonesOf(model);
  // the index is defined on the subdivision length; end zones run past the
  // perpendiculars only for the buoyancy they lose
  return evaluateSubdivision(model.vessel.principal.lpp, zones, {
    solveDamage: (damage) =>
      runL1(model.hull.geometry, l1InputOf(model, extraWeights, damage), {
        heelAngles: defaultHeelAngles(40, 5),
      }),
    floodingAngleDeg: 40,
  });
}

/** Wing tanks that can host a breach (they have a mirrored partner). */
export function breachableTanks(model: Model): { id: string; name: string; mirror: string | null }[] {
  const out: { id: string; name: string; mirror: string | null }[] = [];
  for (const t of model.tanks) {
    const d = t.data;
    if (Math.abs(d.y0 + d.y1) < 1e-9) continue; // centreline space
    const mirror =
      model.tanks.find(
        (m) =>
          Math.abs(m.data.x0 - d.x0) < 1e-6 &&
          Math.abs(m.data.x1 - d.x1) < 1e-6 &&
          Math.abs(m.data.y0 + d.y1) < 1e-6 &&
          Math.abs(m.data.y1 + d.y0) < 1e-6,
      )?.id ?? null;
    out.push({ id: t.id, name: d.name, mirror });
  }
  return out;
}

function spaceOfTank(model: Model, id: string, mu: number): FloodSpace {
  const t = model.tanks.find((x) => x.id === id)!;
  const d = t.data;
  return {
    id,
    x0: d.x0, x1: d.x1, y0: d.y0, y1: d.y1, z0: d.z0, z1: d.z1,
    permeability: mu,
    conformal: d.conformal,
  };
}

export function runTransient(
  model: Model,
  extraWeights: WeightItem[],
  opts: { tankId: string; breachArea: number; duct: boolean; ductArea: number },
): FloodingResult {
  const space = spaceOfTank(model, opts.tankId, 0.95);
  const mirror = breachableTanks(model).find((b) => b.id === opts.tankId)?.mirror ?? null;
  const scenario: FloodingScenario = {
    space,
    breach: {
      area: opts.breachArea,
      cd: 0.6,
      z: space.z0 + 0.25 * (space.z1 - space.z0),
    },
    duct:
      opts.duct && mirror
        ? {
            toSpace: spaceOfTank(model, mirror, 0.95),
            area: opts.ductArea,
            cd: 0.6,
            z: space.z0 + 0.1,
          }
        : undefined,
    dt: 4,
    tMax: 480,
  };
  // the flooded tank's own contents are irrelevant once breached — empty it
  const emptied = withTank(model, opts.tankId, { fillPercent: 0 });
  const base = mirror && opts.duct ? withTank(emptied, mirror, { fillPercent: 0 }) : emptied;
  return simulateFlooding(model.hull.geometry, l1InputOf(base, extraWeights), scenario);
}

/** One equilibrium solve at an imposed heel, for the 3D lever inspection. */
export function inspectHeel(
  model: Model,
  extraWeights: WeightItem[],
  heelDeg: number,
): EquilibriumState {
  return solveAtHeel(model.hull.geometry, l1InputOf(model, extraWeights), heelDeg);
}

/** Deadweight summary of the current tank contents. */
export function tankSummary(model: Model) {
  let mass = 0;
  let capacity = 0;
  let volume = 0;
  let slack = 0;
  for (const t of model.tanks) {
    const s = tankState(t.data, model.hull.geometry);
    mass += s.fluidMass;
    capacity += s.capacity;
    volume += s.fluidVolume;
    if (s.freeSurfaceMoment > 0) slack += 1;
  }
  return { mass, capacity, volume, slack };
}
