import { Color, DoubleSide, type Group, type Mesh, Vector3 } from 'three';
import type { Motion } from '../../contract';
import { type HomeDoorway, intoLock } from '../../homes/doorway';
import { within } from '../../kit/hard-space';
import { hungSuit } from '../../kit/hung-suit';
import { hangOn, pushed, slideSeconds } from '../../kit/moving-door';
import { blend, PALETTE, shade, wornEdges } from '../../kit/palette';
import { gridSurface, loftLoops, type PartBin, profileRing, rope, softBox } from '../../kit/shapes';
import type { SurfaceKit } from '../../kit/surfaces';
import { FLOOR_METERS, portal } from './crate';
import type { Hull } from './form';

/**
 * Every harvest leaves on wheels, and a cart takes the whole lock. A leaf on hinges would need the
 * room in which the cart stands, so two halves slide apart behind the wall instead.
 *
 * They lie on the side where the air of the greenhouse is. It presses them outward on their seal,
 * and both have to come in by a hand's breadth before they can slide. The same pair stands once more
 * between the lock and the beds.
 */
const DOOR = { width: 1.02, height: 1.91, set: 0.56 } as const;
/** A function, because the crate and its door know each other, and one of them is read first. */
const middleMeters = (): number => FLOOR_METERS + 0.1 + DOOR.height / 2;
const HALF = {
  width: DOOR.width / 2 + 0.05,
  height: DOOR.height + 0.1,
  thick: 0.06,
  /** How far it comes in off its seal, and how far it slides. */
  inward: 0.045,
  aside: 0.535,
  kilograms: 26,
} as const;
/** The lock, measured from its outer leaves toward the beds. */
const LOCK = { half: 1.215, top: 2.8, deep: 1.24 } as const;
/** From the wall that the outer leaves close to the seal on which they lie. */
const SEAL = 0.17;

const FREE_SECONDS = 0.5;
/** A cord joins both halves, so one hand moves them together. */
const SLIDE_SECONDS = slideSeconds(2 * HALF.kilograms, HALF.aside);

type Pair = 'outer' | 'inner';
type Side = -1 | 1;
const SIDES = [-1, 1] as const;

/** From the middle of an opening: x to the right of whoever comes in, y up, z toward the street. */
const openingOf = (hull: Hull, pair: Pair) =>
  within(portal(hull), {
    position: [
      0,
      middleMeters(),
      pair === 'outer' ? -DOOR.set - SEAL : -DOOR.set - SEAL - LOCK.deep,
    ],
  });

export const lockLamp = (hull: Hull): Vector3 =>
  portal(hull)(0, LOCK.top - 0.14, -DOOR.set - SEAL - LOCK.deep * 0.45);

export function addDoor(parts: PartBin, hull: Hull): void {
  addFrame(parts, hull);
  for (const pair of ['outer', 'inner'] as const)
    for (const side of SIDES) addHalf(parts, hull, pair, side);
  addLock(parts, hull);
}

/** Its reveal runs in to the seal, for the leaves come from behind. */
function addFrame(parts: PartBin, hull: Hull): void {
  const shape = { width: DOOR.width, height: DOOR.height, radius: 0.27, cornerSteps: 6 };
  parts.add(
    'hard',
    profileRing(
      shape,
      [
        [0.13, SEAL - 0.02],
        [0.13, SEAL + 0.055],
        [0.115, SEAL + 0.065],
        [0.012, SEAL + 0.065],
        [0, SEAL + 0.05],
        [0, 0.004],
      ],
      openingOf(hull, 'outer'),
      { orient: false },
    ),
    wornEdges(PALETTE.shellDark),
  );
}

/** Group of what one half is made of. */
const named = (pair: Pair, side: Side): string => `${pair}-${side < 0 ? 'left' : 'right'}`;

