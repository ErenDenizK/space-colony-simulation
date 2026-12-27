import { type Material, Path, Shape, ShapeGeometry, Vector2, Vector3 } from 'three';
import type { Group } from 'three';
import type { Motion } from '../../contract';
import type { HomeDoorway } from '../../homes/doorway';
import { clearOfLeaf, intoLock } from '../../homes/doorway';
import { equalizingValve } from '../../kit/hard-parts';
import { hungSuit } from '../../kit/hung-suit';
import { hangOn, pushed, slideSeconds, swingSeconds } from '../../kit/moving-door';
import { blend, PALETTE, shade, wornEdges } from '../../kit/palette';
import {
  button,
  gridSurface,
  type PartBin,
  profileRing,
  rod,
  rope,
  roundedRectangle,
} from '../../kit/shapes';
import {
  DOOR,
  DOOR_MIDDLE,
  EYE_METERS,
  FLOOR,
  MIDDLE,
  WALL,
  WAY,
  WIDTH,
  CRATE,
} from './crate-form';
import { slab } from './plain';

/**
 * The door of the crate opens inward. It was built before anybody knew on which world it would
 * stand, so it is the one kind of door that nobody can open by mistake: 1.9 square meters at half an
 * atmosphere hold it shut with the weight of ten tons. First the lock is let empty through a valve.
 * Where the air outside presses as hard as the one inside, the lever holds it instead.
 *
 * Between the lock and the house a second leaf slides. The pressure of the house holds that one
 * shut for as long as the lock is empty.
 */
const LEAF = {
  /** How far it reaches over its opening on every side. There the pressure presses it on its seal. */
  over: 0.055,
  front: -0.088,
  back: -0.185,
  kilograms: 62,
  turn: -1.5,
} as const;
const SHAPE = { width: DOOR.width, height: DOOR.height, radius: 0.27, cornerSteps: 4 };
const PORT = { y: EYE_METERS - DOOR_MIDDLE, radius: 0.15 } as const;
/** Heights of both hinges, and the line of their pins, on the side away from the house. */
const HINGES = [-0.62, 0.62] as const;
const PIN = { x: DOOR.width / 2 + LEAF.over + 0.02, z: -0.15 } as const;
const LEVER = { x: -DOOR.width / 2 + 0.115, y: 0.06, turn: 1.15 } as const;

/** The room between both doors, in the space of the crate. */
const LOCK = { back: -0.57, front: DOOR.z - 0.11, half: (WIDTH - 0.86) / 2, top: 2.92 } as const;
/** The leaf to the house, in the left wall of the lock. */
const INNER = { z: -0.02, width: 0.8, height: 1.84, kilograms: 24, slide: -0.86 } as const;

/** The lens under the ceiling. */
export const LOCK_LAMP = new Vector3(DOOR.x - 0.08, LOCK.top - 0.16, 0.36);

const LEVER_SECONDS = 0.45;
const SWING_SECONDS = swingSeconds(LEAF.kilograms, DOOR.width + 2 * LEAF.over, LEAF.turn);
const SLIDE_SECONDS = slideSeconds(INNER.kilograms, INNER.slide);

/** From the middle of the door: x to the right, y up, z out. */
const at = (x: number, y: number, z: number): Vector3 =>
  new Vector3(DOOR.x + x, DOOR_MIDDLE + y, DOOR.z + z);

export function addDoor(parts: PartBin, isHome: boolean): void {
  const depth = CRATE.front - DOOR.z;
  const inside = WIDTH - WALL * 2 + 0.02;
  parts.add(
    'hard',
    slab([inside - 0.1, 0.05, depth], [MIDDLE.x, FLOOR - 0.025, DOOR.z + depth / 2], {
      hidden: ['bottom', 'back'],
    }),
    PALETTE.fitting,
  );
  addFrame(parts);
  addLeaf(parts);
  addLever(parts);
  addLock(parts);
  addInnerDoor(parts);
  if (isHome)
    hungSuit(parts, 'lock', {
      at: {
        position: [DOOR.x + 0.47, FLOOR, LOCK.back],
        facing: [Math.sin(-0.35), 0, Math.cos(-0.35)],
      },
      helmetMeters: EYE_METERS + 0.02 - FLOOR,
    });
}

