import { type BufferGeometry, Color, Vector3 } from 'three';
import type { ParameterValues } from '../../contract';
import { blend, shade } from '../../kit/palette';
import { clamp01, lerp, smoothstep } from '../../kit/shapes';
import type { Hole } from './openings';
import { type Course, Wall, wobble } from './wall';

export type WeightName = 'light' | 'usual' | 'heavy';

/** What the house is, in words, taken from the numbers of its parameters. */
export interface Case {
  isBorn: boolean;
  isIce: boolean;
  isFrigid: boolean;
  weight: WeightName;
  /** Small windows beside the large one. */
  windows: number;
  /** 0 to 1: how far the wall runs out into the land. */
  length: number;
  isHome: boolean;
}

export function caseOf(values: ParameterValues): Case {
  const {
    hands = 0,
    matter = 0,
    weight = 1,
    frigid = 0,
    lit = 1,
    windows = 2,
    length = 1,
  } = values;
  return {
    isBorn: hands >= 0.5,
    isIce: matter >= 0.5,
    isFrigid: frigid >= 0.5,
    weight: weight < 0.5 ? 'light' : weight > 1.5 ? 'heavy' : 'usual',
    windows: Math.round(windows),
    length: clamp01(length),
    isHome: lit > 0,
  };
}

/** Every measure that the parts share. Heights count from the ground, in meters. */
export interface Form {
  about: Case;
  wall: Wall;
  /** Height of the floor of the rooms. */
  floor: number;
  ceiling: number;
  /** The large window, the first of the holes, and how far its glass lies behind the face. */
  window: Hole;
  glassDepth: number;
  small: Hole[];
  /** The openings as the wall is cut for them, the large window first, without the door. */
  mouths: Hole[];
  /** Only a landed house has a front with corners. */
  front?: Front;
  door: Hole;
  /** Height of the doorsill, and the outline of the leaf behind the deep porch. */
  sill: number;
  leaf: Hole;
  porchDepth: number;
  /** Low arches at the foot of the wall, through which cold air passes below the floor. */
  vents: Hole[];
  /** Middle of the glass. */
  glass: Vector3;
  /** Pieces of ice besides the wall, which say in `uv` how much light they let through. */
  glowing: BufferGeometry[];
}

const WINDOW_X = 0.7;

