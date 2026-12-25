import { type Color, ExtrudeGeometry, type BufferGeometry, Shape, Vector2, Vector3 } from 'three';
import {
  allIn,
  bottle,
  crateShell,
  doorHole,
  gasStrut,
  grabRail,
  hinge,
  hoseReel,
  jackFoot,
  lampStrip,
  pressureDoor,
  radiator,
  slattedDeck,
  steps,
} from '../../kit/hard-parts';
import {
  button,
  gridSurface,
  lerp,
  orientOutward,
  type Paint,
  type PartBin,
  place,
  profileRing,
  rod,
  rope,
  smoothstep,
  softBox,
  turned,
  webbing,
} from '../../kit/shapes';
import { boxLoop, contactShade, soilLip } from '../../kit/soft-parts';
import type { House, Traits } from './traits';
import { blend, PALETTE, shade } from '../../kit/palette';

/**
 * The crate is the only hard volume. It carried the folded house, and it stays as the airlock.
 * It is one bent shell, open at the front like a trunk: its lid split into a deck and a hood.
 */
export const CRATE = { left: 3.2, right: 5.78, back: -1.98, front: 1.98, bottom: 0.18, top: 3.1 };
const WIDTH = CRATE.right - CRATE.left;
const HEIGHT = CRATE.top - CRATE.bottom;
const MIDDLE = new Vector3(
  (CRATE.left + CRATE.right) / 2,
  (CRATE.bottom + CRATE.top) / 2,
  (CRATE.back + CRATE.front) / 2,
);
const CORNER_RADIUS = 0.34;
const WALL = 0.13;
const FLOOR = 0.36;
const DOOR = { x: MIDDLE.x, width: 1.02, height: 1.91, z: 1.28 };
const DOOR_MIDDLE = FLOOR + 0.1 + DOOR.height / 2;
const EYE_METERS = FLOOR + 1.5;

const HATCH = { y: 1.3, z: 0, width: 1.36, height: 1.16, radius: 0.18 };
/** Width of the hatch frame around its opening. */
const HATCH_FRAME = 0.085;
/** The two lashing hoops run along the edges of the hatch frame, so they and the hatch share lines. */
const HOOP_HALF_WIDTH = 0.06;
export const HOOP_METERS = HATCH.width / 2 + HATCH_FRAME + HOOP_HALF_WIDTH;
/** The lashing rings sit at the height of the upper edge of the hatch frame. */
export const LASHING_METERS = HATCH.y + HATCH.height / 2 + HATCH_FRAME;

/**
 * The field behind the hatch is pressed in, as high as the hatch frame. There the lines of the
 * settlement come in, clear of everything that swings or gets carried past.
 */
const FIELD_GAP = 0.16;
const FIELD = {
  width: CRATE.front - 0.13 - 0.1 - (HOOP_METERS + HOOP_HALF_WIDTH + FIELD_GAP / 2),
  height: HATCH.height + HATCH_FRAME * 2,
  radius: 0.16,
};
const FIELD_Z = HOOP_METERS + HOOP_HALF_WIDTH + FIELD_GAP / 2 + FIELD.width / 2;

/** Paint goes first where boots and boxes knock: on rims and bevels. */
const wornPaint =
  (color: Color, wear: number) =>
  (_position: Vector3, normal: Vector3): Color => {
    const isBevel = Math.min(Math.abs(normal.z), Math.hypot(normal.x, normal.y)) > 0.3;
    return isBevel ? blend(color, PALETTE.steel, lerp(0.12, 0.62, wear)) : color;
  };

function addShell(house: House): void {
  const { parts, traits } = house;
  const field = { ...FIELD, y: HATCH.y - MIDDLE.y, isField: true };
  crateShell(parts, {
    at: { position: MIDDLE },
    groups: { lining: 'porch' },
    width: WIDTH,
    height: HEIGHT,
    depth: CRATE.front - CRATE.back,
    radius: CORNER_RADIUS,
    wall: WALL,
    recess: CRATE.front - DOOR.z + 0.1,
    bulkhead: {
      at: CRATE.front - DOOR.z,
      hole: doorHole(DOOR.width, DOOR.height).map((p) =>
        p.add(new Vector2(DOOR.x - MIDDLE.x, DOOR_MIDDLE - MIDDLE.y)),
      ),
    },
    right: [
      { ...HATCH, y: HATCH.y - MIDDLE.y },
      { ...field, z: -FIELD_Z },
      { ...field, z: FIELD_Z },
    ],
    rimPaint: wornPaint(PALETTE.shellDark, traits.wear),
    // The crate stands on the lower ends of its two hoops.
    hoops: [-HOOP_METERS, HOOP_METERS],
    hoopHalfWidth: HOOP_HALF_WIDTH,
  });
  for (const z of [-HOOP_METERS, HOOP_METERS]) {
    const at = new Vector3(CRATE.right + 0.03, LASHING_METERS + 0.06, z);
    const eye = Array.from({ length: 24 }, (_, i) => {
      const angle = (i / 24) * Math.PI * 2;
      return new Vector3(
        at.x + 0.03,
        LASHING_METERS - 0.025 + Math.cos(angle) * 0.05,
        z + Math.sin(angle) * 0.05,
      );
    });
    parts.add('fittings', rope(eye, 0.012, 8, true), PALETTE.steel);
    parts.add(
      'hard',
      softBox([0.05, 0.07, 0.09], [at.x + 0.012, LASHING_METERS - 0.08, z], 0.016, [0, 0, 0], 1),
      PALETTE.fitting,
    );
  }
  addSkid(house);
}

