import { ExtrudeGeometry, Shape, Vector3 } from 'three';
import { hexagon, smoothTurned, stud } from '../../kit/hard-space';
import { PALETTE } from '../../kit/palette';
import { type PartBin, place, rod, rope, softBox } from '../../kit/shapes';
import { gland } from './gland';
import { smooth } from './mast';

/** Height of the tilting axis above the top of the mast. */
export const AXIS_HEIGHT = 0.6;
const CHEEK = 0.185;
const UP = new Vector3(0, 1, 0);

const upright = (outline: readonly (readonly [number, number])[], sides = 32) =>
  place(smoothTurned(outline, sides), [0, 0, 0], [-Math.PI / 2, 0, 0]);

/** The part of the mount that stays with the mast. Its origin is the top of the mast. */
export function addBearing(parts: PartBin, top: Vector3): void {
  parts.add(
    'hard',
    upright([
      [0.1, -0.05],
      [0.155, -0.045],
      [0.16, -0.035],
      [0.16, 0.0],
      [0.152, 0.01],
      [0.128, 0.014],
      [0.128, 0.03],
    ]).translate(top.x, top.y, top.z),
    PALETTE.fitting,
  );
  for (let i = 0; i < 8; i += 1) {
    const angle = ((i + 0.5) / 8) * Math.PI * 2;
    parts.add(
      'fittings',
      hexagon(
        top.clone().add(new Vector3(Math.cos(angle) * 0.14, 0.009, Math.sin(angle) * 0.14)),
        UP,
        0.0105,
        0.01,
      ),
      PALETTE.steel,
    );
  }
}

/** The fork that turns. Its origin is the top of the mast, and it looks along +z. */
export function addFork(parts: PartBin): void {
  parts.add(
    'hard',
    upright([
      [0.118, 0.028],
      [0.176, 0.03],
      [0.182, 0.038],
      [0.182, 0.1],
      [0.174, 0.112],
      [0.08, 0.13],
      [0.001, 0.13],
    ]),
    PALETTE.shell,
  );
  parts.add(
    'hard',
    softBox([CHEEK * 2 + 0.05, 0.06, 0.17], [0, 0.135, 0], 0.014),
    PALETTE.shellDark,
  );
  for (const side of [-1, 1]) {
    parts.add(
      'hard',
      softBox(
        [0.045, AXIS_HEIGHT - 0.08, 0.13],
        [side * CHEEK, 0.12 + (AXIS_HEIGHT - 0.08) / 2, 0],
        0.014,
      ),
      PALETTE.shellDark,
    );
    const out = new Vector3(side, 0, 0);
    const hub = new Vector3(side * (CHEEK + 0.02), AXIS_HEIGHT, 0);
    parts.add('hard', stud(hub, out, 0.092, 0.026, 28), PALETTE.shell);
    parts.add(
      'fittings',
      stud(hub.clone().addScaledVector(out, 0.025), out, 0.05, 0.012, 24),
      PALETTE.steel,
    );
  }
}

/**
 * The cable of the head. It leaves the turning ring, hangs in a loop with room for every angle, and
 * enters the hollow end of the tilting axis, where it only twists.
 */
export function addHeadCable(parts: PartBin): void {
  const start = new Vector3(0.09, 0.075, -0.155);
  const end = new Vector3(CHEEK + 0.056, AXIS_HEIGHT, 0);
  const back = new Vector3(0.3, 0, -0.954).normalize();
  gland(parts, start, back, 0.0145);
  gland(parts, end, new Vector3(1, 0, 0), 0.0145);
  const path = [
    start,
    start.clone().addScaledVector(back, 0.08),
    new Vector3(0.22, 0.05, -0.33),
    new Vector3(0.36, 0.17, -0.38),
    new Vector3(0.45, 0.4, -0.27),
    new Vector3(0.43, 0.56, -0.08),
    end.clone().add(new Vector3(0.09, 0, 0)),
    end,
  ];
  parts.add('hard', rope(smooth(path, 7), 0.0145, 10), PALETTE.rubber);
}

/** Where the pinion of the tilt drive bites into the quadrant, below the tilting axis. */
const PINION = { radius: 0.045, x: 0.1435 };
const QUADRANT = 0.335;

/**
 * One bolted casting on the outside of the fork: gears in front, and the motor that drives them
 * through a worm behind. It turns the quadrant of the dish.
 */
