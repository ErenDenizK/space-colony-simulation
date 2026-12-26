/**
 * The rack: two trestles of bamboo, three canes across, and rope at every joint, because rope is what
 * people have. Weed in the wind pulls like a sail, so four stays hold the rack to the deck.
 */
import { Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { bolt, castBeam, layRope, SEA, tube } from '../../kit/sea';
import { gridSurface, lerp, type PartBin, softBox, turned } from '../../kit/shapes';

export const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** Half of the length from trestle to trestle. The canes reach farther. */
export const HALF = 1.9;
export const POLE = 0.027;
const LEG = 0.033;
/** Where the two legs of a trestle cross, and how far apart their feet stand from the middle. */
const CROSS = 1.68;
const STANCE = 0.6;
const slant = Math.atan(STANCE / CROSS);

export interface Cane {
  y: number;
  z: number;
}
/** The canes that carry weed: one in the crotch of the legs, and two that lean on their outer sides. */
export const CANES: readonly Cane[] = [
  { y: CROSS + (POLE + LEG) / Math.sin(slant), z: 0 },
  ...[1, -1].map((side) => {
    const y = 1.245;
    const out = LEG + POLE;
    return {
      y: y + out * Math.sin(slant),
      z: side * (STANCE * (1 - y / CROSS) + out * Math.cos(slant)),
    };
  }),
];

/** Bamboo turns gray in light and salt, except where hands take hold of it every day. */
const GRAY = blend(SEA.oldBamboo, SEA.chalk, 0.12);
const HANDLED = blend(SEA.bamboo, SEA.oldBamboo, 0.6);

/** One cane that hands have kept bare from one place to another, in meters from its start. */
function handled(
  parts: PartBin,
  from: Vector3,
  to: Vector3,
  radius: number,
  marks: readonly number[],
  first: number,
): void {
  const length = from.distanceTo(to);
  const at = (along: number): Vector3 => from.clone().lerp(to, along / length);
  const cuts = [0, ...marks, length];
  for (let i = 0; i + 1 < cuts.length; i += 1) {
    const tone = i % 2 === 0 ? GRAY : HANDLED;
    // It turns bare from one joint to the next.
    cane(parts, at(cuts[i]!), at(cuts[i + 1]!), radius, tone, i === 0 ? first : 0.014);
  }
}

/** Bamboo with its joints. From afar, the cane is one line, and the joints are gone. */
export function cane(
  parts: PartBin,
  from: Vector3,
  to: Vector3,
  radius: number,
  tone = SEA.bamboo,
  first = 0.17,
): void {
  parts.add('wood', tube([from, to], radius, 8), tone);
  const axis = to.clone().sub(from);
  const length = axis.length();
  axis.normalize();
  for (let along = first; along < length - 0.08; along += lerp(0.44, 0.58, (along * 7.3) % 1)) {
    const ring = [-0.014, 0, 0.014].map((d, i) =>
      circle(
        from.clone().addScaledVector(axis, along + d),
        axis,
        radius + (i === 1 ? 0.0065 : -0.001),
        7,
      ),
    );
    parts.add('wood', gridSurface(ring, { closed: true }), (_p, _n, index) =>
      shade(tone, index < 7 ? 0.55 : 0.98),
    );
  }
}

function circle(center: Vector3, axis: Vector3, radius: number, sides: number): Vector3[] {
  let side = v3(0, 1, 0).cross(axis);
  if (side.lengthSq() < 0.05) side = v3(1, 0, 0);
  side.normalize();
  const other = axis.clone().cross(side);
  return Array.from({ length: sides }, (_, k) => {
    const angle = (k / sides) * Math.PI * 2;
    return center
      .clone()
      .addScaledVector(side, Math.cos(angle) * radius)
      .addScaledVector(other, Math.sin(angle) * radius);
  });
}

/** What binds two canes that cross: turns of rope over both diagonals, pulled tight side by side. */
export function bind(
  parts: PartBin,
  at: {
    center: Vector3;
    first: Vector3;
    second: Vector3;
    toward: Vector3;
    deep: number;
    wide: number;
  },
  tone = SEA.rope,
): void {
  const { center, first, second, toward, deep, wide } = at;
  const out = toward.clone().normalize();
  for (const sign of [1, -1]) {
    const along = first
      .clone()
      .normalize()
      .addScaledVector(second.clone().normalize(), sign)
      .normalize();
    const aside = along.clone().cross(out).normalize();
    const over = sign > 0 ? 0.004 : 0;
    // Two turns, drawn as one strip with grooves.
    const profile = [
      [-1, 0],
      [-0.5, 1],
      [0, 0.2],
      [0.5, 1],
      [1, 0],
    ] as const;
    const rows = Array.from({ length: 8 }, (_, i) => {
      const angle = (i / 7) * Math.PI * 2;
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      const way = out
        .clone()
        .multiplyScalar(Math.sign(c) * Math.abs(c) ** 0.75)
        .addScaledVector(along, Math.sign(s) * Math.abs(s) ** 0.75);
      return profile.map(([u, h]) =>
        center
          .clone()
          .addScaledVector(out, Math.sign(c) * Math.abs(c) ** 0.75 * (deep + over))
          .addScaledVector(along, Math.sign(s) * Math.abs(s) ** 0.75 * wide)
          .addScaledVector(way.clone().normalize(), h * 0.009 - 0.001)
          .addScaledVector(aside, u * 0.021),
      );
    });
    parts.add('rope', gridSurface(rows), (_p, _n, index) => shade(tone, index % 5 === 2 ? 0.6 : 1));
  }
}

/** A cast shoe: the hollow end of a cane would split on the deck, and soak up what lies there. */
function shoe(parts: PartBin, foot: Vector3, lean: Vector3): void {
  const metal = blend(SEA.magnesium, SEA.chalk, 0.25);
  const outline: [number, number][] = [
    [0.082, -0.003],
    [0.082, 0.012],
    [0.056, 0.022],
    [0.048, 0.085],
    [0.036, 0.09],
  ];
  const cup = turned(outline, [0, 0, 0], 11);
  const position = cup.getAttribute('position');
  for (let i = 0; i < position.count; i += 1) {
    const y = position.getY(i);
    const bent = lean.clone().multiplyScalar(Math.max(0, y) / lean.y);
    position.setXYZ(i, position.getX(i) + foot.x + bent.x, y, position.getZ(i) + foot.z + bent.z);
  }
  cup.computeVertexNormals();
  parts.add('cast', cup, metal);
}

/** A stay from the end of a cane to an eye that is cast into a plate on the deck. */
function stay(parts: PartBin, top: Vector3, foot: Vector3): void {
  const metal = blend(SEA.magnesium, SEA.chalk, 0.15);
  parts.add('cast', softBox([0.17, 0.018, 0.1], [foot.x, 0.008, foot.z], 0.0085), metal);
  for (const side of [-1, 1])
    bolt(parts, v3(foot.x + side * 0.06, 0.016, foot.z), v3(0, 1, 0), 0.0095);
  const arch = Array.from({ length: 7 }, (_, i) => {
    const angle = (i / 6) * Math.PI;
    return v3(foot.x + 0.032 * Math.cos(angle), 0.016 + 0.036 * Math.sin(angle), foot.z);
  });
  parts.add('cast', tube(arch, 0.0095, 6), metal);
  const ring = v3(foot.x, 0.052, foot.z);
  const way = top.clone().sub(ring).normalize();
  layRope(
    parts,
    [
      ring.clone().addScaledVector(way, 0.0),
      ring
        .clone()
        .lerp(top, 0.5)
        .add(v3(0, -0.006, 0)),
      top,
    ],
    { radius: 0.0085 },
  );
  // The line goes back up along itself, and its own hitch draws it tight.
  const [low, high] = [
    ring.clone().addScaledVector(way, 0.05),
    ring.clone().addScaledVector(way, 0.5),
  ];
  const aside = way
    .clone()
    .cross(v3(0, 0, 1))
    .normalize()
    .multiplyScalar(0.017);
  parts.add(
    'rope',
    tube(
      [low, low.clone().lerp(high, 0.2).add(aside), low.clone().lerp(high, 0.8).add(aside), high],
      0.0085,
      5,
    ),
    SEA.rope,
  );
  for (const at of [0.12, 0.43]) knot(parts, ring.clone().addScaledVector(way, at), way);
}

export function knot(
  parts: PartBin,
  center: Vector3,
  axis: Vector3,
  radius = 0.021,
  long = 0.04,
  tone = SEA.oldRope,
): void {
  const rows = [
    [-0.5, 0.55],
    [-0.3, 1],
    [0, 0.8],
    [0.3, 1],
    [0.5, 0.55],
  ].map(([d, r]) => circle(center.clone().addScaledVector(axis, d! * long), axis, r! * radius, 7));
  parts.add('rope', gridSurface(rows, { closed: true }), tone);
}

function addTrestle(parts: PartBin, side: 1 | -1): void {
  const up = v3(0, CROSS, -STANCE).normalize();
  [1, -1].forEach((z) => {
    const x = side * HALF + (z > 0 ? -LEG : LEG);
    const way = v3(0, up.y, up.z * z);
    const foot = v3(x, 0.014, STANCE * z);
    const top = foot.clone().addScaledVector(way, 1.92 / way.y);
    const start = foot.clone().addScaledVector(way, 0.014);
    handled(parts, start, top, LEG, z > 0 ? [0.72, 1.13] : [], 0.22 + 0.09 * z);
    shoe(parts, foot, way);
    const y = 1.245;
    const normal = v3(0, Math.sin(slant), z * Math.cos(slant));
    bind(parts, {
      center: v3(x, y, z * STANCE * (1 - y / CROSS)).addScaledVector(normal, LEG),
      first: way,
      second: v3(1, 0, 0),
      toward: normal,
      deep: LEG + POLE + 0.004,
      wide: 0.055,
    });
  });
  bind(parts, {
    center: v3(side * HALF, CROSS, 0),
    first: v3(0, up.y, up.z),
    second: v3(0, up.y, -up.z),
    toward: v3(1, 0, 0),
    deep: LEG * 2 + 0.003,
    wide: 0.05,
  });
  const top = CANES[0]!;
  bind(parts, {
    center: v3(side * HALF, top.y - 0.045, 0),
    first: v3(0, 1, 0),
    second: v3(1, 0, 0),
    toward: v3(0, 0, 1),
    deep: 0.046,
    wide: 0.062,
  });
  // A brace keeps the trestle from folding along the rack.
  const [low, high] = [
    v3(side * HALF, 0.42, -STANCE * (1 - 0.42 / CROSS) - LEG - 0.024),
    v3(side * 1.02, CANES[2]!.y - 0.035, CANES[2]!.z - 0.02),
  ];
  cane(
    parts,
    low.clone().add(v3(side * 0.08, -0.08, -0.03)),
    high.clone().add(v3(-side * 0.05, 0.075, 0.022)),
    0.021,
    GRAY,
    0.3,
  );
  const run = high.clone().sub(low).normalize();
  bind(parts, {
    center: v3(low.x + side * LEG, low.y, low.z + 0.024),
    first: run,
    second: v3(0, up.y, up.z),
    toward: v3(0, 0.2, -1),
    deep: 0.058,
    wide: 0.05,
  });
  bind(parts, {
    center: high.clone().add(v3(0, 0.016, 0.016)),
    first: run,
    second: v3(1, 0, 0),
    toward: v3(0, 0.2, -1),
    deep: 0.05,
    wide: 0.042,
  });
}

export function addFrame(parts: PartBin): void {
  CANES.forEach(({ y, z }, i) => {
    const [left, right] = [2.14 - 0.05 * i, 2.08 + 0.04 * i];
    // Hands lift each cane out of its place at both ends.
    const marks = [0.02, 0.2, left + right - 0.22, left + right - 0.02];
    handled(parts, v3(-left, y, z), v3(right, y, z), POLE, marks, 0.21 + 0.08 * i);
  });
  for (const side of [1, -1] as const) {
    addTrestle(parts, side);
    const top = v3(side * 2.035, CANES[0]!.y, 0);
    knot(parts, top, v3(1, 0, 0), POLE + 0.013, 0.055, SEA.rope);
    stay(parts, top.clone().add(v3(side * 0.012, -POLE, 0)), v3(side * 2.44, 0, side * 0.12));
  }
}

/** Something to sit on while one ties weed: a board on two sides, pegged. */
export function stool(parts: PartBin, at: Vector3, turn: number): void {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const to = (x: number, y: number, z: number): Vector3 =>
    at.clone().add(v3(x * c + z * s, y, -x * s + z * c));
  // Pressed weed, like the boats.
  const board = blend(shade(PALETTE.ballast, 0.8), SEA.oldBamboo, 0.6);
  parts.add(
    'wood',
    castBeam(to(-0.21, 0.345, 0), to(0.21, 0.345, 0), { width: 0.24, height: 0.03, soften: 0.01 }),
    board,
  );
  for (const x of [-0.14, 0.14])
    parts.add(
      'wood',
      castBeam(to(x * 1.2, 0, 0), to(x, 0.332, 0), {
        width: 0.21,
        height: 0.024,
        soften: 0.007,
        up: to(1, 0, 0).sub(at),
      }),
      shade(board, 0.8),
    );
  parts.add(
    'wood',
    castBeam(to(-0.146, 0.14, 0), to(0.146, 0.14, 0), {
      width: 0.022,
      height: 0.05,
      soften: 0.006,
    }),
    shade(board, 0.9),
  );
}