/**
 * The crate was dragged into place on a skid and then leveled. The skid carries it clear of the
 * sand, and a screw foot on each hoop takes the slope out of the ground.
 */
function addSkid({ parts, footing, ground: { heightAt } }: House): void {
  const [left, right] = [CRATE.left + 0.16, CRATE.right - 0.2];
  const edge = CRATE.front - 0.2;
  const y = 0.115;
  for (const side of [-1, 1])
    parts.add(
      'hard',
      softBox([right - left, 0.17, 0.12], [(left + right) / 2, y, side * edge], 0.02),
      PALETTE.fitting,
    );
  for (const x of [left + 0.06, right - 0.06])
    parts.add('hard', softBox([0.12, 0.17, edge * 2], [x, y, 0], 0.02), PALETTE.fitting);
  const corners = [
    [left, edge],
    [right, edge],
    [right, -edge],
    [left, -edge],
  ].map(([x, z]) => new Vector3(x, 0, z));
  contactShade(parts, corners, {
    reachMeters: 0.45,
    strength: 0.72,
    groundAt: heightAt,
    detail: 0.4,
    steps: 4,
  });
  for (const z of [-HOOP_METERS, HOOP_METERS]) {
    const x = CRATE.right + 0.125;
    const ground = heightAt(x, z);
    jackFoot(parts, {
      at: { position: [x, ground, z], facing: [1, 0, 0] },
      height: 0.43 - ground,
      bracketTo: 0.093,
      detail: 0.3,
      footing,
    });
  }
}

/** Light for the service bay sits at its opening and shines in on the bottles. */
export const BAY_LAMP = new Vector3(CRATE.right + 0.12, HATCH.y + HATCH.height / 2 - 0.02, HATCH.z);

/** The service hatch: air bottles behind the shell, open where people work on them. */
function addServiceBay(parts: PartBin): void {
  const face = CRATE.right;
  const center = new Vector3(face, HATCH.y, HATCH.z);
  const size = { ...HATCH, cornerSteps: 14 };
  const toSpace = (x: number, y: number, z: number): Vector3 =>
    new Vector3(center.x + z, center.y + y, center.z - x);
  parts.add(
    'bay',
    profileRing(
      size,
      [
        [HATCH_FRAME, 0],
        [HATCH_FRAME - 0.01, 0.028],
        [0.02, 0.024],
        [0, 0.004],
      ],
      toSpace,
      { orient: false },
    ),
    PALETTE.shellDark,
  );
  parts.add(
    'bay',
    profileRing(
      size,
      [
        [0, 0.004],
        [-0.02, -0.3],
        [-0.05, -0.33],
      ],
      toSpace,
      { capEnd: true, orient: false },
    ),
    shade(PALETTE.shellInside, 0.8),
  );
  // Two bottles, one for each gas, and the hose that fills them where the third one stood.
  const inBay = allIn('bay');
  const axis = face - 0.147;
  for (const [z, paint] of [
    [0.42, PALETTE.linen],
    [0.04, PALETTE.shell],
  ] as const) {
    bottle(parts, {
      at: { position: [axis, 0.724, center.z + z], facing: [1, 0, 0] },
      groups: inBay,
      height: 0.92,
      strapTo: 0.18,
      detail: 0.34,
      paint,
    });
    // From each valve a thin pipe climbs past the hand wheel to the common line.
    parts.add(
      'bay',
      rope(
        [
          [0.06, 1.54],
          [0.082, 1.543],
          [0.092, 1.555],
          [0.092, 1.69],
          [0.084, 1.715],
          [0.06, 1.725],
          [-0.04, 1.725],
        ].map(([out, y]) => at3(axis + out!, y!, center.z + z)),
        0.009,
        10,
      ),
      PALETTE.steel,
    );
  }
  parts.add(
    'bay',
    rope(
      [
        [0.46, 1.725],
        [0.04, 1.725],
        [-0.36, 1.725],
        [-0.395, 1.715],
        [-0.41, 1.68],
        [-0.41, 1.3],
      ].map(([z, y]) => at3(axis - 0.05 - 0.09 * (y! < 1.7 ? 1 : 0), y!, center.z + z!)),
      0.014,
      12,
    ),
    PALETTE.steel,
  );
  hoseReel(parts, {
    at: { position: [face - 0.325, 1.3, center.z - 0.41], facing: [1, 0, 0] },
    groups: inBay,
    detail: 0.34,
  });
  // A strip under the top edge, so that a bottle can be changed at night.
  lampStrip(parts, {
    at: {
      position: [face - 0.06, HATCH.y + HATCH.height / 2 - 0.004, HATCH.z],
      facing: [0.8, -1, 0],
      up: [1, 0, 0],
    },
    groups: inBay,
    length: HATCH.width * 0.5,
    width: 0.06,
    height: 0.026,
  });
  // Its cover folds down and becomes a shelf for tools.
  const shelf = HATCH.y - HATCH.height / 2 - 0.04;
  parts.add(
    'bay',
    softBox([0.5, 0.05, HATCH.width - 0.06], [face + 0.29, shelf, HATCH.z], 0.02),
    PALETTE.shell,
  );
  for (const side of [-1, 1]) {
    const z = HATCH.z + side * (HATCH.width / 2 - 0.12);
    const from = new Vector3(face + 0.03, shelf + 0.62, HATCH.z + side * (HATCH.width / 2 + 0.045));
    const to = new Vector3(face + 0.5, shelf + 0.03, z);
    const outward = new Vector3(0, 0, side);
    parts.add('bay', webbing([from, to], [outward, outward], 0.035, 0.008), PALETTE.webbing);
    hinge(parts, {
      at: { position: [face + 0.018, shelf, z], facing: [1, 0, 0], up: [0, 0, 1] },
      groups: inBay,
      pinRadius: 0.018,
      leafReach: 0,
      frameReach: 0,
    });
  }
}

