import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from 'three';
import { blend, shade } from '../../kit/palette';
import { lerp, type PartBin } from '../../kit/shapes';

const UP = new Vector3(0, 1, 0);

interface Leaf {
  root: Vector3;
  /** Direction seen from above, in radians, and the climb at the root and at the tip. */
  heading: number;
  rise: number;
  tipRise: number;
  length: number;
  width: number;
  /** How the outline opens at the root and closes at the tip: 0.4 is round, 1 runs to a point. */
  opens?: number;
  closes?: number;
  /** Height of the edges above the midrib, as a share of the width. Negative hangs. */
  fold?: number;
  /** Height of the waves in the edge, as a share of the width, and how many there are. */
  ruffle?: number;
  waves?: number;
  /** The two lobes of a heart reach back past the stalk, as a share of the length. */
  heartLobes?: number;
  /** Depth of the notches between the lobes of a cut leaf, 0 to 1. */
  notches?: number;
  segments?: number;
  /** Points across the blade, an odd number. Broad leaves close to the film need five. */
  columns?: number;
  color: Color;
  /** Color at the root, and of the midrib if there is one. */
  heart?: Color;
  /** Middle of the whole plant. Its leaves then shade like one round head, not like loose cards. */
  middle?: Vector3;
  /** Width of the midrib at the root, as a share of the leaf. It lies on the blade with a crisp edge. */
  rib?: number;
}

/**
 * Collects all leaves in one buffer. Each leaf is a folded, bent blade with a round outline: the
 * crease and the bend catch the light, which a flat card never does.
 */
export class Foliage {
  private readonly positions: number[] = [];
  private readonly colors: Color[] = [];
  private readonly indices: number[] = [];
  /** Directions that some vertices lean their normals toward. */
  private readonly leaning = new Map<number, Vector3>();

  leaf(leaf: Leaf): Vector3 {
    const { opens = 0.7, closes = 0.7, fold = 0.25, ruffle = 0, waves = 2, color } = leaf;
    const { heartLobes = 0, notches = 0, segments = 5, columns = 3, rib = 0 } = leaf;
    const heart = leaf.heart ?? shade(color, 0.72);
    const ahead = new Vector3(Math.cos(leaf.heading), 0, Math.sin(leaf.heading));
    const side = new Vector3(-ahead.z, 0, ahead.x);
    const at = leaf.root.clone();
    const first = this.colors.length;
    const belly = opens / (opens + closes);
    const widest = belly ** opens * (1 - belly) ** closes;
    // Even steps around the outline, not along the leaf, so that no corner shows where it turns.
    const shares = Array.from(
      { length: segments + 1 },
      (_, i) => (1 - Math.cos((i / segments) * Math.PI)) / 2,
    );
    const spine: { point: Vector3; over: Vector3; half: number }[] = [];
    shares.forEach((u, i) => {
      const rise = lerp(leaf.rise, leaf.tipRise, u);
      const along = ahead
        .clone()
        .multiplyScalar(Math.cos(rise))
        .addScaledVector(UP, Math.sin(rise));
      const over = ahead
        .clone()
        .multiplyScalar(-Math.sin(rise))
        .addScaledVector(UP, Math.cos(rise));
      if (i > 0) at.addScaledVector(along, leaf.length * (u - shares[i - 1]!));
      const outline = i === 0 ? 0.12 : (u ** opens * (1 - u) ** closes) / widest;
      const half = (leaf.width / 2) * outline * (i % 2 ? 1 : 1 - notches);
      spine.push({ point: at.clone(), over, half });
      for (let column = 0; column < columns; column += 1) {
        const hand = (column / (columns - 1)) * 2 - 1;
        const out = Math.abs(hand);
        // Counted along the outline, so that every wave gets the same number of points.
        const phase =
          (i / segments) * Math.PI * 2 * waves + leaf.heading * 5 + (hand > 0 ? 1.9 : 0);
        const lift = half * 2 * fold * out ** 1.4 + ruffle * half * 2 * out ** 3 * Math.sin(phase);
        at.clone()
          .addScaledVector(side, hand * half * (1 + ruffle * 0.6 * out * Math.cos(phase)))
          .addScaledVector(over, lift)
          .addScaledVector(along, -heartLobes * leaf.length * out ** 1.6 * (1 - u) ** 3)
          .toArray(this.positions, this.positions.length);
        if (leaf.middle) {
          const last = this.positions.length - 3;
          const [x, y, z] = this.positions.slice(last) as [number, number, number];
          this.leaning.set(last / 3, new Vector3(x, y, z).sub(leaf.middle).normalize());
        }
        const inner = blend(heart, color, Math.min(1, 0.25 + u * 2.4 + out * 0.45));
        this.colors.push(shade(inner, 0.86 + 0.2 * out + 0.08 * u));
      }
    });
    for (let i = 0; i < segments; i += 1)
      for (let column = 0; column + 1 < columns; column += 1) {
        const a = first + i * columns + column;
        // The tip is one point, so its last strip needs one triangle.
        this.indices.push(a, a + columns, a + 1);
        if (i + 1 < segments) this.indices.push(a + 1, a + columns, a + columns + 1);
      }
    if (rib > 0) this.midrib(spine, side, rib * leaf.width, blend(heart, color, 0.12));
    return at;
  }