/** Half a door: a pressed board with a tall light, a bar for the hand, and rubber where both meet. */
function addHalf(parts: PartBin, hull: Hull, pair: Pair, side: Side): void {
  const group = named(pair, side);
  const opening = openingOf(hull, pair);
  const board = within(opening, { position: [(side * HALF.width) / 2 + side * 0.004, 0, 0] });
  const paint = pair === 'outer' ? PALETTE.accent : blend(PALETTE.shell, PALETTE.shellInside, 0.5);
  const slot = { width: 0.17, height: 0.95, radius: 0.085, cornerSteps: 3 };
  // The light sits toward the seam, beside the faces of those who push.
  const slotAt = (x: number, y: number, z: number): Vector3 => board(x - side * 0.03, y + 0.3, z);
  const [w, h, t] = [HALF.width, HALF.height, HALF.thick];
  // The board around its light, in one piece from rim to rim.
  const ring = (grow: number, z: number): Vector3[] =>
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].flatMap(([sx, sy]) => {
      const corner = [sx! * (w / 2 + grow), sy! * (h / 2 + grow)] as const;
      return [board(corner[0], corner[1], z)];
    });
  const rim = (rows: Vector3[][]): unknown =>
    parts.add(group, gridSurface(rows, { closed: true }), PALETTE.rubber);
  rim([ring(0, -t), ring(0, -0.012), ring(-0.03, -0.006)]);
  // A lip on one of them lies over the seam, so that no light and no air gets through.
  if (side < 0)
    parts.add(
      group,
      loftLoops(
        [-t, -t - 0.012].map((z) => [
          opening(-0.03, -h / 2, z),
          opening(0.03, -h / 2, z),
          opening(0.03, h / 2, z),
          opening(-0.03, h / 2, z),
        ]),
        { capStart: true, capEnd: true },
      ),
      PALETTE.rubber,
    );
  for (const [z, flip, tone] of [
    [-0.0065, false, paint],
    [-t, true, shade(PALETTE.shellInside, 0.8)],
  ] as const)
    parts.add(group, boardFace([w - (flip ? 0 : 0.05), h - (flip ? 0 : 0.05)], slot, z), tone);
  parts.add(
    group,
    profileRing(
      slot,
      [
        [0.026, -0.008],
        [0.022, 0.008],
        [0, 0.008],
        [0, -t],
      ],
      slotAt,
      { orient: false },
    ),
    PALETTE.shellDark,
  );
  parts.add(
    `${group}-glass`,
    gridSurface([
      [slotAt(-0.09, -0.48, -0.03), slotAt(0.09, -0.48, -0.03)],
      [slotAt(-0.09, 0.48, -0.03), slotAt(0.09, 0.48, -0.03)],
    ]),
    PALETTE.linen,
  );
  // Carts push it open and scrape it.
  parts.add(
    group,
    profileRing(
      { width: w - 0.13, height: 0.28, radius: 0.04, cornerSteps: 2 },
      [
        [0, -0.008],
        [-0.004, 0.002],
      ],
      (x, y, z) => board(x, y - h / 2 + 0.25, z),
      { capEnd: true, orient: false },
    ),
    PALETTE.fitting,
  );
  const grip = [
    [-0.2, -0.005],
    [-0.18, 0.05],
    [0.18, 0.05],
    [0.2, -0.005],
  ].map(([y, z]) => board(-side * (w / 2 - 0.075), y! - 0.08, z!));
  parts.add(group, rope(grip, 0.0135, 6), pair === 'outer' ? PALETTE.steel : PALETTE.accent);

  /** A flat face with a hole for the light, joined corner by corner. */
  function boardFace(
    [wide, high]: readonly [number, number],
    hole: typeof slot,
    z: number,
  ): ReturnType<typeof gridSurface> {
    const around = 24;
    // Shade is kept at the corners, so those of the rim need others beside them that stand free.
    const loops = [0, 0.86, 1].map((edge) =>
      Array.from({ length: around }, (_, i) => {
        const angle = (i / around) * Math.PI * 2;
        const [c, s] = [Math.cos(angle), Math.sin(angle)];
        if (edge) {
          const reach = 1 / Math.max(Math.abs(c), Math.abs(s));
          return board((c * reach * wide * edge) / 2, s * reach * (high / 2 - (1 - edge) * 0.4), z);
        }
        const straight = hole.height / 2 - hole.radius;
        return slotAt(c * hole.radius, s * hole.radius + Math.sign(s) * straight, z);
      }),
    );
    return gridSurface(loops, { closed: true });
  }
}

