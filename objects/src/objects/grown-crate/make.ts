import { BufferAttribute, BufferGeometry, Color, Matrix4, Quaternion, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  clamp01,
  gridSurface,
  lerp,
  loftLoops,
  orientOutward,
  type Paint,
  type PartBin,
  rod,
  rope,
  softBox,
} from '../../kit/shapes';
import type { Spot } from '../../kit/soft-parts';

/** What the hands of a small colony make from what the place gives. */

export const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
export const UP = v3(0, 1, 0);

export const TINT = {
  /** Soil rammed in a form. On the page, a planet's own rock colors it. */
  earth: new Color(0xa87c5e),
  earthPale: new Color(0xc2a184),
  earthDark: new Color(0x8f6850),
  stone: new Color(0x94796a),
  stoneDark: new Color(0x75645a),
  ice: new Color(0xc9dadf),
  iceDeep: new Color(0x9dbccb),
  bamboo: new Color(0xb0a075),
  bambooOld: new Color(0x9b8d6d),
  bambooNode: new Color(0x77683f),
  reed: new Color(0xa99a78),
  reedDark: new Color(0x7d6f55),
  tile: new Color(0x9f5e44),
  jar: new Color(0x96644c),
  sack: new Color(0xa99673),
} as const;

export type Random = () => number;
/** A color a little lighter or darker, as no two pieces are alike. */
export const vary = (color: Color, random: Random, amount = 0.12): Color =>
  shade(color, 1 + (random() * 2 - 1) * amount);

/** Repeatable unevenness in about [-1, 1]. `size` is its scale in meters. */
export function uneven(x: number, y: number, z: number, size: number, seed = 0): number {
  const [a, b, c] = [x / size, y / size, z / size];
  return (
    0.5 * Math.sin(a * 3.1 + b * 1.7 + c * 2.3 + seed * 2.3) +
    0.35 * Math.sin(b * 4.3 - a * 1.9 + c * 3.7 + seed * 5.1) +
    0.2 * Math.sin(a * 6.1 + b * 5.3 - c * 4.9 + seed * 1.7)
  );
}

/** Drops triangles without area and the corners that only they used. */
export function compact(geometry: BufferGeometry): BufferGeometry {
  const position = geometry.getAttribute('position');
  const index = geometry.index!;
  const [a, b, c] = [v3(0, 0, 0), v3(0, 0, 0), v3(0, 0, 0)];
  const places: number[] = [];
  const kept: number[] = [];
  const known = new Map<number, number>();
  const use = (corner: number): number => {
    const old = known.get(corner);
    if (old !== undefined) return old;
    const next = known.size;
    known.set(corner, next);
    places.push(position.getX(corner), position.getY(corner), position.getZ(corner));
    return next;
  };
  for (let i = 0; i < index.count; i += 3) {
    const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)] as const;
    a.fromBufferAttribute(position, corners[0]);
    b.fromBufferAttribute(position, corners[1]).sub(a);
    c.fromBufferAttribute(position, corners[2]).sub(a);
    if (b.cross(c).lengthSq() < 1e-12) continue;
    kept.push(...corners.map(use));
  }
  const result = new BufferGeometry();
  result.setAttribute('position', new BufferAttribute(new Float32Array(places), 3));
  result.setIndex(kept);
  result.computeVertexNormals();
  return result;
}

/**
 * Turns a sheet so that its lit side looks along `out`. What faces inward gets no light in the bake
 * and turns black, and nobody sees from the code which way a grid was laid.
 */
export function toward(geometry: BufferGeometry, out: Vector3): BufferGeometry {
  const position = geometry.getAttribute('position');
  const index = geometry.index!;
  const [a, b, c, sum] = [v3(0, 0, 0), v3(0, 0, 0), v3(0, 0, 0), v3(0, 0, 0)];
  for (let i = 0; i < index.count; i += 3) {
    a.fromBufferAttribute(position, index.getX(i));
    b.fromBufferAttribute(position, index.getX(i + 1)).sub(a);
    c.fromBufferAttribute(position, index.getX(i + 2)).sub(a);
    sum.add(b.cross(c));
  }
  if (sum.dot(out) >= 0) return geometry;
  const turned = Array.from(index.array);
  for (let i = 0; i < turned.length; i += 3)
    [turned[i + 1], turned[i + 2]] = [turned[i + 2]!, turned[i + 1]!];
  geometry.setIndex(turned);
  geometry.computeVertexNormals();
  return geometry;
}