/** Whoever was born here builds one curve out of the dune. Its crest falls like a dune's does. */
function bornForm(about: Case): Form {
  const { weight, isFrigid, isIce, length } = about;
  const by = <T>(light: T, usual: T, heavy: T): T => ({ light, usual, heavy })[weight];
  // Where the ground is as hard as rock, the floor stands clear of it, and one climbs into the warm
  // rooms from a lower door, so that the cold air stays at the sill.
  const sill = isFrigid ? by(0.45, 0.06, 0.1) : by(0.9, 0.06, 0.3);
  const floor = sill + (isFrigid ? 0.64 : by(0, 0.24, 0));
  const ceiling = floor + by(3.35, 2.66, 2.12);
  const window: Hole = {
    s: 0,
    a: by(0.86, 0.98, 1.3),
    b: by(1.28, 0.98, 0.64),
    y: floor + 0.44 + by(1.28, 0.98, 0.64),
    power: by(2, 2, 2.5),
  };
  const peak = ceiling + by(1.35, 1.15, 0.72);
  const over = ceiling + by(0.95, 0.7, 0.52);
  const right = lerp(7.5, 8, length);
  const left = -7.6;
  // How far the back stays high. Rooms that stand on feet need a wall that stays above their windows.
  const shoulder = weight === 'heavy' ? (isFrigid ? 0.42 : 0.28) : 0.24;
  const crest = (s: number): number => {
    const t = clamp01((s + 3.6) / (right + 3.6));
    // Long and gentle to the right, where the wind comes from, and steep behind the door.
    const gentle = lerp(peak, over, smoothstep(0, 3.2, s + 3.6));
    const run = 0.05 + (gentle - 0.05) * (1 - smoothstep(shoulder, 1.02, t)) ** by(1.1, 1.05, 1);
    const lee = smoothstep(left, -4.7, s) ** 0.9;
    return s < -3.6 ? 0.05 + (peak - 0.05) * lee : run;
  };
  const radius = 6.3;
  const heading = (s: number): number =>
    s > 1.25 ? (s - 1.25) / radius : s < -1.35 ? (s + 1.35) / by(5.6, 5.4, 5.6) : 0;
  const door: Hole = {
    s: by(-3.75, -3.75, -3.92),
    a: by(0.72, 0.98, 1.02),
    b: by(0.95, 0.98, 0.6),
    y: sill + by(1.95, 1.36, 1.42),
    power: by(2, 2, 2.4),
    base: -0.2,
  };
  const leaf: Hole = {
    s: door.s,
    a: by(0.4, 0.52, 0.58),
    b: by(0.55, 0.52, 0.34),
    y: sill + by(1.82, 1.4, 1.36),
    power: door.power,
    base: sill,
  };
  const ribs = weight === 'heavy' ? [-6.1, -2.08, 2.05] : [];
  const wall = new Wall({
    from: left,
    to: right,
    heading,
    start: new Vector3(0.38, 0, 0.55),
    crest,
    shoulder: (s) => Math.min(by(0.14, 0.55, 0.62), crest(s) * 0.55),
    batter: by(0.03, 0.09, 0.2),
    brim:
      weight === 'light' && !isIce
        ? (s) => 1.7 * smoothstep(-6.4, -4.4, s) * (1 - smoothstep(0.5, 2.6, s)) ** 1.3
        : weight === 'light'
          ? (s) => 0.95 * smoothstep(-6.4, -4.4, s) * (1 - smoothstep(0.5, 2.6, s)) ** 1.3
          : undefined,
    brimFrom: 0.8,
    bulge: (s, y) => {
      const share = clamp01(y / Math.max(0.4, crest(s)));
      const rib = ribs.reduce((most, at) => {
        const wide = 0.34 + 0.24 * (1 - share);
        return Math.max(most, Math.max(0, 1 - ((s - at) / wide) ** 2) ** 0.6);
      }, 0);
      // The earth swells around the door, like a lip.
      const mouth = Math.exp(-(((s - door.s) / 1.5) ** 2)) * (1 - smoothstep(0.62, 0.98, share));
      return (
        rib * 0.95 * (1 - share) ** 0.8 + mouth * by(0.12, 0.26, 0.1) + 0.02 * wobble(s * 1.1, y)
      );
    },
  });
  const small: Hole[] = [
    {
      s: by(2.55, 2.55, 3.12),
      y: floor + by(1.75, 1.28, 1.02),
      a: by(0.27, 0.36, 0.42),
      b: by(0.44, 0.36, 0.26),
      power: 2,
    },
    // As high as the eyes of a child.
    {
      s: by(3.72, 3.72, 4.05),
      y: floor + by(0.8, 0.72, 0.68),
      a: 0.27,
      b: by(0.36, 0.27, 0.22),
      power: 2,
    },
    { s: -1.82, y: floor + by(2.35, 1.95, 1.42), a: 0.2, b: by(0.3, 0.2, 0.17), power: 2 },
  ].slice(0, Math.min(weight === 'heavy' ? 2 : 3, Math.max(1, about.windows)));
  const glassDepth = isFrigid ? 0.62 : by(0.34, 0.42, 0.5);
  return {
    about,
    wall,
    floor,
    ceiling,
    window,
    glassDepth,
    small,
    mouths: [window, ...small],
    door,
    sill,
    leaf,
    porchDepth: isFrigid ? 1.15 : by(0.75, 1, 1.1),
    vents: isFrigid
      ? [-2.35, -1.5, -0.75, 0, 0.75, 1.5, 2.25, 3].map((s) => ({
          s,
          y: 0.2,
          a: 0.25,
          b: 0.17,
          power: 2,
          base: -0.2,
        }))
      : [],
    glass: glassOf(wall, window, glassDepth),
    glowing: [],
  };
}

/** Where the parts of a landed house stand along its front, counted from the middle of the window. */
export interface Front {
  left: number;
  ridge: number;
  /** Corner of the house. Beyond it a wing of the wall holds the soil back. */
  corner: number;
  end: number;
  eave: number;
  peak: number;
  /** Middles of the piers that take the push of the soil under strong weight. */
  piers: readonly number[];
}

export const WALL_THICKNESS = 0.8;

function frontOf({ weight, length }: Case): Front {
  const by = <T>(light: T, usual: T, heavy: T): T => ({ light, usual, heavy })[weight];
  const corner = by(4.0, 4.4, 4.85);
  return {
    left: by(-6.1, -6.5, -6.6),
    ridge: by(-0.75, -0.8, -0.9),
    corner,
    end: corner + by(1.3, 1.35, 1.0) * lerp(0.75, 1, length),
    eave: by(3.75, 2.85, 2.3),
    peak: by(5.9, 4.25, 2.95),
    piers: weight === 'heavy' ? [-2.24, 2.06, 4.62] : [],
  };
}