  /** A narrow strip on the crease: only its own edge is as crisp as a real rib. */
  private midrib(
    spine: readonly { point: Vector3; over: Vector3 }[],
    side: Vector3,
    width: number,
    color: Color,
  ): void {
    const first = this.colors.length;
    const last = spine.length - 1;
    for (let i = 0; i < last; i += 1) {
      const { point, over } = spine[i]!;
      const half = (width / 2) * (1 - i / last) ** 0.8 + 0.0004;
      for (const hand of [-1, 1]) {
        point
          .clone()
          .addScaledVector(side, hand * half)
          .addScaledVector(over, 0.0016 + half * 0.5)
          .toArray(this.positions, this.positions.length);
        this.colors.push(color);
      }
    }
    for (let i = 0; i + 1 < last; i += 1) {
      const a = first + i * 2;
      this.indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }

  /** The stalk of a single leaf, thinner than a pencil line: a strip that stands on its edge. */
  stalk(path: readonly Vector3[], radius: number, color: Color): void {
    const first = this.colors.length;
    path.forEach((point, i) => {
      for (const up of [1, -1]) {
        point
          .clone()
          .addScaledVector(UP, up * radius)
          .toArray(this.positions, this.positions.length);
        this.colors.push(color);
      }
      const a = first + i * 2;
      if (i > 0) this.indices.push(a - 2, a - 1, a, a, a - 1, a + 1);
    });
  }

  /** A stem through points, with three sides. */
  stem(path: readonly Vector3[], radius: number, color: Color, tip = 0.5): void {
    const first = this.colors.length;
    path.forEach((point, i) => {
      const next = path[Math.min(path.length - 1, i + 1)]!;
      const before = path[Math.max(0, i - 1)]!;
      const along = next.clone().sub(before).normalize();
      const across = Math.abs(along.y) > 0.8 ? new Vector3(1, 0, 0) : UP.clone();
      across.addScaledVector(along, -across.dot(along)).normalize();
      const other = along.clone().cross(across);
      const r = radius * lerp(1, tip, i / (path.length - 1));
      for (let k = 0; k < 3; k += 1) {
        const angle = (k / 3) * Math.PI * 2;
        point
          .clone()
          .addScaledVector(across, Math.cos(angle) * r)
          .addScaledVector(other, Math.sin(angle) * r)
          .toArray(this.positions, this.positions.length);
        this.colors.push(color);
      }
    });
    for (let i = 0; i + 1 < path.length; i += 1)
      for (let k = 0; k < 3; k += 1) {
        const [a, b] = [first + i * 3 + k, first + i * 3 + ((k + 1) % 3)];
        this.indices.push(a, b, a + 3, b, b + 3, a + 3);
      }
  }

  /** A round fruit; `tall` above 1 makes a pod or an ear. */
  fruit(center: Vector3, radius: number, color: Color, tall = 1, sides = 8, rings = 5): void {
    const first = this.colors.length;
    for (let ring = 0; ring <= rings; ring += 1) {
      const tilt = (ring / rings) * Math.PI;
      for (let i = 0; i < sides; i += 1) {
        const angle = (i / sides) * Math.PI * 2;
        this.positions.push(
          center.x + Math.sin(tilt) * Math.cos(angle) * radius,
          center.y + Math.cos(tilt) * radius * tall,
          center.z + Math.sin(tilt) * Math.sin(angle) * radius,
        );
        this.colors.push(shade(color, lerp(1.08, 0.82, ring / rings)));
      }
    }
    for (let ring = 0; ring < rings; ring += 1)
      for (let i = 0; i < sides; i += 1) {
        const [a, b] = [first + ring * sides + i, first + ring * sides + ((i + 1) % sides)];
        if (ring > 0) this.indices.push(a, b, a + sides);
        if (ring + 1 < rings) this.indices.push(b, b + sides, a + sides);
      }
  }

  addTo(parts: PartBin, group: string): void {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    const normals = geometry.getAttribute('normal');
    const normal = new Vector3();
    for (const [index, toward] of this.leaning) {
      normal.fromBufferAttribute(normals, index);
      // The winding tells which side is up, so the sign stays.
      normal.addScaledVector(toward, normal.dot(toward) < 0 ? -0.9 : 0.9).normalize();
      normals.setXYZ(index, normal.x, normal.y, normal.z);
    }
    parts.add(group, geometry, (_p, _n, index) => this.colors[index]!);
  }
}

const GREEN = {
  lettuce: new Color(0x9db84f),
  redLeaf: new Color(0x7d3236),
  chard: new Color(0x3f6b34),
  leek: new Color(0x6f9474),
  kale: new Color(0x54786a),
  tomato: new Color(0x55803a),
  bean: new Color(0x74a043),
  maize: new Color(0x7ea348),
  basil: new Color(0x5f9440),
};
const PALE = new Color(0xd5dca0);
const TOMATO = new Color(0xc73f24);

export interface Planting {
  foliage: Foliage;
  random: () => number;
  /** 0 is just planted, 1 is ready for harvest. */
  growth: number;
  /** Share of the full number of segments: 1 beside the film, less in the rows behind. */
  detail: number;
}

type Grow = (planting: Planting, at: Vector3) => void;

const vary = (color: Color, random: () => number, by = 0.14): Color =>
  shade(color, 1 - by + random() * by * 2);

const steps = (full: number, detail: number): number => Math.max(4, Math.round(full * detail));

/** A rosette: a tight, pale heart, and around it broad leaves with a ruffled, rounded edge. */
const lettuce =
  (color: Color, heart: Color): Grow =>
  ({ foliage, random, growth, detail }, at) => {
    const size = lerp(0.35, 1.16, growth) * lerp(0.88, 1.08, random());
    const count = Math.round(lerp(6, detail < 0.6 ? 8 : 11, growth));
    const turn = random() * 6;
    const middle = at.clone().add(new Vector3(0, 0.02 * size, 0));
    for (let i = 0; i < count; i += 1) {
      const age = 1 - i / (count - 1);
      foliage.leaf({
        root: at.clone().add(new Vector3(0, 0.012 + 0.03 * (1 - age), 0)),
        heading: turn + i * 2.4 + (random() - 0.5) * 0.25,
        rise: lerp(1.45, 0.5, age),
        // The youngest leaves close over the heart, the oldest ones lie on the soil.
        tipRise: lerp(2.3, 0.05, age ** 0.7),
        length: size * lerp(0.13, 0.185, age),
        width: size * lerp(0.125, 0.215, age),
        opens: 0.62,
        closes: 0.5,
        fold: 0.17,
        ruffle: lerp(0.03, 0.1, age),
        waves: 2.2,
        segments: steps(8, detail),
        // The young leaves close over each other, so only their tips show.
        columns: detail < 0.6 || age < 0.35 ? 3 : 5,
        color: shade(
          blend(heart, vary(color, random, 0.07), lerp(0.45, 1, age ** 0.45)),
          lerp(1.1, 0.8, age),
        ),
        heart: blend(heart, color, 0.55 * age),
        rib: age > 0.3 && detail > 0.6 ? 0.07 : 0,
        middle,
      });
    }
  };

const CHARD_STEMS = [new Color(0xe6dfc4), new Color(0xdba33c), new Color(0xc9305a)] as const;

/** Upright, blistered leaves on bright stems; the stem runs on through the leaf as its midrib. */
const chard: Grow = ({ foliage, random, growth, detail }, at) => {
  const size = lerp(0.35, 1.25, growth) * lerp(0.86, 1.08, random());
  const stem = CHARD_STEMS[Math.floor(random() * 3)]!;
  const turn = random() * 6;
  const count = 7;
  for (let i = 0; i < count; i += 1) {
    const heading = turn + i * 2.4;
    const age = i / (count - 1);
    const lean = lerp(1.46, 0.98, age);
    const length = size * lerp(0.23, 0.15, age);
    const out = new Vector3(
      Math.cos(heading) * Math.cos(lean),
      Math.sin(lean),
      Math.sin(heading) * Math.cos(lean),
    );
    const top = at.clone().addScaledVector(out, length);
    foliage.stem([at, top], 0.0095 * size, stem, 0.75);
    foliage.leaf({
      root: top,
      heading,
      rise: lean,
      tipRise: lean - lerp(0.9, 1.5, age),
      length: size * lerp(0.25, 0.29, random()),
      width: size * 0.17,
      opens: 0.5,
      closes: 0.62,
      fold: 0.16,
      ruffle: 0.09,
      waves: 2,
      segments: steps(7, detail),
      columns: detail < 0.8 ? 3 : 5,
      color: shade(vary(GREEN.chard, random), lerp(1.15, 0.85, age)),
      heart: blend(stem, GREEN.chard, 0.25),
      rib: 0.1,
    });
  }
};

/** A fan of straps from one white stem. */
const leek: Grow = ({ foliage, random, growth, detail }, at) => {
  const size = lerp(0.3, 1.3, growth) * lerp(0.9, 1.1, random());
  const fan = random() * Math.PI;
  foliage.stem([at, at.clone().setY(at.y + 0.13 * size)], 0.018 * size, PALE, 1);
  for (let i = 0; i < 7; i += 1) {
    const hand = i % 2 === 0 ? 0 : Math.PI;
    foliage.leaf({
      root: at.clone().setY(at.y + (0.07 + i * 0.012) * size),
      heading: fan + hand + (random() - 0.5) * 0.5,
      rise: lerp(1.1, 1.5, i / 6),
      tipRise: lerp(-0.9, 0.9, i / 6),
      length: size * lerp(0.42, 0.52, random()),
      width: size * 0.045,
      opens: 0.25,
      closes: 0.75,
      fold: 0.45,
      segments: steps(6, detail),
      color: vary(GREEN.leek, random),
      heart: PALE,
    });
  }
};

/** Curly blue-green leaves around a stalk. */
const kale: Grow = ({ foliage, random, growth, detail }, at) => {
  const size = lerp(0.3, 1.25, growth) * lerp(0.9, 1.1, random());
  const top = at.clone().setY(at.y + 0.2 * size);
  foliage.stem([at, top], 0.014 * size, blend(GREEN.kale, PALE, 0.5), 0.8);
  const turn = random() * 6;
  for (let i = 0; i < 11; i += 1) {
    const age = 1 - i / 10;
    foliage.leaf({
      root: at.clone().setY(lerp(top.y, at.y + 0.06, age)),
      heading: turn + i * 2.4,
      rise: lerp(1.4, 0.6, age),
      tipRise: lerp(0.8, -0.7, age),
      length: size * lerp(0.17, 0.27, age),
      width: size * 0.125,
      opens: 0.8,
      closes: 0.45,
      fold: 0.06,
      ruffle: 0.2,
      waves: 2.4,
      segments: steps(7, detail),
      columns: detail < 0.8 ? 3 : 5,
      color: shade(vary(GREEN.kale, random), lerp(1.15, 0.82, age)),
      heart: blend(GREEN.kale, PALE, 0.55),
      rib: 0.09,
    });
  }
};

/** The string a climber winds around, and the points of its stem. */
function climb(at: Vector3, height: number, turn: number, wind: number): Vector3[] {
  const steps = Math.max(3, Math.ceil(height / 0.19));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const y = (i / steps) * height;
    const r = 0.022 * Math.min(1, y * 4);
    return new Vector3(
      at.x + Math.cos(turn + y * wind) * r,
      at.y + y,
      at.z + Math.sin(turn + y * wind) * r,
    );
  });
}

