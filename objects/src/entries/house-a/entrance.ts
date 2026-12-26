import { Matrix4, Vector3 } from 'three';
import {
  bar,
  bentLine,
  box,
  circle,
  fill,
  line,
  type PartBin,
  rim,
  roundedRectangle,
  turned,
} from './geometry';
import type { Palette } from './palette';

/** Height of the airlock floor. Dust blows along the ground, so the door starts above it. */
export const FLOOR_HEIGHT = 0.17;
export const NICHE_WIDTH = 1.5;
const DOOR_WIDTH = 1.02;
const DOOR_HEIGHT = 2.1;
const DOOR_PLANE = -0.86;
/** A plug door: the air inside presses it into its seat, so it needs no strong lock. */
const LEAF_FACE = DOOR_PLANE + 0.02;

function addDoor(bin: PartBin, palette: Palette, place: Matrix4): void {
  const middle = FLOOR_HEIGHT + 0.03 + DOOR_HEIGHT / 2;
  const opening = roundedRectangle(DOOR_WIDTH, DOOR_HEIGHT, 0.17, 0, middle, 7);
  bin.add(
    'enamel',
    rim(opening, [
      [0.62, DOOR_PLANE],
      [0.1, DOOR_PLANE, 0.012],
      [0.085, DOOR_PLANE + 0.085, 0.014],
      [0.015, DOOR_PLANE + 0.085, 0.014],
      [0, DOOR_PLANE - 0.08],
    ]),
    palette.enamel,
    { place },
  );
  bin.add(
    'dark',
    rim(opening, [
      [0.02, DOOR_PLANE - 0.012],
      [-0.03, DOOR_PLANE - 0.012],
    ]),
    palette.dark,
    { place },
  );
  bin.add(
    'enamel',
    rim(opening, [
      [-0.014, LEAF_FACE - 0.07],
      [-0.014, LEAF_FACE, 0.016],
      [-0.105, LEAF_FACE, 0.02],
      [-0.135, LEAF_FACE - 0.026, 0.02],
      [-0.17, LEAF_FACE - 0.026],
    ]),
    palette.enamel,
    { place },
  );
  const paneCenter = 1.66;
  const pane = roundedRectangle(0.2, 0.44, 0.07, 0, paneCenter, 6);
  bin.add('enamel', faceAround(opening, pane, LEAF_FACE - 0.026), palette.enamel, { place });
  bin.add(
    'dark',
    rim(pane, [
      [0.05, LEAF_FACE - 0.03],
      [0.05, LEAF_FACE - 0.004, 0.008],
      [0.012, LEAF_FACE - 0.004, 0.01],
      [0, LEAF_FACE - 0.05],
    ]),
    palette.dark,
    { place },
  );
  bin.add('glass', fill(pane, LEAF_FACE - 0.035, 0.01), palette.enamel, { place });

  // The pull: long enough for a thick glove at any height, and the only bright thing out here.
  const handle = bentLine(
    [
      new Vector3(0.31, 0.92, LEAF_FACE - 0.03),
      new Vector3(0.31, 0.92, LEAF_FACE + 0.075),
      new Vector3(0.31, 1.42, LEAF_FACE + 0.075),
      new Vector3(0.31, 1.42, LEAF_FACE - 0.03),
    ],
    0.05,
  );
  bin.add('enamel', bar(handle, 0.017, 20, 10), palette.touch, { place });
  for (const y of [0.92, 1.42]) {
    const foot = turned(
      [
        [0.034, 0],
        [0.034, 0.014, 0.006],
        [0, 0.014],
      ],
      20,
    ).rotateX(Math.PI / 2);
    foot.translate(0.31, y, LEAF_FACE - 0.026);
    bin.add('dark', foot, palette.dark, { place });
  }
  // Hinges stand outside the seal, where a gloved hand can grease and replace them.
  for (const y of [0.58, 1.9]) {
    for (const [offset, height] of [
      [-0.075, 0.07],
      [0, 0.07],
      [0.075, 0.07],
    ] as const) {
      const knuckle = turned(
        [
          [0, -height / 2],
          [0.032, -height / 2, 0.006],
          [0.032, height / 2, 0.006],
          [0, height / 2],
        ],
        14,
        1,
      ).translate(-0.545, y + offset, DOOR_PLANE + 0.105);
      bin.add('dark', knuckle, palette.dark, { place });
    }
    const strap = box(0.17, 0.062, 0.022, 0.009, 1).translate(-0.455, y, LEAF_FACE + 0.092);
    bin.add('dark', strap, palette.dark, { place });
    const drop = box(0.03, 0.062, 0.1, 0.009, 1).translate(-0.385, y, LEAF_FACE + 0.048);
    bin.add('dark', drop, palette.dark, { place });
  }
}