const at3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** The door in its pressure wall, the porch in front of it, and the lock behind it. */
function addDoor(parts: PartBin, isHome: boolean): void {
  const depth = CRATE.front - DOOR.z;
  const inside = WIDTH - WALL * 2 + 0.02;
  parts.add(
    'hard',
    softBox([inside - 0.1, 0.05, depth], [MIDDLE.x, FLOOR - 0.025, DOOR.z + depth / 2], 0.01),
    PALETTE.fitting,
  );
  pressureDoor(parts, {
    at: { position: [DOOR.x, DOOR_MIDDLE, DOOR.z] },
    width: DOOR.width,
    height: DOOR.height,
    portAt: EYE_METERS - DOOR_MIDDLE,
    detail: 0.5,
  });
  addLock(parts, isHome);
}

export const LOCK_LAMP = new Vector3(DOOR.x - 0.5, 2.6, 0.9);

/** The chamber between two doors, seen through the round light: a padded wall and a suit. */
function addLock(parts: PartBin, isHome: boolean): void {
  const back = -0.05;
  const front = DOOR.z - 0.17;
  const z = (front + back) / 2;
  const width = WIDTH - 0.86;
  for (const y of [0.36, 2.94])
    parts.add(
      'lock',
      softBox([width, 0.04, front - back], [MIDDLE.x, y, z], 0.01),
      y < 1 ? PALETTE.woodDark : PALETTE.lining,
    );
  for (const side of [-1, 1])
    parts.add(
      'lock',
      softBox([0.04, 2.6, front - back], [MIDDLE.x + (side * width) / 2, 1.65, z], 0.01),
      PALETTE.lining,
    );
  // The far wall is padded in upright fields.
  const fields = 6;
  const rows = Array.from({ length: 2 }, (_, row) =>
    Array.from({ length: fields * 8 + 1 }, (_, column) => {
      const u = column / (fields * 8);
      const across = Math.abs(Math.sin(u * fields * Math.PI)) ** 0.5;
      return new Vector3(MIDDLE.x + (u - 0.5) * width, 0.36 + row * 2.58, back + 0.06 * across);
    }),
  );
  // Darker than the suit, so that the helmet stands out.
  parts.add('lock', gridSurface(rows), shade(PALETTE.lining, 0.6));
  // Whoever is out wears it.
  if (isHome) addSuit(parts, new Vector3(DOOR.x + 0.075, EYE_METERS + 0.045, 0.8));
}

/**
 * A suit hangs ready behind the round light. `at` is the middle of its helmet, placed so that the
 * light shows the visor, the neck ring, and a shoulder: outside, one lives in this.
 */
