import { BufferAttribute, type BufferGeometry, Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { clamp01, gridSurface, lerp, rope, smoothstep } from '../../kit/shapes';
import { smooth } from './pack';
import { at } from './parts';
import { SIZE } from './rig';
import {
  blendMax,
  blendMin,
  capsule,
  curve,
  ellipsoid,
  type Field,
  leave,
  reach,
  slopeAt,
} from './sculpt';
import type { SkinBin } from './skin-bin';

const hex = (value: number): Color => new Color(value);

const HAIR = {
  black: hex(0x211a18),
  brown: hex(0x3d2a20),
  auburn: hex(0x5e4030),
  blond: hex(0x9a7444),
  gray: hex(0x8f8a82),
} as const;
export type HairStyle = 'swept' | 'cropped' | 'bob' | 'curls' | 'tied' | 'bald' | 'cap';

export interface Person {
  skin: Color;
  hair: Color;
  iris: Color;
  style: HairStyle;
  beard: 'none' | 'full' | 'moustache' | 'stubble';
  /** 0 is a narrow face with a fine jaw, 1 a broad one. */
  jaw: number;
  /** 0 is a short round face, 1 a long one. */
  long: number;
  /** Width and length of the nose, each 0 to 1. */
  noseWide: number;
  noseLong: number;
  cheeks: number;
  lips: number;
  /** Slope of the brows: below 0 the outer end hangs, above 0 it rises. */
  browTilt: number;
  browThick: number;
  /** 0 is a narrow eye, 1 a wide open one. */
  open: number;
  /** 0 is 25 years, 1 is 65. */
  age: number;
  /** Which side the crooked smile and the parting are on. */
  side: 1 | -1;
  /** Where the eyes look: sideways and up, as a share of the way ahead. */
  gaze: readonly [number, number];
  /** Rise of the mouth's corners: below 0 thoughtful, 1 a real smile. */
  smile: number;
  /** 0 is grown, 1 a child of about five. */
  young: number;
}

type Traits = Omit<Person, 'side' | 'gaze' | 'smile' | 'young'>;

/** People, not mixtures: features that were chosen together. The seed then varies each of them. */
const CREW: readonly Traits[] = [
  {
    skin: hex(0xc2906f),
    hair: HAIR.brown,
    iris: hex(0x53452c),
    style: 'swept',
    beard: 'full',
    jaw: 0.75,
    long: 0.6,
    noseWide: 0.5,
    noseLong: 0.8,
    cheeks: 0.3,
    lips: 0.4,
    browTilt: 0.15,
    browThick: 0.9,
    open: 0.5,
    age: 0.4,
  },
  {
    skin: hex(0x6d4532),
    hair: HAIR.black,
    iris: hex(0x2e1b12),
    style: 'curls',
    beard: 'none',
    jaw: 0.2,
    long: 0.35,
    noseWide: 0.75,
    noseLong: 0.35,
    cheeks: 0.9,
    lips: 1,
    browTilt: 0.5,
    browThick: 0.5,
    open: 0.95,
    age: 0.1,
  },
  {
    skin: hex(0xdcb193),
    hair: HAIR.gray,
    iris: hex(0x5b7280),
    style: 'bald',
    beard: 'moustache',
    jaw: 0.9,
    long: 0.85,
    noseWide: 0.7,
    noseLong: 1,
    cheeks: 0.15,
    lips: 0.15,
    browTilt: -0.7,
    browThick: 0.8,
    open: 0.25,
    age: 1,
  },
  {
    skin: hex(0xd6ab86),
    hair: HAIR.black,
    iris: hex(0x33201a),
    style: 'bob',
    beard: 'none',
    jaw: 0.1,
    long: 0.1,
    noseWide: 0.45,
    noseLong: 0.1,
    cheeks: 0.8,
    lips: 0.6,
    browTilt: 0.1,
    browThick: 0.35,
    open: 0.6,
    age: 0.25,
  },
  {
    skin: hex(0x8c5d42),
    hair: HAIR.black,
    iris: hex(0x38221a),
    style: 'cropped',
    beard: 'stubble',
    jaw: 1,
    long: 0.5,
    noseWide: 0.9,
    noseLong: 0.6,
    cheeks: 0.45,
    lips: 0.8,
    browTilt: -0.15,
    browThick: 1,
    open: 0.4,
    age: 0.35,
  },
  {
    skin: hex(0xe0b89f),
    hair: HAIR.auburn,
    iris: hex(0x5f7350),
    style: 'tied',
    beard: 'none',
    jaw: 0.35,
    long: 0.75,
    noseWide: 0.15,
    noseLong: 0.7,
    cheeks: 0.55,
    lips: 0.45,
    browTilt: 0.8,
    browThick: 0.4,
    open: 0.8,
    age: 0.55,
  },
  {
    skin: hex(0xa87455),
    hair: HAIR.gray,
    iris: hex(0x3f2a1b),
    style: 'cap',
    beard: 'none',
    jaw: 0.45,
    long: 0.25,
    noseWide: 0.6,
    noseLong: 0.55,
    cheeks: 1,
    lips: 0.3,
    browTilt: -0.4,
    browThick: 0.55,
    open: 0.35,
    age: 0.9,
  },
];

/** The light of a dusty sky is orange already; skin that adds its own turns into clay. */
const muted = (color: Color): Color => {
  const gray = color.r * 0.35 + color.g * 0.5 + color.b * 0.15;
  return blend(color, new Color(gray, gray, gray), lerp(0.36, 0.14, clamp01(gray / 0.5)));
};

export function createPerson(random: () => number): Person {
  // Seeds next to each other begin with similar numbers, so the choice takes later digits.
  const base = CREW[Math.floor(random() * 1009) % CREW.length]!;
  const near = (value: number): number => clamp01(value + (random() - 0.5) * 0.3);
  return {
    ...base,
    skin: shade(muted(base.skin), lerp(0.92, 1.08, random())),
    jaw: near(base.jaw),
    long: near(base.long),
    noseWide: near(base.noseWide),
    noseLong: near(base.noseLong),
    cheeks: near(base.cheeks),
    lips: near(base.lips),
    open: near(base.open),
    side: random() < 0.5 ? 1 : -1,
    gaze: [lerp(-0.2, 0.2, random()), lerp(-0.1, 0.07, random())],
    smile: lerp(-0.5, 1, random()),
    young: 0,
  };
}

/**
 * The same person as a child. What tells families apart stays, which is skin, hair, and iris. Jaw,
 * nose, and brows have not grown yet, and there is neither beard nor gray hair.
 */
export function asChild(person: Person, young: number): Person {
  const { hair, style } = person;
  const toward = (value: number, child: number, share = 0.75): number =>
    lerp(value, child, share * young);
  return {
    ...person,
    young,
    hair: hair === HAIR.gray ? (style === 'bald' ? HAIR.blond : HAIR.brown) : hair,
    style: style === 'bald' || style === 'cap' ? 'swept' : style,
    beard: 'none',
    age: 0,
    jaw: toward(person.jaw, 0.1, 0.9),
    long: toward(person.long, 0.15, 0.9),
    noseWide: toward(person.noseWide, 0.25),
    noseLong: toward(person.noseLong, 0, 0.95),
    cheeks: toward(person.cheeks, 0.65),
    lips: toward(person.lips, 0.6, 0.5),
    browTilt: toward(person.browTilt, 0.1),
    browThick: toward(person.browThick, 0),
    open: toward(person.open, 1),
    smile: Math.max(person.smile, 0.2 * young),
  };
}

/** Where the head sits in the helmet; everything below is built around the eyes' middle line. */
const SHIFT = at(0, -0.002, -0.018);
const EYE = { x: 0.0315, y: 0.158, z: 0.0655, radius: 0.0148 };
const MOUTH = 0.0975;

/** Moves the lower face down for a long one. The eyes stay, because the helmet is built for them. */
const drop = (person: Person): number => (person.long - 0.45) * 0.017;

function skullField(person: Person): Field {
  const { jaw, noseWide, noseLong, cheeks: cheek, young } = person;
  const low = drop(person);
  const cranium = ellipsoid([0, 0.188, -0.012], [0.0755, 0.086, 0.093]);
  const front = ellipsoid([0, 0.128 - low * 0.4, 0.018], [0.058 + jaw * 0.007, 0.079, 0.067]);
  const chin = ellipsoid([0, 0.069 - low, 0.05 + jaw * 0.003], [0.015 + jaw * 0.018, 0.018, 0.024]);
  const jaws = [-1, 1].map((s) =>
    capsule(
      [s * (0.038 + jaw * 0.017), 0.102 - low * 0.6, 0.0],
      [s * (0.013 + jaw * 0.011), 0.071 - low, 0.045],
      0.0165,
    ),
  );
  const cheeks = [-1, 1].map((s) =>
    ellipsoid(
      [s * 0.038, 0.13, 0.05],
      [0.021 + cheek * 0.006, 0.017 + cheek * 0.006, 0.02 + cheek * 0.004],
    ),
  );
  // Children have no ridge above the eyes, but a full forehead, and a low bridge of the nose.
  const browAt = 0.18 + 0.012 * young;
  const brow = capsule(
    [-0.033, browAt, 0.0625 - 0.003 * young],
    [0.033, browAt, 0.0625 - 0.003 * young],
    0.011 + jaw * 0.0025 + 0.002 * young,
  );
  const tip = 0.1335 - noseLong * 0.006;
  const bridge = capsule(
    [0, 0.17 - 0.012 * young, 0.0785 + noseLong * 0.0015 - 0.0075 * young],
    [0, tip, 0.0935 + noseLong * 0.006 - 0.004 * young],
    0.0058 + noseWide * 0.0016,
    0.0078 + noseWide * 0.0032,
  );
  const wings = [-1, 1].map((s) =>
    ellipsoid(
      [s * (0.0088 + noseWide * 0.0055), tip - 0.0045, 0.0865 - 0.003 * young],
      [0.0082, 0.0072, 0.0095],
    ),
  );
  const muzzle = ellipsoid([0, 0.098 - low * 0.5, 0.0655], [0.027, 0.021, 0.0215]);
  const sockets = [-1, 1].map((s) =>
    ellipsoid([s * EYE.x, EYE.y + 0.001, 0.0905], [0.0208, 0.0138, 0.0165]),
  );
  return (x, y, z) => {
    let d = blendMin(cranium(x, y, z), front(x, y, z), 0.04);
    d = blendMin(d, chin(x, y, z), 0.034);
    for (const form of jaws) d = blendMin(d, form(x, y, z), 0.03);
    for (const form of cheeks) d = blendMin(d, form(x, y, z), 0.026);
    d = blendMin(d, brow(x, y, z), 0.022);
    d = blendMin(d, muzzle(x, y, z), 0.022);
    for (const form of sockets) d = blendMax(d, -form(x, y, z), 0.012);
    d = blendMin(d, bridge(x, y, z), 0.013);
    for (const form of wings) d = blendMin(d, form(x, y, z), 0.006);
    return d;
  };
}

type Put = (geometry: BufferGeometry, paint: Parameters<SkinBin['add']>[2]) => void;

/** Turns a net so that it faces away from the middle of the head. */
function outward(
  rows: Vector3[][],
  closed: boolean,
  center: Vector3,
  keep?: (row: number, column: number) => boolean,
): BufferGeometry {
  const geometry = gridSurface(rows, { closed, ...(keep && { keep }) });
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const [p, n] = [new Vector3(), new Vector3()];
  let away = 0;
  for (let i = 0; i < position.count; i += 1)
    away += n.fromBufferAttribute(normal, i).dot(p.fromBufferAttribute(position, i).sub(center));
  return away >= 0 ? geometry : gridSurface(rows, { closed, flip: true, ...(keep && { keep }) });
}

/** Angles that lie closer together around `focus`, where a face has its detail. */
function focused(from: number, to: number, count: number, focus: number, gain: number): number[] {
  const fine = 400;
  const sums = [0];
  for (let i = 0; i < fine; i += 1) {
    const angle = from + ((to - from) * (i + 0.5)) / fine;
    sums.push(sums[i]! + 1 + gain * Math.exp(-(((angle - focus) / 0.5) ** 2)));
  }
  const total = sums[fine]!;
  let k = 0;
  return Array.from({ length: count + 1 }, (_, i) => {
    const target = (total * i) / count;
    while (k < fine - 1 && sums[k + 1]! < target) k += 1;
    const share = (target - sums[k]!) / (sums[k + 1]! - sums[k]!);
    return from + ((to - from) * (k + share)) / fine;
  });
}

const FACE_CENTER = at(0, 0.14, 0.004);

function addSkin(put: Put, person: Person, skull: Field): void {
  const { skin, age, beard, young } = person;
  const low = drop(person);
  const turns = focused(-1.8, 1.8, 36, 0, 2.1);
  const lifts = focused(-1.3, person.style === 'bald' ? 1.57 : 1.25, 31, -0.12, 1.5);
  const normals: number[] = [];
  const rows = lifts.map((lift) =>
    turns.map((turn) => {
      const ray = at(
        Math.sin(turn) * Math.cos(lift),
        Math.sin(lift),
        Math.cos(turn) * Math.cos(lift),
      );
      const point = FACE_CENTER.clone().addScaledVector(
        ray,
        reach(skull, FACE_CENTER, ray, 0, 0.16),
      );
      slopeAt(skull, point).normalize().toArray(normals, normals.length);
      return point;
    }),
  );
  const geometry = outward(rows, false, FACE_CENTER);
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  const flush = blend(skin, hex(0xa8503f), 0.28);
  const deep = shadeOf(skin);
  const bristle = blend(blend(skin, person.hair, 0.42), hex(0x5a5550), 0.25);
  put(geometry, ({ x, y, z }, normal) => {
    const spot = (cx: number, cy: number, r: number): number =>
      Math.exp(-((Math.abs(x) - cx) ** 2 + (y - cy) ** 2) / (r * r));
    const warm = clamp01(0.7 * spot(0.043, 0.126, 0.017) + 0.6 * spot(0, 0.129, 0.012));
    let color = blend(skin, flush, z > 0.03 ? warm : 0);
    if (beard === 'stubble') {
      const jaw = smoothstep(0.122, 0.104, y + 7 * Math.max(0, 0.02 - Math.abs(x)) * 0.3);
      color = blend(color, bristle, 0.55 * jaw * smoothstep(-0.03, 0.01, z));
    }
    // Shade gathers in the eye sockets, under the brow, the nose, and the chin.
    const hollow = z > 0.05 ? lerp(0.42, 0.16, young) * spot(EYE.x, EYE.y + 0.008, 0.014) : 0;
    // Years draw a line from the nose to the corner of the mouth, and tire the skin below the eye.
    const fold = 0.021 + 0.011 * smoothstep(0.128, 0.094 - low, y);
    const line =
      z > 0.05 && y < 0.128 && y > 0.09 - low
        ? age * 0.4 * Math.exp(-(((Math.abs(x) - fold) / 0.0055) ** 2))
        : 0;
    const bag = z > 0.05 ? age * 0.3 * spot(EYE.x, EYE.y - 0.0145, 0.0075) : 0;
    const under = 0.5 * smoothstep(-0.35, -0.95, normal.y);
    return blend(color, deep, clamp01(hollow + under + line + bag));
  });
  const neck = [0.092, 0.07, 0.045, 0.02].map((y, i) =>
    Array.from({ length: 18 }, (_, k) => {
      const angle = (k / 18) * Math.PI * 2;
      const r = lerp(0.047 + person.jaw * 0.007, 0.039, person.young) + i * 0.0015;
      return at(Math.sin(angle) * r, y, -0.02 + Math.cos(angle) * r);
    }),
  );
  put(outward(neck, true, at(0, 0.05, -0.02)), blend(skin, deep, 0.45));
  if (person.style !== 'bob') for (const side of [-1, 1]) addEar(put, side, skin, deep);
}

/** Skin in shade gets grayer, not more orange. */
const shadeOf = (skin: Color): Color => blend(shade(skin, 0.74), hex(0x5d4a4c), 0.3);

function addEar(put: Put, side: number, skin: Color, deep: Color): void {
  const center = at(side * 0.0738, 0.147, -0.01);
  const rows = Array.from({ length: 9 }, (_, r) =>
    Array.from({ length: 16 }, (_, c) => {
      const lift = (r / 8 - 0.5) * Math.PI;
      const turn = (c / 16) * Math.PI * 2;
      const rim = Math.cos(lift);
      return at(
        side * (Math.sin(turn) * rim * 0.0075 + 0.0098 * Math.cos(turn - Math.PI) * rim),
        Math.sin(lift) * 0.03,
        Math.cos(turn) * rim * (0.0165 + 0.003 * Math.sin(lift)),
      ).add(center);
    }),
  );
  put(outward(rows, true, center), (position, normal) => {
    const middle = Math.hypot((position.y - 0.147) / 0.018, (position.z + 0.012) / 0.0085);
    return blend(
      skin,
      deep,
      0.75 * smoothstep(1, 0.35, middle) * smoothstep(0, 0.5, normal.z + 0.3),
    );
  });
}

/** The middle of the hair, and the direction of the crown, a little behind the top. */
const HAIR_CENTER = at(0, 0.172, -0.008);
const CROWN = at(0, Math.cos(0.42), -Math.sin(0.42));
const CROWN_FRONT = at(0, Math.sin(0.42), Math.cos(0.42));

interface HairCut {
  /** Angle from the crown to the hairline, in degrees, by angle around the head (0 is ahead). */
  edge: (around: number) => number;
  /** Thickness by angle around the head and share of the way to the hairline. */
  thick: (around: number, share: number) => number;
  columns: number;
  rows: number;
}

/** The hairline around the ears and down to the nape, for a parting in front at `front` degrees. */
const hairline = (front: number, temple: number, sides: number, nape: number) => {
  const line = curve([
    [0, front],
    [0.35, front + 0.8],
    [0.62, front + 0.45 * (temple - front)],
    [0.88, temple],
    [1.2, sides],
    [1.62, sides - 5],
    [1.95, nape - 8],
    [Math.PI, nape],
  ]);
  return (around: number): number => line(Math.abs(around));
};

/**
 * Locks: broad strands that lie over each other like shingles. `at` counts strands along the
 * hairline; each rises slowly on one side and falls off on the other, which hair does and a cap not.
 */
const lock = (at: number): number => {
  const u = at - Math.floor(at);
  return u < 0.78
    ? Math.sin((u / 0.78) * Math.PI * 0.5)
    : Math.cos(((u - 0.78) / 0.22) * Math.PI * 0.5);
};

function cutOf(person: Person, random: (index: number) => number): HairCut {
  const { style, side } = person;
  const recede = person.age * 7;
  // No hairline is an arc: it wanders by a few millimeters.
  const wander = (around: number): number =>
    1.7 * Math.sin(around * 5.3 + random(3) * 6) + 1.1 * Math.sin(around * 11.7 + random(4) * 6);
  if (style === 'cropped') {
    // Clipped square: straight above the forehead, with a corner at each temple.
    const edge = hairline(82 - recede, 80 - recede, 101, 118);
    return {
      edge: (around) => edge(around) + 0.35 * wander(around),
      // Shorter and shorter toward the skin, as a machine cuts it.
      thick: (_around, share) => 0.0048 - 0.0038 * smoothstep(0.7, 1, share),
      columns: 56,
      rows: 11,
    };
  }
  if (style === 'cap')
    return {
      edge: hairline(78, 84, 104, 116),
      // A knitted cap has ribs and a brim that is turned up.
      thick: (around, share) =>
        0.0058 + 0.0011 * Math.abs(Math.cos(around * 17)) + 0.0036 * smoothstep(0.71, 0.74, share),
      columns: 104,
      rows: 11,
    };
  if (style === 'curls') {
    // Balls on a spiral, so that they lie evenly without a pattern that the eye finds.
    const balls = Array.from({ length: 58 }, (_, i) => {
      const lift = Math.acos(1 - (1.62 * (i + 0.5)) / 58);
      return { around: i * 2.39996, lift, high: 0.012 + 0.006 * random(i) };
    });
    const line = hairline(79, 87, 103, 122);
    const edge = (around: number): number => line(around) + 1.5 * wander(around);
    return {
      edge,
      thick: (around, share) => {
        const lift = (share * edge(around) * Math.PI) / 180;
        let best = 0.012;
        for (const ball of balls) {
          const cos =
            Math.cos(lift) * Math.cos(ball.lift) +
            Math.sin(lift) * Math.sin(ball.lift) * Math.cos(around - ball.around);
          const away = Math.acos(Math.min(1, cos)) / 0.27;
          if (away < 1) best = Math.max(best, 0.012 + ball.high * Math.sqrt(1 - away * away));
        }
        return best;
      },
      columns: 72,
      rows: 20,
    };
  }
  if (style === 'tied') {
    // Drawn back from a parting on one side, with a point where the two halves meet.
    const line = hairline(80, 86, 97, 112);
    return {
      edge: (around) =>
        line(around) + wander(around) - 6 * Math.exp(-(((around - side * 0.22) / 0.13) ** 2)),
      thick: (around, share) => {
        const from = around - side * 0.22;
        const valley = 1 - 0.8 * Math.exp(-((from / 0.05) ** 2)) * smoothstep(0.25, 0.6, share);
        const strands = lock(Math.abs(from) * 3.1 + 0.25 * share + random(7));
        return 0.004 + (0.0052 + 0.0042 * strands * smoothstep(0.15, 0.6, share)) * valley;
      },
      columns: 84,
      rows: 14,
    };
  }
  if (style === 'bob') {
    // Two curtains fall from a parting: high there, across the forehead, and long beside the cheek.
    const parting = side * 0.3;
    const line = curve([
      [0, 73],
      [0.12, 78],
      [0.4, 88],
      [0.75, 101],
      [1.05, 130],
      [1.6, 137],
      [Math.PI, 134],
    ]);
    return {
      edge: (around) => line(Math.abs(around - parting) * (around * side > 0 ? 1.18 : 0.92)),
      thick: (around, share) => {
        const from = Math.abs(around - parting);
        const valley = 1 - 0.75 * Math.exp(-((from / 0.06) ** 2));
        return (
          (0.0085 + 0.0062 * lock(from * 2.3 - 0.45 * share + random(5))) * valley +
          0.0075 * smoothstep(0.75, 1.3, Math.abs(around)) * smoothstep(0.4, 0.85, share)
        );
      },
      columns: 84,
      rows: 17,
    };
  }
  const line = hairline(79 - recede, 83 - recede, 104, 119);
  return {
    // Swept over from the parting in three or four large locks, one of which falls forward.
    edge: (around) => {
      const over = around * side;
      return (
        line(around) +
        wander(around) +
        8 * Math.exp(-(((over + 0.3) / 0.2) ** 2)) -
        4 * Math.exp(-(((over - 0.5) / 0.1) ** 2))
      );
    },
    thick: (around, share) => {
      const over = around * side;
      const front = Math.exp(-(((over + 0.12) / 0.62) ** 2)) * smoothstep(0.15, 0.8, share);
      const parting = 1 - 0.7 * Math.exp(-(((over - 0.52) / 0.07) ** 2));
      const strands = lock(over * 2.4 + 0.9 * share + random(6));
      return (
        0.0055 + (0.002 + 0.0125 * front + 0.0075 * strands * smoothstep(0.1, 0.5, share)) * parting
      );
    },
    columns: 84,
    rows: 17,
  };
}

function addHair(put: Put, person: Person, skull: Field, random: (index: number) => number): void {
  const { style, hair, skin } = person;
  const { edge, thick, columns, rows: count } = cutOf(person, random);
  const right = at(1, 0, 0);
  // The last two shares round the edge and tuck it into the skin: a line, not a cut.
  const shares = [
    ...Array.from({ length: count }, (_, i) => (0.965 * (i + 0.12)) / (count - 0.88)),
    0.99,
    1,
    1.004,
  ];
  const rows = shares.map((share, r) =>
    Array.from({ length: columns }, (_, c) => {
      const around = (c / columns) * Math.PI * 2 - Math.PI;
      const lift = (share * edge(around) * Math.PI) / 180;
      const ray = CROWN.clone()
        .multiplyScalar(Math.cos(lift))
        .addScaledVector(CROWN_FRONT, Math.sin(lift) * Math.cos(around))
        .addScaledVector(right, Math.sin(lift) * Math.sin(around));
      const last = shares.length - r;
      const full = thick(around, Math.min(1, share));
      const height =
        last === 1 ? -0.0025 : last === 2 ? full * 0.45 : last === 3 ? full * 0.82 : full;
      return HAIR_CENTER.clone().addScaledVector(
        ray,
        reach(skull, HAIR_CENTER, ray, 0, 0.16) + height,
      );
    }),
  );
  const color = style === 'cap' ? shade(PALETTE.ink, 1.25) : hair;
  const fuzz = style === 'cropped' ? blend(hair, shadeOf(skin), 0.22) : color;
  // The hood hides the back of the head, whichever way it turns.
  const seen = (_row: number, column: number): boolean =>
    Math.abs((column / columns) * Math.PI * 2 - Math.PI) < 2.15;
  put(outward(rows, true, HAIR_CENTER, seen), (_position, _normal, index) => {
    const [r, c] = [Math.floor(index / columns), index % columns];
    const around = (c / columns) * Math.PI * 2 - Math.PI;
    const share = Math.min(1, shares[r]!);
    if (style === 'cap') return shade(color, share > 0.735 ? 1.12 : 0.94);
    if (style === 'cropped') return blend(fuzz, skin, 0.62 * smoothstep(0.8, 1, share));
    // Valleys between locks are darker, and light collects on their backs.
    const depth = thick(around, share);
    const beside = (thick(around - 0.09, share) + thick(around + 0.09, share)) / 2;
    return shade(color, 1.02 + Math.max(-0.35, Math.min(0.3, (depth - beside) * 210)));
  });
}

/** A beard grows out of the jaw: thin at its edge, thicker toward the chin. */
function addBeard(put: Put, person: Person, skull: Field): void {
  const low = drop(person);
  const color = shade(person.hair, 1.1);
  const skin = blend(person.skin, color, 0.45);
  if (person.beard === 'full') {
    const [across, down] = [40, 9];
    const from = at(0, 0.115, 0.0);
    // Heights of the upper edge, from below the lip over the cheek to the ear.
    const top = curve([
      [0, 0.0865 - low],
      [0.22, 0.089 - low],
      [0.42, 0.104 - low * 0.6],
      [0.62, 0.108 - low * 0.4],
      [1.05, 0.119],
      [1.45, 0.15],
      [1.6, 0.156],
    ]);
    const rows = Array.from({ length: down + 1 }, (_, r) =>
      Array.from({ length: across + 1 }, (_, c) => {
        const turn = ((c / across) * 2 - 1) * 1.6;
        const v = r / down;
        const high = Math.atan2(top(Math.abs(turn)) - from.y, 0.082 - 0.008 * Math.abs(turn));
        const lift = lerp(high, -1.12 + 0.25 * Math.abs(turn), v);
        const ray = at(
          Math.sin(turn) * Math.cos(lift),
          Math.sin(lift),
          Math.cos(turn) * Math.cos(lift),
        );
        const rim = Math.min(1, v / 0.4, (1 - v) / 0.25, (1.6 - Math.abs(turn)) / 0.25);
        const chin = Math.exp(-((turn / 0.55) ** 2));
        const tuft = 1 + 0.14 * Math.cos(turn * 15) * v;
        const height = -0.0012 + (0.0078 + 0.0065 * chin) * tuft * smoothstep(-0.05, 0.8, rim);
        return from.clone().addScaledVector(ray, reach(skull, from, ray, 0, 0.16) + height);
      }),
    );
    put(outward(rows, false, from), (_position, _normal, index) => {
      const v = Math.floor(index / (across + 1)) / down;
      const turn = (((index % (across + 1)) / across) * 2 - 1) * 1.6;
      return shade(blend(skin, color, smoothstep(0, 0.09, v)), 1 + 0.12 * Math.cos(turn * 15) * v);
    });
  }
  // One form from corner to corner, thinner under the nose. With a beard it runs on into it.
  const full = person.beard === 'full';
  const heavy = full ? 1.1 : 1.45;
  const [along, around] = [30, 7];
  const rows = Array.from({ length: along + 1 }, (_, i) => {
    const t = (i / along) * 2 - 1;
    const out = Math.abs(t);
    const x = t * (full ? 0.0325 : 0.0305);
    const y = 0.1108 - low * 0.5 - 0.003 * out - (full ? 0.02 : 0.0145) * out ** 2.6;
    const end = full ? 0.55 : 0;
    const taper = Math.max(end, Math.sqrt(Math.max(0, 1 - out ** 3)));
    const dip = 1 - 0.3 * Math.exp(-((t / 0.1) ** 2));
    const tall = 0.0058 * heavy * taper * dip;
    return Array.from({ length: around }, (_, k) => {
      const v = k / (around - 1);
      const point = onSkin(skull, x, y + tall * (1 - 2 * v), 0);
      const height = -0.0009 + 0.0054 * heavy * Math.sin(Math.PI * v) ** 0.7 * taper * dip;
      return point.addScaledVector(slopeAt(skull, point).normalize(), height);
    });
  });
  put(outward(rows, false, at(0, 0.11, 0)), (_position, _normal, index) => {
    const t = Math.floor(index / around) / along;
    return shade(
      blend(color, skin, index % around === 0 ? 0.35 : 0),
      1 + 0.1 * Math.cos(t * Math.PI * 14),
    );
  });
}

/** The point of the face that lies straight behind a place on a drawing of it. */
function onSkin(skull: Field, x: number, y: number, lift: number): Vector3 {
  const point = leave(skull, at(x * 0.6, y, 0.02), at(x * 0.4, 0, 0.06).normalize(), 0.12);
  return point.add(at(0, 0, lift));
}

/**
 * Makes the face of a child small under its large skull: what lies below the eyes moves up to them
 * and together. The eyes keep their size, so they are large in it.
 */
function drawTogether(geometry: BufferGeometry, young: number): BufferGeometry {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const n = new Vector3();
  for (let i = 0; i < position.count; i += 1) {
    const below = Math.min(0, position.getY(i) - EYE.y + 0.012);
    const [short, narrow] = [0.24 * young, 1.1 * young * -below];
    position.setXYZ(
      i,
      position.getX(i) * (1 - narrow),
      position.getY(i) - below * short,
      position.getZ(i) * (1 - narrow * 0.5),
    );
    n.fromBufferAttribute(normal, i);
    if (below < 0) n.set(n.x / (1 - narrow), n.y / (1 - short), n.z).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return geometry;
}

export function addFace(bin: SkinBin, person: Person): void {
  const wide = lerp(0.945, 1.055, person.jaw);
  const p = new Vector3();
  const put: Put = (geometry, paint) => {
    // The features are painted on the head as it was drawn, before it was fitted to the helmet.
    const drawn = geometry.getAttribute('position').clone();
    if (person.young > 0) drawTogether(geometry, person.young);
    bin.addTo(
      'skull',
      'face',
      geometry.scale(wide, 1, 1).translate(SHIFT.x, SHIFT.y - SIZE.napeUp, SHIFT.z),
      typeof paint === 'function'
        ? (_, normal, index) => paint(p.fromBufferAttribute(drawn, index), normal, index)
        : paint,
    );
  };
  const skull = skullField(person);
  addSkin(put, person, skull);
  const scatter = (index: number): number => {
    const value = Math.sin((index + 1) * 12.9898 + person.jaw * 40) * 43758.5453;
    return value - Math.floor(value);
  };
  if (person.style !== 'bald') addHair(put, person, skull, scatter);
  if (person.beard === 'full' || person.beard === 'moustache') addBeard(put, person, skull);

  for (const side of [-1, 1]) addEye(put, person, side, shadeOf(person.skin));
  const tone = blend(person.hair, HAIR.brown, person.hair === HAIR.gray ? 0.25 : 0);
  for (const side of [-1, 1]) {
    // One brow a little higher than the other: that is most of a living expression.
    const raise = 0.0006 + person.open * 0.002 + (side === person.side ? 0.0024 : 0);
    const tilt = person.browTilt * 0.0014;
    const path = smooth(
      (
        [
          [0.0125, 0.1796 - tilt],
          [0.024, 0.1815 - tilt * 0.3],
          [0.036, 0.1822 + tilt * 0.4],
          [0.0485, 0.1765 + tilt],
        ] as const
      ).map(([x, y]) => onSkin(skull, side * x, y + raise, -0.0002)),
      5,
    );
    const heavy = lerp(0.8, 1.35, person.browThick);
    put(
      rope(path, (t) => heavy * (0.0003 + 0.0025 * Math.sin(Math.PI * t ** 0.8) ** 0.75), 8),
      shade(tone, tone.r > 0.12 ? 0.8 : 1.15),
    );
  }
  addMouth(put, person, skull);
}

/** A ball with an iris, set behind two lids that have an edge and lashes. */
function addEye(put: Put, person: Person, side: number, lid: Color): void {
  const center = at(side * EYE.x, EYE.y, EYE.z);
  const R = EYE.radius * (1 + 0.1 * person.young);
  const white = hex(0xd3cabd);
  // [angle from the line of sight in degrees, color]; doubled rings keep the borders crisp.
  const rings: readonly (readonly [number, Color])[] = [
    [0, hex(0x070505)],
    [10.5, hex(0x070505)],
    [10.6, shade(person.iris, 1.5)],
    [18, shade(person.iris, 1.1)],
    [23, shade(person.iris, 0.35)],
    [23.6, shade(white, 0.86)],
    [45, white],
    [66, shade(white, 0.7)],
  ];
  // Both eyes look at the same thing, a few steps away.
  const gaze = at(person.gaze[0] - side * 0.02, person.gaze[1], 1).normalize();
  const right = at(0, 1, 0).cross(gaze).normalize();
  const up = gaze.clone().cross(right);
  const columns = 12;
  put(
    gridSurface(
      rings.map(([degrees]) => {
        const angle = (Math.max(0.01, degrees) * Math.PI) / 180;
        return Array.from({ length: columns + 1 }, (_, i) => {
          const turn = (i / columns) * Math.PI * 2;
          return center
            .clone()
            .addScaledVector(gaze, Math.cos(angle) * R)
            .addScaledVector(right, Math.sin(angle) * Math.cos(turn) * R)
            .addScaledVector(up, Math.sin(angle) * Math.sin(turn) * R);
        });
      }),
      { flip: true },
    ),
    (_position, _normal, index) => rings[Math.floor(index / (columns + 1))]![1],
  );
  // The reflected world: without it an eye looks dead.
  const glint = center
    .clone()
    .addScaledVector(gaze, R * 1.012)
    .add(at(-0.0032, 0.0034, -0.0003));
  put(
    gridSurface([
      Array.from({ length: 9 }, () => glint.clone()),
      Array.from({ length: 9 }, (_, i) => {
        const angle = (i / 8) * Math.PI * 2;
        return glint.clone().add(at(Math.cos(angle) * 0.0014, Math.sin(angle) * 0.0014, -0.0002));
      }),
    ]),
    new Color(2.2, 2.2, 2.2),
  );

  // Lids are shells around the ball. `lean` runs from the inner to the outer corner.
  const edge = (upper: boolean, lean: number): number => {
    const arch = Math.cos(lean * 1.28) ** 0.8;
    // The corner outside lies a little higher or lower, together with the brow.
    const slant = person.browTilt * 0.035 * (lean / 1.12);
    return (
      slant +
      (upper
        ? -0.03 + (0.32 + 0.22 * person.open + 0.7 * person.gaze[1]) * arch
        : -0.05 - (0.27 - 0.07 * Math.max(0, person.smile)) * arch)
    );
  };
  const onLid = (lean: number, tilt: number, radius: number): Vector3 =>
    center
      .clone()
      .add(
        at(
          side * Math.sin(lean) * radius,
          Math.sin(tilt) * Math.cos(lean * 0.55) * radius,
          Math.cos(lean) * Math.cos(tilt) * radius,
        ),
      );
  const steps = 10;
  for (const upper of [true, false]) {
    const far = upper ? 1.25 : -1.25;
    const leanAt = (i: number): number => -1.12 + (2.24 * i) / steps;
    const rows = [0, 0.04, 0.35, 0.7, 1].map((share, row) =>
      Array.from({ length: steps + 1 }, (_, i) => {
        const lean = leanAt(i);
        const from = edge(upper, lean);
        return onLid(
          lean,
          from + (far - from) * share,
          R + (row === 0 ? 0.0002 : 0.0019 - share * 0.0012),
        );
      }),
    );
    put(gridSurface(rows), blend(person.skin, lid, upper ? lerp(0.5, 0.2, person.young) : 0.08));
    const lash = Array.from({ length: steps + 1 }, (_, i) => {
      const lean = leanAt(i);
      return onLid(lean, edge(upper, lean), R + (upper ? 0.0019 : 0.0012));
    });
    put(
      rope(
        lash,
        (t) => (upper ? 0.00105 : 0.0005) * Math.sin(Math.PI * (0.08 + t * 0.84)) ** 0.5,
        4,
      ),
      upper ? hex(0x1a100c) : shade(lid, 0.6),
    );
  }
}

function addMouth(put: Put, person: Person, skull: Field): void {
  const center = MOUTH - drop(person) * 0.6;
  const lip = blend(shade(person.skin, 0.92), hex(0x94403c), 0.3);
  const full = lerp(0.75, 1.3, person.lips);
  const wide = lerp(0.0215, 0.0255, person.jaw) + 0.0018 * person.smile;
  const line = (height: (t: number) => number, out: number): Vector3[] =>
    Array.from({ length: 17 }, (_, i) => {
      const t = i / 8 - 1;
      // One corner rises more than the other: a smile that has just begun.
      const corner = 0.0026 * person.smile * t * t + 0.0016 * Math.max(0, t * person.side) ** 2;
      return onSkin(skull, t * wide, center + corner + height(t), out);
    });
  const taper = (t: number): number => Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2));
  put(
    rope(
      line((t) => full * (0.0029 * (1 - t * t) - 0.0011 * Math.exp(-((t / 0.13) ** 2))), -0.0012),
      (t) => 0.0005 + 0.0027 * full * taper(t),
      6,
    ),
    shade(lip, 0.86),
  );
  put(
    rope(
      line((t) => -0.0036 * full * (1 - t * t), -0.001),
      (t) => 0.0005 + 0.0036 * full * taper(t),
      6,
    ),
    lip,
  );
  put(
    rope(
      line(() => 0, 0.0008 * full),
      (t) => 0.0004 + 0.0008 * taper(t),
      5,
    ),
    shade(lip, 0.25),
  );
}