/** The gable, then a step down to the wing, which crumbles toward its end. */
function gable({ left, ridge, corner, end, eave, peak }: Front): (s: number) => number {
  return (s) => {
    const t = s < ridge ? (s - left) / (ridge - left) : (corner - s) / (corner - ridge);
    const roof = lerp(eave, peak, clamp01(t));
    if (s <= corner) return roof;
    const along = clamp01((s - corner) / (end - corner));
    const wing = eave * (0.72 - 0.3 * smoothstep(0.1, 1, along)) + 0.03 * wobble(s * 2.2);
    return lerp(roof, wing, smoothstep(0, 0.34, s - corner));
  };
}

/**
 * Whoever came by ship builds the house that children draw on Earth, out of soil almost a meter
 * thick. Then the sky without air forces them to heap the land over it, and the land wins.
 */
function landedForm(about: Case): Form {
  const { weight, isFrigid } = about;
  const by = <T>(light: T, usual: T, heavy: T): T => ({ light, usual, heavy })[weight];
  const floor = by(0.34, 0.3, 0.14) + (isFrigid ? 0.36 : 0);
  const ceiling = floor + by(3.1, 2.45, 2.08);
  const front = frontOf(about);
  const { left, end, piers } = front;
  // A face that leans back needs a corner rounder than its lean, or its two sides would cross.
  const bend = (0.38 * Math.PI) / 2;
  const heading = (s: number): number =>
    s < left
      ? (Math.PI / 2) * clamp01((left - s) / bend)
      : (-Math.PI / 2) * clamp01((s - end) / bend);
  const half = by(0.88, 0.7, 0.55);
  const window: Hole = {
    s: 0,
    a: by(1.44, 1.24, 1.16),
    b: half,
    y: floor + 0.72 + half,
    power: 5,
  };
  const wall = new Wall({
    from: left - bend - 0.9,
    to: end + bend + WALL_THICKNESS - 0.1,
    heading,
    start: new Vector3(WINDOW_X, 0, 1.2),
    crest: gable(front),
    shoulder: () => 0.09,
    batter: by(0.06, 0.1, 0.15),
    top: WALL_THICKNESS,
    uprights: piers.flatMap((at) => [-0.4, -0.35, -0.29, 0.29, 0.35, 0.4].map((d) => at + d)),
    bulge: (s, y) => {
      const share = clamp01(y / wall.shape.crest(s));
      const pier = piers.reduce(
        (most, at) => Math.max(most, 1 - smoothstep(0.28, 0.41, Math.abs(s - at))),
        0,
      );
      // Nobody rams a wall quite straight by hand.
      return pier * 0.98 * Math.max(0, 1 - share * 1.02) + 0.022 * wobble(s * 0.9, y * 1.1);
    },
  });
  // The crate on its side is as high as the ship made it, so under strong weight it was cut down.
  const high = crateHeight(about);
  const door: Hole = {
    s: -3.95,
    y: floor + 1.0,
    a: 0.97,
    b: high - 1.18,
    power: 8,
    base: floor - 0.08,
  };
  const size = by(0.38, 0.3, 0.2);
  const small: Hole[] = [
    { s: by(2.62, 2.42, 2.95), y: by(window.y + 0.3, window.y + 0.05, window.y), a: size, b: size },
    {
      s: by(3.44, 3.46, 3.8),
      y: by(window.y - 0.56, window.y + 0.05, window.y),
      a: size,
      b: size,
    },
  ]
    .map((hole) => ({ ...hole, power: 2 }))
    .slice(0, Math.max(1, Math.min(2, about.windows)));
  const glassDepth = isFrigid ? 0.66 : by(0.42, 0.5, 0.56);
  const wide = (hole: Hole, more: number, power: number): Hole => ({
    ...hole,
    a: hole.a + more,
    b: hole.b + more,
    power,
  });
  return {
    about,
    wall,
    floor,
    ceiling,
    window,
    glassDepth,
    small,
    mouths: [
      wide(window, WINDOW_SPLAY, 6),
      ...small.map((hole) => wide(hole, SMALL_SPLAY, weight === 'heavy' ? 4 : 2.6)),
    ],
    front,
    door,
    sill: floor,
    leaf: door,
    porchDepth: 1,
    vents: isFrigid
      ? [-2.5, -1.7, -0.9, -0.1, 0.7, 1.5, 2.3, 3.1, 3.9]
          .filter((s) => piers.every((at) => Math.abs(s - at) > 0.5))
          .map((s) => ({ s, y: 0.12, a: 0.24, b: 0.16, power: 6, base: -0.2 }))
      : [],
    glass: glassOf(wall, window, glassDepth),
    glowing: [],
  };
}