function addSuit(parts: PartBin, at: Vector3): void {
  const turn = 0.12;
  const toWorld = (x: number, y: number, z: number): Vector3 =>
    new Vector3(
      at.x + x * Math.cos(turn) + z * Math.sin(turn),
      at.y + y,
      at.z - x * Math.sin(turn) + z * Math.cos(turn),
    );
  const radius = 0.14;
  const around = 16;
  const ringOf = (point: (angle: number) => Vector3): Vector3[] =>
    Array.from({ length: around }, (_, i) => point((i / around) * Math.PI * 2));
  const helmet = Array.from({ length: 9 }, (_, i) => {
    const tilt = lerp(-1.0, Math.PI / 2, i / 8);
    const wide = Math.max(0.002, Math.cos(tilt) * radius);
    return ringOf((a) =>
      toWorld(Math.cos(a) * wide, Math.sin(tilt) * radius * 1.06, Math.sin(a) * wide),
    );
  });
  parts.add('lock', orientOutward(gridSurface(helmet, { closed: true })), PALETTE.linen);
  // The visor follows the helmet, a little outside of it, and a raised rim holds its edge.
  const onHelmet = (a: number, share: number, lift: number): Vector3 => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    const yaw = Math.sign(c) * Math.abs(c) ** 0.75 * 0.98 * share;
    const pitch = 0.04 + Math.sign(s) * Math.abs(s) ** 0.75 * 0.5 * share;
    const r = radius + lift;
    return toWorld(
      Math.sin(yaw) * Math.cos(pitch) * r,
      Math.sin(pitch) * r * 1.06,
      Math.cos(yaw) * Math.cos(pitch) * r,
    );
  };
  const visor = Array.from({ length: 6 }, (_, ring) =>
    ringOf((a) => onHelmet(a, Math.max(0.01, ring / 5), 0.009)),
  );
  // Its upper part mirrors the lamp of the lock.
  parts.add('lock', orientOutward(gridSurface(visor, { closed: true })), (position) => {
    const up = (position.y - at.y) / radius;
    return blend(PALETTE.ink, PALETTE.linen, 0.7 * Math.exp(-(((up - 0.36) / 0.07) ** 2)));
  });
  parts.add(
    'lock',
    rope(
      ringOf((a) => onHelmet(a, 1, 0.007)),
      0.011,
      6,
      true,
    ),
    PALETTE.accent,
  );
  // Neck ring, shoulders, and the upper arms.
  for (const [r, y, thick, color] of [
    [0.117, -0.135, 0.018, PALETTE.steel],
    [0.125, -0.162, 0.014, PALETTE.wool],
  ] as const)
    parts.add(
      'lock',
      rope(
        ringOf((a) => toWorld(Math.cos(a) * r, y, Math.sin(a) * r)),
        thick,
        7,
        true,
      ),
      color,
    );
  const body = Array.from({ length: 9 }, (_, i) => {
    const u = i / 8;
    const y = lerp(-0.165, -0.85, u ** 1.4);
    const full = Math.sin(Math.min(1, 0.32 + u * 2.6) * 1.57);
    return ringOf((a) => toWorld(Math.cos(a) * 0.255 * full, y, Math.sin(a) * 0.165 * full));
  });
  parts.add('lock', orientOutward(gridSurface(body, { closed: true })), PALETTE.lining);
  for (const side of [-1, 1])
    parts.add(
      'lock',
      rope(
        [
          [0.16, -0.23],
          [0.25, -0.245],
          [0.31, -0.32],
          [0.34, -0.45],
          [0.345, -0.62],
          [0.33, -0.8],
        ].map(([x, y]) => toWorld(side * x!, y!, 0)),
        (u) => 0.085 - 0.02 * u,
        10,
      ),
      PALETTE.lining,
    );
}

/** Half of the lid. It keeps the round corners of the opening it closed. */
function lidHalf(length: number, thickness: number, inset: number): BufferGeometry {
  const half = WIDTH / 2 - 0.04 - inset;
  const r = CORNER_RADIUS - inset;
  const shape = new Shape();
  shape.moveTo(-half, length - inset);
  shape.lineTo(half, length - inset);
  shape.lineTo(half, r + inset);
  shape.quadraticCurveTo(half, inset, half - r, inset);
  shape.lineTo(-half + r, inset);
  shape.quadraticCurveTo(-half, inset, -half, r + inset);
  shape.closePath();
  return new ExtrudeGeometry(shape, {
    depth: thickness - 0.03,
    bevelSize: 0.015,
    bevelThickness: 0.015,
    bevelSegments: 2,
    curveSegments: 9,
  });
}

/** Dust must not come in: a brush for the suit hangs by the door, at the height of a hand. */
function addThreshold(parts: PartBin): void {
  const right = MIDDLE.x + WIDTH / 2 - WALL;
  addSuitBrush(parts, new Vector3(right - 0.17, 1.82, DOOR.z));
  // A bar on each side of the door, where a gloved hand looks for hold on the last step.
  const inset = DOOR.x - DOOR.width / 2 - 0.13 - 0.12;
  for (const x of [inset, 2 * DOOR.x - inset]) {
    // Its shadow is thinner than the shadow map can draw without breaking.
    grabRail(parts, { at: { position: [x, 1.47, DOOR.z] }, groups: { grip: 'shadowless' } });
  }
}

