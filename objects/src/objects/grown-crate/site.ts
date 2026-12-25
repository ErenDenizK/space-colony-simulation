import type { Footing } from '../../contract';
import { clamp01, lerp, type PartBin } from '../../kit/shapes';
import { CRATE } from '../house/crate';
import { EAVE, EAVE_METERS, HouseForm } from '../house/form';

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
  /** 1 about 8 years after the landing, 2 about 35 years after it. */
  stage: 1 | 2;
  random: () => number;
  /** A number in [from, to), drawn from the seed. */
  between: (from: number, to: number) => number;
  /** Where the end frame meets the ground. All that belongs to the tall end is measured from here. */
  endX: number;
  /** Middle of the large window. */
  windowX: number;
}

export function createSite(
  parts: PartBin,
  options: { bays: number; windows: number; footing: Footing; stage: number },
  random: () => number,
): Site {
  const form = new HouseForm(options);
  return {
    parts,
    form,
    footing: options.footing,
    stage: options.stage >= 2 ? 2 : 1,
    random,
    between: (from, to) => lerp(from, to, random()),
    endX: form.shiftAlong(1, 0),
    windowX: form.livingX,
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

/**
 * Upper side of the house at a place, in meters: the cloth with its swelling, the filled cover, and
 * the crate. Below the eave it falls away at once, because there the wall stands upright.
 */
export function houseTop(form: HouseForm, x: number, z: number): number {
  const deep = Math.abs(z);
  if (x > CRATE.left - 0.25) return deep < 2 ? CRATE.top + 0.28 * (1 - (deep / 2) ** 4) : 0;
  const t = clamp01(form.tAt(x, 3.4));
  if (deep > 2.08) return 0;
  let [low, high] = [EAVE - 0.1, 1];
  for (let step = 0; step < 12; step += 1) {
    const middle = (low + high) / 2;
    if (form.sectionAt(t, middle)[0] > deep) low = middle;
    else high = middle;
  }
  const y = form.sectionAt(t, low)[1];
  return Math.max(y, deep > 1.8 ? EAVE_METERS - 0.2 : y) + 0.2;
}
