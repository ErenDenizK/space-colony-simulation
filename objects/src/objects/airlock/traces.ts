import { BufferAttribute, type BufferGeometry, Vector3 } from 'three';
import { PALETTE } from '../../kit/palette';
import { clamp01, gridSurface, lerp, smoothstep } from '../../kit/shapes';
import { film } from './shade';
import type { Airlock } from './traits';

/** Half the length of a sole. */
const SOLE = 0.147;

/** Half the width of a boot at a place along it, from heel (-) to toe (+), and its middle line. */
function soleAt(along: number): { half: number; middle: number } {
  const y = along / SOLE;
  const width =
    0.036 +
    0.013 * smoothstep(-0.15, 0.45, y) -
    0.007 * Math.exp(-(((y + 0.2) / 0.26) ** 2)) -
    0.004 * smoothstep(0.55, 1, y);
  const cap = Math.max(0, (Math.abs(y) - 0.62) / 0.38);
  return { half: width * Math.sqrt(Math.max(0, 1 - cap ** 2.3)), middle: 0.006 * y * y };
}

/** Repeatable small unevenness, in [-1, 1]. */
const crumble = (x: number, z: number): number =>
  0.6 * Math.sin(x * 41 + z * 57) * Math.sin(z * 49 - x * 33) + 0.4 * Math.sin(x * 93 - z * 71);

interface Step {
  at: Vector3;
  heading: number;
  /** 1 is a full step in loose ground. */
  depth: number;
  /** The block of the loose layer that the print replaces. */
  block: { x0: number; x1: number; z0: number; z1: number };
}

type HeightAt = (x: number, z: number) => number;

/** The direction of a height field, with its slopes exaggerated by `steep`. */
function normalOf(heightAt: HeightAt, x: number, z: number, steep = 1, e = 0.006): Vector3 {
  return new Vector3(
    ((heightAt(x - e, z) - heightAt(x + e, z)) / (2 * e)) * steep,
    1,
    ((heightAt(x, z - e) - heightAt(x, z + e)) / (2 * e)) * steep,
  ).normalize();
}

function setNormals(geometry: BufferGeometry, normals: readonly Vector3[]): BufferGeometry {
  const flat = new Float32Array(normals.length * 3);
  normals.forEach((normal, i) => normal.toArray(flat, i * 3));
  return geometry.setAttribute('normal', new BufferAttribute(flat, 3));
}

/** Points around a sole, `offset` meters outside its edge. */
function soleLoop(offset: number, count: number): { across: number; along: number }[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2;
    // Even steps along the sides, closer together around heel and toe.
    const along = Math.sin(angle) * (SOLE + offset);
    const { half, middle } = soleAt((along / (SOLE + offset)) * SOLE * 0.9999);
    const c = Math.cos(angle);
    const out = offset * Math.min(1, Math.abs(c) * 2.2);
    return { across: middle + Math.sign(c) * (half + out) * (Math.abs(c) < 1e-6 ? 0 : 1), along };
  });
}

const BARS = 6;

/**
 * One print, pressed into the loose layer: a soft broken rim, a wall that slumps, and the bars that
 * the tread left standing on its floor. It fills a block that the layer leaves open.
 */