/** A long flat brush on a hook. Its strap goes around a glove; its bristles are worn at the tip. */
function addSuitBrush(parts: PartBin, hook: Vector3): void {
  const { x, y, z } = hook;
  parts.add('fittings', button(hook, new Vector3(0, 0, 1), 0.03, 0.012, 24), PALETTE.steel);
  parts.add(
    'fittings',
    rope(
      [
        [0, 0],
        [0, 0.04],
        [-0.005, 0.062],
        [0.012, 0.078],
        [0.035, 0.08],
      ].map(([dy, dz]) => at3(x, y + dy!, z + dz!)),
      0.0075,
      10,
    ),
    PALETTE.steel,
  );
  const loop = [
    [0, 0.008],
    [0.022, -0.02],
    [0.02, -0.07],
    [0.006, -0.115],
    [-0.006, -0.115],
    [-0.02, -0.07],
    [-0.022, -0.02],
  ].map(([dx, dy]) => at3(x + dx!, y + dy!, z + 0.055));
  parts.add('hard', rope(loop, 0.005, 7, true), PALETTE.webbing);
  // Handle and back are one piece of wood, thin at the neck.
  const outline: [number, number][] = [
    [-0.1, 0.012],
    [-0.108, 0.02],
    [-0.13, 0.024],
    [-0.2, 0.025],
    [-0.26, 0.022],
    [-0.3, 0.027],
    [-0.335, 0.044],
    [-0.36, 0.05],
    [-0.45, 0.052],
    [-0.56, 0.05],
    [-0.59, 0.04],
    [-0.602, 0.018],
  ];
  const wood = outline.map(([dy, half]) =>
    Array.from({ length: 24 }, (_, i) => {
      const angle = (i / 24) * Math.PI * 2;
      return at3(x + Math.cos(angle) * half, y + dy, z + 0.055 + Math.sin(angle) * 0.0135);
    }),
  );
  parts.add('hard', orientOutward(gridSurface(wood, { closed: true })), (position) =>
    // Paler where the hand goes.
    blend(PALETTE.woodDark, PALETTE.wood, position.y > y - 0.3 ? 1 : 0.45),
  );
  // Bristles stand in fine rows, worn round at the corners of the block.
  const count = 27;
  for (let row = 0; row < count; row += 1) {
    const end = Math.abs((row / (count - 1)) * 2 - 1) ** 6;
    parts.add(
      'hard',
      softBox(
        [0.084 - 0.014 * end, 0.0068, 0.052 - 0.01 * end],
        [
          x + 0.0012 * Math.sin(row * 2.1),
          y - 0.348 - row * 0.0088,
          z + 0.062 + 0.026 - 0.005 * end,
        ],
        0.003,
        [0.12, 0, 0],
      ),
      (position) => blend(PALETTE.woodDark, PALETTE.ballast, position.z > z + 0.09 ? 0.8 : 0),
    );
  }
}

/** The top of the deck in front of the door. */
export const DECK_METERS = 0.35;

export const DOOR_LAMP = new Vector3(DOOR.x, 2.86, 2.36);

/** The open hood: the middle of its edge at the crate, its directions outward and downward. */
export function hoodOf({ hoodTilt }: Traits): {
  edge: Vector3;
  along: Vector3;
  below: Vector3;
  length: number;
} {
  return {
    edge: new Vector3(MIDDLE.x, CRATE.top - 0.015, CRATE.front + 0.045),
    along: new Vector3(0, Math.sin(hoodTilt), Math.cos(hoodTilt)),
    below: new Vector3(0, -Math.cos(hoodTilt), Math.sin(hoodTilt)),
    length: HEIGHT / 2 - 0.02,
  };
}

