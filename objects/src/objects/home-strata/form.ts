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
  const right = lerp(7.5, 8.08, length);
  const left = -7.6;
  const crest = (s: number): number => {
    const t = clamp01((s + 3.6) / (right + 3.6));
    // Long and gentle to the right, where the wind comes from, and steep behind the door.
    const gentle = lerp(peak, over, smoothstep(0, 3.2, s + 3.6));
    const run = 0.05 + (gentle - 0.05) * (1 - smoothstep(0.24, 1.02, t)) ** by(1.1, 1.05, 1);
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

/** Whoever came by ship builds the house that children draw on Earth, and digs it in. */
function landedForm(about: Case): Form {
  const { weight, isFrigid, length } = about;
  const by = <T>(light: T, usual: T, heavy: T): T => ({ light, usual, heavy })[weight];
  const floor = 0.34 + (isFrigid ? 0.36 : 0);
  const ceiling = floor + 2.45;
  const half = lerp(5.05, 5.35, length);
  // `s` counts from the window, so the corners lie at different distances from it.
  const [left, right] = [-half - WINDOW_X, half - WINDOW_X];
  const returns = 2.3;
  const corner = 0.12;
  const bend = (corner * Math.PI) / 2;
  const ridge = -0.4;
  const eave = ceiling + by(0.35, 0.12, 0.1);
  const peak = ceiling + by(2.25, 1.7, 1.05);
  const crest = (s: number): number => {
    const along = Math.min(right, Math.max(left, s));
    const t = along < ridge ? (along - left) / (ridge - left) : (right - along) / (right - ridge);
    return lerp(eave, peak, t);
  };
  const heading = (s: number): number =>
    s < left
      ? (-Math.PI / 2) * -clamp01((left - s) / bend)
      : (-Math.PI / 2) * clamp01((s - right) / bend);
  const window: Hole = {
    s: 0,
    a: 1.24,
    b: by(0.72, 0.68, 0.64),
    y: floor + 0.72 + by(0.72, 0.68, 0.64),
    power: 5,
  };
  const props = weight === 'heavy' ? [-1.72, 1.72, right - 0.16] : [];
  const wall = new Wall({
    from: left - bend - returns,
    to: right + bend + returns,
    heading,
    start: new Vector3(WINDOW_X, 0, 1.15),
    crest,
    shoulder: () => 0.05,
    batter: by(0.01, 0.025, 0.05),
    top: 0.55,
    bulge: (s, y) => {
      if (props.length === 0) return 0;
      const share = clamp01(y / crest(s));
      const near = props.some((at) => Math.abs(s - at) < 0.3) ? 1 : 0;
      // Earth buttresses, straight and stepped, as in a book about old houses.
      return near * (share < 0.36 ? 0.62 : share < 0.68 ? 0.32 : 0);
    },
  });
  const door: Hole = {
    s: -3.95 + (5.35 - half) * 0.6,
    y: floor + 1.0,
    a: 0.97,
    b: 1.28,
    power: 8,
    base: floor - 0.08,
  };
  const small: Hole[] = [
    { s: 2.48, y: window.y, a: 0.36, b: 0.36, power: 2 },
    { s: 3.44, y: window.y, a: 0.36, b: 0.36, power: 2 },
  ].slice(0, Math.max(1, Math.min(2, about.windows)));
  const glassDepth = 0;
  return {
    about,
    wall,
    floor,
    ceiling,
    window,
    glassDepth,
    small,
    door,
    sill: floor,
    leaf: door,
    porchDepth: 1,
    vents: isFrigid
      ? [-2.4, -1.6, -0.8, 0, 0.8, 1.6, 2.4, 3.2].map((s) => ({
          s,
          y: 0.12,
          a: 0.24,
          b: 0.16,
          power: 6,
          base: -0.2,
        }))
      : [],
    glass: frameAt(wall, window, glassDepth),
    glowing: [],
  };
}

/** Where a frame from the ship sits: its back is flat, so its lower edge touches the leaning wall. */
export function frameAt(wall: Wall, hole: Hole, depth = 0): Vector3 {
  const { at, out } = wall.station(hole.s);
  const face = wall
    .atHeight(hole.s, hole.y - hole.b - 0.17)
    .sub(at)
    .dot(out);
  return at.addScaledVector(out, face - depth).setY(hole.y);
}

function glassOf(wall: Wall, window: Hole, depth: number): Vector3 {
  const face = wall.atHeight(window.s, window.y);
  return face.addScaledVector(wall.station(window.s).out, -depth);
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
      new Color(0x70a6bb),
      new Color(0x88b7c7),
      new Color(0x9dc4d0),
      new Color(0xb6d3dc),
      new Color(0x6599b0),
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

/** Lifts between boards: all of one height, with the joint of every board and every panel. */
function shuttered(form: Form, colors: Colors): Course[] {
  const { wall } = form;
  const high = wall.shape.crest(-0.4);
  const tones = [2, 3, 2, 1, 3, 2, 4, 2, 1, 3, 2, 3, 1, 2, 3, 2, 4, 1, 2, 3];
  const height = 0.3;
  const panels = [-7.5, -5.93, -3.55, -1.6, 1.6, 3.4, 4.66, 6.2];
  return Array.from({ length: Math.ceil((high + 0.12) / height) }, (_, i) => ({
    low: () => -0.12 + i * height,
    high: () => -0.12 + (i + 1) * height,
    joints: panels,
    color: (s: number, y: number) =>
      shade(colors.strata[tones[i % tones.length]!]!, 1 + 0.05 * wobble(s + i * 3, y)),
    proud: i % 2 ? 0.004 : -0.002,
  }));
}

/** Sawn blocks. The landed lay them like bricks on Earth; the born let each course follow the curve. */
function blocks(form: Form, colors: Colors): Course[] {
  const { wall, about, floor, ceiling, window, small, door } = form;
  const { from, to } = wall.shape;
  const high = Math.max(...[-4, -3, -0.4, 0].map((s) => wall.shape.crest(s)));
  const [height, length] = about.isBorn ? [0.44, 1.02] : [0.38, 0.86];
  return Array.from({ length: Math.ceil((high + 0.12) / height) }, (_, i) => {
    const joints: number[] = [];
    let s = from - length * (i % 2 ? 0.5 : 0);
    let piece = 0;
    while (s < to) {
      s += about.isBorn
        ? length * (0.82 + 0.36 * ((Math.sin(piece * 12.9 + i * 4.1) + 1) / 2))
        : length;
      piece += 1;
      if (s > from + 0.2) joints.push(s);
    }
    const [low, up] = [-0.12 + i * height, -0.12 + (i + 1) * height];
    const slope =
      (y: number) =>
      (at: number): number =>
        about.isBorn ? y + 0.05 * Math.sin(at * 0.4 + 1) * clamp01(y) : y;
    const luck = (n: number): number => {
      const v = Math.sin(n * 12.9898 + i * 78.233) * 43758.5453;
      return v - Math.floor(v);
    };
    return {
      low: slope(low),
      high: slope(up),
      joints,
      color: (at: number, y: number, n: number) => {
        const pick = colors.ice[Math.floor(luck(n) * colors.ice.length)]!;
        return shade(pick, 0.94 + 0.1 * wobble(at * 2, y * 3));
      },
      glow: (at: number, y: number, n: number) => {
        // Lamps stand in the rooms, so the wall is brightest around the windows and between floor and
        // ceiling. A block of clear ice lets more through than one full of old air.
        const near = (hole: Hole, reach: number): number => {
          const dx = Math.max(0, Math.abs(at - hole.s) - hole.a * 0.9) / reach;
          const dy = Math.max(0, Math.abs(y - hole.y) - hole.b * 0.9) / reach;
          return Math.exp(-(dx * dx + dy * dy));
        };
        const middle = (floor + ceiling) / 2;
        const room =
          0.32 *
          Math.exp(-(((at + 0.6) / 2.4) ** 2)) *
          Math.exp(-(((y - middle) / ((ceiling - floor) * 0.6)) ** 2));
        const lit =
          room +
          0.75 * near(window, 0.42) +
          small.reduce((sum, hole) => sum + 0.45 * near(hole, 0.24), 0) +
          0.3 * near(door, 0.3);
        return clamp01(lit * (0.35 + 0.85 * luck(n + 50)));
      },
    };
  });
}

export function coursesOf(form: Form, colors: Colors): Course[] {
  if (form.about.isIce) return blocks(form, colors);
  return form.about.isBorn ? lifts(form, colors) : shuttered(form, colors);
}
