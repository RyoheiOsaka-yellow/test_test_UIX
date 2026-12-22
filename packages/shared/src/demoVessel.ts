/**
 * The demo vessel — MV Aurora, a 120 m general cargo ship.
 *
 * This lives in the shared package because it is domain data, not server
 * fixture data: the API seeds a branch from it, and the standalone viewer
 * builds its whole model from it without a database.
 */

import { defaultShipForm, generateShipForm, type ShipFormParams } from './shipform.js';
import type {
  CompartmentEntityData,
  DeckEntityData,
  Entity,
  ErectionBlock,
  Fluid,
  Relation,
  TankEntityData,
  VesselEntityData,
} from './types.js';

export const DEMO_LPP = 120;
export const DEMO_BEAM = 20;
export const DEMO_DEPTH = 12;
export const DEMO_DESIGN_DRAFT = 7;

export const DEMO_FORM: ShipFormParams = {
  ...defaultShipForm({ lpp: DEMO_LPP, beam: DEMO_BEAM, depth: DEMO_DEPTH, draft: DEMO_DESIGN_DRAFT }),
  bowFullness: 2.05,
  sternFullness: 1.42,
  runEnd: 0.36,
  entranceStart: 0.64,
};

export const SW: Fluid = { name: 'Sea Water Ballast', density: 1.025 };
export const HFO: Fluid = { name: 'Heavy Fuel Oil', density: 0.98 };
export const FW: Fluid = { name: 'Fresh Water', density: 1.0 };

/** Longitudinal subdivision: watertight bulkheads [m from AP]. */
export const DEMO_BULKHEADS = [12, 30, 66, 102, 111.5];
export const DEMO_TANKTOP = 1.8;

interface TankSpec {
  id: string;
  name: string;
  box: [number, number, number, number, number, number];
  fluid: Fluid;
  fill: number;
}

/**
 * All tanks follow the shell plating, so a box may simply run out to the full
 * beam; the capacity is what the hull form leaves inside it.
 */
export const DEMO_TANKS: TankSpec[] = [
  { id: 'tank:APT.C', name: 'Aft Peak Tank', box: [4.5, 12, -10, 10, 0, 8.4], fluid: SW, fill: 0 },
  { id: 'tank:FPT.C', name: 'Fore Peak Tank', box: [111.5, 119, -10, 10, 0, 9], fluid: SW, fill: 0 },
  { id: 'tank:WB1.P', name: 'No.1 WB Tank (P)', box: [30, 54, -10, -0.6, 0, 1.8], fluid: SW, fill: 100 },
  { id: 'tank:WB1.S', name: 'No.1 WB Tank (S)', box: [30, 54, 0.6, 10, 0, 1.8], fluid: SW, fill: 100 },
  { id: 'tank:WB2.P', name: 'No.2 WB Tank (P)', box: [54, 78, -10, -0.6, 0, 1.8], fluid: SW, fill: 35 },
  { id: 'tank:WB2.S', name: 'No.2 WB Tank (S)', box: [54, 78, 0.6, 10, 0, 1.8], fluid: SW, fill: 35 },
  { id: 'tank:WB3.P', name: 'No.3 WB Tank (P)', box: [78, 102, -10, -0.6, 0, 1.8], fluid: SW, fill: 100 },
  { id: 'tank:WB3.S', name: 'No.3 WB Tank (S)', box: [78, 102, 0.6, 10, 0, 1.8], fluid: SW, fill: 100 },
  { id: 'tank:FDT.C', name: 'Forward Deep Tank', box: [102, 111.5, -10, 10, 0, 9], fluid: SW, fill: 80 },
  { id: 'tank:FO1.P', name: 'No.1 HFO Tank (P)', box: [25.2, 30, -8.6, -2, 1.8, 9], fluid: HFO, fill: 85 },
  { id: 'tank:FO1.S', name: 'No.1 HFO Tank (S)', box: [25.2, 30, 2, 8.6, 1.8, 9], fluid: HFO, fill: 85 },
  { id: 'tank:FW1.C', name: 'Fresh Water Tank', box: [4.5, 9.5, -5, 5, 8.6, 11.2], fluid: FW, fill: 90 },
];

export const DEMO_COMPARTMENTS: { id: string; data: CompartmentEntityData }[] = [
  { id: 'comp:ER', data: { kind: 'compartment', name: 'Engine Room', x0: 12, x1: 30, purpose: 'machinery' } },
  { id: 'comp:CH1', data: { kind: 'compartment', name: 'Cargo Hold 1', x0: 30, x1: 66, purpose: 'cargo' } },
  { id: 'comp:CH2', data: { kind: 'compartment', name: 'Cargo Hold 2', x0: 66, x1: 102, purpose: 'cargo' } },
  { id: 'comp:FD', data: { kind: 'compartment', name: 'Forward Deep Space', x0: 102, x1: 111.5, purpose: 'ballast' } },
];