function addLid(house: House): void {
  const { parts, footing, traits } = house;
  const { edge: hoodEdge, along, below, length } = hoodOf(traits);
  const z0 = hoodEdge.z;
  // Deck: the lower half, folded down on two feet. Its frame keeps the corners of the opening, and
  // the boards inside it have real gaps, so that sand falls through.
  const deck = DECK_METERS;
  slattedDeck(parts, {
    at: { position: [MIDDLE.x, deck, z0] },
    width: WIDTH - 0.08,
    depth: length,
    innerRadius: CORNER_RADIUS,
    sideRim: 0.13,
    // Boots wear a path toward the step.
    ...(traits.wear > 0.2 && { wornAt: DOOR.x - MIDDLE.x }),
  });
  for (const side of [-1, 1])
    jackFoot(parts, {
      at: { position: [MIDDLE.x + side * (WIDTH / 2 - 0.2), 0, z0 + length - 0.12] },
      height: deck - 0.07,
      plate: 0.24,
      head: 'plate',
      detail: 0.3,
      footing,
    });
  // Hood: the upper half, held open by two struts. Everybody props it at another angle.
  const tilt = traits.hoodTilt;
  parts.add(
    'hard',
    place(lidHalf(length, 0.09, 0), hoodEdge.toArray(), [Math.PI / 2 - tilt, 0, 0]),
    PALETTE.shell,
  );
  parts.add(
    'porch',
    place(lidHalf(length, 0.045, 0.09), hoodEdge.clone().addScaledVector(below, 0.055).toArray(), [
      Math.PI / 2 - tilt,
      0,
      0,
    ]),
    PALETTE.shellInside,
  );
  for (const side of [-1, 1]) {
    // Both brackets sit in the middle of a painted rim, so the strut stands upright.
    const x = MIDDLE.x + side * (WIDTH / 2 - 0.075);
    gasStrut(parts, {
      from: [x, 2.2, CRATE.front],
      fromFacing: [0, 0, 1],
      to: hoodEdge.clone().addScaledVector(along, 0.95).addScaledVector(below, 0.075).setX(x),
      toFacing: below,
    });
    for (const y of [CRATE.top - 0.02, deck - 0.03])
      hinge(parts, {
        at: {
          position: [MIDDLE.x + side * 0.62, y, z0 - 0.045],
          up: [1, 0, 0],
        },
        height: 0.32,
        leafReach: 0,
        frameReach: 0,
      });
  }
  steps(parts, { at: { position: [DOOR.x, 0, z0 + length] }, height: deck, width: 1.25 });
  lampStrip(parts, {
    at: {
      position: hoodEdge
        .clone()
        .addScaledVector(along, 0.34)
        .addScaledVector(below, 0.085)
        .setX(DOOR.x),
      facing: below,
      up: along,
    },
  });
}

/**
 * The house is not alone: water and power come over from the settlement, each in its own line. They
 * run up out of the ground and into two couplings that a gloved hand can open.
 */
function addSupply(house: House): void {
  const { parts, footing, ground } = house;
  const back = CRATE.right - 0.072;
  const lines = [
    // A thick, wrapped hose keeps the water from freezing. The cable needs no wrapping.
    { z: -FIELD_Z + 0.17, y: 1.62, hose: 0.052, paint: PALETTE.linen },
    { z: -FIELD_Z - 0.17, y: 1.62, hose: 0.029, paint: PALETTE.rubber },
  ] as const;
  // One plate carries both couplings.
  const plate = profileRing(
    { width: 0.7, height: 0.34, radius: 0.09, cornerSteps: 8 },
    [
      [0, 0],
      [0, 0.012],
      [-0.006, 0.018],
    ],
    (x, y, z) => at3(back + z, 1.62 + y, -FIELD_Z - x),
    { capEnd: true, orient: false },
  );
  parts.add('hard', plate, PALETTE.shellDark);
  for (const y of [-0.12, 0.12])
    for (const z of [-0.3, 0.3])
      parts.add(
        'fittings',
        button(at3(back + 0.017, 1.62 + y, -FIELD_Z + z), new Vector3(1, 0, 0), 0.013, 0.01, 6),
        PALETTE.steel,
      );
  // Both drop plumb into one box, half sunk in the ground, clear of the foot of the crate.
  const dropX = CRATE.right + 0.17;
  const box = { x: dropX, z: -FIELD_Z, width: 0.62, depth: 0.27 };
  const floor = ground.heightAt(box.x, box.z);
  const lid = floor + (footing === 'deck' ? 0.1 : 0.15);
  addJunction(house, box, floor, lid);
  for (const line of lines) {
    const { z, y, hose } = line;
    const along = (from: number, to: number, radius: number, sides: number): BufferGeometry =>
      rod(at3(back + from, y, z), at3(back + to, y, z), radius, sides);
    parts.add('fittings', along(0.015, 0.05, hose + 0.036, 16), PALETTE.steel);
    parts.add('hard', along(0.05, 0.105, hose + 0.022, 16), PALETTE.fitting);
    parts.add('fittings', along(0.105, 0.125, hose + 0.028, 16), PALETTE.steel);
    // The lever that locks it lies along the wall, so that no sleeve can catch it.
    parts.add(
      'hard',
      softBox([0.022, 0.17, 0.034], [back + 0.078, y + 0.105, z], 0.0105, [0, 0, 0], 1),
      PALETTE.accent,
    );
    // One round bend, then straight down.
    const start = back + 0.12;
    const bend = dropX - start;
    const path = [
      ...Array.from({ length: 13 }, (_, i) => {
        const angle = (i / 12) * (Math.PI / 2);
        return at3(start + Math.sin(angle) * bend, y - (1 - Math.cos(angle)) * bend, z);
      }),
      at3(dropX, lerp(y - bend, lid, 0.5), z),
      at3(dropX, lid - 0.02, z),
    ];
    parts.add('hard', rope(path, hose, hose > 0.04 ? 14 : 10), line.paint);
    const bands = hose > 0.04 ? [0.1, 0.32, 0.54, 0.76] : [];
    for (const share of bands) {
      const bandY = lerp(y - bend, lid, share);
      parts.add(
        'hard',
        rod(at3(dropX, bandY - 0.014, z), at3(dropX, bandY + 0.014, z), hose + 0.004, 14),
        PALETTE.webbing,
      );
    }
    // A gland grips each line where it enters the lid.
    parts.add(
      'fittings',
      turned(
        [
          [hose + 0.03, 0],
          [hose + 0.03, 0.022],
          [hose + 0.024, 0.028],
          [hose + 0.014, 0.028],
          [hose + 0.012, 0.062],
          [hose + 0.004, 0.066],
        ],
        [dropX, lid + 0.002, z],
        16,
      ),
      PALETTE.steel,
    );
  }
}

