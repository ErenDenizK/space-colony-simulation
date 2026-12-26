import type { Footing, ParameterValues } from '../../contract';
import { clamp01, lerp, type PartBin } from '../../kit/shapes';
import type { Hinged } from './door';
import { Sweep } from './sweep';

/** What was asked for, in words. */
export interface Wishes {
  isBorn: boolean;
  isIce: boolean;
  /** 0 light, 1 usual, 2 heavy. */
  weight: 0 | 1 | 2;
  isFrigid: boolean;
  isLit: boolean;
  /**
   * The other plan. By settlers: two short cabins with a passage between them, instead of one long
   * one. By those born here: a short house beside an open hall, instead of a long one behind it.
   */
  isOther: boolean;
  /** Whether everything changes sides in the end, as the wind and the neighbor ask. */
  isMirrored: boolean;
}

/** Which of two a random number stands for. Later digits, so that near seeds do not agree. */
const coin = (random: () => number): boolean => Math.floor(random() * 1000) % 2 === 0;

/** Reads the parameters. Which plan is built comes from the seed, unless `shape` names one. */
export function readWishes(values: ParameterValues, random: () => number): Wishes {
  const { hands = 0, matter = 0, weight = 1, frigid = 0, lit = 1, shape = 0 } = values;
  const [isOther, isMirrored] = [coin(random), coin(random)];
  return {
    isBorn: hands >= 0.5,
    isIce: matter >= 0.5,
    weight: Math.min(2, Math.max(0, Math.round(weight))) as 0 | 1 | 2,
    isFrigid: frigid >= 0.5,
    isLit: lit >= 0.5,
    isOther: shape ? shape === 2 : isOther,
    isMirrored: shape ? shape === 2 : isMirrored,
  };
}

/** How deep everything that stands on the ground goes into it. A site is never quite level. */
export const DEEP = -0.9;

/** A rectangle in a wall that looks along +z. */
export interface Opening {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
}

/** A stretch along the house. */
export interface Span {
  from: number;
  to: number;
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
  /** Outer ends of the walls around the living room. */
  left: number;
  right: number;
  /** The second cabin, and what lies between both. Only settlers build so. */
  second: Span | null;
  /** The hall beside the house, open to three sides. Only those born here build so. */
  hall: Span | null;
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
  posts: number[];
  /** Places of rafters or arches along the house. */
  bays: number[];
  /** Where the edge of the roof rises behind the house, so that one can go in or through. */
  gate: { x: number; half: number; isEnd: boolean } | null;
  /** Where a beam gave way under too much weight, and where a pile of crates carries it now. */
  sag: (Span & { pile: number }) | null;
}

/** One house while it is being built. */
export interface House {
  parts: PartBin;
  /** What swings on hinges, such as the leaf of the door. */
  hinged: Hinged[];
  form: Form;
  footing: Footing;
  random: () => number;
}

/** 3 values for the 3 weights. */
export const byWeight = <T>({ weight }: Wishes, light: T, usual: T, heavy: T): T =>
  [light, usual, heavy][weight]!;

export const planHouse = (wishes: Wishes): Form =>
  wishes.isBorn ? planSweep(wishes) : planCabin(wishes);

/**
 * The cabin of the ship under a roof from Earth. Its builders draw the same house on every world:
 * steps of 18 cm, a door for Earth, a gable against rain. Only posts and overhang give in a little.
 */
