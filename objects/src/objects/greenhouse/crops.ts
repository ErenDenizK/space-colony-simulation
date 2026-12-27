import { Color, Vector3 } from 'three';
import { blend, shade } from '../../kit/palette';
import { lerp, smoothstep } from '../../kit/shapes';
import { clumpAt } from './clumps';
import { LEAFLET_METERS } from './foliage';
import { GREEN, PALE, type Planting, RED, TOMATO, vary } from './greens';

const UP = new Vector3(0, 1, 0);

type Grow = (planting: Planting, at: Vector3) => void;

/** One kind of low crop: its rows, the round body of one plant, and what stands on that body. */
interface LowCrop {
  along: number;
  across: number;
  color: Color;
  /** Color of its round body, if that is not the color of its leaves. */
  body?: Color;
  radius: number;
  height: number;
  grow: Grow;
}

interface Head {
  color: Color;
  heart: Color;
  radius: number;
  height: number;
  ruffle: number;
}

/** Height of a round head above its foot, `away` from its middle. */
const domeAt = (away: number, radius: number, height: number): number =>
  height * Math.sqrt(Math.max(0, 1 - (away / radius) ** 2));

/**
 * A salad head: low and broad, with waves of leaves that lie over each other from the foot up. The
 * last ones close over its heart.
 */
const head =
  ({ color, heart, radius, height, ruffle }: Head): Grow =>
  ({ foliage, random, growth }, at) => {
    const size = lerp(0.4, 1, growth);
    const own = vary(color, random, 0.1);
    const start = random() * 6;
    for (const [count, out, rise, long, share] of [
      [6, 0.76, 0.22, 1.08, 0],
      [5, 0.5, 0.85, 1, 0.45],
      [2, 0.3, 2.45, 1.1, 1],
    ] as const)
      for (let i = 0; i < count; i += 1) {
        const heading = start + share * 2 + ((i + (random() - 0.5) * 0.5) / count) * Math.PI * 2;
        const ahead = new Vector3(Math.cos(heading), 0, Math.sin(heading));
        const climb = rise + (random() - 0.5) * 0.3;
        const along = ahead
          .clone()
          .multiplyScalar(Math.cos(climb))
          .addScaledVector(UP, Math.sin(climb));
        const face = UP.clone()
          .multiplyScalar(Math.cos(climb))
          .addScaledVector(ahead, -Math.sin(climb));
        // One sees the outer side of those that lean over the heart.
        if (share === 1) face.negate();
        const root = at
          .clone()
          .addScaledVector(ahead, out * radius * size)
          .addScaledVector(UP, domeAt(out * radius, radius, height) * size);
        foliage.frill({
          root,
          along,
          face,
          length: 0.062 * long * lerp(0.6, 1, growth),
          width: 0.118 * long * lerp(0.6, 1, growth),
          ruffle,
          color: shade(blend(own, heart, share * 0.55), lerp(0.88, 1.15, share)),
          heart: shade(blend(heart, own, 0.6), lerp(0.45, 1.05, share)),
        });
      }
  };

const CHARD_STEMS = [new Color(0xe6dfc4), new Color(0xe0a336), new Color(0xcb2f58)] as const;

/** Broad, upright leaves on bright stems; the stem runs on through the leaf as its midrib. */
const chard: Grow = ({ foliage, random, growth }, at) => {
  const size = lerp(0.45, 1.3, growth) * lerp(0.9, 1.08, random());
  const stem = CHARD_STEMS[Math.floor(random() * 3)]!;
  const turn = random() * 6;
  const count = 4;
  for (let i = 0; i < count; i += 1) {
    const heading = turn + i * 2.1;
    const age = i / (count - 1);
    const lean = lerp(1.46, 0.8, age);
    // The blade narrows to its bright stem, so one leaf is both.
    foliage.leaf({
      root: at.clone().add(new Vector3(Math.cos(heading) * 0.02, 0, Math.sin(heading) * 0.02)),
      heading,
      rise: lean + 0.1,
      tipRise: lean - lerp(0.8, 1.6, age),
      length: size * lerp(0.28, 0.31, random()),
      width: size * 0.19,
      opens: 1.5,
      closes: 0.6,
      fold: 0.12,
      segments: 4,
      color: shade(vary(GREEN.chard, random), lerp(1.35, 1, age)),
      heart: stem,
      middle: at.clone().add(new Vector3(0, 0.1, 0)),
    });
  }
};