function addPrint(
  { parts, form, traits }: Airlock,
  { at, heading, depth, block }: Step,
  groundAt: HeightAt,
  detail: number,
): void {
  const isIce = form.footing === 'ice';
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const place = (across: number, along: number): Vector3 =>
    new Vector3(at.x + across * cos + along * sin, 0, at.z - across * sin + along * cos);
  const count = Math.round(60 * detail);
  const deep = Math.min(groundAt(at.x, at.z) - 0.003, (isIce ? 0.024 : 0.028) * depth);
  const rim = (isIce ? 0.003 : 0.0065) * depth;
  /** [outside the edge, share of the depth, share of the rim]. */
  const profile = [
    [0.075, 0, 0],
    [0.05, 0, 0.12],
    [0.03, 0, 0.55],
    [0.017, 0, 1],
    [0.008, 0.08, 0.7],
    [0.002, 0.45, 0],
    [-0.004, 0.86, 0],
    [-0.009, 1, 0],
  ] as const;
  const loops = profile.map(([offset, sunk, heap]) =>
    soleLoop(offset, count).map(({ across, along }) => {
      const p = place(across, along);
      const rough = crumble(p.x + traits.seed, p.z);
      // The heel strikes and the toe pushes off, so soil is thrown back and out, in clods.
      const push = clamp01(0.62 - 0.4 * (along / SOLE) + 0.55 * rough);
      const slump = sunk > 0.05 && sunk < 0.9 ? 0.12 * rough : 0;
      return p.setY(groundAt(p.x, p.z) - deep * (sunk + slump) + rim * heap * push * 1.5);
    }),
  );
  // Its outermost loop is the edge of the block.
  const border = loops[0]!.map((p) => {
    const [dx, dz] = [p.x - at.x, p.z - at.z];
    const scale = Math.min(
      (dx > 0 ? block.x1 - at.x : at.x - block.x0) / Math.max(1e-6, Math.abs(dx)),
      (dz > 0 ? block.z1 - at.z : at.z - block.z0) / Math.max(1e-6, Math.abs(dz)),
    );
    const [x, z] = [at.x + dx * scale, at.z + dz * scale];
    return new Vector3(x, groundAt(x, z), z);
  });
  // A point of the loop takes each corner, or the block would show a gap there.
  for (const x of [block.x0, block.x1])
    for (const z of [block.z0, block.z1]) {
      const near = border.reduce((best, p) =>
        Math.hypot(p.x - x, p.z - z) < Math.hypot(best.x - x, best.z - z) ? p : best,
      );
      near.set(x, groundAt(x, z), z);
    }
  const rows = [border, ...loops];
  const wall = gridSurface(rows, { closed: true });
  const own = wall.getAttribute('normal');
  const isDown = own.getY(count * 2) < 0;
  const normals = rows.flatMap((row, r) =>
    row.map((p, c) => {
      const n = new Vector3().fromBufferAttribute(own, r * count + c);
      if (isDown) n.negate();
      return n
        .lerp(normalOf(groundAt, p.x, p.z, 1, 0.07), r < 2 ? 1 : r === 2 ? 0.6 : 0)
        .normalize();
    }),
  );
  parts.add(
    'ground',
    setNormals(isDown ? gridSurface(rows, { closed: true, flip: true }) : wall, normals),
    PALETTE.linen,
  );

  // The floor: heel and ball carry bars, the arch between them hardly touches.
  const lines = Math.round(46 * detail);
  const shares = [-1, -0.86, -0.4, 0, 0.4, 0.86, 1];
  const strengths: number[] = [];
  const floorAt = (across: number, along: number): number => {
    const t = along / SOLE;
    const arch = Math.exp(-(((t + 0.24) / 0.13) ** 2));
    const phase = ((t + 1) / 2) * BARS - 0.5 + across * across * 26;
    const bar = smoothstep(0.05, 0.62, Math.cos(phase * Math.PI * 2));
    const { half, middle } = soleAt(along);
    const inside = smoothstep(half - 0.009, half - 0.017, Math.abs(across - middle));
    return (
      inside * smoothstep(0.96, 0.86, Math.abs(t)) * (0.0085 * bar * (1 - arch) + 0.006 * arch)
    );
  };
  const base = (p: Vector3): number => groundAt(p.x, p.z) - deep;
  const floor = Array.from({ length: lines }, (_, i) => {
    const along = lerp(-0.93, 0.93, i / (lines - 1)) * SOLE;
    const { half, middle } = soleAt(along);
    return shares.map((share) => {
      const across = middle + share * Math.max(0.002, half - 0.006);
      const p = place(across, along);
      const up = floorAt(across, along);
      const isEdge = Math.abs(share) === 1 || i === 0 || i === lines - 1;
      strengths.push(isEdge ? 0.5 * depth : lerp(0.34, 0.03, up / 0.0085) * depth);
      return p.setY(base(p) + up);
    });
  });
  const relief = gridSurface(floor, { flip: true });
  parts.add('ground', relief, PALETTE.linen);
  // The wide sky reaches the bars, and less of it the grooves and the foot of the wall.
  parts.add(
    'contact',
    gridSurface(
      floor.map((row) => row.map((p) => p.clone().setY(p.y + 0.0015))),
      { flip: true },
    ),
    (_p, _n, index) => film(strengths[index]!),
  );
  const wallShade = [0, 0.1, 0.34, 0.5];
  parts.add(
    'contact',
    gridSurface(
      loops.slice(4).map((row) => row.map((p) => p.clone().setY(p.y + 0.0015))),
      { closed: true, flip: isDown },
    ),
    (_p, _n, index) => film(wallShade[Math.floor(index / count)]! * depth),
  );
}

