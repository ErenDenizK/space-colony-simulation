import { Color, Vector3 } from 'three';
import { blend, shade } from '../../kit/palette';
import { clamp01, lerp, smoothstep } from '../../kit/shapes';
import type { Blade, Foliage, Outline } from './foliage';
import { GREEN, LEAFLET } from './greens';

export type TallName = 'tomato' | 'bean' | 'maize';
const ORDER: readonly TallName[] = ['tomato', 'bean', 'maize'];
const BAYS_PER_CROP = 2;

/** What grows behind the walkway in a bay. */
export const tallCropOf = (bay: number): TallName =>
  ORDER[Math.floor(bay / BAYS_PER_CROP) % ORDER.length]!;

/** Half of the thickness of a bush, along the bed and across it. */
const HALF = { wide: 0.23, deep: 0.17 } as const;
/** Light that has passed through many leaves is a purer green than the leaves themselves. */
const DEEP = new Color(0.7, 1, 0.55);

export interface Spot {
  point: Vector3;
  outward: Vector3;
  /** Height, from 0 at the bed to 1 at the wire. */
  share: number;
}

/**
 * The shape of one plant on its string: a slim bush around the stem, narrow enough that air stays
 * between two plants. Leaves stand on it.
 */
export class Bush {
  readonly length: number;
  /** Differs from plant to plant. */
  private readonly own: number;
  private readonly thick: number;

  /** `side` is 1 where the plant looks at the walkway and -1 where it looks at the film behind. */
  constructor(
    private readonly foot: Vector3,
    private readonly top: Vector3,
    private readonly side: 1 | -1,
    private readonly high: number,
    random: () => number,
  ) {
    this.length = foot.distanceTo(top);
    this.own = random() * 6;
    this.thick = lerp(0.88, 1.12, random());
  }

  /** `turn` is 0 toward the side from which one sees the plant, and runs around it. */
  at(u: number, turn: number): Spot {
    // Leaves stand in tiers, so a bush swells and narrows on its way up.
    const swell =
      this.thick *
      lerp(0.35, 1, smoothstep(0, 0.3, u)) *
      Math.sqrt(Math.max(0, 1 - clamp01((u - 0.72) / 0.28) ** 2)) *
      (1 + 0.2 * Math.sin(this.own + u * 13));
    const sway = 0.05 * Math.sin(this.own * 2 + u * 5) * u;
    const [wide, deep] = [HALF.wide * swell, HALF.deep * swell];
    const point = this.foot.clone().lerp(this.top, u);
    // The string and the stem run along its outer side.
    point.z -= this.side * HALF.deep;
    point.x += sway + Math.sin(turn) * wide;
    point.z += Math.cos(turn) * deep * this.side;
    const up = smoothstep(0.7, 1, u) * 1.6;
    const outward = new Vector3(
      Math.sin(turn) / HALF.wide,
      0,
      (Math.cos(turn) * this.side) / HALF.deep,
    ).normalize();
    outward.y = up;
    return { point, outward: outward.normalize(), share: clamp01((u * this.length) / this.high) };
  }
}

/** What the thicket is at one place along the bed. */
export interface Stand {
  name: TallName;
  high: number;
}

/** How much darker the thicket is than the leaves before it. Light greens need it most. */
const DEPTH = { tomato: 0.95, bean: 0.76, maize: 0.8 } as const satisfies Record<TallName, number>;
/**
 * Distance between two leaves of the thicket, along the bed. Tomatoes have small leaves, so one sees
 * more of it between them.
 */
const SHADE_PITCH = { tomato: 0.42, bean: 0.55, maize: 0.68 } as const satisfies Record<
  TallName,
  number
>;
const SHADE_ROW_METERS = 0.4;
const EDGE_PITCH_METERS = 0.31;
/** Blunt at the stalk, with as few corners as still look like a leaf in the shade. */
const SHADE_OUTLINE: Outline = [
  [0.16, 0.3],
  [0.44, 0.5],
];
/**
 * Heights of the sheet as shares of the whole, and how bright it is there. All that one can see from
 * close by lies in deep shade. The plain meshes for far away drop the rows in the middle, and then
 * the light foot, which is hidden in the bed, gives the whole sheet its green.
 */
const SHEET_ROWS = [
  { share: 0, sunk: 0.3, tone: 2.6 },
  { share: 0, sunk: 0, tone: 0.3 },
  { share: 0.5, sunk: 0, tone: 0.23 },
  { share: 0.86, sunk: 0, tone: 0.3 },
  { share: 1, sunk: 0, tone: 0.6 },
] as const;
/** Little light comes in between the plants, and what does has lost its color. */
export const SHADE_GRAY = new Color(0x55604a);

/**
 * The thicket between the two rows, where old leaves hang that nobody picks. One uneven sheet
 * carries the green of the whole greenhouse to the horizon. It is high behind each plant, lower
 * between two, and runs out at both ends of the bed. Up close it is only the deep shade behind the
 * leaves that hang over it on both sides. Those are as large as the leaves of the plants before
 * them, but they get less light.
 */