/** Its reveal runs in to the seal, for the leaf comes from behind. */
function addFrame(parts: PartBin): void {
  parts.add(
    'hard',
    profileRing(
      SHAPE,
      [
        [0.13, -0.02],
        [0.13, 0.055],
        [0.115, 0.065],
        [0.012, 0.065],
        [0, 0.05],
        [0, -0.082],
      ],
      at,
      { orient: false },
    ),
    wornEdges(PALETTE.shellDark),
  );
  for (const y of HINGES)
    parts.add(
      'lock',
      slab([0.1, 0.17, 0.05], at(PIN.x + 0.04, y, PIN.z + 0.03), { hidden: ['front'] }),
      PALETTE.shellDark,
    );
  // It lets the air out of the lock, and only then does the leaf give way.
  equalizingValve(parts, {
    at: { position: at(-DOOR.width / 2 - 0.075, 0.06, 0.065) },
    detail: 0.3,
  });
}

/** A pressed plate with a seal around it, a round light, and a plate for boots. */
function addLeaf(parts: PartBin): void {
  const { over, front, back } = LEAF;
  const paint = PALETTE.accent;
  parts.add(
    'leaf',
    profileRing(
      SHAPE,
      [
        [over, back],
        [over, front - 0.02],
        [over - 0.012, front - 0.008],
        [0.004, front - 0.008],
      ],
      at,
      { orient: false },
    ),
    PALETTE.rubber,
  );
  parts.add(
    'leaf',
    profileRing(
      SHAPE,
      [
        [-0.012, front - 0.02],
        [-0.024, front + 0.012],
        [-0.15, front + 0.012],
        [-0.19, front - 0.02],
      ],
      at,
      { orient: false },
    ),
    paint,
  );
  const plate = (inset: number, z: number, radius: number, isBack = false): ShapeGeometry => {
    const [wide, high] = [DOOR.width - inset * 2, DOOR.height - inset * 2];
    const field = new Shape(roundedRectangle(wide, high, radius, 3));
    field.holes.push(
      new Path(
        roundedRectangle(PORT.radius * 2, PORT.radius * 2, PORT.radius, 4)
          .map((p) => p.add(new Vector2(0, PORT.y)))
          .reverse(),
      ),
    );
    const geometry = new ShapeGeometry(field);
    if (isBack) geometry.rotateY(Math.PI);
    return geometry.translate(...at(0, 0, z).toArray()) as ShapeGeometry;
  };
  parts.add('leaf', plate(0.187, front - 0.0205, 0.08), paint);
  parts.add('leaf', plate(-over, back, 0.32, true), shade(PALETTE.shellInside, 0.9));
  const onPort = (x: number, y: number, z: number): Vector3 => at(x, y + PORT.y, z);
  const round = { width: PORT.radius * 2, height: PORT.radius * 2, radius: PORT.radius };
  parts.add(
    'leaf',
    profileRing(
      { ...round, cornerSteps: 4 },
      [
        [0.042, front - 0.02],
        [0.036, front + 0.012],
        [0.004, front + 0.016],
        [0, front - 0.02],
        [0, back],
      ],
      onPort,
      { orient: false },
    ),
    PALETTE.shellDark,
  );
  parts.add(
    'leaf-glass',
    new ShapeGeometry(
      new Shape(roundedRectangle(round.width, round.height, PORT.radius, 4)),
    ).translate(...onPort(0, 0, front - 0.03).toArray()),
    PALETTE.linen,
  );
  const kick = { width: DOOR.width - 0.42, height: 0.2, radius: 0.05, cornerSteps: 2 };
  parts.add(
    'leaf',
    profileRing(
      kick,
      [
        [0, front - 0.022],
        [0, front - 0.012],
        [-0.005, front - 0.008],
      ],
      (x, y, z) => at(x, y - DOOR.height / 2 + 0.32, z),
      { capEnd: true, orient: false },
    ),
    PALETTE.fitting,
  );
  for (const y of HINGES) {
    parts.add(
      'leaf',
      rod(at(PIN.x, y - 0.1, PIN.z), at(PIN.x, y + 0.1, PIN.z), 0.022, 8),
      PALETTE.steel,
    );
    parts.add(
      'leaf',
      slab([0.1, 0.11, 0.03], at(PIN.x - 0.05, y, back - 0.012)),
      PALETTE.shellDark,
    );
  }
}