/** Moves geometry that was built around the origin: turned by `turn`, then set down at `at`. */
export function set(geometry: BufferGeometry, at: Vector3, turn: Quaternion): BufferGeometry {
  return geometry.applyMatrix4(new Matrix4().compose(at, turn, v3(1, 1, 1)));
}

/** A turn that takes x to `along` and keeps y as near to `up` as it can. */
export function facing(along: Vector3, up: Vector3 = UP): Quaternion {
  const x = along.clone().normalize();
  const z = x.clone().cross(up).normalize();
  const y = z.clone().cross(x);
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
}

/** A flat stone as it breaks from the ground: no straight edge, and no two alike. */
export function stone(
  size: readonly [length: number, height: number, depth: number],
  at: Vector3,
  turn: Quaternion,
  random: Random,
  sides = 8,
): BufferGeometry {
  const [length, height, depth] = size;
  const phase = random() * 9;
  const radii = Array.from({ length: sides }, () => 0.9 + 0.2 * random());
  const loop = (inset: number, y: number): Vector3[] =>
    radii.map((radius, i) => {
      const angle = ((i + 0.5 + 0.3 * Math.sin(i * 2.7 + phase)) / sides) * Math.PI * 2;
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      // Between an ellipse and a box, as slabs are.
      const square = 1 / Math.max(Math.abs(cos), Math.abs(sin)) ** 0.8;
      const reach = radius * square * inset;
      return v3(
        (cos * reach * length) / 2,
        y * height + 0.07 * height * Math.sin(angle * 2 + phase),
        (sin * reach * depth) / 2,
      );
    });
  const broken = loftLoops([loop(0.95, -0.5), loop(1, 0.25), loop(0.9, 0.5)], {
    capEnd: true,
  }).toNonIndexed();
  // Every face of a break is flat.
  broken.computeVertexNormals();
  return set(broken, at, turn);
}

/** A brick pressed from the soil of the place. Its upper edges are worn, so each course shows a line. */
export function brick(
  size: readonly [length: number, height: number, depth: number],
  at: Vector3,
  turn: Quaternion,
): BufferGeometry {
  const [length, height, depth] = size.map((n) => n / 2) as [number, number, number];
  const worn = 0.016;
  const loop = (inset: number, y: number): Vector3[] =>
    [
      [1, 1],
      [-1, 1],
      [-1, -1],
      [1, -1],
    ].map(([x, z]) => v3(x! * (length - inset), y, z! * (depth - inset)));
  const pressed = loftLoops([loop(0, -height), loop(0, height - worn), loop(worn, height)], {
    capEnd: true,
  }).toNonIndexed();
  pressed.computeVertexNormals();
  return set(pressed, at, turn);
}

/** A block sawn from the ice: true faces, and edges that wind and hands have rounded. */
export function iceBlock(
  size: readonly [length: number, height: number, depth: number],
  at: Vector3,
  turn: Quaternion,
  random: Random,
  /** Whether something shows its lower side. */
  hasBase = true,
): BufferGeometry {
  const [length, height, depth] = size;
  const skew = (): number => (random() - 0.5) * 0.024;
  const corners = [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ].map(([x, z]) => [(x! * length) / 2 + skew(), (z! * depth) / 2 + skew()] as const);
  const cut = 0.016 + 0.02 * random();
  const loop = (inset: number, y: number): Vector3[] =>
    corners.flatMap(([x, z], i) => {
      const [px, pz] = [Math.sign(x), Math.sign(z)];
      const [ax, az] = [x - px * inset, z - pz * inset];
      const first = v3(ax - px * cut, y, az);
      const second = v3(ax, y, az - pz * cut);
      return i % 2 === 0 ? [second, first] : [first, second];
    });
  const half = height / 2;
  return set(
    loftLoops([loop(cut, -half), loop(0, -half + cut), loop(0, half - cut), loop(cut, half)], {
      capStart: hasBase,
      capEnd: true,
    }),
    at,
    turn,
  );
}

