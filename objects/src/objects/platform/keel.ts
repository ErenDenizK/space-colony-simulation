import { type BufferGeometry, Vector3 } from 'three';
import { crateShell, lampStrip } from '../../kit/hard-parts';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  chamferedOutline,
  clamp01,
  lerp,
  loftLoops,
  type PartBin,
  place,
  profileRing,
  rope,
  roundedRectangle,
  softBox,
  sweepInPlane,
} from '../../kit/shapes';
import { smoothTurned, stud } from '../../kit/hard-space';
import { boltRow, EDGE_HEIGHT, LASHING } from './deck';
import { cutBox, DECK_DEPTH, LINE_Z, type Plan, skinSpot, tape } from './form';
import { hatchCenter, LEAF } from './hatch';

export const CRATE = { length: 6.5, height: 2.9, depth: 4.4, top: -0.74 };
export const KEEL_Y = CRATE.top - CRATE.height - 0.17;
const CROSS_BOTTOM = -0.94;
const TANK = { radius: 0.74, length: 5.0, y: -1.66, z: 1.35 };

/** The machine room hangs in the first bay, right under the high end that lifts most. */
export const crateX = (plan: Plan): number => (plan.lineXs[0]! + plan.lineXs[1]!) / 2;

/** One deep curve from the foot of the bow to the far end of the deck, like the keel of a boat. */
function keelY(plan: Plan, x: number): number {
  const from = crateX(plan) + 1.4;
  const u = clamp01((x - from) / (plan.half - 0.62 - from));
  return lerp(KEEL_Y, -0.62, u ** 2.7);
}

/** The bow goes on below the deck, so that one ring runs from the peak to the keel. */
function ribPoint(plan: Plan, share: number): Vector3 {
  const angle = share * Math.PI;
  const z = LINE_Z * Math.sign(Math.cos(angle)) * Math.abs(Math.cos(angle)) ** 0.8;
  return new Vector3(plan.bowX, -0.3 + (KEEL_Y + 0.3) * Math.sin(angle) ** 0.9, z);
}

export function addKeel(parts: PartBin, plan: Plan): void {
  const [from, to] = [plan.bowX, plan.half - 0.5];
  const path = Array.from({ length: 36 }, (_, i) => {
    const x = lerp(from, to, i / 35);
    return new Vector3(x, keelY(plan, x), 0);
  });
  parts.add(
    'under',
    sweepInPlane(path, new Vector3(0, 0, 1), chamferedOutline(0.36, 0.34, 0.06)),
    PALETTE.shellDark,
  );
  const rib = Array.from({ length: 49 }, (_, i) => ribPoint(plan, i / 48));
  parts.add(
    'under',
    sweepInPlane(rib, new Vector3(1, 0, 0), chamferedOutline(0.34, 0.32, 0.06)),
    PALETTE.shellDark,
  );
  parts.add(
    'under',
    softBox([0.66, 0.56, 0.66], [plan.bowX, KEEL_Y, 0], 0.07, [0, 0, 0]),
    PALETTE.fitting,
  );
  // The far end is bolted into a shoe in the edge beam.
  parts.add(
    'under',
    softBox([0.7, 0.42, 0.56], [to - 0.06, -0.62, 0], 0.07, [0, 0, 0]),
    PALETTE.fitting,
  );
  // Two struts from the keel spread to each cross beam: the keel hangs in triangles, so it holds
  // the deck level when somebody parks a rover on one side.
  for (const x of plan.lineXs.slice(1, -1)) {
    const foot = new Vector3(x, keelY(plan, x) + 0.05, 0);
    for (const side of [1, -1]) {
      const head = new Vector3(x, CROSS_BOTTOM + 0.05, side * 4.5);
      parts.add(
        'under',
        sweepInPlane([foot, head], new Vector3(1, 0, 0), chamferedOutline(0.17, 0.17, 0.035)),
        PALETTE.shellDark,
      );
      parts.add(
        'under',
        cutBox([0.42, 0.12, 0.62], [x, CROSS_BOTTOM - 0.02, side * 4.45], 0.024),
        PALETTE.fitting,
      );
    }
    parts.add(
      'under',
      softBox([0.44, 0.46, 0.5], [x, foot.y - 0.04, 0], 0.06, [0, 0, 0]),
      PALETTE.fitting,
    );
    boltRow(
      parts,
      [-1, 1].flatMap((a) =>
        [-1, 1].map((b) => new Vector3(x + a * 0.13, foot.y + b * 0.12, 0.25)),
      ),
      new Vector3(0, 0, 1),
    );
  }
}