/** The flat field between two outlines with the same number of points. */
function faceAround(
  outer: ReturnType<typeof roundedRectangle>,
  inner: ReturnType<typeof roundedRectangle>,
  z: number,
) {
  // Both outlines start at the same corner, so point n of one belongs to point n of the other.
  const frames = outer.map((point, index) => {
    const near = inner[Math.floor((index * inner.length) / outer.length)] ?? point;
    return { outer: point, inner: near };
  });
  const flat = rim(outer, [
    [0, z],
    [-1, z],
  ]);
  const position = flat.getAttribute('position');
  frames.forEach(({ outer: from, inner: to }, index) => {
    position.setXYZ(index * 2, from.x - from.nx * 0.17, from.y - from.ny * 0.17, z);
    position.setXYZ(index * 2 + 1, to.x + to.nx * 0.04, to.y + to.ny * 0.04, z);
  });
  return flat;
}

function addThreshold(bin: PartBin, palette: Palette, place: Matrix4): void {
  // One broad step. Its middle is a little lower than its ends: this is where everyone walks.
  const step = box(2.05, FLOOR_HEIGHT + 0.1, 1.6, 0.035, 3).translate(
    0,
    FLOOR_HEIGHT / 2 - 0.05,
    -0.16,
  );
  const position = step.getAttribute('position');
  for (let index = 0; index < position.count; index += 1) {
    if (position.getY(index) < 0.05) continue;
    const x = position.getX(index) / 0.6;
    position.setY(index, position.getY(index) - 0.014 * Math.exp(-x * x));
  }
  bin.add('stone', step, palette.stone, { place });
  // A grate in the step takes the dust from boots before the airlock has to.
  const width = 1.06;
  const depth = 0.42;
  const middle = -0.4;
  bin.add(
    'dark',
    box(width, 0.012, depth, 0).translate(0, FLOOR_HEIGHT + 0.0, middle),
    palette.dark.clone().multiplyScalar(0.5),
    { place },
  );
  const bars = 14;
  for (let index = 0; index < bars; index += 1) {
    const x = -width / 2 + 0.03 + ((width - 0.06) * index) / (bars - 1);
    bin.add(
      'dark',
      box(0.014, 0.022, depth - 0.02, 0).translate(x, FLOOR_HEIGHT + 0.011, middle),
      palette.dark.clone().multiplyScalar(4),
      { place },
    );
  }
  for (const z of [-1, 1]) {
    bin.add(
      'dark',
      box(width + 0.03, 0.03, 0.025, 0.006, 1).translate(
        0,
        FLOOR_HEIGHT + 0.01,
        middle + (z * depth) / 2,
      ),
      palette.dark.clone().multiplyScalar(4),
      { place },
    );
  }
}

