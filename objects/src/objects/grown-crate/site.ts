import type { Vector3 } from 'three';
import type { Footing } from '../../contract';
import { clamp01, lerp, type PartBin, smoothstep } from '../../kit/shapes';
import type { Spot } from '../../kit/soft-parts';
import { CRATE } from '../house/crate';
import { COVER, EAVE, EAVE_METERS, HouseForm, type Side } from '../house/form';
import { type Household, householdOf } from '../house/household';
import { roofPoint } from '../house/roof';
import type { House } from '../house/traits';

/** What the place does to a house, as numbers for the parameter `world`. */
export const WORLD = {
  /** Thin air over soil: the sky lets radiation through, and soil stops it. */
  thinSoil: 0,
  /** The same over ice, where a warm house must not touch what covers it. */
  thinIce: 1,
  /** Thick air: nothing to fear from the sky but wind and rain. */
  windy: 2,
  /** A deck in the clouds: nothing heavy, and acid mist on every cloth. */
  floating: 3,
} as const;

/** Everything that the builders of additions need to know about the house they stand at. */
export interface Site {
  parts: PartBin;
  form: HouseForm;
  footing: Footing;
  /** 1 after about 4 years of a full house, 2 after about 15 of them. */
  stage: 1 | 2;
  random: () => number;
  /** A number in [from, to), drawn from the seed. */
  between: (from: number, to: number) => number;
  /** Where the end frame meets the ground. All that belongs to the tall end is measured from here. */
  endX: number;
  /** Middle of the large window. */
  windowX: number;
  /** Who lives here, which tells what stands under the eaves at the back. */
  household: Household;
  /** The strap where the first shelter over the beds begins, and its place on the ground. */
  bed: { t: number; x: number };
}

/** The roof cloth lies on the hull down to here, as a share of its way from the ridge to the eave. */
const LEAVES_HULL = 0.68;
/** The eave over the front reaches at most this far past the wall. Its exact cut is not known here. */
const FRONT_EAVE = 0.48;
/** Where poles at the back prop up the eave of a house, and the outermost thing under any other eave. */
export const RAISED = { z: -3.86, y: 3.16 } as const;

/**
 * People cover first where they sleep, and that is the tall end. Two bays belong to it, but none
 * where somebody works under the eave at the back.
 */
function bedOf(form: HouseForm, { rear, raised }: Household): Site['bed'] {
  const last = form.straps.length - 1;
  let first = last - 2;
  const isTaken = (bay: number): boolean =>
    (rear[bay] !== 'none' && rear[bay] !== 'mat') ||
    (raised !== null && bay >= raised[0] && bay < raised[1]);
  while (first < last - 1 && isTaken(first)) first += 1;
  const t = form.straps[first]!;
  return { t, x: form.shiftAlong(t, 0) };
}

export function createSite(
  parts: PartBin,
  options: { bays: number; windows: number; footing: Footing; stage: number },
  random: () => number,
): Site {
  const form = new HouseForm(options);
  const household = householdOf(options.bays, options.windows);
  return {
    parts,
    form,
    footing: options.footing,
    stage: options.stage >= 2 ? 2 : 1,
    random,
    between: (from, to) => lerp(from, to, random()),
    endX: form.shiftAlong(1, 0),
    windowX: form.livingX,
    household,
    bed: bedOf(form, household),
  };
}

/** How far the root of the house stands from the origin of its form, as in the house itself. */
export const shiftOf = (form: HouseForm, footing: Footing): number =>
  -((7.9 - form.lengthMeters) / 2 + (footing === 'deck' ? 0.33 : 0));

/** The deck before the door, and the way up to it. Nothing may stand in it. */
export const DOORWAY = { left: 3.22, right: 5.76, far: 4.6 } as const;
/** The wall to the right of the crate keeps the shovel, the hatch, and the lines free. */
export const RIGHT = CRATE.right;

/** Where the roof of the crate begins to round over. What lies on it ends here. */
export const ROOF_EDGE = CRATE.right - 0.36;

/** Height of the outermost thing that the house itself carries on its ridge. */
export function spineTop(form: HouseForm, x: number): number {
  const t = clamp01(form.tAt(Math.min(x, CRATE.left), 4));
  return form.spinePoint(t).y + 0.09;
}

/** The roof cloth of the house: `v` runs from the ridge (0) over its lower support to the eave (1). */
export function clothPoint({ form, household }: Site, t: number, v: number, side: Side): Vector3 {
  const eaves = { front: FRONT_EAVE, back: household.eaveMeters };
  return roofPoint({ form, traits: { eaves } } as House, t, v, side);
}

/** What the filled cover over the beds adds to the height of the roof at a place, in meters. */
export function coverMeters({ form, household }: Site, t: number, s: number, side: Side): number {
  const { cover } = household;
  if (side === 1 && cover.sides !== 'both') return 0;
  const from = cover.bays === 1 ? form.straps[form.straps.length - 2]! : form.coverStrap;
  return (
    COVER.crownMeters *
    smoothstep(from - 0.05, from - 0.01, t) *
    smoothstep(COVER.from - 0.05, COVER.from, s) *
    smoothstep(COVER.to + 0.03, COVER.to - 0.01, s)
  );
}

/** A place on the outermost layer of the roof, `lift` above it, and the direction away from it. */
export function roofPlace(site: Site, t: number, v: number, side: Side, lift: number): Spot {
  const { form } = site;
  const step = 0.02;
  const at = (dt: number, dv: number): Vector3 => clothPoint(site, t + dt, v + dv, side);
  const [dt, dv] = [t > 0.5 ? -step : step, v > 0.5 ? -step : step];
  const point = at(0, 0);
  const normal = at(dt, 0).sub(point).cross(at(0, dv).sub(point)).normalize();
  if (normal.y < 0) normal.negate();
  // The same place on the hull, along which the cover is measured.
  const s = lerp(1 - form.ridgeScallop(t), COVER.from, v / LEAVES_HULL);
  return { point: point.addScaledVector(normal, lift + coverMeters(site, t, s, side)), normal };
}

/** The eaves stand out this far on each side of the ridge line, in meters. */
const EAVE_REACH = { front: 2.62, back: 2.76 } as const;

/**
 * Upper side of the house at a place, in meters: the cloth with its swelling, the filled cover, the
 * eaves, and the crate. Beyond the eaves it falls away at once, because there the wall is far below.
 */
export function houseTop(form: HouseForm, x: number, z: number): number {
  const deep = Math.abs(z);
  if (x > CRATE.left - 0.25) return deep < 2 ? CRATE.top + 0.28 * (1 - (deep / 2) ** 4) : 0;
  const t = clamp01(form.tAt(x, 3.4));
  if (deep > (z > 0 ? EAVE_REACH.front : EAVE_REACH.back)) return 0;
  let [low, high] = [EAVE - 0.1, 1];
  for (let step = 0; step < 12; step += 1) {
    const middle = (low + high) / 2;
    if (form.sectionAt(t, middle)[0] > deep) low = middle;
    else high = middle;
  }
  const y = form.sectionAt(t, low)[1];
  return Math.max(y, EAVE_METERS - 0.2) + 0.2;
}