/** Evenly fills the gaps between fixed lines, so that the blocks of the prints fit the grid. */
function filled(fixed: readonly number[], widest: number): number[] {
  const lines = [...fixed].sort((a, b) => a - b);
  return lines.flatMap((line, i) => {
    const next = lines[i + 1];
    if (next === undefined) return [line];
    const steps = Math.max(1, Math.ceil((next - line) / widest));
    return Array.from({ length: steps }, (_, k) => lerp(line, next, k / steps));
  });
}

/** Somebody went out from the deck and turned toward the open ground. */
function walk({ traits, form }: Airlock, edge: Vector3): Step[] {
  const { seed, sway } = traits;
  let heading = 0.1 + sway * 0.05;
  const at = edge.clone().add(new Vector3(0.08, 0, 1.02));
  return Array.from({ length: 5 }, (_, step) => {
    const side = step % 2 ? 1 : -1;
    const wobble = Math.sin(step * 2.7 + seed);
    const across = side * (0.1 + 0.018 * wobble);
    const middle = at
      .clone()
      .add(new Vector3(across * Math.cos(heading), 0, -across * Math.sin(heading)));
    const turn = heading + side * 0.13 + 0.07 * wobble;
    const [w, l] = [0.055 + 0.055, SOLE + 0.06];
    const [s, c] = [Math.abs(Math.sin(turn)), Math.abs(Math.cos(turn))];
    const [x, z] = [w * c + l * s, l * c + w * s];
    const stride = 0.53 + 0.03 * wobble;
    heading += 0.085;
    at.add(new Vector3(Math.sin(heading) * stride, 0, Math.cos(heading) * stride));
    return {
      at: middle,
      heading: turn,
      depth: (form.footing === 'ice' ? 0.8 : 0.84) + 0.16 * Math.sin(step * 1.9 + seed),
      block: { x0: middle.x - x, x1: middle.x + x, z0: middle.z - z, z1: middle.z + z },
    };
  });
}

/** Middle of the loose layer, from the middle of the deck's edge. */
const LAYER = { x: 0.25, z: 2.1, halfWidth: 2.5, halfDepth: 2.25 } as const;