export function addThicket(
  foliage: Foliage,
  place: { from: number; to: number; bed: number; middle: number; plantPitch: number },
  standAt: (x: number) => Stand,
  random: () => number,
): void {
  const { from, to, bed, middle, plantPitch } = place;
  const greenAt = (x: number): Color => {
    const { name } = standAt(x);
    return shade(DEEP.clone().multiply(GREEN[name]), DEPTH[name]);
  };
  const steps = Math.round((from - to) / plantPitch);
  // It reaches higher behind each plant than between two.
  const last = 2 * steps;
  const crest = Array.from({ length: last + 1 }, (_, i) => {
    const x = lerp(from, to, i / last);
    const swell = i % 2 === 0 ? lerp(0.88, 1.04, random()) : lerp(0.72, 0.9, random());
    // It runs out toward both ends, where one would look at its edge.
    const end = lerp(0.35, 1, clamp01(Math.min(i, last - i) / 2));
    return { x, high: standAt(x).high * swell * end };
  });
  const highAt = (x: number): number => {
    const next = Math.max(
      1,
      crest.findIndex((one) => one.x <= x),
    );
    const [a, b] = [crest[next - 1]!, crest[next]!];
    return lerp(a.high, b.high, clamp01((a.x - x) / (a.x - b.x)));
  };
  foliage.mass(
    SHEET_ROWS.map(({ share, sunk }) =>
      crest.map(({ x, high }) => new Vector3(x, bed + share * high - sunk, middle)),
    ),
    (row, column) => {
      const { x } = crest[column]!;
      return shade(greenAt(x), SHEET_ROWS[row]!.tone);
    },
  );

  const hang = (x: number, y: number, outward: Vector3, lean: number, isOnTop = false): void => {
    const { high, name } = standAt(x);
    const root = new Vector3(x, bed + y, middle).addScaledVector(
      outward,
      lerp(0.05, 0.13, random()),
    );
    const share = clamp01(y / high);
    const green = blend(greenAt(x), SHADE_GRAY, lerp(0.34, 0.12, share));
    const color = shade(green, lerp(0.58, 1.02, share));
    // Its stalk comes out of the thicket.
    const inside = new Vector3(0, -0.1, 0).addScaledVector(outward, -0.09).add(root);
    foliage.spray(sprayAt(name, { root, outward, lean, color }, random), isOnTop ? inside : null);
  };
  for (const side of [1, -1]) {
    const outward = new Vector3(0, 0, side);
    for (let middleX = from - 0.1; middleX > to;) {
      const pitch = SHADE_PITCH[standAt(middleX).name];
      const high = highAt(middleX) - 0.2;
      const rows = Math.max(1, Math.round(high / SHADE_ROW_METERS));
      for (let row = 0; row < rows; row += 1) {
        const shift = ((row % 2) - 0.5 + (random() - 0.5) * 0.7) * 0.5 * pitch;
        const x = Math.min(from, Math.max(to, middleX + shift));
        const y = ((row + 0.9 + (random() - 0.5) * 0.6) / rows) * high;
        hang(x, y, outward, (random() - 0.5) * 1.3);
      }
      middleX -= pitch;
    }
  }
  // Along its upper edge they hang close together, on the one side or the other, and hide it.
  const edges = Math.round((from - to) / EDGE_PITCH_METERS);
  for (let i = 0; i <= edges; i += 1) {
    const x = lerp(from - 0.05, to + 0.05, (i + (random() - 0.5) * 0.3) / edges);
    const side = i % 2 === 0 ? 1 : -1;
    hang(x, highAt(x) + 0.01, new Vector3(0, 0, side), (random() - 0.5) * 0.7, true);
  }
  // These hide the two ends.
  for (const [x, side] of [
    [to - 0.02, -1],
    [from + 0.02, 1],
  ] as const)
    for (const share of [0.5, 0.95])
      hang(x, share * highAt(x), new Vector3(side, 0, 0), (random() - 0.5) * 1.3);
}

/** Three leaflets on one stalk, each with a way and a face of its own. */
export function sprayAt(
  name: TallName,
  place: { root: Vector3; outward: Vector3; lean: number; color: Color },
  random: () => number,
): [middle: Blade, right: Blade, left: Blade] {
  const { root, outward, lean, color } = place;
  const aside = new Vector3(outward.z, 0, -outward.x);
  const { wide } = LEAFLET[name === 'tomato' ? 'tomato' : 'bean'];
  const size = lerp(0.14, 0.19, random()) * (name === 'tomato' ? 0.86 : 1);
  const own = lerp(0.72, 1.2, random());
  const leaflet = (hand: number): Blade => {
    const angle = lean + hand * lerp(1.15, 1.6, random());
    const along = new Vector3(0, -Math.cos(angle), 0)
      .addScaledVector(aside, Math.sin(angle))
      .addScaledVector(outward, lerp(0.1, 0.6, random()))
      .normalize();
    const face = new Vector3(0, lerp(0.2, 0.8, random()), 0)
      .addScaledVector(aside, (random() - 0.5) * 0.9)
      .add(outward);
    face.addScaledVector(along, -face.dot(along)).normalize();
    const length = size * (hand === 0 ? 1.12 : 0.92);
    return {
      root,
      along,
      face,
      facing: face,
      length,
      width: length * Math.min(1, wide * 1.15),
      outline: SHADE_OUTLINE,
      fold: 0.14,
      bend: lerp(0.05, 0.3, random()),
      color: shade(color, own * lerp(0.92, 1.08, random())),
    };
  };
  return [leaflet(0), leaflet(1), leaflet(-1)];
}
