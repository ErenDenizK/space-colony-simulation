import { CatmullRomCurve3, Path, Shape, ShapeGeometry, Vector2, Vector3 } from 'three';
import { smoothTurned, stepsFor, toSpace } from '../../kit/hard-space';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  loftLoops,
  type PartBin,
  place,
  profileRing,
  type RingShape,
  rod,
  rope,
  roundedRectangle,
  softBox,
  turned,
} from '../../kit/shapes';
import { ribbon, type Spot } from '../../kit/soft-parts';
import {
  CAB,
  CAB_BACK,
  CAB_FLOOR,
  CAB_FRONT,
  DOOR,
  DOOR_CENTER,
  DOOR_WALL,
  LEVER_BELOW,
  PORT_Y,
  WINDOW,
  WINDOW_CENTER,
} from './form';

const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const [LEFT, RIGHT] = [CAB_BACK + 0.09, CAB_FRONT - 0.17];
const [FLOOR, CEILING] = [CAB_FLOOR, CAB.center.y + CAB.height / 2 - 0.08];
const [FAR, NEAR] = [-CAB.depth / 2 + 0.1, DOOR_WALL - 0.165];
const CORNER = 0.24;

/** Where the light of the cab comes from: a strip above the back seats. */
export const CAB_LAMP = v(1.0, CEILING - 0.3, -0.05);

export function addInterior(parts: PartBin, random: () => number): void {
  addShell(parts);
  for (const z of [-0.52, 0.28]) addSeat(parts, z);
  addConsole(parts, random());
  addBench(parts);
  addPockets(parts);
}

function addShell(parts: PartBin): void {
  const [width, height] = [RIGHT - LEFT, CEILING - FLOOR];
  const [cx, cy] = [(LEFT + RIGHT) / 2, (FLOOR + CEILING) / 2];
  const steps = stepsFor(CORNER);
  const outline = roundedRectangle(width, height, CORNER, steps);
  // Ceiling, back, and floor in one bend. The front wall has the window and is a plate of its own.
  parts.add(
    'room',
    loftLoops(
      [FAR, NEAR].map((z) => outline.map((p) => v(cx + p.x, cy + p.y, z))),
      { closed: false, orient: false },
    ),
    PALETTE.lining,
  );
  const front = new Shape(roundedRectangle(NEAR - FAR, height - CORNER * 2, 0.001, 1));
  const middle = (NEAR + FAR) / 2;
  // Its hole ends behind the lip of the window's lining. The door side has less room for it.
  front.holes.push(
    new Path(
      roundedRectangle(WINDOW.width + 0.08, WINDOW.height + 0.14, WINDOW.radius + 0.05, 16)
        .map((p) => p.add(new Vector2(middle + 0.03, WINDOW_CENTER.y - cy)))
        .reverse(),
    ),
  );
  parts.add(
    'room',
    place(new ShapeGeometry(front), [CAB_FRONT - 0.16, cy, middle], [0, Math.PI / 2, 0]),
    PALETTE.lining,
  );
  // A rubber edge where the lining of the window ends, as on any opening that a hand holds.
  parts.add(
    'room',
    profileRing(
      { width: WINDOW.width, height: WINDOW.height, radius: WINDOW.radius, cornerSteps: 12 },
      [
        [0.09, -0.12],
        [0.05, -0.12],
        [0.036, -0.14],
        [0.03, -0.148],
        [0.03, -0.168],
        [0.04, -0.178],
        [0.09, -0.18],
      ],
      (x, y, z) => v(CAB_FRONT + z, WINDOW_CENTER.y + y, WINDOW_CENTER.z - x),
      { orient: false, closeProfile: true },
    ),
    PALETTE.rubber,
  );
  const end = (hole: boolean): ShapeGeometry => {
    const plate = new Shape(roundedRectangle(width, height, CORNER, steps));
    if (hole)
      plate.holes.push(
        new Path(
          roundedRectangle(0.34, 0.34, 0.17, 18)
            .map((p) => p.add(new Vector2(DOOR_CENTER.x - cx, PORT_Y - cy)))
            .reverse(),
        ),
      );
    return new ShapeGeometry(plate);
  };
  parts.add('room', end(false).translate(cx, cy, FAR), PALETTE.lining);
  parts.add('room', end(true).translate(cx, cy, NEAR), PALETTE.lining);
  parts.add(
    'room',
    profileRing(
      { width: 0.34, height: 0.34, radius: 0.17, cornerSteps: 9 },
      [
        [0.03, NEAR - 0.012],
        [0, NEAR - 0.012],
        [0, DOOR_WALL - 0.01],
      ],
      (x, y, z) => v(DOOR_CENTER.x + x, PORT_Y + y, z),
      { orient: false },
    ),
    PALETTE.shellDark,
  );
  addInnerDoor(parts);
  // A dark mat for boots.
  parts.add(
    'room',
    softBox([width - 0.36, 0.024, NEAR - FAR - 0.1], [cx, FLOOR + 0.012, middle], 0.01),
    PALETTE.woodDark,
  );
  // A lamp strip runs across the ceiling behind the seats.
  parts.add(
    'room',
    softBox([0.13, 0.05, 1.1], [0.82, CEILING - 0.02, -0.12], 0.022, [0, 0, 0], 1),
    PALETTE.shellInside,
  );
  parts.add(
    'cabGlow',
    softBox([0.075, 0.024, 0.98], [0.82, CEILING - 0.048, -0.12], 0.011, [0, 0, 0], 1),
    PALETTE.linen,
  );
}

