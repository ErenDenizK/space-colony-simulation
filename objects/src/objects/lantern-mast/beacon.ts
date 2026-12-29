/**
 * The light at the outer corner of a raft. Two bamboo poles, bound over each other, are as high as a
 * house, so three ropes hold them. The lantern goes up and down on a line, because nobody climbs that.
 */
import { type Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  cleat,
  cleatHitch,
  oldSteel,
  SEA,
  seaworn,
  type SeaPlace,
  smooth,
  tube,
} from '../../kit/sea';
import { button, gridSurface, orientOutward, type PartBin, rod, softBox } from '../../kit/shapes';
import { arc, boltHead, hole, plate, type Upright, v3 } from '../raft-link/forms';
import { boundUpright } from './lamp';
import { addBamboo, addLantern, HOOD_TOP, LANTERN_FOOT } from './lantern';

type Spot = readonly [x: number, y: number, z: number];

/**
 * Middle of each light. All windows of the town are of one color, so two lights that stand one above the
 * other are the sign for home.
 */
export const BEACON_LIGHTS: readonly [high: Spot, low: Spot] = [
  [0, 5.14, 0.66],
  [0, 4.1, 0.66],
];
const SIZE = 1.45;
const UP = v3(0, 1, 0);
const LOWER = { radius: 0.05, top: 3.3 };
/** The upper pole stands before the lower one. */
const UPPER = { radius: 0.042, z: 0.092, from: 2.55, top: 5.86 };
const HOUNDS = 4.62;
/**
 * Where the stays end: on the beams of both sides that meet in this corner, inside of the rail, and on
 * the deck behind.
 */
export const ANCHORS: readonly Vector3[] = [
  v3(-1.3, 0.1, 0.17),
  v3(1.3, 0.1, 0.17),
  v3(0, 0, -2.05),
];

/** Two cheeks with a pin, so that the mast can be laid down on the deck. */
function addFoot(parts: PartBin, place: SeaPlace): void {
  const metal = seaworn(SEA.magnesium, place);
  parts.add('cast', softBox([0.44, 0.03, 0.4], [0, 0.012, 0], 0.0095), metal);
  const outline: Upright[] = [
    [-0.16, 0.02],
    [0.16, 0.02],
    [0.1, 0.16],
    [0.075, 0.5],
    ...arc([0, 0.66], 0.075, 0.2, Math.PI - 0.2, 6),
    [-0.075, 0.5],
    [-0.1, 0.16],
  ];
  for (const side of [-1, 1]) {
    const x = side * (LOWER.radius + 0.021);
    parts.add(
      'cast',
      plate(outline, { x, thick: 0.036, holes: [hole([0, 0.34], [0.034, 0.1], 10)] }),
      metal,
    );
    for (const z of [-0.14, 0.14])
      parts.add('steel', boltHead(v3(side * 0.165, 0.026, z), UP, 0.018), oldSteel);
  }
  const pin = (x: number): Vector3 => v3(x, 0.66, 0);
  parts.add('steel', rod(pin(-0.12), pin(0.12), 0.02, 8), oldSteel);
  parts.add('steel', button(pin(0.1), v3(1, 0, 0), 0.034, 0.024, 6), oldSteel);
  parts.add('steel', button(pin(-0.1), v3(-1, 0, 0), 0.034, 0.018, 6), oldSteel);
  // Rope around both cheeks keeps the foot from kicking out.
  boundUpright(parts, [0, 0.2, 0], [LOWER.radius + 0.04, 0.104], {
    turns: 4,
    thick: 0.03,
    color: SEA.rope,
  });
}

function addPoles(parts: PartBin): void {
  const color = blend(SEA.bamboo, SEA.oldBamboo, 0.7);
  addBamboo(parts, v3(0, 0.03, 0), v3(0, LOWER.top, 0), {
    radius: LOWER.radius,
    joint: 0.4,
    color,
  });
  addBamboo(parts, v3(0, UPPER.from, UPPER.z), v3(0, UPPER.top, UPPER.z), {
    radius: UPPER.radius,
    joint: 0.44,
    color: blend(SEA.bamboo, SEA.oldBamboo, 0.35),
  });
  const deep = (LOWER.radius + UPPER.radius + UPPER.z) / 2;
  for (const y of [UPPER.from + 0.12, 2.94, LOWER.top - 0.1])
    boundUpright(parts, [0, y, UPPER.z / 2 - 0.004], [LOWER.radius, deep], {
      turns: 5,
      thick: 0.027,
      color: SEA.rope,
    });
}