const tomato =
  (reach: number): Grow =>
  ({ foliage, random, growth, detail }, at) => {
    const height = reach * lerp(0.15, 1, growth) * lerp(0.92, 1, random());
    const turn = random() * 6;
    const path = climb(at, height, turn, 5);
    foliage.stem(path, 0.012, blend(GREEN.tomato, PALE, 0.25), 0.5);
    path.forEach((node, i) => {
      if (i === 0) return;
      const share = i / path.length;
      const heading = turn + i * 2.5;
      // Old leaves below are cut away, so that air moves; what hangs there is the ripe fruit.
      const full = Math.sin(Math.PI * Math.min(1, 0.22 + share * 0.72)) ** 0.7;
      const length = 0.34 * full * lerp(0.5, 1, growth);
      const out = new Vector3(Math.cos(heading), 0, Math.sin(heading));
      const stalk = [0, 0.5, 1].map((u) =>
        node
          .clone()
          .addScaledVector(out, length * u)
          .setY(node.y + length * (0.45 * u - 0.6 * u * u)),
      );
      foliage.stalk(stalk, 0.0042, GREEN.tomato);
      // Below, the leaves stand in the shade of their neighbors.
      const color = shade(vary(GREEN.tomato, random, 0.14), lerp(0.66, 1.12, share));
      for (const [u, aside, size] of [
        [0.5, 1.15, 0.8],
        [0.5, -1.15, 0.8],
        [0.95, 0.8, 0.9],
        [0.95, -0.8, 0.9],
        [1, 0, 1.15],
      ] as const) {
        // Low on the plant, the front bed hides them.
        if (u === 0.95 && (detail < 0.8 || share < 0.3)) continue;
        foliage.leaf({
          root: stalk[u > 0.6 ? 2 : 1]!,
          heading: heading + aside,
          rise: 0.1,
          tipRise: -0.9,
          length: 0.21 * size * (0.5 + 0.5 * full),
          width: 0.13 * size * (0.5 + 0.5 * full),
          opens: 0.6,
          closes: 0.7,
          fold: -0.09,
          segments: detail < 0.8 ? 3 : 4,
          color,
        });
      }
      if (growth > 0.55 && i % 4 === 1 && share < 0.76) {
        const ripe = 1 - share / 0.76;
        const color2 = blend(new Color(0xa9b04c), TOMATO, Math.min(1, ripe * 2.2));
        const hang = node.clone().addScaledVector(out, -0.07);
        foliage.stem([node, hang, hang.clone().setY(hang.y - 0.13)], 0.004, GREEN.tomato);
        for (const [dx, dy] of [
          [0.026, -0.03],
          [-0.024, -0.062],
          [0.02, -0.105],
          [-0.012, -0.142],
        ] as const)
          foliage.fruit(
            hang.clone().add(new Vector3(-out.z * dx, dy, out.x * dx)),
            0.033 * lerp(0.7, 1.05, ripe),
            color2,
            0.94,
            detail < 0.8 ? 5 : 7,
            detail < 0.8 ? 3 : 4,
          );
      }
    });
  };

