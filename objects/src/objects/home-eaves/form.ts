import type { Footing, ParameterValues } from '../../contract';
import { clamp01, lerp, type PartBin } from '../../kit/shapes';
import { Sweep } from './sweep';

/** What was asked for, in words. */
export interface Wishes {
  isBorn: boolean;
  isIce: boolean;
  /** 0 light, 1 usual, 2 heavy. */
  weight: 0 | 1 | 2;
  isFrigid: boolean;
  /** 0 short, 1, 2 long. */
  length: number;
  /** Windows beside the large one, 0 to 2. */
  panes: number;
  isLit: boolean;
}

export function readWishes(values: ParameterValues): Wishes {
  const { hands = 0, matter = 0, weight = 1, frigid = 0, length = 1, panes = 1, lit = 1 } = values;
  return {
    isBorn: hands >= 0.5,
    isIce: matter >= 0.5,
    weight: Math.min(2, Math.max(0, Math.round(weight))) as 0 | 1 | 2,
    isFrigid: frigid >= 0.5,
    length: Math.min(2, Math.max(0, Math.round(length))),
    panes: Math.min(2, Math.max(0, Math.round(panes))),
    isLit: lit >= 0.5,
  };
}

/** A rectangle in a wall that looks along +z. */
export interface Opening {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
}

/** Every size of the house, in meters. The rooms, the walls, and the roof all read it. */
export interface Form {
  wishes: Wishes;
  /** The floor of the rooms and of the veranda or hall. */
  floor: number;
  /** Outer face of the front wall. */
  wallZ: number;
  /** How far a second skin of ice stands out from the hull, or 0. Only the cabin has one. */
  coat: number;
  wallDepth: number;
  window: Opening;
  others: Opening[];
  /** `jamb` reaches from the opening to the outer side of the lock. */
  door: { x: number; width: number; height: number; z: number; jamb: number };
  /** Outer ends of the walls. */
  left: number;
  right: number;
  /** Inner faces of the living room. */
  room: { left: number; right: number; front: number; back: number };
  roof: Sweep;
  /** Thickness of the roof, and of everything that carries it below. */
  thick: number;
  frame: number;
  /** Outer edge of the veranda or hall. */
  hallZ: number;
  /** Where the front posts stand. */
  postsZ: number;
  /** Places of rafters or arches along the house. */
  bays: number[];
}

/** One house while it is being built. */
export interface House {
  parts: PartBin;
  form: Form;
  footing: Footing;
  random: () => number;
}

/** 3 values for the 3 weights. */
export const byWeight = <T>({ weight }: Wishes, light: T, usual: T, heavy: T): T =>
  [light, usual, heavy][weight]!;

export const planHouse = (wishes: Wishes): Form =>
  wishes.isBorn ? planSweep(wishes) : planCabin(wishes);

/** Front posts of the cabin where everything weighs too much. */
const CABIN_POSTS = [-4.95, -1.72, 1.85, 4.95];

/**
 * The cabin of the ship under a roof from Earth. Its builders draw the same house on every world:
 * steps of 18 cm, a door for Earth, a gable against rain. Only posts and overhang give in a little.
 */