/** A dim room as large as a cart: padded walls, a grate, and what people take off or carry out. */
function addLock(parts: PartBin, hull: Hull): void {
  const space = within(portal(hull), { position: [0, 0, -DOOR.set - SEAL] });
  const { half, top, deep } = LOCK;
  const low = FLOOR_METERS;
  const face = (corners: [number, number, number][], tone: number, paint = PALETTE.lining): void =>
    void parts.add(
      'lock',
      gridSurface([
        [space(...corners[0]!), space(...corners[1]!)],
        [space(...corners[3]!), space(...corners[2]!)],
      ]),
      shade(paint, tone),
    );
  for (const side of SIDES)
    face(
      [
        [side * half, low, 0],
        [side * half, low, -deep],
        [side * half, top, -deep],
        [side * half, top, 0],
      ],
      0.82,
    );
  face(
    [
      [-half, top, 0],
      [half, top, 0],
      [half, top, -deep],
      [-half, top, -deep],
    ],
    0.95,
  );
  // Water and grit fall through the grate.
  face(
    [
      [-half, low - 0.02, 0],
      [half, low - 0.02, 0],
      [half, low - 0.02, -deep],
      [-half, low - 0.02, -deep],
    ],
    1,
    PALETTE.rubber,
  );
  const bars = 10;
  for (let i = 0; i < bars; i += 1) {
    const z = -((i + 0.5) * deep) / bars;
    const [front, back] = [z + 0.037, z - 0.037];
    face(
      [
        [-half, low + 0.012, front],
        [half, low + 0.012, front],
        [half, low + 0.012, back],
        [-half, low + 0.012, back],
      ],
      0.6 + 0.05 * Math.sin(i * 2.4),
      PALETTE.steel,
    );
    face(
      [
        [-half, low - 0.02, front],
        [half, low - 0.02, front],
        [half, low + 0.012, front],
        [-half, low + 0.012, front],
      ],
      0.35,
      PALETTE.steel,
    );
  }
  // The wall that the inner pair closes.
  const [w, h, middle] = [DOOR.width / 2, DOOR.height / 2, middleMeters()];
  for (const [x0, x1, y0, y1] of [
    [-half, -w, low, top],
    [w, half, low, top],
    [-w, w, middle + h, top],
    [-w, w, low, middle - h],
  ] as const)
    face(
      [
        [x0, y0, -deep + 0.03],
        [x1, y0, -deep + 0.03],
        [x1, y1, -deep + 0.03],
        [x0, y1, -deep + 0.03],
      ],
      0.7,
    );
  parts.add(
    'lock',
    profileRing(
      { width: DOOR.width - 0.012, height: DOOR.height - 0.012, radius: 0.05, cornerSteps: 2 },
      [
        [0.07, 0.03],
        [0.065, 0.05],
        [0, 0.05],
        [0, 0],
      ],
      openingOf(hull, 'inner'),
      { orient: false },
    ),
    PALETTE.shellDark,
  );
  hungSuit(parts, 'lock', {
    at: within(space, { position: [half, low + 0.012, -0.78], facing: [-0.92, 0, 0.4] }),
  });
  // Two boxes that wait for the next cart.
  for (const [i, turn] of [0.05, -0.08].entries()) {
    const box = softBox([0.4, 0.24, 0.56], [0, 0, 0], 0.03, [0, turn, 0], 1);
    const position = box.getAttribute('position');
    const place = new Vector3();
    for (let k = 0; k < position.count; k += 1) {
      place.fromBufferAttribute(position, k);
      position.setXYZ(
        k,
        ...space(place.x - half + 0.26, place.y + low + 0.135 + i * 0.25, place.z - 0.66).toArray(),
      );
    }
    box.computeVertexNormals();
    parts.add('lock', box, i ? PALETTE.wood : PALETTE.woodDark);
  }
  const lamp = lockLamp(hull);
  parts.add(
    'lock',
    softBox([0.17, 0.06, 0.62], [lamp.x, LOCK.top - 0.03, lamp.z], 0.02, [0, 0, 0], 1),
    PALETTE.shellDark,
  );
  parts.add(
    'glow',
    softBox([0.1, 0.02, 0.54], [lamp.x, LOCK.top - 0.066, lamp.z], 0.009, [0, 0, 0], 1),
    PALETTE.linen,
  );
}