/** Broad heart-shaped leaves that shingle over each other, with pods between them. */
const bean =
  (reach: number): Grow =>
  ({ foliage, random, growth, detail }, at) => {
    const height = reach * lerp(0.12, 1, growth) * lerp(0.94, 1.02, random());
    const turn = random() * 6;
    const path = climb(at, height, turn, 8);
    foliage.stem(path, 0.007, GREEN.bean, 0.5);
    path.forEach((node, i) => {
      if (i === 0) return;
      const size = lerp(1, 0.45, (i / path.length) ** 2);
      for (const hand of [0, 2.2]) {
        const heading = turn + i * 2.4 + hand;
        const out = new Vector3(Math.cos(heading), 0.35, Math.sin(heading));
        const root = node.clone().addScaledVector(out, 0.1 * size);
        foliage.stalk([node, root], 0.003, GREEN.bean);
        foliage.leaf({
          root,
          heading,
          rise: -0.1,
          tipRise: -1.35,
          length: 0.24 * size,
          width: 0.2 * size,
          opens: 0.4,
          closes: 0.72,
          heartLobes: 0.2,
          fold: -0.1,
          segments: detail < 0.8 ? 3 : 4,
          columns: detail < 0.8 ? 3 : 5,
          color: shade(vary(GREEN.bean, random, 0.12), lerp(0.68, 1.14, i / path.length)),
          heart: blend(GREEN.bean, PALE, 0.3),
        });
      }
      if (growth > 0.5 && i % 3 === 2) {
        const hang = node.clone().add(new Vector3(Math.cos(turn + i) * 0.06, -0.02, 0.07));
        for (const dx of [-0.012, 0.014])
          foliage.stem(
            [0, 0.05, 0.11, 0.17].map((d) =>
              hang.clone().add(new Vector3(dx * (1 + d * 8), -d, d * d * 1.2)),
            ),
            0.0075,
            blend(GREEN.bean, PALE, 0.35),
            0.5,
          );
      }
    });
  };

