import { type BufferGeometry, Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, type PartBin, place, rod, rope, smoothstep, softBox } from '../../kit/shapes';
import { at3, FRAME, STACK_X } from './layout';

const SOOT = new Color(0x17110d);
const HEAT = new Color(0x7b5b45);

/** One engine under the spine and one under each stack: the middle one alone can land the ship. */
export const ENGINES_X = [-STACK_X, 0, STACK_X] as const;
const stained = blend(shade(PALETTE.steel, 0.6), HEAT, 0.4);
const EXIT_Y = 0.82;
const THROAT_Y = 1.78;
const EXIT_RADIUS = 0.58;

function bell(y: number): number {
  const u = Math.min(1, Math.max(0, (THROAT_Y - y) / (THROAT_Y - EXIT_Y)));
  return 0.13 + (EXIT_RADIUS - 0.13) * (1 - (1 - u) ** 1.9) ** 0.92;
}

/** A ring around the axis of an engine, open inside. */
function band(
  outline: readonly (readonly [number, number])[],
  x: number,
  y: number,
  sides: number,
): BufferGeometry {
  return gridSurface(
    outline.map(([r, dy]) =>
      Array.from({ length: sides }, (_, i) => {
        const a = (i / sides) * Math.PI * 2;
        return at3(x + Math.cos(a) * r, y + dy, Math.sin(a) * r);
      }),
    ),
    { closed: true, flip: true },
  );
}

function addEngine(parts: PartBin, x: number): void {
  const sides = 40;
  const ring = (y: number, r: number): Vector3[] =>
    Array.from({ length: sides }, (_, i) => {
      const a = (i / sides) * Math.PI * 2;
      return at3(x + Math.cos(a) * r, y, Math.sin(a) * r);
    });
  const steps = 10;
  const heights = Array.from(
    { length: steps + 1 },
    (_, i) => THROAT_Y + ((EXIT_Y - THROAT_Y) * i) / steps,
  );
  const wall = 0.028;
  const heatPaint = (p: Vector3): Color => {
    const low = smoothstep(THROAT_Y, EXIT_Y, p.y);
    return blend(shade(PALETTE.steel, 0.62), blend(HEAT, SOOT, low), 0.35 + 0.55 * low);
  };
  parts.add(
    'bell',
    gridSurface(
      heights.map((y) => ring(y, bell(y) + wall)),
      { closed: true, flip: true },
    ),
    heatPaint,
  );
  parts.add(
    'soot',
    gridSurface(
      // Nobody follows the curve in the dark of the bell.
      heights.filter((_, i) => i % 2 === 0).map((y) => ring(y, bell(y))),
      { closed: true },
    ),
    (p) => blend(SOOT, HEAT, 0.1 * smoothstep(EXIT_Y + 0.3, EXIT_Y, p.y)),
  );
  // Rolled lip and stiffening bands: a bell is thin sheet, and these keep it round.
  parts.add(
    'fittings',
    band(
      [
        [EXIT_RADIUS - 0.012, 0.01],
        [EXIT_RADIUS + 0.01, -0.012],
        [EXIT_RADIUS + 0.04, -0.012],
        [EXIT_RADIUS + 0.052, 0.01],
        [EXIT_RADIUS + 0.04, 0.032],
        [EXIT_RADIUS + 0.02, 0.036],
      ],
      x,
      EXIT_Y,
      sides,
    ),
    blend(HEAT, SOOT, 0.72),
  );
  for (const y of [1.05, 1.3, 1.52])
    parts.add(
      'fittings',
      band(
        [
          [bell(y) + wall - 0.002, -0.022],
          [bell(y) + wall + 0.022, -0.014],
          [bell(y) + wall + 0.022, 0.014],
          [bell(y) + wall - 0.004, 0.022],
        ],
        x,
        y,
        sides,
      ),
      shade(PALETTE.steel, 0.55),
    );
  parts.add(
    'fittings',
    band(
      [
        [0.16, 0],
        [0.22, 0.03],
        [0.24, 0.12],
        [0.24, 0.2],
        [0.34, 0.22],
        [0.36, 0.25],
        [0.36, 0.285],
      ],
      x,
      THROAT_Y - 0.03,
      24,
    ),
    // Heat and soot crept up the chamber to the frame.
    (p) => blend(stained, SOOT, 0.5 + 0.3 * smoothstep(1.95, FRAME.bottom, p.y)),
  );
  addFeed(parts, x);
  // Two actuators swing the bell to steer. Both ends turn on pins in bolted brackets.
  for (const side of [-1, 1]) {
    const out = at3(side * 0.8, 0, 0.6);
    addActuator(
      parts,
      at3(x + side * 0.56, FRAME.bottom - 0.02, 0.42),
      at3(x, 1.52, 0).addScaledVector(out, bell(1.52) + wall + 0.018),
      Math.atan2(out.x, out.z),
    );
  }
}