/**
 * Hangs all four halves and lights the lock. The outer pair closes before the inner one opens,
 * because each motion holds the other pair shut.
 */
export function hangDoors(
  root: Group,
  parts: PartBin,
  hull: Hull,
  { surfaces, nightness, lit }: { surfaces: SurfaceKit; nightness: number; lit: number },
): { door: Motion; inner: Motion } {
  const lock = surfaces.createSurface({
    vertexColors: true,
    color: 0xffffff,
    side: DoubleSide,
    roughness: 0.8,
    dust: 0,
    room: {
      position: lockLamp(hull),
      color: new Color(1, 0.8, 0.56),
      intensity: (0.35 + 0.3 * nightness) * lit,
    },
  });
  root.add(parts.mesh('lock', lock));
  const { material: hard } = root.getObjectByName('hard') as Mesh;
  if (Array.isArray(hard)) throw new Error('The leaves take one material');
  const glass = surfaces.createGlass();
  const pair = (which: Pair): ((seconds: number) => void) => {
    const opening = openingOf(hull, which);
    const [middle, right, back] = [opening(0, 0, 0), opening(1, 0, 0), opening(0, 0, -1)];
    const halves = SIDES.map((side) => {
      const name = named(which, side);
      const node = hangOn(root, parts, {
        name: `door-${name}`,
        pin: middle,
        groups: { [name]: which === 'outer' ? hard : lock, [`${name}-glass`]: glass },
      });
      return {
        node,
        aside: right
          .clone()
          .sub(middle)
          .multiplyScalar(side * HALF.aside),
      };
    });
    const inward = back.clone().sub(middle).multiplyScalar(HALF.inward);
    return (seconds) => {
      const free = pushed(seconds / FREE_SECONDS);
      const slid = pushed((seconds - FREE_SECONDS * 0.8) / SLIDE_SECONDS);
      for (const { node, aside } of halves)
        node.position.copy(middle).addScaledVector(inward, free).addScaledVector(aside, slid);
    };
  };
  const [outer, inner] = [pair('outer'), pair('inner')];
  const seconds = FREE_SECONDS * 0.8 + SLIDE_SECONDS;
  return {
    door: {
      seconds,
      loops: false,
      pose: (time) => {
        outer(time);
        inner(0);
      },
    },
    inner: {
      seconds,
      loops: false,
      pose: (time) => {
        outer(0);
        inner(time);
      },
    },
  };
}

/** Up the ramp, through the hood, and into the middle of the lock. */
export function greenhouseDoorway(hull: Hull): HomeDoorway {
  const { x, y, z } = portal(hull)(0, FLOOR_METERS, -DOOR.set);
  return {
    motion: 'door',
    at: [x, y, z],
    heading: Math.PI / 2,
    floorMeters: DOOR.set + 0.05,
    outMeters: DOOR.set + 0.05 + 1.65,
    inMeters: intoLock(SEAL + LOCK.deep, 1.1),
  };
}