/** An eye on a foot, cast in one piece. */
function addEye(parts: PartBin, at: Vector3, toward: Vector3, place: SeaPlace): Vector3 {
  const metal = seaworn(SEA.magnesium, place);
  const level = Math.atan2(toward.x, toward.z);
  const foot = softBox([0.15, 0.022, 0.2], [0, 0.009, 0], 0).rotateY(level);
  parts.add('cast', foot.translate(...at.toArray()), metal);
  const across = v3(Math.cos(level), 0, -Math.sin(level));
  const along = v3(Math.sin(level), 0, Math.cos(level));
  const ring = Array.from({ length: 11 }, (_, i) => {
    const angle = (i / 10) * Math.PI * 1.36 - Math.PI * 0.18;
    return at
      .clone()
      .addScaledVector(along, Math.cos(angle) * 0.042)
      .addScaledVector(UP, 0.05 + Math.sin(angle) * 0.045);
  });
  parts.add('cast', tube(ring, 0.014, 6), metal);
  for (const side of [-1, 1])
    parts.add(
      'steel',
      boltHead(
        at
          .clone()
          .addScaledVector(across, side * 0.05)
          .addScaledVector(along, side * 0.065)
          .setY(at.y + 0.02),
        UP,
        0.013,
      ),
      oldSteel,
    );
  return at.clone().setY(at.y + 0.085);
}

/** A stay: rope to a block of wood, and thin line back and forth from there, which sets it taut. */
function addStay(parts: PartBin, anchor: Vector3, place: SeaPlace, color: Color): void {
  const head = v3(0, HOUNDS, UPPER.z);
  const eye = addEye(parts, anchor, head.clone().sub(anchor), place);
  const way = head.clone().sub(eye).normalize();
  const block = eye.clone().addScaledVector(way, 0.42);
  const aside = way.clone().cross(UP).normalize();
  const top = head.clone().addScaledVector(way, -0.05).add(aside.clone().multiplyScalar(0));
  parts.add('rope', tube([block, top], 0.0135, 6), color);
  parts.add(
    'wood',
    button(block.clone().addScaledVector(way, -0.045), way, 0.034, 0.09, 8),
    shade(PALETTE.woodDark, 0.9),
  );
  for (const k of [-1, 0, 1]) {
    const shift = aside.clone().multiplyScalar(k * 0.017);
    parts.add(
      'rope',
      tube(
        [
          eye.clone().addScaledVector(shift, 0.6),
          block.clone().add(shift).addScaledVector(way, -0.02),
        ],
        0.0065,
        4,
      ),
      shade(color, 0.85),
    );
  }
}

const [HIGH, LOW] = BEACON_LIGHTS;
/** Height of the end of the arm. */
const HOOK = HIGH[1] + HOOD_TOP * SIZE + 0.1;

/** The arm over which the line of the lanterns runs, and the ball that shows the corner by day. */
function addHead(parts: PartBin, place: SeaPlace): void {
  const metal = seaworn(SEA.magnesium, place);
  const z = HIGH[2];
  const start = UPPER.z + UPPER.radius;
  // It holds the lanterns so far off that they clear the mast when the raft rolls.
  const arm = smooth(
    [
      v3(0, HOOK - 0.2, start),
      v3(0, HOOK - 0.03, start + 0.09),
      v3(0, HOOK + 0.06, start + 0.26),
      v3(0, HOOK + 0.06, z),
    ],
    4,
  );
  parts.add(
    'cast',
    tube(arm, (t) => 0.027 - 0.008 * t, 8),
    metal,
  );
  const [low, high] = [v3(0, HOOK - 0.55, start + 0.014), v3(0, HOOK + 0.11, start + 0.014)];
  parts.add('cast', rod(low, high, 0.018, 7), metal);
  // A brace takes the weight of both lanterns down to the pole.
  parts.add('cast', rod(v3(0, HOOK - 0.5, start), v3(0, HOOK + 0.045, z - 0.2), 0.013, 6), metal);
  for (const at of [HOOK - 0.47, HOOK + 0.04])
    boundUpright(parts, [0, at, UPPER.z + 0.014], [UPPER.radius, UPPER.radius + 0.018], {
      turns: 4,
      thick: 0.02,
      color: SEA.rope,
    });
  // The wheel for the line, between two small cheeks.
  const wheel = button(v3(-0.013, HOOK + 0.045, z), v3(1, 0, 0), 0.04, 0.026, 12);
  parts.add('wood', wheel, shade(PALETTE.woodDark, 0.8));
  for (const side of [-1, 1])
    parts.add(
      'cast',
      plate(
        [
          [z - 0.05, HOOK + 0.02],
          [z + 0.03, HOOK + 0.02],
          [z + 0.03, HOOK + 0.075],
          [z - 0.05, HOOK + 0.09],
        ],
        { x: side * 0.022, thick: 0.012, bevel: 0.003 },
      ),
      metal,
    );
  addBall(parts);
}