/** Height of the loose layer: nothing before the deck, then a slow rise to the depth of a print. */
function layerOf({ traits: { seed }, form }: Airlock, edge: Vector3): HeightAt {
  const isIce = form.footing === 'ice';
  return (x, z) => {
    const swept =
      edge.z + 0.5 + 0.06 * Math.sin(x * 2.3 + seed) - 0.05 * Math.min(4, (x - edge.x) ** 2);
    const near = smoothstep(swept, swept + 0.46, z);
    const far = Math.hypot(
      (x - edge.x - LAYER.x) / LAYER.halfWidth,
      (z - edge.z - LAYER.z) / LAYER.halfDepth,
    );
    const lump = 1 + 0.13 * Math.sin(x * 4.1 - z * 2.3 + seed) + 0.09 * Math.sin(z * 5.9 + x * 3.7);
    // The broom leaves most where it stops.
    const drift = (isIce ? 0.003 : 0.006) * Math.exp(-(((z - swept - 0.45) / 0.2) ** 2));
    const full = isIce ? 0.03 : 0.034;
    return (full * near * lump + drift) * (1 - smoothstep(0.42, 0.97, far)) - 0.0035;
  };
}

/**
 * The loose layer that the wind brings and the broom does not reach. It ends in a soft edge before
 * the swept ground, runs out into the plain, and is deep enough to hold a print.
 */
function addLooseLayer(airlock: Airlock, edge: Vector3, heightAt: HeightAt): void {
  const { parts } = airlock;
  const [cx, cz] = [edge.x + LAYER.x, edge.z + LAYER.z];
  const steps = walk(airlock, edge);
  const xs = filled(
    [
      cx - LAYER.halfWidth,
      cx + LAYER.halfWidth,
      ...steps.flatMap(({ block }) => [block.x0, block.x1]),
    ],
    0.13,
  );
  const zs = filled(
    [
      edge.z + 0.45,
      edge.z + 0.6,
      edge.z + 0.72,
      edge.z + 0.8,
      edge.z + 0.88,
      edge.z + 0.97,
      cz + LAYER.halfDepth,
      ...steps.flatMap(({ block }) => [block.z0, block.z1]),
    ],
    0.12,
  );
  const rows = zs.map((z) => xs.map((x) => new Vector3(x, heightAt(x, z), z)));
  const isOpen = (row: number, column: number): boolean => {
    const x = (xs[column]! + xs[column + 1]!) / 2;
    const z = (zs[row]! + zs[row + 1]!) / 2;
    const isPrint = steps.some(
      ({ block }) => x > block.x0 && x < block.x1 && z > block.z0 && z < block.z1,
    );
    const isBelow = [0, 1].every((i) =>
      [0, 1].every((k) => rows[row + i]![column + k]!.y <= -0.003),
    );
    return !isPrint && !isBelow;
  };
  parts.add(
    'ground',
    setNormals(
      gridSurface(rows, { keep: isOpen, flip: true }),
      rows.flatMap((row) =>
        // Where it runs into the plain it takes the light of the plain.
        row.map(({ x, y, z }) => normalOf(heightAt, x, z, smoothstep(0.001, 0.016, y), 0.07)),
      ),
    ),
    PALETTE.linen,
  );
  // The first two are seen from closest.
  steps.forEach((step, i) => addPrint(airlock, step, heightAt, i < 2 ? 0.8 : 0.45));
}

/** A soft scratch in the ground: a dark film, clear at its edges and ends. */
function addScratch(
  { parts }: Airlock,
  path: readonly Vector3[],
  halfWidth: number,
  strength: number,
): void {
  const last = path.length - 1;
  const rows = path.map((point, i) => {
    const along = path[Math.min(last, i + 1)]!.clone()
      .sub(path[Math.max(0, i - 1)]!)
      .normalize();
    const side = new Vector3(along.z, 0, -along.x).multiplyScalar(halfWidth);
    return [point.clone().sub(side), point.clone(), point.clone().add(side)];
  });
  parts.add('contact', gridSurface(rows, { flip: true }), (_p, _n, index) =>
    film(
      index % 3 === 1 ? strength * Math.sin((Math.floor(index / 3) / last) * Math.PI) ** 0.6 : 0,
    ),
  );
}