/** Enclosed forecastle, deckhouse and deck gear, drawn in 3D and used as windage. */
export const DEMO_ERECTIONS: ErectionBlock[] = [
  { id: 'erection:fcl', name: '船首楼', x0: 111, x1: 123, z0: 12, z1: 14.5, halfBreadth: 8 },
  { id: 'erection:house', name: '居住区', x0: 13, x1: 25, z0: 12, z1: 25.5, halfBreadth: 8 },
  { id: 'erection:bridge', name: '船橋', x0: 17, x1: 25.5, z0: 25.5, z1: 28.6, halfBreadth: 10 },
  { id: 'erection:funnel', name: '煙突', x0: 7.6, x1: 12.4, z0: 12, z1: 27.5, halfBreadth: 2.2 },
  { id: 'erection:hatch1a', name: 'No.1 ハッチ', x0: 33, x1: 46, z0: 12, z1: 14.1, halfBreadth: 7 },
  { id: 'erection:hatch1b', name: 'No.2 ハッチ', x0: 51, x1: 64, z0: 12, z1: 14.1, halfBreadth: 7 },
  { id: 'erection:hatch2a', name: 'No.3 ハッチ', x0: 68, x1: 81, z0: 12, z1: 14.1, halfBreadth: 7 },
  { id: 'erection:hatch2b', name: 'No.4 ハッチ', x0: 86, x1: 99, z0: 12, z1: 14.1, halfBreadth: 6 },
  { id: 'erection:crane1', name: 'No.1 クレーン', x0: 47.2, x1: 49.8, z0: 12, z1: 25, halfBreadth: 1.3 },
  { id: 'erection:crane2', name: 'No.2 クレーン', x0: 82.2, x1: 84.8, z0: 12, z1: 25, halfBreadth: 1.3 },
];

export const DEMO_DECKS: { id: string; data: DeckEntityData }[] = [
  { id: 'deck:main', data: { kind: 'deck', name: 'Main Deck', z: DEMO_DEPTH } },
  { id: 'deck:tanktop', data: { kind: 'deck', name: 'Tank Top', z: DEMO_TANKTOP } },
];

export function demoVesselData(): VesselEntityData {
  return {
    kind: 'vessel',
    name: 'MV Aurora',
    principal: {
      lpp: DEMO_LPP,
      beam: DEMO_BEAM,
      depth: DEMO_DEPTH,
      designDraft: DEMO_DESIGN_DRAFT,
    },
    rhoWater: 1.025,
    kg: 7.4,
    // ≈ 0.13·L·B·D for a geared cargo ship; machinery and house aft
    lightship: { mass: 3650, lcg: 51.5, vcg: 8.3 },
    erections: DEMO_ERECTIONS,
  };
}

export function demoTankData(spec: TankSpec): TankEntityData {
  const [x0, x1, y0, y1, z0, z1] = spec.box;
  return {
    kind: 'tank',
    name: spec.name,
    x0, x1, y0, y1, z0, z1,
    fluid: spec.fluid,
    fillPercent: spec.fill,
    conformal: true,
  };
}

/** Every entity of the demo vessel, in a stable order. */
export function demoEntities(): Entity[] {
  return [
    { id: 'vessel:self', kind: 'vessel', data: demoVesselData() },
    {
      id: 'hull:main',
      kind: 'hull',
      data: {
        kind: 'hull',
        name: 'Main Hull',
        geometry: generateShipForm(DEMO_FORM, DEMO_BULKHEADS),
        form: DEMO_FORM,
      },
    },
    ...DEMO_TANKS.map((t): Entity => ({ id: t.id, kind: 'tank', data: demoTankData(t) })),
    ...DEMO_COMPARTMENTS.map((c): Entity => ({ id: c.id, kind: 'compartment', data: c.data })),
    ...DEMO_DECKS.map((d): Entity => ({ id: d.id, kind: 'deck', data: d.data })),
  ];
}

/** Structural relations of the demo vessel. */
export function demoRelations(): Relation[] {
  const contained = [
    ...DEMO_TANKS.map((t) => t.id),
    ...DEMO_COMPARTMENTS.map((c) => c.id),
    ...DEMO_DECKS.map((d) => d.id),
  ];
  return [
    { fromId: 'vessel:self', toId: 'hull:main', type: 'contains' },
    ...contained.map((id): Relation => ({ fromId: 'hull:main', toId: id, type: 'contains' })),
  ];
}