/** Stands on its own: a strong stalk, long arching straps, a tassel, and one ear. */
const maize =
  (reach: number): Grow =>
  ({ foliage, random, growth }, at) => {
    const height = reach * lerp(0.12, 1, growth) * lerp(0.9, 1, random());
    const top = at.clone().add(new Vector3(0, height * 0.84, 0));
    foliage.stem([at, at.clone().lerp(top, 0.5), top], 0.02, blend(GREEN.maize, PALE, 0.3), 0.5);
    const plane = random() * Math.PI;
    const count = Math.round(lerp(4, 10, growth));
    for (let i = 0; i < count; i += 1) {
      const share = i / count;
      foliage.leaf({
        root: at.clone().lerp(top, 0.1 + share * 0.88),
        heading: plane + (i % 2) * Math.PI + (random() - 0.5) * 0.7,
        rise: 1.2,
        tipRise: lerp(-1.25, 0.1, share ** 2),
        length: lerp(0.62, 0.36, Math.abs(share - 0.4) * 1.6) * lerp(0.4, 1, growth),
        width: 0.085,
        opens: 0.3,
        closes: 0.8,
        fold: 0.28,
        ruffle: 0.12,
        waves: 2,
        segments: 5,
        color: shade(vary(GREEN.maize, random), lerp(0.7, 1.12, share)),
        heart: PALE,
      });
    }
    if (growth < 0.6) return;
    const straw = new Color(0xcdb46a);
    for (let i = 0; i < 5; i += 1) {
      const heading = i * 1.26 + plane;
      const lean = i === 0 ? 0 : 0.07;
      foliage.stem(
        [0, 0.5, 1].map((u) =>
          top
            .clone()
            .add(
              new Vector3(
                Math.cos(heading) * lean * u,
                0.22 * u - 0.05 * u * u * (lean ? 1.4 : 0),
                Math.sin(heading) * lean * u,
              ),
            ),
        ),
        0.006,
        straw,
      );
    }
    const ear = at
      .clone()
      .lerp(top, 0.52)
      .add(new Vector3(0.035, 0.05, 0.04));
    foliage.fruit(ear, 0.03, blend(GREEN.maize, PALE, 0.4), 3.4, 6, 5);
  };

