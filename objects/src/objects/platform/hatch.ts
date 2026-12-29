import { Vector3 } from 'three';
import { stud } from '../../kit/hard-space';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  loftLoops,
  type PartBin,
  profileRing,
  rod,
  rope,
  roundedRectangle,
} from '../../kit/shapes';
import { cutBox, type Plan } from './form';

const UP = new Vector3(0, 1, 0);

/** Height of the boards, a finger's width below the painted beams. */
export const BOARDS_Y = -0.012;
export const LEAF = { x: 0.84, z: 1.04, radius: 0.16 };
/** Where the leaf ends, and how far below the boards the frame steps back to hold the seal. */
const GAP = 0.02;
const REBATE = -0.05;
const CORNER_STEPS = 10;

/** Between the first two joists, clear of the place where houses stand, over the middle room. */
export const hatchCenter = (plan: Plan): { x: number; z: number } => ({
  x: plan.strapXs[0]! + 0.7,
  z: BOARD_PITCH,
});
/** Pitch of the boards between the lashing beams. The opening takes away whole boards. */
const BOARD_PITCH = 5.18 / 19;
export const HATCH_CUT = { x: 1.18, z: BOARD_PITCH * 5 };

/** A leaf in a frame that is let into the floor. Everything is flush, so a crate rolls over it. */
export function addHatch(parts: PartBin, plan: Plan): void {
  const center = hatchCenter(plan);
  const at = (a: number, b: number, c: number): Vector3 =>
    new Vector3(center.x + a, c, center.z - b);
  const loop = (width: number, height: number, radius: number, y: number, dx = 0): Vector3[] =>
    roundedRectangle(width, height, radius, CORNER_STEPS).map((p) => at(p.x + dx, p.y, y));
  const wood = shade(blend(PALETTE.canvasSoil, PALETTE.ballast, 0.35), 0.98);
  const frame = { x: HATCH_CUT.x - 0.02, z: HATCH_CUT.z - 0.02, radius: 0.25 };
  // The boards are cut round to the frame.
  parts.add(
    'hard',
    loftLoops(
      [
        loop(HATCH_CUT.x, HATCH_CUT.z, 0.001, BOARDS_Y),
        loop(frame.x + 0.012, frame.z + 0.012, frame.radius, BOARDS_Y),
      ],
      { orient: false },
    ),
    wood,
  );
  // A rubber bed below the frame keeps the light of the shaft out of the joints.
  parts.add(
    'hard',
    loftLoops(
      [
        loop(HATCH_CUT.x + 0.08, HATCH_CUT.z + 0.08, 0.001, -0.052),
        loop(frame.x - 0.004, frame.z - 0.004, frame.radius, -0.052),
      ],
      { orient: false },
    ),
    PALETTE.rubber,
  );
  const shape = { width: LEAF.x, height: LEAF.z, radius: LEAF.radius, cornerSteps: CORNER_STEPS };
  // The opening of the frame is a little wider than the leaf.
  const hole = [LEAF.x + GAP * 2, LEAF.z + GAP * 2, LEAF.radius + GAP] as const;
  parts.add(
    'hard',
    loftLoops(
      [
        loop(frame.x, frame.z, frame.radius, -0.06),
        loop(frame.x, frame.z, frame.radius, -0.01),
        loop(frame.x - 0.016, frame.z - 0.016, frame.radius - 0.008, -0.002),
        loop(hole[0] + 0.02, hole[1] + 0.02, hole[2] + 0.01, -0.002),
        loop(...hole, -0.012),
        loop(...hole, REBATE),
      ],
      { orient: false },
    ),
    (_position, normal) => shade(PALETTE.shell, normal.y > 0.3 && normal.y < 0.95 ? 1.5 : 1),
  );
  // The seal swells up in the gap. No light passes it.
  parts.add(
    'hard',
    profileRing(
      shape,
      [
        [GAP + 0.002, -0.034],
        [GAP * 0.7, -0.026],
        [GAP * 0.3, -0.026],
        [-0.002, -0.034],
      ],
      at,
      { orient: false },
    ),
    PALETTE.rubber,
  );
  const port = 0.3;
  const portX = -0.06;
  const ring = (grow: number, y: number): Vector3[] =>
    loop(port + grow * 2, port + grow * 2, port / 2 + grow, y, portX);
  parts.add(
    'hard',
    loftLoops(
      [
        loop(LEAF.x, LEAF.z, LEAF.radius, REBATE),
        loop(LEAF.x, LEAF.z, LEAF.radius, -0.012),
        loop(LEAF.x - 0.02, LEAF.z - 0.02, LEAF.radius - 0.01, -0.003),
        loop(LEAF.x - 0.15, LEAF.z - 0.15, LEAF.radius - 0.05, -0.003),
        loop(LEAF.x - 0.18, LEAF.z - 0.18, LEAF.radius - 0.06, -0.018),
        ring(0.06, -0.018),
      ],
      { orient: false },
    ),
    (_position, normal) =>
      shade(PALETTE.shell, normal.y > 0.3 && normal.y < 0.95 ? 1.5 : normal.y > 0.95 ? 1.12 : 0.7),
  );
  // Ring, dark seal, glass, and a tube through the leaf: the port of a door, laid flat.
  parts.add(
    'hard',
    loftLoops([ring(0.062, -0.02), ring(0.06, -0.008), ring(0.052, -0.001), ring(0.012, -0.001)], {
      orient: false,
    }),
    (_position, normal) => shade(PALETTE.fitting, normal.y > 0.3 && normal.y < 0.95 ? 1.9 : 1.1),
  );
  parts.add(
    'hard',
    loftLoops([ring(0.012, -0.001), ring(0.004, -0.01), ring(-0.004, -0.018)], { orient: false }),
    PALETTE.rubber,
  );
  parts.add('glass', loftLoops([ring(0, -0.016)], { capEnd: true }), PALETTE.linen);
  parts.add(
    'room',
    loftLoops([ring(-0.004, -0.018), ring(-0.004, -0.09), ring(0.02, -0.11)], { orient: false }),
    PALETTE.shellInside,
  );
  for (let i = 0; i < 6; i += 1) {
    const angle = ((i + 0.5) / 6) * Math.PI * 2;
    parts.add(
      'fittings',
      stud(
        at(portX + Math.cos(angle) * 0.182, Math.sin(angle) * 0.182, -0.001),
        UP,
        0.009,
        0.005,
        6,
      ),
      PALETTE.steel,
    );
  }
  // Two hinges on the side of the masts, so that the open leaf stands with its back to the wind.
  for (const side of [-1, 1]) {
    const z = center.z + side * 0.3;
    const x = center.x - LEAF.x / 2 - GAP / 2;
    parts.add('hard', cutBox([0.2, 0.012, 0.13], [x, 0.003, z], 0.005), PALETTE.fitting);
    parts.add(
      'fittings',
      rod(new Vector3(x, 0.006, z - 0.09), new Vector3(x, 0.006, z + 0.09), 0.015, 14),
      PALETTE.steel,
    );
    for (const dx of [-0.066, 0.066])
      for (const dz of [-0.038, 0.038])
        parts.add(
          'fittings',
          stud(new Vector3(x + dx, 0.008, z + dz), UP, 0.011, 0.006, 6),
          PALETTE.steel,
        );
  }
  addPull(parts, at(LEAF.x / 2 - 0.15, 0, 0));
}

