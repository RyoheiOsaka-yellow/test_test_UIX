/**
 * Bulk cargo stowed in a hold. The hold is the space between the tank top and
 * the deck, bounded by the shell; the cargo is trimmed level, so its centre of
 * gravity and lengthwise distribution follow from the hold's own geometry.
 */

import type { WeightItem } from './hydroL1.js';
import { fluidInSpace, fluidSlices, spaceGeometry, type SpaceBox } from './tankGeometry.js';
import type { HullGeometry } from './types.js';

export interface HoldStow {
  capacity: number;
  /** stowed volume [m³]; may exceed the capacity, see `overflow` */
  volume: number;
  fillPercent: number;
  overflow: boolean;
  /** height of the levelled surface [m] */
  level: number;
  weight: WeightItem;
}

/** The gap kept between hold cargo and the shell, for frames and lining. */
export function holdBox(x0: number, x1: number, beam: number, tankTop: number, deck: number): SpaceBox {
  return { x0, x1, y0: -beam / 2, y1: beam / 2, z0: tankTop, z1: deck };
}

export function stowHold(
  hull: HullGeometry,
  box: SpaceBox,
  id: string,
  name: string,
  mass: number,
  /** stowage factor [m³/t] */
  stowageFactor: number,
): HoldStow {
  const g = spaceGeometry(hull, box);
  const volume = mass * stowageFactor;
  const inHold = Math.min(volume, g.capacity);
  const f = fluidInSpace(g, inHold, { x: 0, y: 0, z: 1 });
  const perM3 = inHold > 0 ? mass / inHold : 0;
  const slices = fluidSlices(g, f).map((q) => ({ x0: q.x0, x1: q.x1, mass: q.volume * perM3 }));
  return {
    capacity: g.capacity,
    volume,
    fillPercent: g.capacity > 0 ? (100 * volume) / g.capacity : 0,
    overflow: volume > g.capacity * (1 + 1e-9),
    level: f.level,
    weight: { id, name, mass, x: f.cx, y: f.cy, z: f.cz, slices },
  };
}