function planCabin(wishes: Wishes): Form {
  const { isOther, isFrigid } = wishes;
  const floor = isFrigid ? 1.16 : 0.58;
  const wallZ = 1.5;
  const [left, right] = isOther ? [-3.7, 1.35] : [-3.05, 4.6];
  const second = isOther ? { from: 2.95, to: 5.35 } : null;
  const window = {
    x: isOther ? -1.6 : 0.05,
    y: floor + 1.36,
    width: 2.1,
    height: 1.36,
    radius: 0.24,
  };
  const smaller = isFrigid ? 0.62 : 0.86;
  const others = [
    {
      // Beside deep frames there is less room.
      x: isOther ? 4.15 : isFrigid || wishes.isIce ? 2.92 : 2.62,
      y: floor + 1.52,
      width: smaller,
      height: smaller,
      radius: isFrigid || isOther ? smaller / 2 : 0.24,
    },
  ];
  // Quilts lie on top of the hull as well.
  const lift = byWeight(wishes, 0.8, 0, -0.3) + floor - 0.58 + (isFrigid ? 0.24 : 0);
  const reach = isOther ? byWeight(wishes, 6.75, 6.3, 6.1) : byWeight(wishes, 7.1, 6.7, 6.2);
  const eaveZ = byWeight(wishes, 4.75, 3.85, 3.55);
  const posts = isOther
    ? byWeight(wishes, [-5.7, -1.0, 3.0], [-5.75, -1.0, 3.0, 5.7], [-5.6, -1.0, 3.0, 5.6])
    : byWeight(wishes, [-5.1, -1.7, 2.75], [-5.0, -1.7, 2.7, 5.6], [-4.95, -1.72, 2.6, 5.0]);
  const sag =
    wishes.weight === 2 ? { from: posts[2]!, to: posts[3]!, pile: isOther ? 1.35 : -2.72 } : null;
  const roof = new Sweep((x) => {
    // One ridge climbs to the right, where the weather comes from. Over two cabins it climbs to
    // both ends, because each of them wanted its own gable.
    const share = isOther ? Math.abs((x - 0.4) / (reach + 0.4)) : clamp01((x + reach) / 2 / reach);
    const climb = isOther
      ? byWeight(wishes, 1.75, 1.15, 0.6) * share ** 2.2
      : byWeight(wishes, 2.05, 1.25, 0.75) * share ** 2.1;
    // Under too much weight the front beam gave way in one place, between the last two posts.
    const along = sag ? clamp01((x - sag.from) / (sag.to - sag.from)) : 0;
    const drop = sag ? 0.2 * Math.sin(along * Math.PI) ** 1.4 : 0;
    const ridge = 4.55 + lift + climb;
    const eave = 3.12 + lift + 0.42 * climb - drop;
    return [
      [eaveZ, eave],
      [2.55, lerp(eave, ridge, eaveZ > 4.4 ? 0.36 : 0.22)],
      [1.0, lerp(eave, ridge, 0.66)],
      [-0.35, ridge],
      [-1.55, ridge - 0.62 - 0.12 * climb],
      [-2.9, lerp(ridge, 2.2, 0.62)],
      [-4.0, 1.95 + lift * 0.5 + 0.1 * climb],
      [-4.55, 1.35 + lift * 0.5],
    ];
  }, reach);
  return {
    wishes,
    floor,
    wallZ,
    coat: wishes.isIce ? 0.46 : 0,
    wallDepth: 0.42,
    window,
    others,
    door: { x: isOther ? -4.64 : -4.05, width: 0.98, height: 1.86, z: 2.25, jamb: 0.37 },
    left,
    right,
    second,
    hall: null,
    room: { left: left + (isOther ? 0.45 : 0.5), right: right - 0.45, front: 1.08, back: -1.95 },
    roof,
    thick: 0.12,
    frame: byWeight(wishes, 0.11, 0.16, 0.24),
    hallZ: 3.35,
    postsZ: 3.1,
    posts,
    // On a light world the roof flies on past its last post, and so do its rafters.
    bays: wishes.weight === 0 ? [...posts, reach - 1.35] : posts,
    gate: null,
    sag,
  };
}

/**
 * The roof has become the house: one sweep from the front eave to the ground behind. Weight decides
 * how far it flies, and what it is made of.
 */