/** The box in which the lines of this house join those of the settlement. */
function addJunction(
  { parts, footing, ground }: House,
  box: { x: number; z: number; width: number; depth: number },
  floor: number,
  lid: number,
): void {
  const height = lid - floor + 0.12;
  parts.add(
    'hard',
    softBox([box.depth, height, box.width], [box.x, lid - height / 2, box.z], 0.035, [0, 0, 0], 1),
    PALETTE.shell,
  );
  // Its lid overhangs a little, so that nothing runs in.
  parts.add(
    'hard',
    softBox(
      [box.depth + 0.03, 0.028, box.width + 0.03],
      [box.x, lid - 0.012, box.z],
      0.0125,
      [0, 0, 0],
      2,
    ),
    PALETTE.shellDark,
  );
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      parts.add(
        'fittings',
        button(
          at3(box.x + x * (box.depth / 2 - 0.028), lid + 0.001, box.z + z * (box.width / 2 - 0.03)),
          new Vector3(0, 1, 0),
          0.011,
          0.008,
          6,
        ),
        PALETTE.steel,
      );
  const loop = boxLoop(at3(box.x, 0, box.z), box.depth, box.width, 0.035);
  if (footing === 'deck') contactShade(parts, loop, { reachMeters: 0.09, strength: 0.6 });
  soilLip(parts, footing, loop, {
    heightMeters: 0.06,
    reachMeters: 0.32,
    overlapMeters: 0.008,
    innerMeters: 0.055,
    shade: 0.7,
    detail: 0.8,
    seed: box.z,
    groundAt: ground.heightAt,
  });
}

/** Bare handles, bleached by the sun and gray from gloves. */
const ASH = blend(PALETTE.wood, PALETTE.linen, 0.42);

/** From the tip of the blade to the grip. */
const SHOVEL_METERS = 1.215;

/** A shovel that stands on `foot`, for sand or, with a wide blade, for snow. */
export function addShovel(
  parts: PartBin,
  isSnow: boolean,
  foot: Vector3,
  rotation: [number, number, number] = [0, 0, 0],
): void {
  const add = (group: string, geometry: BufferGeometry, paint: Paint): unknown =>
    parts.add(group, place(geometry, foot, rotation), paint);
  // The handle: ash wood, a grip across its upper end.
  add('hard', rod(at3(0, 0.36, 0), at3(0, SHOVEL_METERS - 0.03, 0), 0.0175, 10), (p) =>
    blend(ASH, PALETTE.woodDark, 0.45 * smoothstep(0.82, 1.12, p.y - foot.y)),
  );
  add(
    'hard',
    softBox([0.036, 0.034, 0.15], [0, SHOVEL_METERS - 0.017, 0], 0.0165, [0, 0, 0], 1),
    PALETTE.woodDark,
  );
  // The blade is dished, rolled at its shoulders, and worn bright along its edge.
  const [width, length] = isSnow ? [0.4, 0.36] : [0.25, 0.34];
  const blade = [0, 0.006].map((thick) =>
    Array.from({ length: 13 }, (_, row) => {
      const v = row / 12;
      const half = (width / 2) * (isSnow ? 1 : (1 - v ** 5 * 0.62) * (0.9 + 0.1 * Math.sin(v * 3)));
      return Array.from({ length: 13 }, (_, column) => {
        const u = (column / 12) * 2 - 1;
        const dish = 0.036 * (1 - u * u) * (1 - v * 0.5);
        const tip = isSnow ? 0 : 0.055 * (1 - u * u) * v ** 3;
        return at3(0.018 - dish + thick, 0.4 - v * (length - (isSnow ? 0 : 0.05)) - tip, u * half);
      });
    }),
  );
  const steel = (position: Vector3): Color =>
    blend(PALETTE.fitting, PALETTE.steel, 1 - smoothstep(0.02, 0.24, position.y - foot.y));
  add('hard', gridSurface(blade[0]!), steel);
  add('hard', gridSurface(blade[1]!, { flip: true }), steel);
  add(
    'fittings',
    rope(
      [
        ...blade[0]!.map((row) => row[0]!),
        ...blade[0]![12]!.slice(1, -1),
        ...blade[0]!.map((row) => row[12]!).reverse(),
        ...blade[0]![0]!.slice(1, -1).reverse(),
      ].map((p) => p.clone().add(at3(0.003, 0, 0))),
      0.0045,
      6,
      true,
    ),
    PALETTE.steel,
  );
  add('hard', rod(at3(0, 0.3, 0), at3(0, 0.52, 0), 0.0225, 10), PALETTE.fitting);
}