export function addDrive(parts: PartBin): void {
  const y = AXIS_HEIGHT - QUADRANT - PINION.radius + 0.008;
  const at = (x: number): Vector3 => new Vector3(x, y, 0);
  parts.add(
    'fittings',
    rod(at(PINION.x - 0.012), at(PINION.x + 0.012), PINION.radius, 14),
    PALETTE.steel,
  );
  const [flange, wall] = [CHEEK + 0.0225, CHEEK + 0.115];
  const side = new Vector3(1, 0, 0);
  parts.add('hard', softBox([0.02, 0.2, 0.2], [flange + 0.01, y, 0], 0.0098), PALETTE.fitting);
  parts.add(
    'hard',
    softBox([0.1, 0.15, 0.15], [flange + 0.052, y, 0], 0.024, [0, 0, 0], 2),
    PALETTE.shell,
  );
  for (const v of [-1, 1])
    for (const w of [-1, 1])
      parts.add(
        'fittings',
        hexagon(new Vector3(flange + 0.019, y + v * 0.085, w * 0.085), side, 0.011, 0.01),
        PALETTE.steel,
      );
  // The lid over the gears comes off with six bolts.
  parts.add('hard', stud(at(wall + 0.008), side, 0.06, 0.014, 26), PALETTE.fitting);
  for (let i = 0; i < 6; i += 1) {
    const angle = ((i + 0.5) / 6) * Math.PI * 2;
    parts.add(
      'fittings',
      hexagon(
        at(wall + 0.021).add(new Vector3(0, Math.sin(angle) * 0.046, Math.cos(angle) * 0.046)),
        side,
        0.0085,
        0.007,
      ),
      PALETTE.steel,
    );
  }
  // The motor stands on the back of the casting. Its fins shed heat where the air is thin.
  const fins: [number, number][] = [
    [0.066, 0.068],
    [0.066, 0.086],
    [0.05, 0.088],
  ];
  for (let i = 0; i < 4; i += 1) {
    const from = 0.102 + i * 0.03;
    fins.push([0.05, from], [0.06, from + 0.001], [0.06, from + 0.013], [0.05, from + 0.014]);
  }
  fins.push([0.05, 0.222], [0.057, 0.225], [0.057, 0.25], [0.048, 0.26], [0.001, 0.262]);
  parts.add(
    'hard',
    place(smoothTurned(fins, 20), [flange + 0.052, y, 0], [0, Math.PI, 0]),
    PALETTE.shell,
  );
}

/** A toothed plate in the middle plane of the drive, in the space of the dish. */
function addQuadrant(parts: PartBin): void {
  const teeth = 26;
  const span = 1.5;
  // Straight down when the dish looks 38 degrees up, which is the middle of its work.
  const middle = Math.PI * 1.5 - 0.66;
  const shape = new Shape();
  shape.moveTo(0, 0);
  for (let i = 0; i <= teeth * 4; i += 1) {
    const angle = middle + (i / (teeth * 4) - 0.5) * span;
    const radius = QUADRANT + ([-0.006, 0.006, 0.006, -0.006][i % 4] ?? 0);
    shape.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
  }
  shape.closePath();
  const plate = new ExtrudeGeometry(shape, { depth: 0.014, bevelEnabled: false });
  // Drawn with the axis of the dish along x of the drawing.
  plate.rotateY(-Math.PI / 2);
  plate.translate(PINION.x + 0.007, 0, 0);
  parts.add('fittings', plate, PALETTE.steel);
}

/** What swings between the cheeks, in the space of the dish. */
export function addCradle(parts: PartBin): void {
  addQuadrant(parts);
  parts.add('cradle', softBox([0.25, 0.19, 0.2], [0, 0, 0], 0.03), PALETTE.shell);
  parts.add(
    'fittings',
    rod(new Vector3(-CHEEK, 0, 0), new Vector3(CHEEK, 0, 0), 0.032, 16),
    PALETTE.steel,
  );
  // Lead behind the axes balances the bowl in front, so that a small motor can turn it. Plates are
  // added one by one until it hangs still, and one long bolt clamps them on the shaft.
  const z = (reach: number): Vector3 => new Vector3(0, 0, -reach);
  const back = new Vector3(0, 0, -1);
  const [first, pitch, count] = [0.262, 0.041, 5];
  for (let i = 0; i < count; i += 1) {
    // The last plate is smaller: the fine adjustment.
    const size = i === count - 1 ? 0.19 : 0.25;
    parts.add(
      'cradle',
      softBox([size, size, 0.034], [0, 0, -(first + i * pitch)], 0.0125, [0, 0, 0], 2),
      i % 2 ? PALETTE.shellDark : PALETTE.shell,
    );
  }
  const end = first + (count - 1) * pitch + 0.017;
  parts.add('cradle', rod(z(first - 0.02), z(end - 0.01), 0.07, 20), PALETTE.fitting);
  parts.add('cradle', softBox([0.13, 0.046, 0.022], [0, 0, -end - 0.01], 0.0098), PALETTE.fitting);
  parts.add('fittings', rod(z(end), z(end + 0.075), 0.015, 14), PALETTE.steel);
  parts.add('fittings', stud(z(end + 0.021), back, 0.034, 0.006, 20), PALETTE.steel);
  parts.add('fittings', hexagon(z(end + 0.026), back, 0.028, 0.024), PALETTE.steel);
}