/** The door seen from inside: a frame that stands off the wall, the leaf, its port, and its lever. */
function addInnerDoor(parts: PartBin): void {
  const { x, y } = DOOR_CENTER;
  // Into the room is -z here.
  const space = (px: number, py: number, out: number): Vector3 => v(x + px, y + py, NEAR - out);
  const steps = stepsFor(DOOR.radius);
  const shape = { width: DOOR.width, height: DOOR.height, radius: DOOR.radius, cornerSteps: steps };
  const add = (
    profile: readonly (readonly [number, number])[],
    ring: RingShape = shape,
    paint = frame,
  ) => parts.add('room', profileRing(ring, profile, space, { orient: false }), paint);
  const frame = blend(PALETTE.shell, PALETTE.shellInside, 0.3);
  add([
    [0.075, 0],
    [0.075, 0.034],
    [0.066, 0.042],
    [0.012, 0.042],
    [0.002, 0.034],
    [0.002, 0.004],
  ]);
  // A dark gap, then the leaf with the same pressed field as on its outer side.
  add(
    [
      [0.003, 0.003],
      [-0.012, 0.003],
    ],
    shape,
    PALETTE.rubber,
  );
  add(
    [
      [-0.012, 0.002],
      [-0.012, 0.018],
      [-0.02, 0.026],
      [-0.12, 0.026],
      [-0.135, 0.014],
    ],
    shape,
    PALETTE.accent,
  );
  const portY = PORT_Y - y;
  const field = new Shape(
    roundedRectangle(DOOR.width - 0.268, DOOR.height - 0.268, DOOR.radius - 0.134, 14),
  );
  field.holes.push(
    new Path(
      roundedRectangle(0.3, 0.3, 0.15, 14)
        .map((p) => p.add(new Vector2(0, portY)))
        .reverse(),
    ),
  );
  parts.add(
    'room',
    place(new ShapeGeometry(field), [x, y, NEAR - 0.0145], [0, Math.PI, 0]),
    PALETTE.accent,
  );
  add(
    [
      [0.036, 0.014],
      [0.036, 0.034],
      [0.028, 0.042],
      [0.008, 0.042],
      [0, 0.034],
      [0, -0.12],
    ].map(([a, b]) => [a!, b!] as const),
    { width: 0.3, height: 0.3, radius: 0.15, cornerSteps: 12 },
    PALETTE.shellDark,
  );
  // The lever on the same height as outside, and the rod that it turns.
  const rodX = DOOR.width / 2 - 0.075;
  parts.add('room', rod(space(rodX, -0.5, 0.05), space(rodX, 0.5, 0.05), 0.011, 12), PALETTE.steel);
  for (const h of [-0.42, -LEVER_BELOW, 0.42])
    parts.add(
      'room',
      softBox([0.05, 0.07, 0.05], [x + rodX, y + h, NEAR - 0.045], 0.012),
      PALETTE.shellDark,
    );
  parts.add(
    'room',
    rope(
      [
        [rodX, 0.06],
        [rodX - 0.05, 0.085],
        [rodX - 0.13, 0.09],
        [rodX - 0.24, 0.09],
      ].map(([a, b]) => space(a!, -LEVER_BELOW, b!)),
      0.0145,
      12,
    ),
    PALETTE.steel,
  );
}