/** A low heap along a line, thin at both ends: what a broom or a shovel leaves where it stops. */
export function addRidge(
  { parts }: Airlock,
  path: readonly Vector3[],
  options: { height: number; width: number; seed: number },
): void {
  const { height, width, seed } = options;
  const last = path.length - 1;
  const profile = [
    [-1, 0],
    [-0.62, 0.3],
    [-0.28, 0.86],
    [0, 1],
    [0.34, 0.66],
    [0.68, 0.22],
    [1, 0],
  ] as const;
  const rows = path.map((point, i) => {
    const along = path[Math.min(last, i + 1)]!.clone()
      .sub(path[Math.max(0, i - 1)]!)
      .normalize();
    const side = new Vector3(along.z, 0, -along.x);
    const thin = Math.sin((i / last) * Math.PI) ** 0.7;
    const rough = 1 + 0.3 * Math.sin(i * 0.9 + seed) + 0.2 * Math.sin(i * 1.7 + seed * 3);
    return profile.map(([out, up]) =>
      point
        .clone()
        .addScaledVector(side, out * width * (0.45 + 0.55 * thin))
        .setY(up > 0 ? 0.001 + up * height * thin * rough : -0.002),
    );
  });
  const geometry = gridSurface(rows, { flip: true });
  const normals = geometry.getAttribute('normal');
  const n = new Vector3();
  for (let i = 0; i < normals.count; i += 1) {
    n.fromBufferAttribute(normals, i);
    if (n.y < 0) n.negate();
    const isRim = i % profile.length === 0 || i % profile.length === profile.length - 1;
    if (isRim) n.set(0, 1, 0);
    normals.setXYZ(i, n.x, n.y, n.z);
  }
  parts.add('ground', geometry, PALETTE.linen);
}

interface Fan {
  /** The elbow around which the broom swings, from the middle of the deck's edge. */
  pivot: readonly [x: number, z: number];
  /** From the pivot to the near end of the broom, and how wide the broom is. */
  radius: number;
  width: number;
  /** Where the pull starts and ends; 0 points away from the deck, positive to the right. */
  from: number;
  to: number;
  relief: number;
}

/** Five pulls of one broom, by somebody who stood on the deck and then before it. */
const FANS: readonly Fan[] = [
  { pivot: [0.5, -1.05], radius: 1.18, width: 0.38, from: -0.1, to: -0.6, relief: 0.85 },
  { pivot: [-1.95, -0.62], radius: 0.78, width: 0.4, from: 1.25, to: 0.35, relief: 0.8 },
  { pivot: [0.15, -0.8], radius: 0.94, width: 0.36, from: 0.3, to: 0.95, relief: 0.85 },
  { pivot: [2.15, -0.9], radius: 1.0, width: 0.42, from: -0.95, to: -0.3, relief: 0.9 },
  { pivot: [-0.55, -0.6], radius: 0.74, width: 0.4, from: -0.25, to: 0.72, relief: 1 },
];

/** How much of a place a pull wipes clean, from 0 well beside it to 1 under the broom. */
function wipes(fan: Fan, x: number, z: number): number {
  const [dx, dz] = [x - fan.pivot[0], z - fan.pivot[1]];
  const r = Math.hypot(dx, dz);
  const angle = Math.atan2(dx, dz);
  const [low, high] = [Math.min(fan.from, fan.to), Math.max(fan.from, fan.to)];
  const beside = Math.max(
    fan.radius - r,
    r - fan.radius - fan.width - 0.05,
    (low - angle) * r,
    (angle - high) * r,
  );
  return smoothstep(0.05, -0.05, beside);
}