/** A bar on a hub: upright it holds the leaf, and level it lets go. */
function addLever(parts: PartBin): void {
  const z = LEAF.front + 0.012;
  const hub = at(LEVER.x, LEVER.y, z);
  parts.add('lever', button(hub, new Vector3(0, 0, 1), 0.042, 0.028, 10), PALETTE.steel);
  parts.add(
    'lever',
    rope(
      [
        [0, 0.02],
        [0.02, 0.05],
        [0.07, 0.062],
        [0.21, 0.062],
      ].map(([up, out]) => hub.clone().add(new Vector3(0, up!, out!))),
      0.0125,
      6,
    ),
    PALETTE.steel,
  );
  parts.add(
    'lever',
    rod(
      hub.clone().add(new Vector3(0, 0.085, 0.062)),
      hub.clone().add(new Vector3(0, 0.225, 0.062)),
      0.019,
      8,
    ),
    PALETTE.rubber,
  );
}

/** A small dim room: padded walls, a grate on the floor, and a lamp that shows who comes in. */
function addLock(parts: PartBin): void {
  const { back, front, half, top } = LOCK;
  const z = (front + back) / 2;
  const deep = front - back;
  const wall = (points: [number, number, number][], tone: number): unknown =>
    parts.add(
      'lock',
      gridSurface([
        [new Vector3(...points[0]!), new Vector3(...points[1]!)],
        [new Vector3(...points[3]!), new Vector3(...points[2]!)],
      ]),
      shade(PALETTE.lining, tone),
    );
  const [l, r, low] = [MIDDLE.x - half, MIDDLE.x + half, FLOOR];
  wall(
    [
      [r, low, front],
      [r, low, back],
      [r, top, back],
      [r, top, front],
    ],
    0.9,
  );
  wall(
    [
      [l, top, back],
      [r, top, back],
      [r, top, front],
      [l, top, front],
    ],
    1,
  );
  // The left wall leaves out the way to the house.
  const [from, to, over] = [
    INNER.z - INNER.width / 2,
    INNER.z + INNER.width / 2,
    FLOOR + 0.06 + INNER.height,
  ];
  for (const [z0, z1, y0] of [
    [back, from, low],
    [from, to, over],
    [to, front, low],
  ] as const)
    wall(
      [
        [l, y0, z0],
        [l, y0, z1],
        [l, top, z1],
        [l, top, z0],
      ],
      0.9,
    );
  // Grit from outside falls through the grate and is swept out below it.
  parts.add(
    'lock',
    slab([half * 2, 0.02, deep], [MIDDLE.x, FLOOR - 0.03, z], {
      hidden: ['left', 'right', 'back', 'bottom'],
    }),
    PALETTE.rubber,
  );
  const bars = 9;
  for (let i = 0; i < bars; i += 1)
    parts.add(
      'lock',
      slab(
        [half * 2, 0.03, (deep / bars) * 0.62],
        [MIDDLE.x, FLOOR, back + ((i + 0.5) * deep) / bars],
        {
          hidden: ['left', 'right', 'bottom', 'back'],
        },
      ),
      shade(PALETTE.steel, 0.62 + 0.05 * Math.sin(i * 2.4)),
    );
  // The far wall is padded in upright fields.
  const fields = 5;
  const rows = Array.from({ length: 2 }, (_, row) =>
    Array.from({ length: fields * 3 + 1 }, (_, column) => {
      const u = column / (fields * 3);
      const across = Math.abs(Math.sin(u * fields * Math.PI)) ** 0.5;
      return new Vector3(
        MIDDLE.x + (u - 0.5) * half * 2,
        low + row * (top - low),
        back + 0.06 * across,
      );
    }),
  );
  // Darker than the suit, so that the helmet stands out.
  parts.add('lock', gridSurface(rows), shade(PALETTE.lining, 0.6));
  const lens = LOCK_LAMP;
  parts.add(
    'lock',
    slab([0.62, 0.07, 0.17], [lens.x, top - 0.035, lens.z], { hidden: ['top'] }),
    PALETTE.shellDark,
  );
  parts.add(
    'glow',
    slab([0.54, 0.02, 0.1], [lens.x, top - 0.078, lens.z], { hidden: ['top'] }),
    PALETTE.linen,
  );
}