/** A seat for a person in a suit: a molded wooden shell with loose cushions. */
function addSeat(parts: PartBin, z: number): void {
  const x = 1.24;
  const tilt = -0.17;
  const y = FLOOR + 0.42;
  const box = (
    size: [number, number, number],
    at: [number, number, number],
    radius: number,
    color = PALETTE.wool,
    turn = 0,
  ): void => {
    parts.add(
      'room',
      softBox(
        size,
        [x + at[0], y + at[1], z + at[2]],
        radius,
        [0, 0, turn],
        radius > 0.055 ? 2 : 1,
      ),
      color,
    );
  };
  box([0.54, 0.05, 0.52], [0, -0.045, 0], 0.024, PALETTE.wood, 0.06);
  box([0.5, 0.13, 0.47], [0.02, 0.04, 0], 0.06, PALETTE.wool, 0.06);
  const back = (along: number, out: number): [number, number, number] => [
    -0.26 - Math.sin(-tilt) * along + out * Math.cos(tilt),
    0.02 + along * Math.cos(tilt),
    0,
  ];
  box([0.05, 0.84, 0.52], back(0.42, -0.02), 0.024, PALETTE.wood, -tilt);
  box([0.12, 0.6, 0.45], back(0.34, 0.06), 0.057, PALETTE.wool, -tilt);
  box([0.11, 0.17, 0.32], back(0.76, 0.06), 0.053, PALETTE.linen, -tilt);
  addBelt(parts, (along, out, aside) => {
    const [bx, by] = back(along, out);
    return v(x + bx, y + by, z + aside);
  });
  parts.add('room', rod(v(x, FLOOR, z), v(x, y - 0.05, z), 0.055, 20), PALETTE.shellDark);
  parts.add('room', rod(v(x, FLOOR, z), v(x, FLOOR + 0.035, z), 0.15, 32), PALETTE.shellDark);
}

/**
 * A shoulder belt that comes over the back of the seat, follows the cushion, and ends in a buckle at
 * the hip. `on` gives a place on the seat: up along the back, out from it, and sideways.
 */
function addBelt(parts: PartBin, on: (along: number, out: number, aside: number) => Vector3): void {
  const across = 0.036;
  const tape = (points: readonly (readonly [number, number, number])[]): void => {
    const curve = new CatmullRomCurve3(points.map((p) => on(...p)));
    const line = curve.getSpacedPoints(20);
    // Its width lies across the seat, and its face looks away from the cushion.
    const spots: Spot[] = line.map((point, i) => {
      const along = line[Math.min(20, i + 1)]!.clone().sub(line[Math.max(0, i - 1)]!);
      const wide = v(0, 0, 1).addScaledVector(along, -along.z / along.lengthSq());
      return { point, normal: wide.cross(along).normalize() };
    });
    parts.add('room', ribbon(spots, across, 0.005), PALETTE.webbing);
  };
  tape([
    [0.7, -0.052, 0.2],
    [0.83, -0.05, 0.2],
    [0.85, -0.02, 0.2],
    [0.82, 0.012, 0.2],
    [0.7, 0.035, 0.195],
    [0.645, 0.085, 0.185],
    [0.58, 0.122, 0.165],
    [0.4, 0.127, 0.08],
    [0.22, 0.128, -0.02],
    [0.1, 0.136, -0.11],
    [0.075, 0.16, -0.125],
  ]);
  // The lap belt lies loose over the seat, from the other hip to the same buckle.
  tape([
    [-0.04, 0.12, 0.262],
    [0.05, 0.135, 0.25],
    [0.105, 0.16, 0.2],
    [0.09, 0.21, 0.1],
    [0.088, 0.225, 0],
    [0.09, 0.2, -0.1],
    [0.085, 0.17, -0.125],
  ]);
  const at = on(0.095, 0.165, -0.15);
  parts.add(
    'room',
    softBox([0.07, 0.03, 0.055], [at.x, at.y, at.z], 0.01, [0, 0, 0.25], 2),
    PALETTE.shellDark,
  );
  parts.add(
    'room',
    softBox([0.026, 0.012, 0.034], [at.x + 0.012, at.y + 0.016, at.z], 0.005, [0, 0, 0.25]),
    PALETTE.accent,
  );
}

