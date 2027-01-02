import { type BufferGeometry, ExtrudeGeometry, Shape, Vector2, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { crateShell, doorHole, grabRail, lampStrip, type Space } from '../../kit/hard-parts';
import { Bench, toSpace } from '../../kit/hard-space';
import { PALETTE, shade } from '../../kit/palette';
import { type PartBin, place, rod, softBox, stage, turned } from '../../kit/shapes';
import { boxLoop, contactShade, soilLip } from '../../kit/soft-parts';
import { beam } from './beam';
import { addDoor } from './door';
import { CRATE_DEPTH_METERS, type Hull } from './form';
import { buriedMeters } from './frame';
import { addWorkplace } from './workplace';

/** The crate looks along the greenhouse, so that its door stands in line with the walkway. */
export const CRATE_Z = 0.25;
const WIDTH = 2.7;
const BOTTOM = 0.18;
const TOP = 2.95;
const HEIGHT = TOP - BOTTOM;
const RADIUS = 0.34;
const WALL = 0.13;
export const FLOOR_METERS = 0.36;
const DOOR = { width: 1.02, height: 1.91, set: 0.56 };
const DOOR_MIDDLE = FLOOR_METERS + 0.1 + DOOR.height / 2;
const RAMP_METERS = 1.5;
const LID_METERS = 0.98;

/** The upper half of the lid. It keeps the round corners of the opening it closed. */
function lid(length: number, thickness: number, inset: number): BufferGeometry {
  const half = WIDTH / 2 - 0.04 - inset;
  const r = RADIUS - inset;
  const shape = new Shape();
  shape.moveTo(-half, inset);
  shape.lineTo(half, inset);
  shape.lineTo(half, length - inset - r);
  shape.quadraticCurveTo(half, length - inset, half - r, length - inset);
  shape.lineTo(-half + r, length - inset);
  shape.quadraticCurveTo(-half, length - inset, -half, length - inset - r);
  shape.closePath();
  return new ExtrudeGeometry(shape, {
    depth: thickness - 0.03,
    bevelSize: 0.015,
    bevelThickness: 0.015,
    bevelSegments: 1,
    curveSegments: 5,
  });
}

/** Space of the open end: x to the right of somebody who stands before it, y up, z toward them. */
export const portal = (hull: Hull): Space =>
  toSpace({ position: [hull.crateFront, 0, CRATE_Z], facing: [1, 0, 0] });

export const doorLamp = (hull: Hull): Vector3 => portal(hull)(0, TOP - 0.16, 0.42);

/** Where the drum of the hose is bolted to the wall. */
const reelOf = (hull: Hull): Vector3 =>
  new Vector3(hull.crateFront - CRATE_DEPTH_METERS / 2 + 0.08, 1.74, CRATE_Z + WIDTH / 2 - 0.07);

function addShell(parts: PartBin, hull: Hull, footing: Footing): void {
  const middle = new Vector3(hull.crateFront - CRATE_DEPTH_METERS / 2, (TOP + BOTTOM) / 2, CRATE_Z);
  const field = { z: -0.14, y: 0, width: 1.14, height: 1.62, radius: 0.18, isField: true };
  crateShell(parts, {
    at: { position: middle, facing: [1, 0, 0] },
    groups: { lining: 'porch' },
    width: WIDTH,
    height: HEIGHT,
    depth: CRATE_DEPTH_METERS,
    radius: RADIUS,
    wall: WALL,
    // The clamp of the skin covers this end.
    back: 'none',
    recess: DOOR.set + 0.1,
    bulkhead: {
      at: DOOR.set,
      hole: doorHole(DOOR.width, DOOR.height).map((p) =>
        p.add(new Vector2(0, DOOR_MIDDLE - middle.y)),
      ),
    },
    right: [field],
    left: [field],
    hoops: [0.6],
    detail: 0.3,
  });
  // The hose hangs in the pressed field on the sunny side, where one fills the cans.
  addReel(parts, reelOf(hull));
  // It was dragged here on two runners, and then leveled.
  const length = CRATE_DEPTH_METERS - 0.3;
  const buried = buriedMeters(footing);
  for (const side of [-1, 1])
    parts.add(
      'hard',
      beam(
        [length, 0.18 + buried, 0.13],
        [middle.x, (0.18 - buried) / 2, CRATE_Z + side * (WIDTH / 2 - 0.36)],
      ),
      PALETTE.fitting,
    );
  contactShade(
    parts,
    boxLoop(new Vector3(middle.x, 0, CRATE_Z), CRATE_DEPTH_METERS - 0.1, WIDTH - 0.3, 0.2),
    { reachMeters: 0.42, strength: 0.75, detail: 0.25 },
  );
  for (const side of [-1, 1]) addFoot(parts, middle.x + 0.6, side, footing);
}

/** A red hose wound on a drum between two dark plates. */
function addReel(parts: PartBin, at: Vector3): void {
  const radius = 0.27;
  const face = (outline: readonly (readonly [number, number])[], sides: number): BufferGeometry =>
    place(turned(outline, [0, 0, 0], sides), at, [Math.PI / 2, 0, 0]);
  const laps = [0, 1, 2, 3].flatMap((lap): [number, number][] => [
    [0.205, 0.03 + lap * 0.03],
    [0.235, 0.045 + lap * 0.03],
  ]);
  parts.add('hard', face([...laps, [0.205, 0.15]], 16), ({ x, y }) =>
    shade(PALETTE.wool, Math.hypot(x - at.x, y - at.y) > 0.22 ? 1.1 : 0.5),
  );
  for (const [from, r] of [
    [0, radius],
    [0.15, 0.17],
  ] as const)
    parts.add(
      'hard',
      face(
        [
          [r, from],
          [r, from + 0.02],
          [r - 0.02, from + 0.028],
        ],
        20,
      ),
      PALETTE.fitting,
    );
  parts.add(
    'fittings',
    face(
      [
        [0.05, 0.17],
        [0.04, 0.2],
      ],
      8,
    ),
    PALETTE.steel,
  );
}

/** A screw foot beside the crate: plate, stem, and the arm that carries the load. */
function addFoot(parts: PartBin, x: number, side: number, footing: Footing): void {
  const wall = CRATE_Z + (side * WIDTH) / 2;
  const z = wall + side * 0.125;
  const pad = footing === 'ice' ? 0.05 : 0;
  const buried = Math.max(0.016, buriedMeters(footing));
  if (pad > 0) parts.add('hard', beam([0.34, 0.07, 0.34], [x, 0.015, z]), PALETTE.ballast);
  parts.add(
    'hard',
    beam([0.3, pad + 0.024 + buried, 0.3], [x, (pad + 0.024 - buried) / 2, z]),
    PALETTE.fitting,
  );
  parts.add(
    'fittings',
    rod(new Vector3(x, pad, z), new Vector3(x, 0.52, z), 0.026, 8),
    PALETTE.steel,
  );
  parts.add('hard', beam([0.12, 0.07, 0.17], [x, 0.44, wall + side * 0.1]), PALETTE.fitting);
  soilLip(parts, footing, boxLoop(new Vector3(x, 0, z), 0.3, 0.3, 0.04), {
    heightMeters: 0.035,
    reachMeters: 0.16,
    overlapMeters: 0.03,
    detail: 0.25,
  });
}

function addPorch(parts: PartBin, hull: Hull, footing: Footing): void {
  const space = portal(hull);
  const bench = new Bench(parts, { at: space, groups: { lining: 'porch' } });
  const wall = -DOOR.set;
  bench.add(
    'hard',
    softBox([WIDTH - WALL * 2 - 0.08, 0.05, DOOR.set], [0, FLOOR_METERS - 0.025, wall / 2], 0.01),
    PALETTE.fitting,
  );
  addDoor(parts, hull);
  for (const side of [-1, 1])
    grabRail(parts, {
      ...bench.inside({ position: [side * (DOOR.width / 2 + 0.25), 1.47, wall] }),
      groups: { grip: 'shadowless' },
      detail: 0.5,
    });

  // The lower half of the lid is a ramp, because every harvest leaves here on wheels.
  const slope = Math.asin((FLOOR_METERS - 0.05) / RAMP_METERS);
  const deck = bench.inside({
    position: [0, FLOOR_METERS - 0.005, 0.05],
    facing: [0, -Math.sin(slope), Math.cos(slope)],
    up: [0, Math.cos(slope), Math.sin(slope)],
  });
  const ramp = new Bench(parts, deck);
  // Boards between two cheeks. Sand falls through the gaps, and wheels have worn the middle pale.
  for (const side of [-1, 1])
    ramp.add(
      'hard',
      beam([0.11, 0.085, RAMP_METERS], [side * 0.895, -0.036, RAMP_METERS / 2]),
      PALETTE.shellDark,
    );
  const boards = 4;
  const pitch = RAMP_METERS / boards;
  for (let i = 0; i < boards; i += 1)
    ramp.add('hard', beam([1.68, 0.045, pitch - 0.028], [0, -0.024, (i + 0.5) * pitch]), ({ x }) =>
      shade(PALETTE.shell, Math.abs(x) < 0.5 ? 1.25 : 1),
    );
  // The ramp lies on a bed of packed stones, which shows where the ground falls away.
  const buried = buriedMeters(footing);
  if (buried > 0)
    bench.add(
      'hard',
      softBox([1.7, buried, RAMP_METERS], [0, -buried / 2, RAMP_METERS / 2], 0),
      PALETTE.canvasSoil,
    );
  const foot = space(0, 0, RAMP_METERS + 0.02);
  const under = boxLoop(space(0, 0, RAMP_METERS / 2 + 0.05), RAMP_METERS - 0.05, 1.86, 0.18);
  contactShade(parts, under, { reachMeters: 0.2, strength: 0.72, detail: 0.25 });
  // Boots and wheels have packed the soil against its edge.
  soilLip(parts, footing, boxLoop(foot.setX(foot.x - 0.05), 0.12, 1.78, 0.05), {
    heightMeters: 0.05,
    reachMeters: 0.42,
    overlapMeters: 0.03,
    innerMeters: 0.045,
    detail: 0.35,
    seed: 3,
  });

  // The upper half is a hood. It leans down a little and sheds dust.
  const tilt = 0.1;
  const edge = [0, TOP - 0.015, 0.045] as const;
  const along = new Vector3(0, -Math.sin(tilt), Math.cos(tilt));
  const below = new Vector3(0, -Math.cos(tilt), -Math.sin(tilt));
  const lay = (geometry: BufferGeometry, drop: number): BufferGeometry =>
    place(geometry, new Vector3(...edge).addScaledVector(below, drop), [Math.PI / 2 + tilt, 0, 0]);
  bench.add('hard', lay(lid(LID_METERS, 0.09, 0), 0), PALETTE.shell);
  bench.add('lining', lay(lid(LID_METERS, 0.045, 0.09), 0.055), PALETTE.shellInside);
  const onLid = (x: number, out: number, drop: number): Vector3 =>
    new Vector3(x, edge[1], edge[2]).addScaledVector(along, out).addScaledVector(below, drop);
  for (const side of [-1, 1]) {
    const x = side * (WIDTH / 2 - 0.075);
    const to = onLid(x, 0.72, 0.075);
    // A gas strut: a dark barrel on the crate, and a bright rod under the hood.
    const from = new Vector3(x, 2.2, 0.03);
    const joint = from.clone().lerp(to, 0.55);
    bench.add('hard', rod(from, joint, 0.026, 8), PALETTE.fitting);
    bench.add('fittings', rod(joint, to, 0.013, 6), PALETTE.steel);
    for (const end of [from, to])
      bench.add('hard', beam([0.055, 0.055, 0.055], end.toArray()), PALETTE.fitting);
  }
  lampStrip(parts, bench.inside({ position: onLid(0, 0.4, 0.088), facing: below, up: along }));
}

export function addCrate(parts: PartBin, hull: Hull, footing: Footing): void {
  stage('crate', () => addShell(parts, hull, footing));
  stage('workplace', () =>
    addWorkplace(parts, {
      middle: (hull.crateFront + hull.crateBack) / 2,
      wall: CRATE_Z + WIDTH / 2,
      reel: reelOf(hull),
      buried: buriedMeters(footing),
    }),
  );
  stage('porch', () => addPorch(parts, hull, footing));
}