/** A fan of straps that are white at the foot. */
const leek: Grow = ({ foliage, random, growth }, at) => {
  const size = lerp(0.4, 1.25, growth) * lerp(0.88, 1.1, random());
  // All fans stand along the row, so that light reaches the next one.
  const fan = (random() - 0.5) * 0.5;
  const count = 5;
  for (let i = 0; i < count; i += 1)
    foliage.leaf({
      root: at.clone().setY(at.y + i * 0.012 * size),
      heading: fan + (i % 2) * Math.PI + (random() - 0.5) * 0.7,
      rise: lerp(1.05, 1.5, i / count),
      tipRise: lerp(-0.9, 0.9, i / count),
      length: size * lerp(0.44, 0.54, random()),
      width: size * 0.085,
      opens: 0.25,
      closes: 0.75,
      fold: 0.4,
      segments: 3,
      color: vary(GREEN.leek, random),
      heart: PALE,
      middle: at,
    });
};

const salad = (color: Color, heart: Color, height: number, ruffle: number): LowCrop => {
  const [radius, along, across] = [0.185, 3, 2];
  return {
    along,
    across,
    color,
    radius,
    height,
    grow: head({ color, heart, radius, height, ruffle }),
  };
};

/** One kind for each bay of the front bed. */
export const LOW_CROPS: readonly LowCrop[] = [
  salad(GREEN.lettuce, PALE, 0.12, 0.2),
  { along: 3, across: 2, color: GREEN.chard, radius: 0.17, height: 0.09, grow: chard },
  salad(RED, GREEN.lettuce, 0.13, 0.26),
  {
    along: 3,
    across: 2,
    color: GREEN.leek,
    // One sees the soil between their white stems.
    body: new Color(0x5a5234),
    radius: 0.12,
    height: 0.04,
    grow: leek,
  },
  salad(GREEN.kale, blend(GREEN.kale, PALE, 0.45), 0.17, 0.34),
];

/**
 * One crop fills one bay: two rows of plants that touch. Their round bodies are one soft surface
 * over dark soil, which keeps the color of the bay when the eye is too far away for leaves.
 */
export function growBlock(
  planting: Planting,
  crop: LowCrop,
  place: { from: number; to: number; inner: number; outer: number; height: number },
): void {
  const { foliage, random, growth } = planting;
  const { from, to, inner, outer, height } = place;
  const { along, across } = crop;
  const size = lerp(0.4, 1, growth);
  const plants = Array.from({ length: along * across }, (_, i) => {
    const [row, one] = [Math.floor(i / along), i % along];
    // The second row stands in the gaps of the first.
    const shift = row % 2 === 0 ? 0.32 : 0.68;
    return new Vector3(
      lerp(from, to, (one + shift + (random() - 0.5) * 0.12) / along),
      height,
      lerp(inner, outer, (row + 0.5 + (random() - 0.5) * 0.08) / across),
    );
  });
  const [wide, deep] = [along * 3, 5];
  const riseAt = (x: number, z: number): number =>
    Math.max(
      ...plants.map((at) => domeAt(Math.hypot((at.x - x) * 0.94, at.z - z), crop.radius * 1.12, 1)),
      0,
    );
  const rises: number[] = [];
  const rows = Array.from({ length: wide + 1 }, (_, i) =>
    Array.from({ length: deep + 1 }, (_, j) => {
      const [x, z] = [lerp(from, to, i / wide), lerp(inner, outer, j / deep)];
      const rise = i === 0 || i === wide || j === 0 || j === deep ? 0 : riseAt(x, z);
      rises.push(rise);
      return new Vector3(x, height + rise * crop.height * size, z);
    }),
  );
  foliage.mass(rows, (row, column) =>
    shade(
      crop.body ?? crop.color,
      lerp(0.16, 0.8, smoothstep(0.2, 0.95, rises[row * (deep + 1) + column]!)),
    ),
  );
  for (const at of plants) crop.grow(planting, at);
}