/** An ochre bar over a dished pocket: the hand goes under it, the boot goes over it. */
function addPull(parts: PartBin, at: Vector3): void {
  const pocket = { width: 0.1, height: 0.34, radius: 0.05, cornerSteps: 8 };
  parts.add(
    'hard',
    profileRing(
      pocket,
      [
        [0.014, -0.0165],
        [0.004, -0.0155],
        [-0.004, -0.02],
        [-0.016, -0.045],
      ],
      (a, b, c) => new Vector3(at.x + a, c, at.z - b),
      { capEnd: true, orient: false },
    ),
    (p) => shade(PALETTE.shellDark, p.y > -0.03 ? 1.5 : 0.7),
  );
  parts.add(
    'hard',
    rope(
      [-0.165, -0.15, -0.12, -0.06, 0, 0.06, 0.12, 0.15, 0.165].map((dz) => {
        const end = Math.max(0, (Math.abs(dz) - 0.12) / 0.045);
        return new Vector3(at.x, -0.001 - 0.024 * end ** 2, at.z + dz);
      }),
      0.014,
      10,
    ),
    PALETTE.accent,
  );
}

/** The collar that joins deck and crate, and the ladder that stands in the room below it. */
export function addHatchWell(parts: PartBin, plan: Plan, crateTop: number, floor: number): void {
  const center = hatchCenter(plan);
  const at = (a: number, b: number, c: number): Vector3 =>
    new Vector3(center.x + a, c, center.z - b);
  parts.add(
    'under',
    profileRing(
      { width: LEAF.x + 0.2, height: LEAF.z + 0.2, radius: LEAF.radius + 0.1, cornerSteps: 8 },
      [
        [0, -0.28],
        [0, crateTop + 0.16],
        [0.035, crateTop + 0.15],
        [0.035, crateTop + 0.11],
        [0, crateTop + 0.1],
        [0.02, crateTop + 0.07],
        [0.08, crateTop + 0.055],
        [0.08, crateTop - 0.02],
      ],
      at,
      { orient: false },
    ),
    PALETTE.fitting,
  );
  // The shaft below the port: pale walls that catch the light of the room, and its floor far below.
  parts.add(
    'room',
    profileRing(
      { width: LEAF.x + 0.12, height: LEAF.z + 0.12, radius: LEAF.radius + 0.06, cornerSteps: 6 },
      [
        [0, REBATE - 0.002],
        [0, crateTop + 0.02],
      ],
      at,
      { capEnd: true, orient: false },
    ),
    (p) => (p.y < crateTop + 0.03 ? PALETTE.woodDark : PALETTE.lining),
  );
  const x = center.x - 0.12;
  const [low, high] = [center.z - 0.22, center.z + 0.22];
  for (const z of [low, high])
    parts.add(
      'room',
      rod(new Vector3(x, floor, z), new Vector3(x, REBATE - 0.08, z), 0.024, 10),
      PALETTE.steel,
    );
  for (let y = floor + 0.3; y < REBATE - 0.1; y += 0.28)
    parts.add(
      'room',
      rod(new Vector3(x, y, low), new Vector3(x, y, high), 0.018, 8),
      PALETTE.accent,
    );
}