/** How much wider an opening is in the face of the wall than at its frame. */
export const WINDOW_SPLAY = 0.32;
export const SMALL_SPLAY = 0.17;

/** Height of the crate that is now the porch. */
export const crateHeight = ({ weight }: Case): number => (weight === 'heavy' ? 2.2 : 2.46);

/** Middle of a pane that lies this far behind the face of the wall. */
export function glassOf(wall: Wall, window: Hole, depth: number): Vector3 {
  return wall.atHeight(window.s, window.y).addScaledVector(wall.station(window.s).out, -depth);
}

export const createForm = (about: Case): Form =>
  about.isBorn ? bornForm(about) : landedForm(about);

/** Loam, for the tool of the page, which does not know a planet when it builds. */
const LOAM = new Color(0x9a6a48);
const isUnknown = ({ r, g, b }: Color): boolean => Math.min(r, g, b) > 0.95;

export interface Colors {
  /** Tones of the lifts, dark to pale. */
  strata: readonly Color[];
  ice: readonly Color[];
  /** Fired clay of the same ground. */
  clay: Color;
  /** Soil that hands and feet have polished. */
  worn: Color;
  /** Limewash and plaster of the rooms. */
  plaster: Color;
}

export function colorsOf(dust: Color, isIce: boolean): Colors {
  const soil = isUnknown(dust) || isIce ? LOAM.clone() : dust.clone();
  const pale = new Color(0.78, 0.68, 0.54);
  const deep = shade(soil, 0.42).lerp(new Color(0.2, 0.07, 0.03), 0.25);
  const rust = blend(soil, new Color(0.36, 0.13, 0.06), 0.5);
  return {
    strata: [
      blend(soil, deep, 0.72),
      rust,
      shade(soil, 0.72),
      shade(blend(soil, pale, 0.1), 0.88),
      blend(soil, pale, 0.42),
    ],
    ice: [
      new Color(0x86b3c4),
      new Color(0x90bccb),
      new Color(0x9ac4d1),
      new Color(0xb9d8df),
      new Color(0x78a9be),
    ],
    clay: isIce ? new Color(0xb9826a) : blend(rust, new Color(0.5, 0.2, 0.1), 0.45),
    worn: blend(soil, pale, 0.4),
    plaster: blend(new Color(0xe6d5b4), soil, isIce ? 0.05 : 0.14),
  };
}

/** Lifts as the wind and the hands left them: thick and thin, a little uneven, never repeated. */
function lifts(form: Form, colors: Colors): Course[] {
  const { wall } = form;
  const high = Math.max(...[-4, -3, -2, 0].map((s) => wall.shape.crest(s)));
  const pattern: [thick: number, tone: number][] = [
    [0.34, 1],
    [0.2, 2],
    [0.09, 0],
    [0.3, 3],
    [0.24, 2],
    [0.07, 4],
    [0.36, 1],
    [0.13, 3],
    [0.25, 2],
    [0.1, 0],
    [0.32, 3],
    [0.06, 4],
    [0.22, 1],
    [0.34, 2],
    [0.15, 0],
    [0.28, 3],
    [0.2, 1],
    [0.08, 4],
    [0.3, 2],
    [0.26, 1],
    [0.12, 3],
    [0.3, 2],
    [0.2, 0],
    [0.3, 3],
  ];
  const courses: Course[] = [];
  let y = -0.12;
  for (let i = 0; y < high + 0.1; i += 1) {
    const [thick, tone] = pattern[i % pattern.length]!;
    const [low, up] = [y, y + thick];
    // A lift bows a little where the basket was emptied. The foot is level.
    const bow =
      (at: number) =>
      (s: number): number =>
        at +
        0.05 * clamp01(at / 0.8) * wobble(s * 0.5, Math.floor(at * 2) * 0.35) +
        0.03 * clamp01(at) * Math.sin(s * 0.35);
    courses.push({
      low: bow(low),
      high: bow(up),
      color: (s, at) => shade(colors.strata[tone]!, 1 + 0.07 * wobble(s * 0.8 + i * 3, at)),
      proud: tone === 4 ? 0.012 : tone === 0 ? -0.006 : 0.004 * Math.sin(i * 2.4),
    });
    y = up;
  }
  return courses;
}