function planSweep(wishes: Wishes): Form {
  const { isFrigid, isOther } = wishes;
  const floor = isFrigid ? byWeight(wishes, 1.3, 1.1, 0.85) : byWeight(wishes, 0.84, 0.42, 0.26);
  const wallZ = isFrigid ? 1.25 : 1.1;
  const wallDepth = isFrigid ? 0.72 : byWeight(wishes, 0.26, 0.32, 0.46);
  const [left, right] = [-4.75, isOther ? 1.95 : 4.7];
  // Weight shows in every opening: tall where a leap is easy, broad and low where nobody leaps.
  const [width, height] = isFrigid
    ? byWeight(wishes, [1.72, 1.78], [2.0, 1.34], [2.2, 1.08])
    : byWeight(wishes, [2.6, 1.95], [isOther ? 2.4 : 2.6, 1.56], [2.05, 1.3]);
  const window = {
    x: isOther ? -0.7 : 0.45,
    y: floor + byWeight(wishes, 1.52, 1.38, 1.3),
    width: width!,
    height: height!,
    radius: isFrigid ? 0.2 : 0.1,
  };
  const pane = isFrigid ? 0.5 : byWeight(wishes, 0.95, 0.95, 0.72);
  const others = isOther
    ? []
    : [
        {
          x: window.x + window.width / 2 + pane / 2 + (isFrigid ? 0.52 : 0.32),
          y: window.y,
          width: pane,
          height: isFrigid ? 0.62 : window.height,
          radius: isFrigid ? 0.2 : 0.1,
        },
      ];
  const reach =
    (isOther ? byWeight(wishes, 6.7, 6.3, 6.1) : byWeight(wishes, 7.0, 6.85, 6.75)) -
    (isFrigid ? 0.12 : 0);
  const thick = isFrigid ? 0.42 : byWeight(wishes, 0.2, 0.28, 0.2);
  const up = floor - byWeight(wishes, 0.84, 0.42, 0.26);
  const gate = isOther
    ? { x: 3.65, half: 1.62, isEnd: true }
    : {
        x: byWeight(wishes, 0.95, 0.95, 0.55),
        half: byWeight(wishes, 1.45, 1.42, 1.62),
        isEnd: false,
      };
  const clear =
    floor + (isOther ? byWeight(wishes, 2.95, 2.45, 2.0) : byWeight(wishes, 2.45, 2.1, 1.85));
  const shape = isOther ? wingAt(wishes, reach) : bowAt(wishes, reach);
  const roof = new Sweep((x) => {
    const { crest, eave, front } = shape(x);
    const [c, e] = [crest + up, eave + up];
    const raised = gateAt(gate, x);
    const back = (z: number, y: number, over: number): [number, number] => [
      z,
      lerp(y, Math.max(y, clear + over), raised),
    ];
    if (wishes.weight === 2)
      return [
        [front, e],
        [front * 0.62, lerp(e, c, 0.6)],
        [0.5, c],
        [-1.4, c * 0.95],
        back(-3.1, c * 0.7, 0.42),
        back(lerp(-4.25, -4.05, raised), c * 0.33, 0.24),
        back(lerp(-4.75, -4.85, raised), -0.3, 0.12),
      ];
    const isLight = wishes.weight === 0;
    return [
      [front, e],
      [front * 0.62, lerp(e, c, isLight ? 0.38 : 0.55)],
      [0.55, c],
      [-1.35, c * (isLight ? 0.86 : 0.88)],
      back(-3.0, c * (isLight ? 0.65 : 0.58), 0.4),
      back(lerp(-4.2, -4.05, raised), c * (isLight ? 0.31 : 0.24), 0.24),
      back(-4.95, -0.3, 0.12),
    ];
  }, reach);
  const posts = isOther
    ? byWeight(wishes, [-5.3, 1.6, 5.5], [-5.2, 0.95, 5.3], [-5.3, -4.25, -2.25, 0.8, 2.4, 5.2])
    : byWeight(wishes, [-5.3, 3.4], [-5.55, -1.6, 3.4, 5.8], [-5.6, -4.45, -1.4, 2.45, 4.0, 5.5]);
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
    second: null,
    hall: isOther ? { from: right, to: 5.35 } : null,
    room: { left: -2.05, right: right - wallDepth, front: wallZ - wallDepth, back: -2.05 },
    roof,
    thick,
    frame: byWeight(wishes, 0.16, 0.22, 0.3),
    hallZ: byWeight(wishes, 3.95, 3.7, 3.3),
    postsZ: byWeight(wishes, 3.45, 3.25, 2.95),
    posts,
    bays: isOther
      ? byWeight(wishes, [-5.3, -2.3, 1.6, 5.5], [-5.2, -2.3, 1.7, 5.3], posts)
      : byWeight(wishes, [-5.3, -1.6, 3.4, 5.9], posts, posts),
    gate,
    sag: null,
  };
}

/** How far the edge behind the house is raised at a place, from 0 to 1. */
export function gateAt(gate: Form['gate'], x: number): number {
  if (!gate) return 0;
  if (gate.isEnd && x > gate.x) return 1;
  const d = Math.abs((x - gate.x) / gate.half);
  return d < 1 ? (1 - d ** 4.4) ** 1.7 : 0;
}

/** The whole stretch of the raised edge. Beside an open hall it goes on to the end of the roof. */
export const gateSpan = ({ gate, roof }: Form): Span =>
  gate
    ? { from: gate.x - gate.half, to: gate.isEnd ? roof.reach : gate.x + gate.half }
    : { from: 0, to: 0 };

/** Heights of crest and front eave over the usual floor, and how far the eave reaches forward. */
type RoofShape = (x: number) => { crest: number; eave: number; front: number };

/** A bow: highest a little right of the window, and both ends come down to the wind. */
function bowAt(wishes: Wishes, reach: number): RoofShape {
  const top = 1.4;
  return (x) => {
    const t = Math.abs((x - top) / (x < top ? reach + top : reach - top));
    const isLeft = x < top;
    if (wishes.weight === 2)
      return {
        crest: 3.72 * (1 - 0.36 * t ** 2.4),
        eave: 2.62 * (1 - 0.3 * t ** 3),
        front: 3.75 - 0.75 * t ** 2.5,
      };
    const isLight = wishes.weight === 0;
    return {
      crest: (isLight ? 6.1 : 4.6) * (1 - (isLeft ? 0.5 : isLight ? 0.3 : 0.24) * t ** 2.2),
      eave: (isLight ? 4.75 : 3.32) * (1 - (isLeft ? 0.42 : 0.2) * t ** (isLeft ? 2.6 : 3)),
      front: (isLight ? 5.15 : 4.45) - 1.7 * t ** 2.4,
    };
  };
}

/** A wing: low and closed on the windward end, high and open over the hall. */
function wingAt(wishes: Wishes, reach: number): RoofShape {
  return (x) => {
    const u = clamp01((x + reach) / (2 * reach));
    const t = u ** 0.85;
    return {
      crest: byWeight(wishes, lerp(3.2, 7.1, t), lerp(2.45, 5.35, t), lerp(2.55, 4.1, t)),
      eave: byWeight(wishes, lerp(2.7, 6.1, t), lerp(2.1, 4.3, t), lerp(2.05, 3.0, t)),
      front: byWeight(wishes, lerp(3.1, 5.2, t), lerp(3.0, 4.7, t), lerp(3.1, 3.9, t)),
    };
  };
}
