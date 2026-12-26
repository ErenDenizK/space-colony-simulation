import { type BufferGeometry, ExtrudeGeometry, Shape, Vector2, Vector3 } from 'three';
import type { Footing } from '../../contract';
import {
  crateShell,
  doorHole,
  gasStrut,
  grabRail,
  hinge,
  hoseReel,
  jackFoot,
  lampStrip,
  pressureDoor,
  type Space,
  slattedDeck,
} from '../../kit/hard-parts';
import { Bench, toSpace } from '../../kit/hard-space';
import { PALETTE } from '../../kit/palette';
import { type PartBin, place, softBox, stage } from '../../kit/shapes';
import { boxLoop, contactShade, soilLip } from '../../kit/soft-parts';
import { CRATE_DEPTH_METERS, type Hull } from './form';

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
    bevelSegments: 2,
    curveSegments: 10,
  });
}

/** Space of the open end: x to the right of somebody who stands before it, y up, z toward them. */
export const portal = (hull: Hull): Space =>
  toSpace({ position: [hull.crateFront, 0, CRATE_Z], facing: [1, 0, 0] });

export const doorLamp = (hull: Hull): Vector3 => portal(hull)(0, TOP - 0.16, 0.42);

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
    back: 'open',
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
  });
  // The hose hangs in the pressed field on the sunny side, where one fills the cans.
  hoseReel(parts, {
    at: { position: [middle.x - 0.14, 1.62, CRATE_Z + WIDTH / 2 - 0.07], facing: [0, 0, 1] },
    radius: 0.3,
    tail: 0.62,
    detail: 0.5,
  });
  // It was dragged here on two runners, and then leveled.
  const length = CRATE_DEPTH_METERS - 0.3;
  for (const side of [-1, 1])
    parts.add(
      'hard',
      softBox([length, 0.19, 0.13], [middle.x, 0.085, CRATE_Z + side * (WIDTH / 2 - 0.36)], 0.02),
      PALETTE.fitting,
    );
  for (const end of [-1, 1])
    parts.add(
      'hard',
      softBox(
        [0.13, 0.17, WIDTH - 0.72],
        [middle.x + end * (length / 2 - 0.08), 0.095, CRATE_Z],
        0.02,
      ),
      PALETTE.fitting,
    );
  contactShade(
    parts,
    boxLoop(new Vector3(middle.x, 0, CRATE_Z), CRATE_DEPTH_METERS - 0.1, WIDTH - 0.3, 0.2),
    { reachMeters: 0.42, strength: 0.75, detail: 0.25 },
  );
  for (const side of [-1, 1])
    jackFoot(parts, {
      at: {
        position: [middle.x + 0.6, 0, CRATE_Z + side * (WIDTH / 2 + 0.125)],
        facing: [0, 0, side],
      },
      height: 0.43,
      bracketTo: 0.093,
      footing,
      // One foot stands behind the crate.
      detail: side === 1 ? 0.5 : 0.25,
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
  pressureDoor(parts, {
    ...bench.inside({ position: [0, DOOR_MIDDLE, wall] }),
    portAt: FLOOR_METERS + 1.5 - DOOR_MIDDLE,
    detail: 0.5,
  });
  for (const side of [-1, 1])
    grabRail(parts, {
      ...bench.inside({ position: [side * (DOOR.width / 2 + 0.25), 1.47, wall] }),
      groups: { grip: 'shadowless' },
    });

  // The lower half of the lid is a ramp, because every harvest leaves here on wheels.
  const slope = Math.asin((FLOOR_METERS - 0.05) / RAMP_METERS);
  const deck = bench.inside({
    position: [0, FLOOR_METERS - 0.005, 0.05],
    facing: [0, -Math.sin(slope), Math.cos(slope)],
    up: [0, Math.cos(slope), Math.sin(slope)],
  });
  slattedDeck(parts, {
    ...deck,
    width: 1.9,
    depth: RAMP_METERS,
    innerRadius: 0.03,
    outerRadius: 0.2,
    sideRim: 0.11,
    wornAt: 0,
  });
  const foot = space(0, 0, RAMP_METERS + 0.02);
  const under = boxLoop(space(0, 0, RAMP_METERS / 2 + 0.05), RAMP_METERS - 0.05, 1.86, 0.18);
  contactShade(parts, under, { reachMeters: 0.2, strength: 0.72, detail: 0.25 });
  // Boots and wheels have packed the soil against its edge.
  soilLip(parts, footing, boxLoop(foot.setX(foot.x - 0.05), 0.12, 1.78, 0.05), {
    heightMeters: 0.05,
    reachMeters: 0.42,
    overlapMeters: 0.03,
    innerMeters: 0.045,
    detail: 0.5,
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
    gasStrut(parts, {
      ...bench.inside({ position: [0, 0, 0] }),
      from: [x, 2.2, 0],
      fromFacing: [0, 0, 1],
      to,
      toFacing: below,
    });
    hinge(parts, {
      ...bench.inside({ position: [side * 0.62, TOP - 0.02, 0], up: [1, 0, 0] }),
      height: 0.32,
      leafReach: 0,
      frameReach: 0,
    });
  }
  lampStrip(parts, bench.inside({ position: onLid(0, 0.4, 0.088), facing: below, up: along }));
}

export function addCrate(parts: PartBin, hull: Hull, footing: Footing): void {
  stage('crate', () => addShell(parts, hull, footing));
  stage('porch', () => addPorch(parts, hull, footing));
}