/**
 * Lifts between boards. A lift is as high as the board, more or less, and holds four or five thin
 * layers that the rammer left, each as thick as the basket was full. They come from one pit, so their
 * color hardly differs, and they sag where a wall was still wet when the next lift came.
 */
function rammed(form: Form, colors: Colors): Course[] {
  const { front } = form;
  const { strata } = colors;
  const boards = [0.78, 0.58, 0.84, 0.62, 0.74, 0.55, 0.8, 0.6, 0.7, 0.58];
  const shares = [
    [0.27, 0.16, 0.31, 0.26],
    [0.18, 0.34, 0.2, 0.28],
    [0.3, 0.13, 0.22, 0.35],
    [0.24, 0.29, 0.12, 0.35],
  ];
  const sagged = (y: number): ((s: number) => number) => {
    const row = Math.round(y * 50) / 50;
    return (s) =>
      y +
      clamp01(y / 0.6) *
        (0.075 * wobble(s * 0.6, row * 0.5) - 0.1 * Math.exp(-(((s - 2.6) / 2.2) ** 2)));
  };
  // The boards were straight, so a joint between two lifts is too. A layer between them ends where the
  // foot of the rammer came down, a finger higher here and lower there. No plank looks like that.
  const tamped = (y: number): ((s: number) => number) => {
    const line = sagged(y);
    return (s) => line(s) + 0.02 * wobble(s * 3.1, y * 17) + 0.014 * wobble(s * 6.7, y * 29);
  };
  const courses: Course[] = [];
  let y = -0.12;
  boards.forEach((board, lift) => {
    if (y > front!.peak + 0.2) return;
    shares[lift % shares.length]!.forEach((share, i, all) => {
      const [low, up] = [y, y + board * share];
      const tone = strata[[2, 3, 2, 1][(lift * 3 + i) % 4]!]!;
      const own = shade(blend(strata[2]!, tone, 0.62), lift === 0 ? 1.04 : 1.2);
      courses.push({
        low: i === 0 ? sagged(low) : tamped(low),
        high: i === all.length - 1 ? sagged(up) : tamped(up),
        color: (s, at) => shade(own, 1 + 0.07 * wobble(s * 0.7 + i * 2 + lift, at * 1.4)),
        proud: 0.011 * Math.sin(lift * 2.6 + 0.6) + 0.003 * Math.sin(i * 2.1),
        // Layers only change their color. Between two lifts there is the joint of the boards.
        seam: [i === 0 ? 1.3 : 0, i === all.length - 1 ? 1.3 : 0],
      });
      y = up;
    });
  });
  return courses;
}

/** Rows of joints between two lifts, for the holes that the bearers of the boards have left. */
export function liftJoints(form: Form): Course[] {
  return rammed(form, colorsOf(LOAM, false)).filter(({ seam }) => seam![0] > 1);
}

/** Distance from the edge of an opening, in meters. Below 0 it is inside. */
const beside = (hole: Hole, s: number, y: number): number => {
  const [u, v] = [Math.abs(s - hole.s) / hole.a, Math.abs(y - hole.y) / hole.b];
  const share = (u ** hole.power + v ** hole.power) ** (1 / hole.power);
  // From the middle to this place, less the part of the way that lies in the opening.
  return Math.hypot(s - hole.s, y - hole.y) * (1 - 1 / Math.max(1e-6, share));
};

/** How much light of the rooms reaches a place on the face of a wall of ice. */
function lightThrough(form: Form): {
  openings: [hole: Hole, light: number, reach: number][];
  light: (s: number, y: number) => number;
} {
  const { about, floor, ceiling, mouths, door } = form;
  const [window, ...small] = mouths as [Hole, ...Hole[]];
  const openings: [hole: Hole, light: number, reach: number][] = [
    [window, 0.85, 0.62],
    ...small.map((hole): [Hole, number, number] => [hole, 0.42, 0.34]),
    [door, about.isBorn ? 0.34 : 0, 0.4],
  ];
  const middle = (floor + ceiling) / 2;
  const light = (s: number, y: number): number =>
    clamp01(
      0.16 *
        Math.exp(-(((s + 0.5) / 2.8) ** 2)) *
        Math.exp(-(((y - middle) / ((ceiling - floor) * 0.7)) ** 2)) +
        openings.reduce(
          (sum, [hole, strength, reach]) =>
            sum + strength * Math.exp(-Math.max(0, beside(hole, s, y)) / reach),
          0,
        ),
    );
  return { openings, light };
}