/** A beam whose underside follows `bottomAt`, deep in the middle and slender at the edge. */
function haunchedBeam(
  x: number,
  width: number,
  stations: readonly [number, number][],
): BufferGeometry {
  const [w, c] = [width / 2, 0.04];
  const loops = (
    [
      [w, 0, true],
      [w, c, false],
      [w - c, 0, false],
      [c - w, 0, false],
      [-w, c, false],
      [-w, 0, true],
    ] as const
  ).map(([dx, dy, isTop]) =>
    stations.map(([z, bottom]) => new Vector3(x + dx, isTop ? -0.2 : bottom + dy, z)),
  );
  return loftLoops(loops, { closed: false });
}

/** The underside is what people below see of the platform, so it is built like a coffered ceiling. */
export function addUnderside(parts: PartBin, plan: Plan): void {
  const edge = DECK_DEPTH / 2 - 0.4;
  const cross = plan.lineXs.slice(1, -1);
  const deep: [number, number][] = [
    [-edge, -EDGE_HEIGHT + 0.03],
    [-edge + 0.5, -EDGE_HEIGHT],
    [-4.9, CROSS_BOTTOM],
    [4.9, CROSS_BOTTOM],
    [edge - 0.5, -EDGE_HEIGHT],
    [edge, -EDGE_HEIGHT + 0.03],
  ];
  for (const x of cross) parts.add('under', haunchedBeam(x, 0.36, deep), PALETTE.shell);
  const joists = plan.strapXs.filter(
    (x) => x < plan.half - 1 && cross.every((other) => Math.abs(other - x) > 0.5),
  );
  for (const x of joists)
    parts.add(
      'under',
      haunchedBeam(x, 0.13, [
        [-edge, -0.5],
        [edge, -0.5],
      ]),
      PALETTE.shell,
    );
  const hatch = hatchCenter(plan);
  for (const side of [-1, 1])
    parts.add(
      'under',
      cutBox([plan.half * 2 - 0.8, 0.4, 0.24], [0, -0.5, side * LASHING.z], 0.021),
      PALETTE.shell,
    );
  // One pressed panel in each field, set deep between the beams.
  const xs = [-plan.half + 0.4, ...[...joists, ...cross].sort((a, b) => a - b), plan.half - 0.4];
  const zs = [-edge, -LASHING.z, LASHING.z, edge];
  const pale = blend(PALETTE.shell, PALETTE.shellInside, 0.55);
  for (let column = 0; column + 1 < xs.length; column += 1)
    for (let row = 0; row < 3; row += 1) {
      const [x0, x1, z0, z1] = [xs[column]!, xs[column + 1]!, zs[row]!, zs[row + 1]!];
      const at = (a: number, b: number, c: number): Vector3 =>
        new Vector3((x0 + x1) / 2 + a, c, (z0 + z1) / 2 + b);
      const shape = { width: x1 - x0, height: z1 - z0, radius: 0.02, cornerSteps: 1 };
      const hasHatch = hatch.x > x0 && hatch.x < x1 && hatch.z > z0 && hatch.z < z1;
      parts.add(
        'under',
        profileRing(
          shape,
          [
            [0, -0.36],
            [-0.24, -0.36],
          ],
          at,
        ),
        PALETTE.shell,
      );
      parts.add(
        'under',
        profileRing(
          { width: x1 - x0 - 0.48, height: z1 - z0 - 0.48, radius: 0.2, cornerSteps: 3 },
          [
            [0.12, -0.359],
            [0, -0.37],
            [-0.07, -0.3],
          ],
          at,
          { capEnd: !hasHatch },
        ),
        pale,
      );
      if (!hasHatch) continue;
      const inner = roundedRectangle(x1 - x0 - 0.62, z1 - z0 - 0.62, 0.13, 3);
      const hole = roundedRectangle(LEAF.x + 0.16, LEAF.z + 0.16, LEAF.radius + 0.08, 3);
      parts.add(
        'under',
        loftLoops([
          inner.map((p) => at(p.x, p.y, -0.3)),
          hole.map((p) => new Vector3(hatch.x + p.x, -0.3, hatch.z + p.y)),
        ]),
        pale,
      );
    }
}