function addConsole(parts: PartBin, habit: number): void {
  const top = WINDOW_CENTER.y - WINDOW.height / 2 - 0.01;
  const [z0, z1] = [FAR + 0.03, NEAR - 0.02];
  const middle = (z0 + z1) / 2;
  // The shelf under the window is wood; the dark console hangs below it and faces the seats.
  parts.add(
    'room',
    softBox([0.34, 0.035, z1 - z0], [RIGHT - 0.17, top - 0.02, middle], 0.016, [0, 0, 0], 1),
    PALETTE.wood,
  );
  parts.add(
    'room',
    softBox([0.24, 0.32, z1 - z0 - 0.06], [RIGHT - 0.15, top - 0.2, middle], 0.05, [0, 0, 0], 2),
    PALETTE.shell,
  );
  // A compass ball in a ring, which can be read from both seats and needs no power.
  const compass = v(RIGHT - 0.13, top + 0.002, -0.2);
  parts.add(
    'room',
    turned(
      [
        [0.056, 0],
        [0.058, 0.006],
        [0.05, 0.03],
        [0.052, 0.036],
        [0.044, 0.04],
      ],
      [compass.x, compass.y, compass.z],
      32,
    ),
    PALETTE.shellDark,
  );
  parts.add(
    'room',
    place(
      smoothTurned(
        Array.from({ length: 8 }, (_, i) => {
          const angle = (i / 7) * (Math.PI / 2);
          return [Math.max(0.001, 0.045 * Math.cos(angle)), 0.036 + 0.045 * Math.sin(angle)];
        }),
        28,
      ),
      compass,
      [-Math.PI / 2, 0, 0],
    ),
    (p) => (Math.abs(p.y - compass.y - 0.052) < 0.005 ? PALETTE.wool : PALETTE.linen),
  );
  // Steering yoke on its column.
  const hub = v(RIGHT - 0.42, top + 0.15, -0.52);
  parts.add('room', rod(v(RIGHT - 0.16, top - 0.03, -0.52), hub, 0.026, 16), PALETTE.shellDark);
  addInstruments(parts, v(RIGHT - 0.2, top + 0.135, -0.52));
  const tilt = (u: number, w: number): Vector3 => hub.clone().add(v(-u * 0.42, u * 0.9, w));
  const ring = Array.from({ length: 30 }, (_, i) => {
    const angle = (i / 30) * Math.PI * 2;
    return tilt(Math.sin(angle) * 0.165, Math.cos(angle) * 0.165);
  });
  parts.add('room', rope(ring, 0.017, 8, true), PALETTE.rubber);
  for (const angle of [Math.PI, Math.PI * 1.5, 0])
    parts.add(
      'room',
      rod(hub, tilt(Math.sin(angle) * 0.165, Math.cos(angle) * 0.165), 0.011, 10),
      PALETTE.steel,
    );
  parts.add(
    'room',
    turned(
      [
        [0.04, -0.012],
        [0.04, 0.012],
        [0.03, 0.02],
      ],
      [hub.x, hub.y, hub.z],
      24,
    ),
    PALETTE.shellDark,
  );
  // One lever for drive, one for the brake, each with an ochre knob.
  for (const [z, lean] of [
    [-0.17, 0.05],
    [-0.09, -0.04],
  ] as const) {
    const foot = v(RIGHT - 0.27, top - 0.04, z);
    const knob = v(RIGHT - 0.3 + lean, top + 0.17, z);
    parts.add('room', rod(foot, knob, 0.009, 10), PALETTE.steel);
    parts.add(
      'room',
      turned(
        [
          [0.012, -0.024],
          [0.024, -0.012],
          [0.027, 0.004],
          [0.02, 0.02],
          [0.008, 0.026],
        ],
        [knob.x, knob.y, knob.z],
        20,
      ),
      PALETTE.accent,
    );
  }
  // The habit: a cup that somebody left on the shelf, on the passenger's side.
  const cup: [number, number, number] = [RIGHT - 0.12, top, 0.14 + 0.36 * habit];
  parts.add(
    'room',
    turned(
      [
        [0.034, 0],
        [0.04, 0.008],
        [0.041, 0.09],
        [0.036, 0.092],
        [0.034, 0.07],
      ],
      cup,
      28,
    ),
    PALETTE.linen,
  );
  parts.add(
    'room',
    rope(
      Array.from({ length: 13 }, (_, i) => {
        const angle = -Math.PI / 2 + (i / 12) * Math.PI;
        return v(
          cup[0],
          cup[1] + 0.048 + Math.sin(angle) * 0.026,
          cup[2] + 0.038 + Math.cos(angle) * 0.026,
        );
      }),
      0.006,
      8,
    ),
    PALETTE.linen,
  );
}

