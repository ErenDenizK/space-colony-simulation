import { type BufferGeometry, ExtrudeGeometry, Shape, Vector2, Vector3 } from 'three';
import type { Footing } from '../../contract';
import {
  crateShell,
  doorHole,
  grabRail,
  lampStrip,
  slattedDeck,
  type Space,
  steps,
  type WallCut,
} from '../hard-parts';
import { Bench, toSpace } from '../hard-space';
import { PALETTE } from '../palette';
import { type Paint, type PartBin, place, softBox } from '../shapes';
import { boxLoop, contactShade } from '../soft-parts';
import { hangingDoor, type Leaf } from './door';
import { addLockBack, type LockTool, lockWall } from './lock';
import { plainFoot, plainStrut } from './plain';

export interface EntranceOptions {
  /** Middle of the front lip of the crate, on the ground. */
  at: readonly [x: number, z: number];
  /** Direction the door looks in, as an angle around y. */
  heading?: number;
  width?: number;
  depth: number;
  bottom?: number;
  top?: number;
  floor?: number;
  door?: { width: number; height: number };
  /** Moves the door out of the middle of the crate. */
  doorAside?: number;
  /** How far behind the lip the door stands. */
  set?: number;
  footing: Footing;
  /** Reach of the raised half of the lid; 0 leaves it out. */
  hood?: number;
  /** The lowered half: a deck with steps, or a ramp for wheels. */
  way: 'steps' | 'ramp';
  wayDepth?: number;
  right?: readonly WallCut[];
  left?: readonly WallCut[];
  hoops?: readonly number[];
  back?: 'open' | 'closed';
  /** Sides on which a bar for the hand hangs beside the door. */
  grips?: readonly (1 | -1)[];
  paint?: Paint;
  /** Sides that stand free and get pressed fields. Without one, the crate sits in a house. */
  free?: readonly ('right' | 'left')[];
  /** What stands behind the crate where its back is free. */
  tool?: LockTool;
}

const RADIUS = 0.34;
const WALL = 0.13;

/** Half of the lid that closed the crate. It keeps the round corners of the opening. */
function lid(width: number, length: number, thickness: number, inset: number): BufferGeometry {
  const half = width / 2 - 0.04 - inset;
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
    curveSegments: 8,
  });
}

export interface Entrance {
  /** From the space of the entrance (x right, y up, z out of the front lip) to the object. */
  space: Space;
  /** The lamp under the hood. */
  lamp: Vector3;
  /** A place on the ground in front of the door that the lamp shines at. */
  target: Vector3;
  /** The leaf of the door, which the house has to hang. */
  leaf: Leaf;
}