/** From the left wall of the lock: x along the wall toward the street, y up, z into the lock. */
const onLeft = (x: number, y: number, z: number): Vector3 =>
  new Vector3(MIDDLE.x - LOCK.half + z, FLOOR + 0.03 + INNER.height / 2 + y, INNER.z - x);

function addInnerDoor(parts: PartBin): void {
  const shape = { width: INNER.width, height: INNER.height, radius: 0.18, cornerSteps: 3 };
  parts.add(
    'lock',
    profileRing(
      shape,
      [
        [0.07, 0],
        [0.07, 0.03],
        [0, 0.035],
        [-0.012, -0.06],
      ],
      onLeft,
      { orient: false },
    ),
    PALETTE.shellDark,
  );
  // Behind it the warm light of the house, on the cloth of the passage.
  parts.add(
    'lock',
    profileRing(
      shape,
      [
        [-0.012, -0.12],
        [-0.03, -0.42],
      ],
      onLeft,
      { capEnd: true, orient: false },
    ),
    PALETTE.canvas,
  );
  // The leaf lies on the side of the house, where the pressure is, and slides toward the back.
  parts.add(
    'inner',
    profileRing(
      shape,
      [
        [0.03, -0.11],
        [0.03, -0.065],
        [-0.09, -0.065],
        [-0.12, -0.085],
      ],
      onLeft,
      { capEnd: true, orient: false },
    ),
    blend(PALETTE.ink, PALETTE.shellInside, 0.35),
  );
  parts.add(
    'inner',
    rope(
      [
        [-0.12, -0.085],
        [-0.1, -0.03],
        [0.1, -0.03],
        [0.12, -0.085],
      ].map(([y, z]) => onLeft(-INNER.width / 2 + 0.17, y!, z!)),
      0.014,
      5,
    ),
    PALETTE.accent,
  );
}

/** Hangs both leaves, and tells how each of them moves. Only one of them ever does. */
export function hangDoors(
  root: Group,
  parts: PartBin,
  { hard, glass, lock }: Record<'hard' | 'glass' | 'lock', Material>,
): { door: Motion; inner: Motion } {
  const leaf = hangOn(root, parts, {
    name: 'door',
    pin: at(PIN.x, 0, PIN.z),
    groups: { leaf: hard, 'leaf-glass': glass },
  });
  const hub = at(LEVER.x, LEVER.y, LEAF.front);
  const lever = hangOn(leaf, parts, { name: 'door-lever', pin: hub, groups: { lever: hard } });
  lever.position.copy(hub).sub(leaf.position);
  const inner = hangOn(root, parts, {
    name: 'inner-door',
    pin: onLeft(0, 0, 0),
    groups: { inner: lock },
  });
  const still = inner.position.z;
  const swing = (share: number): void => {
    leaf.rotation.y = LEAF.turn * share;
  };
  const slide = (share: number): void => {
    inner.position.z = still + INNER.slide * share;
  };
  return {
    door: {
      seconds: LEVER_SECONDS + SWING_SECONDS,
      loops: false,
      pose: (seconds) => {
        lever.rotation.z = LEVER.turn * pushed(seconds / LEVER_SECONDS);
        swing(pushed((seconds - LEVER_SECONDS) / SWING_SECONDS));
        slide(0);
      },
    },
    inner: {
      seconds: SLIDE_SECONDS,
      loops: false,
      pose: (seconds) => {
        lever.rotation.z = 0;
        swing(0);
        slide(pushed(seconds / SLIDE_SECONDS));
      },
    },
  };
}

/** The way in, from the ground before the deck to the middle of the lock, `shift` meters aside. */
export const houseDoorway = (shift: number): HomeDoorway => ({
  motion: 'door',
  at: [DOOR.x + shift, FLOOR, DOOR.z],
  heading: 0,
  floorMeters: WAY.deck,
  outMeters: WAY.ground,
  // One goes on until the leaf has room to close behind.
  inMeters: intoLock(DOOR.z - LOCK.back, clearOfLeaf(DOOR.width + LEAF.over) - PIN.z),
});