/** Speed and charge: two dials side by side in one hooded housing that rides on the column. */
function addInstruments(parts: PartBin, center: Vector3): void {
  const space = toSpace({ position: center, facing: [-1, 0.42, 0] });
  const shape: RingShape = { width: 0.36, height: 0.165, radius: 0.07, cornerSteps: 8 };
  // From outside one sees its back: a pressed cover with a round shoulder.
  parts.add(
    'room',
    profileRing(
      shape,
      [
        [-0.05, -0.075],
        [-0.034, -0.073],
        [-0.014, -0.06],
        [-0.003, -0.04],
        [0, -0.015],
        [0, 0.03],
        [-0.004, 0.036],
        [-0.01, 0.036],
        [-0.014, 0.03],
        [-0.014, 0.012],
      ],
      space,
      { capStart: true, capEnd: true, orient: false },
    ),
    (_p, _n, index) => shade(PALETTE.shell, index < 4 * 36 ? 1.12 : 1),
  );
  // The hood shades the dials from the low sun.
  const edge = roundedRectangle(shape.width, shape.height, shape.radius, 12).filter(
    (p) => p.y > 0.012,
  );
  parts.add(
    'room',
    loftLoops(
      [
        [0.001, 0.01],
        [0.009, 0.014],
        [0.009, 0.085],
        [0.005, 0.09],
        [0, 0.085],
        [0, 0.02],
      ].map(([out, z]) =>
        edge.map((p) => {
          // It is long above and runs out toward the sides.
          const share = Math.min(1, (p.y - 0.012) / 0.06);
          const grow = 1 + out! / 0.09;
          return space(p.x * grow, p.y * grow, 0.012 + (z! - 0.012) * (0.25 + 0.75 * share));
        }),
      ),
      { closed: false, orient: false },
    ),
    PALETTE.shellDark,
  );
  for (const x of [-0.083, 0.083]) {
    const dial = toSpace({ position: space(x, -0.004, 0.012), facing: [-1, 0.42, 0] });
    const ring = (r: number, z: number): Vector3[] =>
      Array.from({ length: 28 }, (_, i) => {
        const angle = (i / 28) * Math.PI * 2;
        return dial(Math.cos(angle) * r, Math.sin(angle) * r, z);
      });
    parts.add(
      'room',
      loftLoops([ring(0.062, 0), ring(0.06, 0.012), ring(0.054, 0.012), ring(0.052, 0.002)], {
        orient: false,
      }),
      PALETTE.steel,
    );
    parts.add('cabGlow', loftLoops([ring(0.053, 0.003), ring(0.001, 0.003)]), PALETTE.linen);
  }
}