/** The crate that every home has too: one steps on its lowered lid and stands below its raised one. */
export function entrance(parts: PartBin, options: EntranceOptions): Entrance {
  const { at, heading = 0, width = 2.7, depth, bottom = 0.18, top = 2.95, floor = 0.36 } = options;
  const { door = { width: 1.02, height: 1.91 }, doorAside = 0, set = 0.56, footing } = options;
  const { hood = 0.98, way, wayDepth = way === 'ramp' ? 1.5 : 1.0, grips = [-1, 1] } = options;
  const facing: [number, number, number] = [Math.sin(heading), 0, Math.cos(heading)];
  const space = toSpace({ position: [at[0], 0, at[1]], facing });
  const height = top - bottom;
  const middle = (top + bottom) / 2;
  const doorMiddle = floor + 0.1 + door.height / 2;
  const bench = new Bench(parts, { at: space, groups: { lining: 'porch' } });
  const size = { width, depth, bottom, top };
  const { free = [] } = options;
  const wall = lockWall(size);
  const isFree = free.length > 0;
  crateShell(parts, {
    ...bench.inside({ position: [0, middle, -depth / 2] }),
    width,
    height,
    depth,
    radius: RADIUS,
    wall: WALL,
    back: options.back ?? 'closed',
    recess: set + 0.1,
    bulkhead: {
      at: set,
      hole: doorHole(door.width, door.height).map((p) =>
        p.add(new Vector2(doorAside, doorMiddle - middle)),
      ),
    },
    right: options.right ?? (free.includes('right') ? wall.fields : []),
    left: options.left ?? (free.includes('left') ? wall.fields : []),
    hoops: options.hoops ?? (isFree ? wall.hoops : []),
    ...(options.paint && { paint: options.paint }),
  });
  bench.add(
    'hard',
    softBox([width - WALL * 2 - 0.08, 0.05, set], [0, floor - 0.025, -set / 2], 0.008),
    PALETTE.fitting,
  );
  if (isFree) addLockBack(parts, space, size, heading, options.tool);
  const leaf = hangingDoor(parts, {
    ...bench.inside({ position: [doorAside, doorMiddle, -set] }),
    ...door,
    portAt: floor + 1.5 - doorMiddle,
    detail: 0.3,
    gauge: false,
  });
  // Whoever looks in through the open door sees a small lock with a lamp, and not a bare shell.
  if ((options.back ?? 'closed') === 'closed') {
    const [near, far] = [-set - 0.12, 0.3 - depth];
    const [half, ceiling] = [width / 2 - WALL - 0.07, top - WALL - 0.08];
    const [long, high] = [near - far, ceiling - floor];
    const [z, y] = [(near + far) / 2, (ceiling + floor) / 2];
    for (const side of [-1, 1])
      bench.add('lining', softBox([0.02, high, long], [side * half, y, z], 0), PALETTE.shellInside);
    bench.add('lining', softBox([half * 2, high, 0.02], [0, y, far], 0), PALETTE.shellInside);
    bench.add('lining', softBox([half * 2, 0.02, long], [0, ceiling, z], 0), PALETTE.shellInside);
    bench.add('hard', softBox([half * 2, 0.04, long], [0, floor - 0.02, z], 0), PALETTE.fitting);
    bench.add(
      'glow',
      softBox([0.7, 0.03, 0.14], [doorAside, ceiling - 0.025, z], 0),
      PALETTE.linen,
    );
  }
  for (const side of grips)
    grabRail(
      parts,
      bench.inside({ position: [doorAside + side * (door.width / 2 + 0.25), 1.47, -set] }),
    );

  // A crate that stands higher keeps its runners, and its feet are longer.
  const lift = Math.max(0, bottom - 0.18);
  // Two runners on which it was dragged here, and feet that level it.
  for (const side of [-1, 1]) {
    bench.add(
      'hard',
      softBox(
        [0.13, 0.19, depth - 0.3],
        [side * (width / 2 - 0.36), 0.085 + lift, -depth / 2],
        0.02,
      ),
      PALETTE.fitting,
    );
    plainFoot(parts, footing, space(side * (width / 2 + 0.13), 0, -0.5), 0.46 + lift);
    bench.add(
      'hard',
      softBox([0.16, 0.1, 0.16], [side * (width / 2 + 0.07), 0.4 + lift, -0.5], 0.008),
      PALETTE.fitting,
    );
  }
  contactShade(parts, boxLoop(space(0, 0, -depth / 2), width - 0.2, depth - 0.1, 0.2, heading), {
    reachMeters: 0.45,
    strength: 0.75,
    detail: 0.3,
    steps: 3,
  });

  if (way === 'steps') {
    const deckDepth = wayDepth;
    slattedDeck(parts, {
      ...bench.inside({ position: [0, floor - 0.005, 0.03] }),
      width: width - 0.3,
      depth: deckDepth,
      innerRadius: 0.03,
      outerRadius: 0.26,
      wornAt: doorAside,
    });
    steps(parts, {
      ...bench.inside({ position: [doorAside, 0, deckDepth + 0.02] }),
      height: floor - 0.02,
      width: 1.3,
    });
    for (const side of [-1, 1])
      plainFoot(
        parts,
        footing,
        space(side * (width / 2 - 0.42), 0, deckDepth - 0.18),
        floor - 0.08,
        0.24,
      );
    contactShade(
      parts,
      boxLoop(space(0, 0, deckDepth / 2), width - 0.5, deckDepth - 0.1, 0.1, heading),
      {
        reachMeters: 0.3,
        strength: 0.6,
        detail: 0.3,
        steps: 3,
      },
    );
  } else {
    const slope = Math.asin((floor - 0.05) / wayDepth);
    const rampWidth = Math.max(door.width + 0.5, width - 0.8);
    slattedDeck(parts, {
      ...bench.inside({
        position: [0, floor - 0.005, 0.05],
        facing: [0, -Math.sin(slope), Math.cos(slope)],
        up: [0, Math.cos(slope), Math.sin(slope)],
      }),
      width: rampWidth,
      depth: wayDepth,
      innerRadius: 0.03,
      outerRadius: 0.2,
      sideRim: 0.11,
      wornAt: doorAside,
    });
    contactShade(
      parts,
      boxLoop(space(0, 0, wayDepth / 2 + 0.05), rampWidth - 0.05, wayDepth - 0.05, 0.1, heading),
      { reachMeters: 0.2, strength: 0.72, detail: 0.25, steps: 3 },
    );
  }

  const tilt = 0.1;
  const edge = [0, top - 0.015, 0.045] as const;
  const along = new Vector3(0, -Math.sin(tilt), Math.cos(tilt));
  const below = new Vector3(0, -Math.cos(tilt), -Math.sin(tilt));
  const onLid = (x: number, out: number, drop: number): Vector3 =>
    new Vector3(x, edge[1], edge[2]).addScaledVector(along, out).addScaledVector(below, drop);
  if (hood > 0) {
    const lay = (geometry: BufferGeometry, drop: number): BufferGeometry =>
      place(geometry, onLid(0, 0, drop), [Math.PI / 2 + tilt, 0, 0]);
    bench.add('hard', lay(lid(width, hood, 0.09, 0), 0), options.paint ?? PALETTE.shell);
    bench.add('lining', lay(lid(width, hood, 0.045, 0.09), 0.055), PALETTE.shellInside);
    for (const side of [-1, 1]) {
      const x = side * (width / 2 - 0.075);
      const end = onLid(x, hood * 0.73, 0.075);
      plainStrut(parts, space(x, top - 0.75, 0.02), space(end.x, end.y, end.z));
    }
  }
  const lampOut = hood > 0 ? hood * 0.42 : -0.3;
  const lampPlace = hood > 0 ? onLid(0, lampOut, 0.088) : new Vector3(0, top - WALL - 0.01, -0.28);
  lampStrip(parts, bench.inside({ position: lampPlace, facing: below, up: along }));
  return {
    space,
    leaf,
    lamp: space(lampPlace.x, lampPlace.y - 0.08, lampPlace.z),
    target: space(0, 0.3, -set * 0.2),
  };
}