/** Marks of the bristles: curved grooves around the elbow that rise from nothing and fade out. */
function addFan({ parts, traits }: Airlock, edge: Vector3, order: number, layerAt: HeightAt): void {
  const fan = FANS[order]!;
  const later = FANS.slice(order + 1);
  const across = 40;
  const along = 9;
  const own = traits.seed * 2.1 + order * 1.9;
  const [px, pz] = [edge.x + fan.pivot[0], edge.z + fan.pivot[1]];
  const normals: Vector3[] = [];
  const rows = Array.from({ length: along + 1 }, (_, i) => {
    const t = i / along;
    const angle = lerp(fan.from, fan.to, t);
    const [s, c] = [Math.sin(angle), Math.cos(angle)];
    return Array.from({ length: across + 1 }, (_, k) => {
      const v = k / across;
      // The elbow is no axle: the arc widens a little on its way.
      const r = fan.radius + v * fan.width + 0.05 * t * t + 0.012 * Math.sin(t * 5 + own);
      const [x, z] = [px + s * r, pz + c * r];
      const start = smoothstep(0, 0.16, t - 0.07 * Math.sin(v * 23 + own) ** 2);
      const end = 1 - smoothstep(0.72, 1.05, t + 0.14 * Math.sin(v * 31 + own * 2) ** 2);
      const sides = smoothstep(0, 0.22, v) * (1 - smoothstep(0.7, 0.96, v));
      // Nothing is drawn below the edge of the deck.
      const free = smoothstep(edge.z + 0.05, edge.z + 0.14, z);
      // Each pull wipes out what the ones before it left.
      const left = later.reduce(
        (rest, next) => rest * (1 - wipes(next, x - edge.x, z - edge.z)),
        1,
      );
      const strength = fan.relief * start * end * sides * free * left;
      const phase = v * 58 + 1.9 * Math.sin(v * 15 + own) + 0.5 * Math.sin(t * 4 + own);
      const uneven = 0.55 + 0.45 * Math.sin(v * 27 + own * 3 + t * 2);
      const slope = 0.46 * Math.cos(phase) * strength * uneven;
      normals.push(new Vector3(-slope * s, 1, -slope * c).normalize());
      // Its rim dips into the ground, or it would draw a line there.
      const isRim = i === 0 || i === along || k === 0 || k === across;
      const lift = isRim ? -0.005 : 0.0022 + order * 0.0006;
      return new Vector3(x, Math.max(0, layerAt(x, z)) + lift, z);
    });
  });
  const isKept = (row: number, column: number): boolean => rows[row]![column]!.z > edge.z + 0.02;
  const isFlipped = fan.from < fan.to;
  parts.add(
    'ground',
    setNormals(gridSurface(rows, { keep: isKept, flip: !isFlipped }), normals),
    PALETTE.linen,
  );
}

/** Every morning somebody clears the drift off the first steps before the deck. */
export function addDoorstep(airlock: Airlock, edge: Vector3): void {
  const layerAt = layerOf(airlock, edge);
  if (airlock.form.footing === 'ice') addScraped(airlock, edge);
  else FANS.forEach((_, order) => addFan(airlock, edge, order, layerAt));
  addLooseLayer(airlock, edge, layerAt);
}

/** Packed snow is scraped, not swept: straight lanes of a shovel, up to what it pushed before it. */
function addScraped(airlock: Airlock, edge: Vector3): void {
  const { seed } = airlock.traits;
  const lanes = 5;
  for (let lane = 0; lane < lanes; lane += 1) {
    const x = edge.x + (lane - lanes / 2) * 0.41 + 0.05 * Math.sin(lane * 3.3 + seed);
    const reach = 0.5 + 0.08 * Math.sin(lane * 2.6 + seed);
    const lean = 0.13 * Math.sin(lane * 4.1 + seed);
    for (const [dx, strength] of [
      [0, 0.24],
      [0.11 + 0.03 * Math.sin(lane * 5), 0.08],
      [0.27, 0.05 + 0.05 * Math.sin(lane * 7) ** 2],
    ] as const)
      addScratch(
        airlock,
        Array.from({ length: 6 }, (_, i) => {
          const t = i / 5;
          return new Vector3(x + dx + lean * t, 0.0035, edge.z + 0.05 + reach * t);
        }),
        0.01,
        strength,
      );
  }
}