/**
 * Sawn ice. The landed lay blocks level, like bricks, and the warm room behind has made them sink
 * around the window. The born let every course climb a little and lean in, with blocks that get
 * smaller toward the top, as with a dome of snow. All blocks are nearly of one tone. What differs is
 * how far the light has to come: it fades evenly with the way through the ice.
 */
function blocks(form: Form, colors: Colors): Course[] {
  const { wall, about } = form;
  const { from, to } = wall.shape;
  const { isBorn } = about;
  const high = Math.max(...[-4, -3, -0.8, 0].map((s) => wall.shape.crest(s)));
  const luck = (n: number, row: number): number => {
    const v = Math.sin(n * 12.9898 + row * 78.233) * 43758.5453;
    return v - Math.floor(v);
  };
  const { openings, light } = lightThrough(form);
  const melt = (s: number, y: number): number =>
    openings.reduce(
      (most, [hole]) => Math.max(most, Math.exp(-Math.max(0, beside(hole, s, y) - 0.06) / 0.16)),
      0,
    );
  const courses: Course[] = [];
  let y = isBorn ? -0.42 : -0.12;
  for (let i = 0; y < high + 0.35; i += 1) {
    const thick = isBorn ? Math.max(0.25, 0.56 * 0.93 ** i) : 0.43;
    const length = isBorn ? Math.max(0.6, 1.3 * 0.94 ** i) : 0.98;
    const joints: number[] = [];
    let s = from - length * (isBorn ? luck(0, i) : i % 2 ? 0.5 : 0);
    for (let piece = 0; s < to; piece += 1) {
      s += length * (isBorn ? 0.8 + 0.4 * luck(piece + 9, i) : 0.97 + 0.06 * luck(piece, i));
      if (s > from + 0.2) joints.push(s);
    }
    const edge =
      (at: number) =>
      (along: number): number =>
        isBorn
          ? at + 0.034 * along + 0.03 * Math.sin(along * 0.5 + 1) * clamp01(at)
          : at -
            0.13 *
              clamp01(at / 1.2) *
              Math.exp(-((along / 1.9) ** 2)) *
              (1 - 0.6 * smoothstep(2.4, 4.2, at));
    courses.push({
      low: edge(y),
      high: edge(y + thick),
      joints,
      color: (at, up, n) => {
        // Old snow in the block makes it paler. Where the wall is thick, near the ground, it is bluer.
        const depth = clamp01(1 - up / 2.6);
        const base = blend(colors.ice[2]!, colors.ice[4]!, 0.55 * depth);
        const snow = 0.12 + 0.2 * luck(n + 31, i) + 0.1 * wobble(at * 1.3, up * 2.1);
        return blend(base, colors.ice[3]!, clamp01(snow + 0.25 * melt(at, up)));
      },
      glow: (at, up, n) => clamp01(light(at, up) * (0.92 + 0.16 * luck(n + 50, i))),
      proud: 0.008 * (luck(i, 3) - 0.5),
      melt,
    });
    y += thick;
  }
  return courses;
}

export function coursesOf(form: Form, colors: Colors): Course[] {
  if (form.about.isIce) return blocks(form, colors);
  return form.about.isBorn ? lifts(form, colors) : rammed(form, colors);
}

/**
 * The earth or ice behind the faces. Where the edge of an opening crosses the line between two courses
 * a chip of the face is missing, and at night the lamps would shine through it. Its own lines are
 * level, so they hardly ever meet those in front.
 */
export function coreOf(form: Form, colors: Colors): Course[] {
  const { isIce } = form.about;
  const tone = isIce ? colors.ice[2]! : shade(colors.strata[2]!, 0.7);
  const thick = 0.47;
  const top = Math.max(...[-4, -3, -2, -0.8, 0].map((s) => form.wall.shape.crest(s)));
  return Array.from({ length: Math.ceil((top + 0.8) / thick) }, (_, i) => {
    const low = -0.31 + i * thick;
    return {
      low: () => low,
      high: () => low + thick,
      color: () => tone,
      ...(isIce && { glow: lightThrough(form).light }),
      proud: -0.05,
      seam: [0, 0] as const,
    };
  });
}