/** A handle bent from one bar. `half` runs from its middle to one end, `out` away from the wall. */
export function bentBar(parts: PartBin, at: Vector3, half: Vector3, out: Vector3): void {
  const bar = [
    [-1, 0],
    [-1, 0.65],
    [-0.88, 1],
    [0.88, 1],
    [1, 0.65],
    [1, 0],
  ].map(([along, away]) => at.clone().addScaledVector(half, along!).addScaledVector(out, away!));
  parts.add('hard', rope(bar, 0.019, 8), PALETTE.accent);
}

/** Batteries, as heavy as the machine room and as far out on the other side of the lift. */
export function addCounterweight(parts: PartBin, plan: Plan): void {
  if (plan.lineXs.length < 4) return;
  const x = (plan.lineXs.at(-2)! + plan.lineXs.at(-1)!) / 2;
  const [length, height, width, top] = [3.0, 0.92, 6.4, -0.72];
  const y = top - height / 2;
  // It lies across the keel, where the machine room lies along it.
  crateShell(parts, {
    at: { position: [x, y, 0], facing: [0, 0, 1] },
    width: length,
    height,
    depth: width,
    radius: 0.2,
    front: 'closed',
    back: 'closed',
    hoops: [-LASHING.z, LASHING.z],
    hoopHalfWidth: 0.1,
    groups: { hard: 'under' },
  });
  // Four modules, each with its own handle, so that two people can change one.
  for (const side of [1, -1])
    for (const dx of [-0.68, 0.68]) {
      const at = (a: number, b: number, c: number): Vector3 =>
        new Vector3(x + dx + a * side, y + b, side * (width / 2 + c));
      parts.add(
        'under',
        profileRing(
          { width: 1.2, height: 0.62, radius: 0.12, cornerSteps: 6 },
          [
            [0, -0.02],
            [0, 0.03],
            [-0.02, 0.045],
            [-0.06, 0.045],
            [-0.085, 0.015],
          ],
          at,
          { capEnd: true, orient: false },
        ),
        PALETTE.shellDark,
      );
      // A plain bent bar: hands reach it from a harness only.
      bentBar(
        parts,
        new Vector3(x + dx, y + 0.06, side * (width / 2 + 0.01)),
        new Vector3(0.25, 0, 0),
        new Vector3(0, 0, side * 0.08),
      );
    }
  for (const dx of [-1, 1]) {
    const at = x + dx * 0.95;
    const from = keelY(plan, at);
    const bottom = top - height;
    if (bottom - from > 0.05)
      parts.add(
        'under',
        cutBox([0.26, bottom - from + 0.1, 0.42], [at, (bottom + from) / 2, 0], 0.024),
        PALETTE.fitting,
      );
  }
}

const tankX = (plan: Plan): number =>
  plan.lineXs.length < 4
    ? (plan.lineXs[1]! + plan.lineXs[2]!) / 2
    : (plan.lineXs[1]! + plan.lineXs.at(-2)!) / 2;

/** Rounds the corners of a line of pipe, as a bending tool does. */
function bent(points: readonly Vector3[], radius: number): Vector3[] {
  return points.flatMap((point, i) => {
    if (i === 0 || i === points.length - 1) return [point.clone()];
    const cut = (to: Vector3): Vector3 => {
      const way = to.clone().sub(point);
      const length = way.length();
      return point
        .clone()
        .addScaledVector(way.divideScalar(length), Math.min(radius, length / 2.1));
    };
    const [a, b] = [cut(points[i - 1]!), cut(points[i + 1]!)];
    if (Math.PI - point.clone().sub(a).angleTo(point.clone().sub(b)) < 0.15) return [point.clone()];
    return Array.from({ length: 6 }, (_, j) => {
      const u = j / 5;
      return a
        .clone()
        .multiplyScalar((1 - u) ** 2)
        .addScaledVector(point, 2 * u * (1 - u))
        .addScaledVector(b, u * u);
    });
  });
}

const PIPE = shade(PALETTE.steel, 0.82);

function flange(parts: PartBin, at: Vector3, axis: Vector3, radius: number): void {
  parts.add('fittings', stud(at, axis, radius, 0.05, 22, true), PALETTE.fitting);
}