function planCabin(wishes: Wishes): Form {
  const floor = wishes.isFrigid ? 1.16 : 0.58;
  const wallZ = 1.5;
  const right = [3.3, 4.0, 4.6][wishes.length]!;
  const left = -3.05;
  const window = { x: 0.05, y: floor + 1.36, width: 2.1, height: 1.36, radius: 0.24 };
  const smaller = wishes.isFrigid ? 0.62 : 0.86;
  // Beside deep frames there is less room.
  const others = (wishes.isFrigid || wishes.isIce ? [2.92] : [2.5, 3.66])
    .filter((x, i) => i < wishes.panes && x + smaller / 2 < right - 0.42)
    .map((x) => ({
      x,
      y: floor + 1.52,
      width: smaller,
      height: smaller,
      radius: wishes.isFrigid ? smaller / 2 : 0.24,
    }));
  // Quilts lie on top of the hull as well.
  const lift = byWeight(wishes, 0.35, 0, -0.3) + floor - 0.58 + (wishes.isFrigid ? 0.24 : 0);
  const reach = byWeight(wishes, 6.95, 6.7, 6.2) - (2 - wishes.length) * 0.35;
  const eaveZ = byWeight(wishes, 4.05, 3.85, 3.55);
  const roof = new Sweep((x) => {
    const share = clamp01((x + reach) / (2 * reach));
    // The ridge climbs to the right, where the weather comes from.
    const climb = byWeight(wishes, 1.55, 1.25, 0.75) * share ** 2.1;
    // Under too much weight the front beam gave way in one place, between the last two posts.
    const along = clamp01((x - CABIN_POSTS[2]!) / (CABIN_POSTS[3]! - CABIN_POSTS[2]!));
    const sag = wishes.weight === 2 ? 0.2 * Math.sin(along * Math.PI) ** 1.4 : 0;
    const ridge = 4.55 + lift + climb;
    const eave = 3.12 + lift + 0.42 * climb - sag;
    return [
      [eaveZ, eave],
      [2.55, eave + 0.34 + 0.05 * climb],
      [1.0, lerp(eave, ridge, 0.66)],
      [-0.35, ridge],
      [-1.55, ridge - 0.62 - 0.12 * climb],
      [-2.9, lerp(ridge, 2.2, 0.62)],
      [-4.0, 1.95 + lift * 0.5 + 0.1 * climb],
      [-4.55, 1.35 + lift * 0.5],
    ];
  }, reach);
  const bays = byWeight(wishes, [-5.0, -1.6, 1.72, 5.3], [-5.0, -1.6, 1.72, 5.1], CABIN_POSTS).map(
    (x) => (x > 4 ? x - (2 - wishes.length) * 0.35 : x),
  );
  return {
    wishes,
    floor,
    wallZ,
    coat: wishes.isIce ? 0.46 : 0,
    wallDepth: 0.42,
    window,
    others,
    door: { x: -4.05, width: 0.98, height: 1.86, z: 2.25, jamb: 0.37 },
    left,
    right,
    room: { left: -2.55, right: right - 0.45, front: wallZ - 0.42, back: -1.95 },
    roof,
    thick: 0.12,
    frame: byWeight(wishes, 0.12, 0.16, 0.24),
    hallZ: 3.35,
    postsZ: 3.1,
    bays,
  };
}

/**
 * The roof has become the house: one sweep from the front eave to the ground behind. Weight decides
 * how far it flies, and what it is made of.
 */