/** A low, bushy row at the edge of the walkway, where one picks a handful in passing. */
export const basil: Grow = ({ foliage, random, growth }, at) => {
  const size = lerp(0.4, 1, growth) * lerp(0.85, 1.15, random());
  const turn = random() * 6;
  for (let i = 0; i < 8; i += 1) {
    const share = i / 7;
    const heading = turn + i * 2.4;
    const out = 0.07 * size * (1 - share);
    foliage.leaf({
      root: at
        .clone()
        .add(
          new Vector3(
            Math.cos(heading) * out,
            (0.03 + 0.17 * share) * size,
            Math.sin(heading) * out,
          ),
        ),
      heading,
      rise: lerp(0.5, 1.1, share),
      tipRise: lerp(-0.7, 0.2, share),
      length: 0.14 * size,
      width: 0.105 * size,
      opens: 0.55,
      closes: 0.7,
      fold: 0.16,
      segments: 3,
      color: vary(GREEN.basil, random),
    });
  }
};

/** Low crops in the front bed, one kind for each bay, and the distance between two plants. */
export const LOW_CROPS: readonly { grow: Grow; pitch: number }[] = [
  { grow: lettuce(GREEN.lettuce, PALE), pitch: 0.3 },
  { grow: chard, pitch: 0.25 },
  { grow: lettuce(GREEN.redLeaf, new Color(0xa07a50)), pitch: 0.3 },
  { grow: leek, pitch: 0.21 },
  { grow: kale, pitch: 0.33 },
];