/** Two gas tanks lie in cradles beside the keel. What the skin loses, they give back. */
export function addTanks(parts: PartBin, plan: Plan): void {
  const x = tankX(plan);
  const { radius, length, y } = TANK;
  const straight = length / 2 - 0.42;
  const dome = Array.from({ length: 6 }, (_, i): [number, number] => {
    const angle = (i / 5) * (Math.PI / 2);
    return [Math.max(0.001, radius * Math.sin(angle)), -straight - 0.42 * Math.cos(angle)];
  });
  const outline = [...dome, ...[...dome].reverse().map(([r, h]): [number, number] => [r, -h])];
  const along: [number, number, number] = [0, Math.PI / 2, 0];
  const collect = x - length / 2 - 0.42;
  for (const side of [1, -1]) {
    const z = side * TANK.z;
    const paint = side > 0 ? shade(PALETTE.canvas, 0.94) : shade(PALETTE.shell, 1.15);
    parts.add('under', place(smoothTurned(outline, 32), [x, y, z], along), paint);
    const loopAt = (dx: number, r: number): { point: Vector3; normal: Vector3 }[] =>
      Array.from({ length: 37 }, (_, i) => {
        const angle = (i / 36) * Math.PI * 2;
        const normal = new Vector3(0, Math.sin(angle), Math.cos(angle));
        return {
          point: normal
            .clone()
            .multiplyScalar(r)
            .add(new Vector3(x + dx, y, z)),
          normal,
        };
      });
    // The domes are welded on; a bead shows where.
    for (const dx of [-straight, straight])
      parts.add(
        'under',
        rope(
          loopAt(dx, radius - 0.004)
            .map(({ point }) => point)
            .slice(0, -1),
          0.02,
          3,
          true,
        ),
        shade(paint, 0.72),
      );
    for (const dx of [-1.25, 1.25]) {
      parts.add('canvas', tape(loopAt(dx, radius + 0.002), 0.14, 0.014), PALETTE.webbing);
      // A saddle from the lashing beams holds each strap.
      parts.add(
        'under',
        softBox([0.24, 0.34, 1.05], [x + dx, y + radius + 0.06, z], 0),
        PALETTE.fitting,
      );
    }
    const end = x - length / 2;
    const out = new Vector3(-1, 0, 0);
    flange(parts, new Vector3(end + 0.03, y, z), out, 0.15);
    parts.add('fittings', softBox([0.16, 0.15, 0.15], [end - 0.13, y, z], 0), PALETTE.steel);
    // The hand wheel of the valve stands toward the outside, where an arm can reach it.
    parts.add(
      'fittings',
      stud(new Vector3(end - 0.13, y, z + side * 0.07), new Vector3(0, 0, side), 0.03, 0.12, 10),
      PALETTE.steel,
    );
    const wheel = Array.from({ length: 20 }, (_, i) => {
      const angle = (i / 20) * Math.PI * 2;
      return new Vector3(
        end - 0.13 + Math.cos(angle) * 0.13,
        y + Math.sin(angle) * 0.13,
        z + side * 0.19,
      );
    });
    parts.add('hard', rope(wheel, 0.018, 5, true), PALETTE.accent);
    for (const [dx, dy] of [
      [0.24, 0.03],
      [0.03, 0.24],
    ] as const)
      parts.add(
        'hard',
        softBox([dx, dy, 0.022], [end - 0.13, y, z + side * 0.185], 0),
        PALETTE.accent,
      );
  }
  for (const dx of [-1.25, 1.25])
    parts.add(
      'under',
      cutBox([0.24, 0.2, LASHING.z * 2], [x + dx, -0.62, 0], 0.018),
      PALETTE.shell,
    );
  addGasLine(parts, plan, collect);
}

/** Where a pipe goes through the wall: a bolted frame like that of a window, and a rubber sleeve. */
function addPassage(parts: PartBin, at: Vector3, side: 1 | -1): void {
  const toSpace = (a: number, b: number, c: number): Vector3 =>
    new Vector3(at.x + side * c, at.y + b, at.z - side * a);
  parts.add(
    'under',
    profileRing(
      { width: 0.5, height: 0.5, radius: 0.14, cornerSteps: 8 },
      [
        [0, -0.02],
        [0, 0.026],
        [-0.01, 0.036],
        [-0.075, 0.036],
        [-0.09, 0.022],
        [-0.1, 0.004],
      ],
      toSpace,
      { capEnd: true, orient: false },
    ),
    PALETTE.shellDark,
  );
  const axis = new Vector3(side, 0, 0);
  for (const a of [-0.17, 0.17])
    for (const b of [-0.17, 0.17])
      parts.add('fittings', stud(toSpace(a, b, 0.036), axis, 0.02, 0.016, 6), PALETTE.steel);
  parts.add(
    'under',
    place(
      smoothTurned(
        [
          [0.135, 0],
          [0.135, 0.03],
          [0.1, 0.045],
          [0.115, 0.07],
          [0.085, 0.09],
          [0.098, 0.115],
          [0.07, 0.135],
          [0.058, 0.14],
        ],
        24,
      ),
      at,
      [0, (side * Math.PI) / 2, 0],
    ),
    PALETTE.rubber,
  );
}