/** Barrel, rod, and a pinned bracket at each end. Nobody crawls under the ship to look closer. */
function addActuator(parts: PartBin, from: Vector3, to: Vector3, turn: number): void {
  const a = from.clone().setY(from.y - 0.06);
  const b = to.clone().addScaledVector(at3(Math.sin(turn), 0, Math.cos(turn)), 0.055);
  const middle = a.clone().lerp(b, 0.55);
  parts.add('fittings', rod(a, middle, 0.034, 14), PALETTE.fitting);
  parts.add('fittings', rod(middle, b, 0.018, 10), PALETTE.steel);
  for (const [face, pin, size] of [
    [from, a, [0.09, 0.012, 0.19]],
    [to, b, [0.19, 0.09, 0.012]],
  ] as const) {
    parts.add('hard', place(softBox([...size], [0, 0, 0], 0), face, [0, turn, 0]), PALETTE.fitting);
    const across = at3(Math.cos(turn), 0, -Math.sin(turn));
    for (const side of [-1, 1])
      parts.add(
        'hard',
        place(
          softBox([0.012, 0.07, 0.07], [0, 0, 0], 0),
          face
            .clone()
            .lerp(pin, 0.6)
            .addScaledVector(across, side * 0.042),
          [0, turn, 0],
        ),
        PALETTE.fitting,
      );
    const reach = across.clone().multiplyScalar(0.058);
    parts.add(
      'fittings',
      rod(pin.clone().sub(reach), pin.clone().add(reach), 0.017, 10),
      PALETTE.steel,
    );
  }
}

/** Fuel comes through the shield in one pipe and bends into the chamber. */
function addFeed(parts: PartBin, x: number): void {
  const [z, y, bend] = [0.6, 1.875, 0.1];
  const path = [
    at3(x, FRAME.bottom + 0.02, z),
    ...Array.from({ length: 9 }, (_, i) => {
      const a = (i / 8) * (Math.PI / 2);
      return at3(x, y + bend * (1 - Math.sin(a)), z - bend * (1 - Math.cos(a)));
    }),
    at3(x, y, 0.2),
  ];
  parts.add('fittings', rope(path, 0.046, 12), stained);
  const collar = (from: Vector3, to: Vector3, radius: number): void => {
    parts.add('fittings', rod(from, to, radius, 18), blend(stained, SOOT, 0.45));
  };
  collar(at3(x, FRAME.bottom - 0.05, z), at3(x, FRAME.bottom, z), 0.095);
  collar(at3(x, y, 0.3), at3(x, y, 0.335), 0.078);
  collar(at3(x, y, 0.342), at3(x, y, 0.377), 0.078);
}

export function addEngines(parts: PartBin, seed: number): void {
  for (const x of ENGINES_X) addEngine(parts, x);
  addShield(parts, seed);
}

/** Loose tiles keep the heat off the frame. Each one can be changed, and each has aged by itself. */
function addShield(parts: PartBin, seed: number): void {
  const [columns, rows] = [12, 7];
  const [w, d] = [FRAME.halfX * 2 - 0.5, FRAME.halfZ * 2 - 0.5];
  parts.add('soot', softBox([w, 0.03, d], [0, FRAME.bottom + 0.02, 0], 0.01), PALETTE.rubber);
  const cell = { x: w / columns, z: d / rows };
  const cuts = [0, 0.05, 0.95, 1];
  for (let c = 0; c < columns; c += 1)
    for (let r = 0; r < rows; r += 1) {
      const tone = 1 + 0.12 * Math.sin(c * 5.3 + r * 9.7 + seed * 6.3);
      const x0 = -w / 2 + c * cell.x + 0.008;
      const z0 = -d / 2 + r * cell.z + 0.008;
      const tile = cuts.map((a) =>
        cuts.map((b) =>
          at3(
            x0 + a * (cell.x - 0.016),
            FRAME.bottom - (a % 1 === 0 || b % 1 === 0 ? 0 : 0.022),
            z0 + b * (cell.z - 0.016),
          ),
        ),
      );
      parts.add('soot', gridSurface(tile), (p) => {
        const burn = Math.max(
          ...ENGINES_X.map((x) => Math.exp(-(((p.x - x) / 0.95) ** 2) - (p.z / 1.15) ** 2)),
        );
        return blend(shade(PALETTE.shellInside, 0.72 * tone), SOOT, Math.min(1, 0.16 + burn));
      });
    }
}