/** A culm with its knots. Bamboo is the one timber that a greenhouse gives within three years. */
export function bamboo(
  parts: PartBin,
  from: Vector3,
  to: Vector3,
  radius = 0.035,
  options: { sides?: number; tint?: Color; group?: string; knotMeters?: number } = {},
): void {
  const { sides = 6, tint = TINT.bamboo, group = 'hard', knotMeters = 0.38 } = options;
  const length = from.distanceTo(to);
  const along = to.clone().sub(from).normalize();
  const knots = Math.max(1, Math.round(length / knotMeters));
  const stops: [at: number, thick: number][] = [[0, 1]];
  for (let i = 0; i < knots; i += 1) {
    const at = ((i + 0.45 + 0.1 * Math.sin(i * 5.3 + from.x)) / knots) * length;
    stops.push([at - 0.016, 0.98], [at, 1.17], [at + 0.016, 1]);
  }
  stops.push([length, 0.94]);
  const path = stops.map(([at]) => from.clone().addScaledVector(along, at));
  const thick = stops.map(([, share]) => share * radius);
  const last = stops.length - 1;
  const geometry = rope(path, (t) => thick[Math.round(t * last)]!, sides);
  parts.add(group, geometry, (_p, _n, index) => {
    const isKnot = Math.floor(index / sides) % 3 === 2;
    return isKnot ? TINT.bambooNode : tint;
  });
  // The cut ends show that it is hollow.
  for (const [end, out] of [
    [from, -1],
    [to, 1],
  ] as const)
    parts.add(
      group,
      rod(
        end.clone().addScaledVector(along, out * -0.004),
        end.clone().addScaledVector(along, out * 0.002),
        radius * 0.9,
        sides,
      ),
      blend(tint, TINT.bambooNode, 0.75),
    );
}

/** Whatever stands on natural ground goes on this far below it, because no ground is level. */
export const SUNK_METERS = 0.95;

/** A post of bamboo that was dug in. Below the ground it has no knots. */
export function post(
  parts: PartBin,
  foot: Vector3,
  top: Vector3,
  radius = 0.045,
  options: { sides?: number; tint?: Color; knotMeters?: number } = {},
): void {
  const { sides = 6, tint = TINT.bamboo } = options;
  bamboo(parts, foot, top, radius, options);
  const along = top.clone().sub(foot).normalize();
  const deep = foot.clone().addScaledVector(along, -SUNK_METERS);
  parts.add('hard', rope([deep, foot.clone().addScaledVector(along, 0.01)], radius, sides), tint);
}

/** Cord wound around a joint. Nobody here has nails to spare. */
export function lash(parts: PartBin, at: Vector3, along: Vector3, radius: number): void {
  const step = along.clone().normalize();
  parts.add(
    'cloth',
    rod(
      at.clone().addScaledVector(step, -0.036),
      at.clone().addScaledVector(step, 0.036),
      radius,
      8,
    ),
    PALETTE.rope,
  );
  parts.add(
    'cloth',
    rod(
      at.clone().addScaledVector(step, -0.014),
      at.clone().addScaledVector(step, 0.014),
      radius + 0.007,
      8,
    ),
    PALETTE.webbing,
  );
}

/** A slack line between two points. `sagMeters` is how far its middle hangs down. */
export function slack(from: Vector3, to: Vector3, sagMeters: number, steps = 8): Vector3[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const u = i / steps;
    return from
      .clone()
      .lerp(to, u)
      .add(v3(0, -4 * sagMeters * u * (1 - u), 0));
  });
}

export function cord(parts: PartBin, path: Vector3[], radius = 0.009, tint = PALETTE.rope): void {
  parts.add('cloth', rope(path, radius, 4), tint);
}

/**
 * A sack along a line: filled by hand, so it is flat below, slack at its tied ends, and creased.
 * `normals` point away from what it lies on.
 */
export function sack(
  parts: PartBin,
  path: readonly Spot[],
  width: number,
  height: number,
  tint: Color,
  seed: number,
): void {
  const around = 9;
  const last = path.length - 1;
  const rows = path.map(({ point, normal }, i) => {
    const u = i / last;
    const end = Math.abs(u * 2 - 1);
    const full = Math.max(0.16, (1 - end ** 3.4) ** 0.5);
    const before = path[Math.max(0, i - 1)]!.point;
    const after = path[Math.min(last, i + 1)]!.point;
    const across = after.clone().sub(before).cross(normal).normalize();
    return Array.from({ length: around }, (_, k) => {
      const angle = (k / around) * Math.PI * 2;
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      const crease = 1 + 0.05 * Math.sin(angle * 3 + i * 2.1 + seed);
      const wide = (width / 2) * lerp(0.62, 1, full) * Math.sign(cos) * Math.abs(cos) ** 0.8;
      // Flat below, because it takes the shape of what carries it.
      const high = sin > 0 ? sin ** 0.85 * height * 0.72 * full : sin * height * 0.28 * full;
      return point
        .clone()
        .addScaledVector(across, wide * crease)
        .addScaledVector(normal, height * 0.24 + high * crease);
    });
  });
  const cap = (row: Vector3[]): Vector3[] => {
    const middle = row.reduce((sum, p) => sum.add(p), v3(0, 0, 0)).divideScalar(row.length);
    return row.map((p) => p.clone().lerp(middle, 0.999));
  };
  const closed = [cap(rows[0]!), ...rows, cap(rows[last]!)];
  parts.add('cloth', orientOutward(compact(gridSurface(closed, { closed: true }))), (_p, normal) =>
    shade(tint, 0.86 + 0.16 * clamp01(normal.y)),
  );
}