/** A ball of cloth over hoops of bamboo. By day it says what the light says by night. */
function addBall(parts: PartBin): void {
  const [rows, sides, radius] = [8, 18, 0.21];
  const center = v3(0, UPPER.top + 0.13, UPPER.z);
  const at = (row: number, turn: number, out = 0): Vector3 => {
    const angle = (row / rows) * Math.PI;
    // Between two hoops the cloth lies a little flatter.
    const wide = Math.sin(angle) * (radius + out) * (0.965 + 0.035 * Math.cos(turn * 6));
    return center
      .clone()
      .add(v3(Math.cos(turn) * wide, Math.cos(angle) * (radius + out), Math.sin(turn) * wide));
  };
  const lines = Array.from({ length: rows + 1 }, (_, row) =>
    Array.from({ length: sides }, (_, i) => at(row, (i / sides) * Math.PI * 2)),
  );
  parts.add(
    'cloth',
    orientOutward(gridSurface(lines, { closed: true })),
    shade(PALETTE.clay, 0.95),
  );
  for (let k = 0; k < 6; k += 1) {
    const hoop = Array.from({ length: 9 }, (_, i) =>
      at(0.6 + (i / 8) * 6.8, (k / 6) * Math.PI * 2),
    );
    parts.add('wood', tube(hoop, 0.008, 4), shade(SEA.bamboo, 0.8));
  }
}

/**
 * The line of the lanterns: up from the cleat, over the wheel, down through both lanterns and a ring on
 * the deck, and back. It is tight all around, so nothing on it can swing against the mast.
 */
function addHalyard(parts: PartBin, place: SeaPlace): void {
  const [, , z] = HIGH;
  const front = LOWER.radius;
  const where = { position: v3(0, 1.16, front - 0.004), along: UP, up: v3(0, 0, 1), length: 0.24 };
  cleat(parts, where, seaworn(SEA.magnesium, place));
  boundUpright(parts, [0, 1.16, 0], [LOWER.radius, LOWER.radius + 0.022], {
    turns: 3,
    thick: 0.014,
    color: SEA.oldRope,
  });
  const line = 0.0085;
  const from = v3(0.012, 1.4, front + 0.05);
  const ring = addEye(parts, v3(0, 0, z), v3(0, 0, 1), place);
  const foot = ([x, y]: Spot): Vector3 => v3(x, y - (LANTERN_FOOT - 0.01) * SIZE, z);
  const eye = ([x, y]: Spot): Vector3 => v3(x, y + HOOD_TOP * SIZE + 0.04, z);
  const runs = [
    [v3(0.012, HOOK + 0.045, z - 0.048), from],
    [v3(0, HOOK + 0.05, z + 0.046), eye(HIGH)],
    [foot(HIGH), eye(LOW)],
    [foot(LOW), ring],
    [ring, v3(-0.012, 1.02, front + 0.02)],
  ];
  for (const run of runs) parts.add('rope', tube(run, line, 5), SEA.rope);
  parts.add('rope', tube(cleatHitch(where, line, from), line, 5), SEA.rope);
  // The rest of the line hangs in long loops from the upper horn.
  for (const [i, drop] of [0.5, 0.56, 0.47].entries()) {
    const wide = 0.05 + 0.012 * i;
    const deep = front + 0.05 + i * 0.014;
    const loop = [
      v3(0.004, 1.25, deep),
      v3(wide, 1.12, deep),
      v3(wide * 1.05, 1.25 - drop * 0.75, deep),
      v3(0, 1.25 - drop, deep),
      v3(-wide * 1.05, 1.25 - drop * 0.75, deep),
      v3(-wide, 1.12, deep),
      v3(-0.004, 1.25, deep),
    ];
    parts.add('rope', tube(smooth(loop, 3), line, 5), shade(SEA.rope, 1 - 0.08 * i));
  }
}

export function addBeacon(parts: PartBin, place: SeaPlace): void {
  addFoot(parts, place);
  addPoles(parts);
  boundUpright(parts, [0, HOUNDS, UPPER.z], [UPPER.radius, UPPER.radius], {
    turns: 5,
    thick: 0.03,
    color: SEA.oldRope,
  });
  for (const anchor of ANCHORS) addStay(parts, anchor, place, SEA.oldRope);
  addHead(parts, place);
  addHalyard(parts, place);
  for (const at of BEACON_LIGHTS)
    addLantern(parts, { center: v3(...at), size: SIZE, bars: 4 }, place);
}