/** The gas goes from the tanks through the machine room, along the bow, and up into the skin. */
function addGasLine(parts: PartBin, plan: Plan, collect: number): void {
  const r = 0.06;
  const { y, z } = TANK;
  const end = collect + 0.42;
  const pipe = (points: Vector3[]): void => {
    parts.add('under', rope(bent(points, 0.24), r, 8), PIPE);
  };
  pipe([
    new Vector3(end - 0.14, y, z),
    new Vector3(collect, y, z),
    new Vector3(collect, y, -z),
    new Vector3(end - 0.14, y, -z),
  ]);
  const crate = crateX(plan);
  const inlet = new Vector3(crate + CRATE.length / 2, y - 0.0, 0.62);
  pipe([new Vector3(collect, y, inlet.z), inlet]);
  addPassage(parts, inlet, 1);

  // From the other end of the crate it follows the rib to the front mast.
  const outside = plan.bowX + 0.29;
  const outlet = new Vector3(crate - CRATE.length / 2, -3.05, 0.62);
  addPassage(parts, outlet, -1);
  const along = Array.from({ length: 17 }, (_, i) =>
    ribPoint(plan, lerp(0.44, 0.05, i / 16)).setX(outside),
  );
  const mast = (at: number): Vector3 => new Vector3(outside, at, LINE_Z - 0.08);
  const entry = skinSpot(plan, plan.bowX + 0.62, 0.3, 1);
  pipe([
    outlet,
    new Vector3(outside, outlet.y, outlet.z),
    ...along,
    mast(0.4),
    mast(entry.point.y - 1.0),
    entry.point
      .clone()
      .addScaledVector(entry.normal, 0.42)
      .setY(entry.point.y - 0.45),
    entry.point,
  ]);
  flange(parts, entry.point.clone().addScaledVector(entry.normal, -0.02), entry.normal, 0.24);
  parts.add(
    'hard',
    cutBox([0.24, 0.05, 0.24], [outside, 0.055, LINE_Z - 0.08], 0.012),
    PALETTE.fitting,
  );
  const clamp = (at: Vector3, turn: number): void => {
    parts.add('under', softBox([0.2, 0.09, 0.19], at.toArray(), 0, [turn, 0, 0]), PALETTE.fitting);
  };
  for (const at of [1.6, 3.1, 7.6, 10.2]) clamp(mast(at).setX(outside - 0.03), 0);
  for (const i of [3, 8, 13]) {
    const way = along[i + 1]!.clone().sub(along[i - 1]!);
    clamp(along[i]!.clone().setX(outside - 0.03), Math.atan2(way.z, way.y));
  }
}

const workLampAt = (plan: Plan): Vector3 =>
  new Vector3(plan.lineXs[plan.lineXs.length < 4 ? 1 : 2]! - 0.3, CROSS_BOTTOM - 0.02, 5.2);

/** One lamp under the deck draws keel, crate, and tanks for whoever approaches from below. */
export const workLamp = (plan: Plan): Vector3 =>
  workLampAt(plan).add(new Vector3(-0.22, -0.12, -0.08));

export function addWorkLamp(parts: PartBin, plan: Plan): void {
  const at = workLampAt(plan);
  parts.add('under', softBox([0.3, 0.2, 0.7], at.toArray(), 0.05, [0, 0, 0.5], 2), PALETTE.fitting);
  lampStrip(parts, {
    at: {
      position: at.clone().add(new Vector3(-0.09, -0.07, 0)),
      facing: [-0.6, -0.8, 0],
      up: [-0.8, 0.6, 0],
    },
    length: 0.56,
    width: 0.16,
    height: 0.05,
    paint: PALETTE.fitting,
  });
}