/**
 * Clover keeps the soil of the front bed moist. Here and there it has grown over the edge toward
 * the film, where the light is, and hangs down before the cloth of the bed.
 */
export function growClover(
  { foliage, random, growth }: Planting,
  place: { from: number; to: number; height: number; outer: number },
): void {
  const { from, to, height, outer } = place;
  const length = to - from;
  // Uneven on purpose: a wide one, two small ones close together, and one at the far end.
  for (const [share, wide, drop] of [
    [0.05, 0.5, 0.34],
    [0.34, 0.95, 0.42],
    [0.66, 0.42, 0.2],
    [0.76, 0.6, 0.3],
  ] as const) {
    const size = lerp(0.35, 1, growth);
    const middle = lerp(from, to, share);
    const [half, low] = [(wide * size) / 2, drop * size];
    const surface = (u: number, v: number): { point: Vector3; outward: Vector3; rise: number } => {
      const swell = Math.sqrt(Math.max(0, 1 - u * u));
      // Over the edge of the bed, and then down.
      const over = Math.min(1, v / 0.4);
      const down = Math.max(0, v - 0.4) / 0.6;
      const angle = over * (Math.PI / 2);
      const outward = new Vector3(u * 0.4, Math.cos(angle), Math.sin(angle)).normalize();
      const point = new Vector3(
        Math.min(to - 0.02, Math.max(from + 0.02, middle + u * half)),
        height + 0.075 * swell * Math.cos(angle) - low * swell * down,
        outer - 0.2 * swell * (1 - over) + 0.07 * swell * Math.sin(angle) * (1 - down * 0.6),
      );
      const { rise } = clumpAt(point, 0.22, 9);
      return { point: point.addScaledVector(outward, 0.05 * rise * swell), outward, rise };
    };
    const columns = Math.max(4, Math.round((wide * length * 0.9) / length / 0.1));
    const spots = Array.from({ length: columns + 1 }, (_, i) =>
      Array.from({ length: 6 }, (_, j) => surface(lerp(-1, 1, i / columns), j / 5)),
    );
    foliage.mass(
      spots.map((row) => row.map(({ point }) => point)),
      (row, column) => shade(GREEN.clover, lerp(0.2, 0.95, spots[row]![column]!.rise)),
    );
    const count = Math.round(wide * size * (0.3 + drop) * 95);
    for (let i = 0; i < count; i += 1) {
      const { point, outward } = surface(random() * 1.9 - 0.95, 0.05 + random() * 0.95);
      const turn = random() * 6;
      const color = shade(vary(GREEN.clover, random, 0.14), 1.35);
      const flat = new Vector3(Math.cos(turn), 0, Math.sin(turn));
      const along = flat.addScaledVector(outward, -flat.dot(outward)).normalize();
      const root = point.addScaledVector(outward, 0.03);
      for (const part of [0, 1, 2])
        foliage.leaflet({
          root,
          along: along.clone().applyAxisAngle(outward, part * 2.1),
          face: outward,
          length: LEAFLET_METERS * 0.62,
          width: LEAFLET_METERS * 0.6,
          color,
          facing: outward,
        });
    }
  }
}

/** What lies in the harvest crate: a few heads and the ripe fruit. */
export function fillCrate(planting: Planting, at: Vector3, width: number, depth: number): void {
  const { foliage, random } = planting;
  const lettuce = LOW_CROPS[0]!.grow;
  for (const [x, z] of [
    [-0.32, -0.22],
    [-0.29, 0.24],
  ] as const)
    lettuce({ ...planting, growth: 0.1 }, at.clone().add(new Vector3(x * width, 0, z * depth)));
  for (let i = 0; i < 12; i += 1) {
    const [column, row] = [i % 4, Math.floor(i / 4)];
    foliage.fruit(
      at
        .clone()
        .add(
          new Vector3(
            (0.05 + column * 0.125) * width + (random() - 0.5) * 0.02,
            0.01 * random(),
            (row - 1) * 0.29 * depth,
          ),
        ),
      0.042,
      vary(TOMATO, random, 0.1),
      0.9,
      6,
      3,
    );
  }
}