/**
 * The front half of the wall holds one tool, the one this ground asks for: a shovel where sand or
 * snow drifts against the door, a coil of line where there is only a rail between here and the sky.
 */
function addWallTool(house: House): void {
  const { parts, footing } = house;
  // Both fields are pressed in equally deep. In this one the tool hangs out of the way.
  const wall = CRATE.right - 0.072;
  const z = FIELD_Z;
  const [top, foot] = [
    HATCH.y + HATCH.height / 2,
    // The tip of the blade reaches a finger less far than its shoulders suggest.
    HATCH.y - HATCH.height / 2 - 0.055,
  ];
  const outward = new Vector3(1, 0, 0);
  if (footing === 'deck') {
    const hook = at3(wall, 1.72, z);
    parts.add('fittings', button(hook, outward, 0.04, 0.014, 24), PALETTE.steel);
    parts.add(
      'fittings',
      rope(
        [
          [0, 0],
          [0.09, 0],
          [0.115, 0.012],
          [0.125, 0.045],
        ].map(([x, y]) => hook.clone().add(at3(x!, y!, 0))),
        0.013,
        12,
      ),
      PALETTE.steel,
    );
    // Eight turns of one line, each lying a little differently, and a hitch around them.
    const turns = 8;
    const coil = Array.from({ length: turns * 28 + 1 }, (_, i) => {
      const angle = (i / 28) * Math.PI * 2;
      const lap = i / 28;
      const wide = 0.17 + 0.012 * Math.sin(lap * 2.3);
      const tall = 0.29 + 0.016 * Math.sin(lap * 1.7 + 1);
      return at3(
        wall + 0.036 + 0.062 * (0.5 + 0.5 * Math.sin(lap * 2.9)),
        1.745 - tall + Math.cos(angle) * tall,
        z + Math.sin(angle) * wide * (1 + 0.25 * Math.sin(angle / 2) ** 2),
      );
    });
    parts.add('canvas', rope(coil, 0.0125, 7), PALETTE.rope);
    for (let i = 0; i < 4; i += 1) {
      const y = 1.5 + i * 0.027;
      const wrap = Array.from({ length: 18 }, (_, k) => {
        const angle = (k / 18) * Math.PI * 2;
        return at3(wall + 0.067 + Math.cos(angle) * 0.062, y, z - 0.185 + Math.sin(angle) * 0.045);
      });
      parts.add('canvas', rope(wrap, 0.0125, 7, true), PALETTE.rope);
    }
    return;
  }
  if (!house.traits.outside.includes('shovel'))
    addShovel(parts, footing === 'ice', at3(wall + 0.06, foot, z));
  // Two loops of webbing hold it. The upper one opens with a stud.
  for (const y of [foot + 0.6, top - 0.2]) {
    const loop = [
      [0.002, -0.075],
      [0.012, -0.045],
      [0.052, -0.026],
      [0.084, 0],
      [0.052, 0.026],
      [0.012, 0.045],
      [0.002, 0.075],
    ].map(([x, dz]) => at3(wall + x!, y, z + dz!));
    const normals = [-0.4, -0.7, -1.1, 0, 1.1, 0.7, 0.4].map((dz) =>
      new Vector3(1, 0, dz).normalize(),
    );
    parts.add('hard', webbing(loop, normals, 0.045, 0.007), PALETTE.webbing);
    for (const side of [-1, 1])
      parts.add(
        'fittings',
        button(at3(wall + 0.006, y, z + side * 0.066), outward, 0.011, 0.01, 16),
        PALETTE.steel,
      );
  }
}

export function addCrate(house: House): void {
  const { parts, traits } = house;
  addShell(house);
  addServiceBay(parts);
  addDoor(parts, traits.isHome);
  addLid(house);
  addThreshold(parts);
  addSupply(house);
  addWallTool(house);
  // Heat leaves through the back, in the shade of the house.
  radiator(parts, {
    at: { position: [MIDDLE.x, MIDDLE.y, CRATE.back + 0.031], facing: [0, 0, -1] },
    width: 1.98,
    height: 2.06,
    pitch: 0.165,
  });
}