/** Tall crops in the rear bed. `reach` is the height of the wire above the soil. */
export const TALL_CROPS: readonly {
  grow: (reach: number) => Grow;
  pitch: number;
  isClimber: boolean;
}[] = [
  { grow: tomato, pitch: 0.36, isClimber: true },
  { grow: bean, pitch: 0.35, isClimber: true },
  { grow: maize, pitch: 0.26, isClimber: false },
];

/** What lies in the harvest crate: a few heads and the ripe fruit. */
export function fillCrate(planting: Planting, at: Vector3, width: number, depth: number): void {
  const { foliage, random } = planting;
  const head = lettuce(GREEN.lettuce, PALE);
  for (const [x, z] of [
    [-0.33, -0.2],
    [-0.3, 0.24],
  ] as const)
    head(
      { ...planting, growth: 0.42, detail: 0.7 },
      at.clone().add(new Vector3(x * width, 0, z * depth)),
    );
  for (let i = 0; i < 24; i += 1) {
    const column = i % 5;
    const row = Math.floor(i / 5) % 4;
    const layer = i >= 20 ? 1 : 0;
    foliage.fruit(
      at
        .clone()
        .add(
          new Vector3(
            (0.02 + (column + 0.5 * layer) * 0.1) * width + (random() - 0.5) * 0.01,
            layer * 0.045,
            (-0.34 + row * 0.225) * depth + (random() - 0.5) * 0.01,
          ),
        ),
      0.035,
      vary(TOMATO, random, 0.1),
      0.92,
      layer ? 12 : 9,
      layer ? 7 : 5,
    );
  }
}