/** Two more people sit at the back, or one lies down. Above them, a shelf holds what they need. */
function addBench(parts: PartBin): void {
  const middle = (FAR + NEAR) / 2;
  const depth = NEAR - FAR - 0.12;
  const y = FLOOR + 0.4;
  parts.add(
    'room',
    softBox([0.42, 0.36, depth], [LEFT + 0.23, FLOOR + 0.19, middle], 0.03, [0, 0, 0], 1),
    PALETTE.wood,
  );
  for (const side of [-1, 1]) {
    const z = middle + (side * depth) / 4;
    parts.add(
      'room',
      softBox([0.46, 0.11, depth / 2 - 0.02], [LEFT + 0.25, y + 0.03, z], 0.05, [0, 0, 0], 1),
      PALETTE.wool,
    );
    parts.add(
      'room',
      softBox([0.1, 0.46, depth / 2 - 0.05], [LEFT + 0.08, y + 0.33, z], 0.045, [0, 0, 0.08], 1),
      PALETTE.wool,
    );
  }
  const shelf = CEILING - 0.42;
  parts.add(
    'room',
    softBox([0.26, 0.028, depth], [LEFT + 0.14, shelf, middle], 0.012, [0, 0, 0], 1),
    PALETTE.wood,
  );
  parts.add(
    'room',
    rod(
      v(LEFT + 0.26, shelf + 0.07, FAR + 0.06),
      v(LEFT + 0.26, shelf + 0.07, NEAR - 0.06),
      0.009,
      10,
    ),
    PALETTE.steel,
  );
  // Two rolled blankets, one box, and one flask.
  for (const [z, r, color] of [
    [-0.66, 0.085, PALETTE.linen],
    [-0.46, 0.08, PALETTE.ink],
  ] as const) {
    parts.add(
      'room',
      place(
        smoothTurned(
          [
            [0.001, -0.115],
            [r * 0.6, -0.115],
            [r * 0.95, -0.1],
            [r, -0.08],
            [r, 0.08],
            [r * 0.95, 0.1],
            [r * 0.6, 0.115],
            [0.001, 0.115],
          ],
          28,
        ),
        [LEFT + 0.14, shelf + 0.014 + r, z],
        [0, Math.PI / 2, 0],
      ),
      color,
    );
  }
  parts.add(
    'room',
    softBox([0.2, 0.17, 0.32], [LEFT + 0.13, shelf + 0.1, 0.06], 0.02, [0, 0, 0], 1),
    blend(PALETTE.shell, PALETTE.linen, 0.25),
  );
  parts.add(
    'room',
    turned(
      [
        [0.05, 0],
        [0.052, 0.01],
        [0.052, 0.17],
        [0.036, 0.2],
        [0.036, 0.235],
        [0.03, 0.24],
      ],
      [LEFT + 0.14, shelf + 0.014, 0.4],
      28,
    ),
    shade(PALETTE.accent, 0.95),
  );
}

/** Pockets of canvas on the far wall, with the rolled plans of the day: the driver reaches them. */
function addPockets(parts: PartBin): void {
  const [x0, y, z] = [1.62, 1.86, FAR];
  parts.add('room', softBox([0.78, 0.5, 0.02], [x0, y + 0.04, z + 0.012], 0.009), PALETTE.ballast);
  parts.add('room', softBox([0.82, 0.035, 0.03], [x0, y + 0.29, z + 0.018], 0.012), PALETTE.wood);
  for (const i of [-1, 0, 1]) {
    const x = x0 + i * 0.25;
    parts.add(
      'room',
      softBox([0.23, 0.27, 0.075], [x, y - 0.06, z + 0.045], 0.034, [0, 0, 0], 1),
      PALETTE.linen,
    );
    parts.add(
      'room',
      softBox([0.235, 0.022, 0.085], [x, y + 0.07, z + 0.046], 0.0095),
      PALETTE.webbing,
    );
  }
  for (const [x, height, lean, color] of [
    [x0 - 0.3, 0.33, 0.06, PALETTE.linen],
    [x0 - 0.23, 0.27, -0.05, PALETTE.canvasSoil],
    [x0 + 0.24, 0.24, 0.04, PALETTE.ink],
  ] as const)
    parts.add(
      'room',
      rod(v(x, y - 0.1, z + 0.05), v(x + lean, y - 0.06 + height, z + 0.05), 0.024, 16),
      color,
    );
}