/** A straight sack on a level or tilted place. */
export function sackAt(
  parts: PartBin,
  at: Vector3,
  along: Vector3,
  size: readonly [length: number, height: number, width: number],
  tint: Color,
  seed: number,
  normal: Vector3 = UP,
): void {
  const [length, height, width] = size;
  const step = along.clone().normalize();
  const path = [0, 0.05, 0.2, 0.4, 0.6, 0.8, 0.95, 1].map((u) => {
    const end = Math.abs(u * 2 - 1);
    return {
      point: at
        .clone()
        .addScaledVector(step, (u - 0.5) * length)
        .addScaledVector(normal, -0.18 * height * end ** 3),
      normal,
    };
  });
  sack(parts, path, width, height, tint, seed);
}

/** One of the small boxes that everything was packed in. They outlive what was in them. */
export function crateBox(
  parts: PartBin,
  at: Vector3,
  size: readonly [length: number, height: number, depth: number],
  turn: number,
  tint: Color,
): void {
  const [length, height, depth] = size;
  const middle: [number, number, number] = [at.x, at.y + height / 2, at.z];
  const rotation: [number, number, number] = [0, turn, 0];
  parts.add('hard', softBox([length, height, depth], middle, 0.035, rotation), tint);
  parts.add(
    'hard',
    softBox([length + 0.016, 0.035, depth + 0.016], [at.x, at.y + height * 0.8, at.z], 0, rotation),
    shade(tint, 0.72),
  );
  const side = v3(Math.sin(turn), 0, Math.cos(turn));
  for (const out of [-1, 1]) {
    const face = at.clone().addScaledVector(side, out * (depth / 2 + 0.006));
    parts.add(
      'hard',
      softBox([0.1, 0.05, 0.016], [face.x, at.y + height * 0.74, face.z], 0, rotation),
      PALETTE.fitting,
    );
  }
}

/**
 * Reeds woven through stakes. Each strip goes behind one stake and before the next, and its
 * neighbor does the opposite, so light falls through a little.
 */
export function woven(
  parts: PartBin,
  corner: Vector3,
  along: Vector3,
  up: Vector3,
  options: { stakes?: number; strips?: number; tint?: Color; seed?: number; bulge?: number } = {},
): void {
  const length = along.length();
  const height = up.length();
  const { stakes = Math.max(3, Math.round(length / 0.24)), tint = TINT.reed, seed = 1 } = options;
  const { strips = Math.round(height / 0.085), bulge = 0 } = options;
  const out = along.clone().cross(up).normalize();
  const at = (u: number, v: number, lift: number): Vector3 =>
    corner
      .clone()
      .addScaledVector(along, u)
      .addScaledVector(up, v)
      .addScaledVector(out, lift + bulge * Math.sin(Math.PI * u));
  // Stakes are split bamboo, flat enough for the strips to pass on both sides. Round ones would be
  // drawn as bars, which stay as thick from afar, while the waves of the strips do not.
  const half = 0.014 / length;
  for (let i = 0; i <= stakes; i += 1) {
    const top = 1 + 0.05 + 0.04 * Math.sin(i * 3.7 + seed);
    const ring = (v: number): Vector3[] =>
      [
        [-half, -0.005],
        [half, -0.005],
        [half, 0.005],
        [-half, 0.005],
      ].map(([u, lift]) => at(i / stakes + u!, v, lift!));
    parts.add(
      'hard',
      orientOutward(gridSurface([ring(-0.02), ring(top)], { closed: true })),
      TINT.bambooOld,
    );
  }
  const gap = 0.1 / strips;
  for (let row = 0; row < strips; row += 1) {
    const [low, high] = [(row + gap) / strips, (row + 0.94) / strips];
    const columns = stakes * 2;
    const edge = (v: number): Vector3[] =>
      Array.from({ length: columns + 1 }, (_, c) => {
        const wave = Math.cos((c * Math.PI) / 2 + (row % 2) * Math.PI) * 0.022;
        const slip = 0.004 * Math.sin(row * 2.7 + c * 0.6 + seed);
        return at(c / columns, v + slip, c % 2 === 0 ? wave : 0);
      });
    const tone = 0.86 + 0.26 * (0.5 + 0.5 * Math.sin(row * 12.9 + seed * 7.1));
    parts.add('hard', gridSurface([edge(low), edge(high)]), shade(tint, tone));
  }
}