function planSweep(wishes: Wishes): Form {
  const { isFrigid } = wishes;
  const floor = isFrigid ? byWeight(wishes, 1.3, 1.1, 0.85) : byWeight(wishes, 0.84, 0.42, 0.26);
  const wallZ = isFrigid ? 1.25 : 1.1;
  const wallDepth = isFrigid ? 0.72 : byWeight(wishes, 0.26, 0.32, 0.46);
  const right = [3.5, 4.1, 4.7][wishes.length]!;
  const left = -4.75;
  const window = {
    x: 0.45,
    y: floor + byWeight(wishes, 1.5, 1.38, 1.3),
    width: isFrigid ? 2.0 : byWeight(wishes, 2.7, 2.6, 2.05),
    height: isFrigid ? 1.3 : byWeight(wishes, 1.85, 1.56, 1.3),
    radius: isFrigid ? 0.2 : 0.1,
  };
  const pane = isFrigid ? 0.5 : byWeight(wishes, 0.95, 0.95, 0.72);
  const first = window.x + window.width / 2 + pane / 2 + (isFrigid ? 0.52 : 0.32);
  const others = Array.from({ length: wishes.panes }, (_, i) => ({
    x: first + i * (pane + (isFrigid ? 0.42 : 0.3)),
    y: window.y,
    width: pane,
    height: isFrigid ? 0.62 : window.height,
    radius: isFrigid ? 0.2 : 0.1,
  })).filter(({ x, width }) => x + width / 2 < right - 0.3);
  const reach =
    byWeight(wishes, 7.0, 6.85, 6.75) - (2 - wishes.length) * 0.3 - (isFrigid ? 0.12 : 0);
  const thick = isFrigid ? 0.42 : byWeight(wishes, 0.2, 0.28, 0.2);
  const up = floor - byWeight(wishes, 0.84, 0.42, 0.26);
  const roof = new Sweep((x) => {
    // The highest place stands a little right of the window, and both ends bow down.
    const top = 1.4;
    const t = (x - top) / (x < top ? reach + top : reach - top);
    if (wishes.weight === 2) {
      const fall = 1 - 0.36 * Math.abs(t) ** 2.4;
      const crest = 3.72 * fall + up;
      const eave = 2.62 * (1 - 0.3 * Math.abs(t) ** 3) + up;
      const front = 3.75 - 0.75 * Math.abs(t) ** 2.5;
      return [
        [front, eave],
        [front * 0.62, lerp(eave, crest, 0.6)],
        [0.5, crest],
        [-1.4, crest * 0.95],
        [-3.1, crest * 0.7],
        [-4.25, crest * 0.33],
        [-4.75, -0.3],
      ];
    }
    const isLight = wishes.weight === 0;
    // On a light world the right end lifts off like a wing; on others it bows.
    const fall =
      t < 0
        ? 1 - (isLight ? 0.44 : 0.5) * Math.abs(t) ** 2.2
        : 1 - (isLight ? 0.02 : 0.24) * t ** 2.2;
    const crest = (isLight ? 5.35 : 4.6) * fall + up;
    const wing = isLight && t > 0 ? 1.25 * t ** 2 : 0;
    const eave =
      (isLight ? 4.45 : 3.32) *
        (t < 0 ? 1 - 0.42 * Math.abs(t) ** 2.6 : 1 - (isLight ? 0 : 0.2) * t ** 3) +
      up +
      wing;
    const front = (isLight ? 4.85 : 4.45) - (isLight ? 1.5 : 1.7) * Math.abs(t) ** 2.4;
    return [
      [front, eave],
      [front * 0.62, lerp(eave, crest, isLight ? 0.38 : 0.55)],
      [0.55, crest],
      [-1.35, crest * (isLight ? 0.86 : 0.88)],
      [-3.0, crest * (isLight ? 0.65 : 0.58)],
      [-4.2, crest * (isLight ? 0.31 : 0.24)],
      [-4.95, -0.3],
    ];
  }, reach);
  const bays = byWeight(
    wishes,
    [-5.2, -1.75, 2.2, 5.6],
    [-5.55, -1.6, 2.1, 5.5],
    [-5.6, -4.45, -1.5, 2.0, 3.8, 5.5],
  ).filter((x) => x < reach - 0.45);
  return {
    wishes,
    floor,
    wallZ,
    coat: 0,
    wallDepth,
    window,
    others,
    door: {
      x: -3.15,
      width: byWeight(wishes, 0.86, 1.0, 1.2),
      height: byWeight(wishes, 2.3, 1.95, 1.72),
      z: wallZ + (isFrigid ? 0.95 : 1.05),
      jamb: 0.09 + byWeight(wishes, 0.14, 0.18, 0.28) + (isFrigid ? 0.12 : 0),
    },
    left,
    right,
    room: { left: -2.05, right: right - wallDepth, front: wallZ - wallDepth, back: -2.05 },
    roof,
    thick,
    frame: byWeight(wishes, 0.16, 0.22, 0.3),
    hallZ: byWeight(wishes, 3.95, 3.7, 3.3),
    postsZ: byWeight(wishes, 3.45, 3.25, 2.95),
    bays,
  };
}