/** Everything a hand needs before the door opens: a lamp, a rail, and the pressure valve. */
function addServices(bin: PartBin, palette: Palette, place: Matrix4, beamBottom: number): void {
  const lampZ = 0.06;
  const housing = turned(
    [
      [0, -0.005],
      [0.085, -0.045, 0.004],
      [0.095, -0.045, 0.004],
      [0.095, -0.01, 0.01],
      [0.06, 0.02],
    ],
    28,
  ).translate(0, beamBottom - 0.012, lampZ);
  bin.add('enamel', housing, palette.enamel, { place });
  const bulb = turned(
    [
      [0, -0.036],
      [0.062, -0.034, 0.006],
      [0.062, -0.012],
    ],
    24,
  ).translate(0, beamBottom - 0.012, lampZ);
  bin.add('glow', bulb, palette.enamel, { place });

  const railX = 0.93;
  const face = 0.03;
  const rail = bentLine(
    [
      new Vector3(railX, 0.95, face - 0.12),
      new Vector3(railX, 0.95, face + 0.07),
      new Vector3(railX, 1.75, face + 0.05),
      new Vector3(railX, 1.75, face - 0.14),
    ],
    0.05,
  );
  bin.add('enamel', bar(rail, 0.016, 20, 10), palette.touch, { place });

  // The valve lets the pressure on both sides meet, slowly, before the plug can be pulled.
  const plate = roundedRectangle(0.2, 0.3, 0.03, 1.17, 1.38, 4);
  bin.add(
    'enamel',
    rim(plate, [
      [0, face - 0.15],
      [0, face + 0.01, 0.008],
      [-0.03, face + 0.01],
    ]),
    palette.enamel,
    { place },
  );
  bin.add('enamel', fill(plate, face + 0.01, -0.03), palette.enamel, { place });
  const dial = circle(0.036, 1.17, 1.45, 24);
  bin.add(
    'dark',
    rim(dial, [
      [0.008, face],
      [0.008, face + 0.03, 0.005],
      [0, face + 0.03, 0.004],
      [-0.002, face + 0.02],
    ]),
    palette.dark,
    { place },
  );
  bin.add('enamel', fill(dial, face + 0.021, 0), palette.enamel, { place });
  bin.add(
    'dark',
    box(0.005, 0.028, 0.004, 0)
      .translate(0, 0.012, 0)
      .rotateZ(-0.7)
      .translate(1.17, 1.45, face + 0.024),
    palette.dark,
    { place },
  );
  const hub = turned(
    [
      [0.026, 0],
      [0.026, 0.03, 0.006],
      [0, 0.03],
    ],
    20,
  )
    .rotateX(Math.PI / 2)
    .translate(1.17, 1.32, face + 0.008);
  bin.add('dark', hub, palette.dark, { place });
  const lever = bar(
    line(new Vector3(1.17, 1.32, face + 0.03), new Vector3(1.235, 1.255, face + 0.045)),
    0.009,
    3,
    8,
  );
  bin.add('enamel', lever, palette.touch, { place });
}

/** Behind the pane of the door: the lock itself, with the inner door and two hanging suits. */
function addChamber(bin: PartBin, palette: Palette, place: Matrix4): void {
  const wall = palette.enamel;
  const back = DOOR_PLANE - 1.7;
  bin.add('chamber', box(1.5, 2.3, 0.05, 0.02, 1).translate(0, 1.3, back), wall, { place });
  for (const side of [-1, 1]) {
    bin.add('chamber', box(0.05, 2.3, 1.6, 0.02, 1).translate(side * 0.75, 1.3, back + 0.8), wall, {
      place,
    });
  }
  bin.add('chamber', box(1.5, 0.05, 1.6, 0.02, 1).translate(0, 2.42, back + 0.8), wall, { place });
  const inner = roundedRectangle(0.9, 1.95, 0.16, 0, 1.2);
  bin.add(
    'chamber',
    rim(inner, [
      [0.05, back],
      [0.05, back + 0.08, 0.015],
      [0, back + 0.08, 0.015],
      [0, back + 0.04],
    ]),
    palette.enamelShade,
    { place },
  );
}

export function addEntrance(
  bin: PartBin,
  palette: Palette,
  place: Matrix4,
  beamBottom: number,
): void {
  addDoor(bin, palette, place);
  addThreshold(bin, palette, place);
  addServices(bin, palette, place, beamBottom);
  addChamber(bin, palette, place);
}