/** A clay jar, thrown on a wheel. `lid` closes it with a wooden disc. */
export function jar(
  parts: PartBin,
  at: Vector3,
  height: number,
  options: { tint?: Color; lid?: boolean; sides?: number } = {},
): void {
  const { tint = TINT.jar, lid = false, sides = 14 } = options;
  const outline = [
    [0.2, 0],
    [0.27, 0.08],
    [0.345, 0.3],
    [0.36, 0.5],
    [0.31, 0.72],
    [0.215, 0.87],
    [0.2, 0.92],
    [0.235, 0.97],
    [0.232, 1],
    [0.185, 1],
    [0.17, 0.9],
  ] as const;
  const rows = outline.map(([radius, y]) =>
    Array.from({ length: sides }, (_, i) => {
      const angle = (i / sides) * Math.PI * 2;
      return v3(
        at.x + Math.cos(angle) * radius * height,
        at.y + y * height,
        at.z + Math.sin(angle) * radius * height,
      );
    }),
  );
  // Rain has washed its shoulder pale, and salt has drawn a line around its foot.
  const paint: Paint = (p) => {
    const up = (p.y - at.y) / height;
    return blend(tint, PALETTE.linen, up < 0.14 ? 0.3 : 0.12 * clamp01((up - 0.6) * 3));
  };
  parts.add('hard', gridSurface(rows, { closed: true, flip: true }), paint);
  const y = at.y + height * (lid ? 1.01 : 0.88);
  parts.add(
    'hard',
    rod(v3(at.x, y - 0.012, at.z), v3(at.x, y + 0.012, at.z), height * (lid ? 0.245 : 0.17), sides),
    lid ? PALETTE.woodDark : PALETTE.ink,
  );
}

/** A patch of other cloth that lies on a surface, sewn on with large stitches. */
export function patch(
  parts: PartBin,
  surface: (u: number, v: number, liftMeters: number) => Vector3,
  tint: Color,
  options: { steps?: number; stitchMeters?: number; size?: readonly [number, number] } = {},
): void {
  const { steps = 6, size = [0.5, 0.5], stitchMeters = 0.075 } = options;
  const line = Array.from({ length: steps + 1 }, (_, i) => i / steps);
  // The outermost ring turns down to the cloth below, so that the patch has an edge.
  const shares = [-0.012, ...line, 1.012];
  const out = surface(0.5, 0.5, 1).sub(surface(0.5, 0.5, 0));
  parts.add(
    'cloth',
    toward(
      gridSurface(
        shares.map((u) =>
          shares.map((v) => {
            const isRim = Math.min(u, v) < 0 || Math.max(u, v) > 1;
            return surface(u, v, isRim ? 0 : 0.014);
          }),
        ),
      ),
      out,
    ),
    tint,
  );
  const thread = blend(tint, PALETTE.linen, 0.55);
  const inset = 0.05;
  for (const [axis, side] of [
    [0, 0],
    [0, 1],
    [1, 0],
    [1, 1],
  ] as const) {
    const count = Math.max(3, Math.round(size[axis] / stitchMeters));
    const half = (0.29 / count) * (1 - 2 * inset);
    // Half the width of a thread, as a share of the other side of the patch.
    const thin = 0.007 / size[axis === 0 ? 1 : 0];
    const across = side === 0 ? inset : 1 - inset;
    for (let i = 0; i < count; i += 1) {
      const middle = lerp(inset, 1 - inset, (i + 0.5) / count);
      const stitch = [-half, half].map((run) =>
        [-thin, thin].map((aside) =>
          axis === 0
            ? surface(middle + run, across + aside, 0.019)
            : surface(across + aside, middle + run, 0.019),
        ),
      );
      parts.add('cloth', toward(gridSurface(stitch), out), thread);
    }
  }
}
