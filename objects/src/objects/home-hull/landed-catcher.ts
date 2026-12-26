import { Matrix4, type Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, type PartBin, rod, rope, softBox, turned } from '../../kit/shapes';
import { v3 } from './furnish';
import { type LandedForm, TANK } from './landed-form';
import { DARK, landingLeg, WHITE_OLD } from './landed-hull';
import { MovedBin } from './moved-bin';

/** How tall the sail is. Under much weight a wet one pulls its masts over, so there it is short. */
const TALL = [2.6, 2.3, 1.7] as const;
/** Half the distance of the masts, and half the width of the cloth that is laced between them. */
const HALF = 1.86;
const CLOTH = 1.66;
/** The wind here comes from one side at all times, so the sail is turned to it. */
const TURN = -Math.PI / 6;

/**
 * The only water up here drifts by as a mist of acid. Above the blind end of the tank, where nothing
 * stands in the wind, they set the sail of a landing parachute across it. What it catches runs down
 * its belly to a gutter, and a hose leads it to the still that makes water of it.
 */
export function addCatcher(parts: PartBin, form: LandedForm): void {
  const tank = form.tank(false);
  const middle = form.left + 0.1;
  const own = tank
    .clone()
    .multiply(new Matrix4().makeTranslation(middle, 0, 0))
    .multiply(new Matrix4().makeRotationY(TURN));
  const sail = new MovedBin(parts, own);
  const low = TANK.y + form.build.lift + TANK.radius + 0.5;
  const top = low + TALL[form.weight];
  addSail(sail, 0, low, top);
  addLashings(sail, low, top);
  addGutter(sail, 0, low);
  const bin = new MovedBin(parts, tank);
  const place = (point: Vector3): Vector3 =>
    point.applyAxisAngle(v3(0, 1, 0), TURN).add(v3(middle, 0, 0));
  addMasts(bin, form, place, low, top);
  addStill(bin, form, place(v3(-0.05, low - 0.24, -CLOTH)));
}

/** A place on the sail: `u` from mast to mast, `v` from its foot to its head. */
function onSail(x: number, low: number, top: number, u: number, v: number): Vector3 {
  const across = Math.sin(Math.PI * u) ** 0.8;
  const belly = 0.52 * across * Math.sin(Math.PI * Math.min(1, 0.12 + 0.8 * v)) ** 0.9;
  // Its edges are cut hollow, so that the wind does not shake them.
  const edge = 1 - 0.09 * Math.sin(Math.PI * v);
  const foot = 0.1 * across;
  return v3(
    x - 0.03 - belly,
    lerp(low - foot, top - 0.16 * across, v),
    lerp(-CLOTH, CLOTH, u) * edge * lerp(1, 0.86, v),
  );
}

function addSail(parts: PartBin, x: number, low: number, top: number): void {
  const cloth = blend(PALETTE.canvas, PALETTE.linen, 0.3);
  const acid = blend(PALETTE.accent, PALETTE.canvasSoil, 0.5);
  const paint = (p: Vector3) => {
    const wet = Math.max(0, 1 - (p.y - low) / (0.62 * (top - low)));
    const panel = Math.floor(((p.z + CLOTH) / (CLOTH * 2)) * 5) % 2;
    return blend(panel ? cloth : shade(cloth, 0.9), acid, 0.62 * wet ** 1.4);
  };
  const rows = (lift: number): Vector3[][] =>
    Array.from({ length: 9 }, (_, r) =>
      Array.from({ length: 16 }, (__, i) => onSail(x + lift, low, top, i / 15, r / 8)),
    );
  // Two faces, because cloth that looks away from the light with one face would turn black.
  parts.add('cloth', gridSurface(rows(-0.012), { flip: false }), paint);
  parts.add('cloth', gridSurface(rows(0.012), { flip: true }), (p) => shade(paint(p), 0.92));
  for (const u of [0.2, 0.4, 0.6, 0.8])
    parts.add(
      'cloth',
      rope(
        Array.from({ length: 9 }, (_, i) => onSail(x - 0.015, low, top, u, i / 8)),
        0.014,
        5,
      ),
      PALETTE.webbing,
    );
  for (const v of [0, 1])
    parts.add(
      'cloth',
      rope(
        Array.from({ length: 12 }, (_, i) => onSail(x, low, top, i / 11, v)),
        0.028,
        6,
      ),
      PALETTE.webbing,
    );
}

/** Where a mast stands at a height, in the space of the sail. */
const mastAt = (side: number): Vector3 => v3(0, 0, side * HALF);

/** The cloth hangs clear of its masts, and short cords pull it flat. They stand closer at its foot. */
function addLashings(parts: PartBin, low: number, top: number): void {
  for (const side of [-1, 1])
    for (const v of [0, 0.2, 0.44, 0.72, 1]) {
      const hem = onSail(0, low, top, side < 0 ? 0 : 1, v);
      parts.add('cloth', rod(hem, mastAt(side).setY(hem.y + 0.05), 0.014, 5), PALETTE.webbing);
    }
}

/** Two legs of the ship, a yard between them, and stays back to the frame that carries the tank. */
function addMasts(
  parts: PartBin,
  form: LandedForm,
  place: (point: Vector3) => Vector3,
  low: number,
  top: number,
): void {
  const radius = 0.05 + form.build.leg * 0.25;
  const heads = [-1, 1].map((side) => place(mastAt(side).setY(top + 0.12)));
  heads.forEach((head, i) => {
    const side = i ? 1 : -1;
    // Upright along the sail, and spread below it to pass the barrel.
    const knee = head.clone().setY(low - 0.25);
    parts.add('hard', rod(knee, head, radius * 0.8, 12), WHITE_OLD);
    parts.add('hard', softBox([0.2, 0.24, 0.2], knee.toArray(), 0.03), DARK);
    landingLeg(parts, knee, v3(head.x, 0, side * (TANK.radius + 0.62)), radius);
    parts.add('hard', softBox([0.16, 0.18, 0.16], head.toArray(), 0.025), DARK);
    const hold = v3(form.left + 2.3, TANK.y + form.build.lift + TANK.radius * 0.98, side * 0.6);
    parts.add('fittings', rod(head, hold, 0.014, 5), PALETTE.steel);
  });
  const [a, b] = [heads[0]!, heads[1]!];
  parts.add('hard', rod(a.clone().lerp(b, -0.05), a.clone().lerp(b, 1.05), 0.045, 9), WHITE_OLD);
}

/** Half a pipe under the foot of the sail. It falls to one side, where the hose begins. */
function addGutter(parts: PartBin, x: number, low: number): void {
  const line = [-1, -0.5, 0, 0.5, 1].map((s) =>
    v3(x - 0.05 - 0.3 * (1 - s * s), low - 0.17 + 0.07 * s, s * (CLOTH + 0.02)),
  );
  parts.add('hard', rope(line, 0.075, 8), DARK);
}

/**
 * A drum that is warmed, a coil in which the steam turns to water, and a bottle under it. It stands
 * as high as a hand reaches, right below the end of the gutter, on what was the ladder of the ship.
 */
function addStill(parts: PartBin, form: LandedForm, spout: Vector3): void {
  const deck = [1.35, 1.15, 0.7][form.weight]!;
  const [x, z] = [form.left - 0.42, -2.28];
  const metal = blend(PALETTE.shell, PALETTE.steel, 0.35);
  for (const dx of [-0.42, 0.98])
    for (const dz of [-0.38, 0.38])
      parts.add(
        'hard',
        rod(v3(x + dx * 1.08, 0, z + dz * 1.15), v3(x + dx, deck, z + dz), 0.04, 7),
        WHITE_OLD,
      );
  parts.add('hard', softBox([1.72, 0.09, 1.0], [x + 0.28, deck, z], 0.03), DARK);
  parts.add('hard', softBox([1.6, 0.05, 0.08], [x + 0.28, deck * 0.42, z - 0.42], 0.02), DARK);
  const drum = [
    [0.5, 0.06],
    [0.57, 0.1],
    [0.57, 0.48],
    [0.6, 0.5],
    [0.6, 0.58],
    [0.57, 0.6],
    [0.57, 1.0],
    [0.48, 1.16],
    [0.16, 1.26],
    [0.13, 1.4],
  ] as const;
  parts.add('hard', turned([...drum], [x, deck, z], 24), metal);
  parts.add(
    'hard',
    rope(
      [
        spout,
        spout.clone().add(v3(-0.12, -0.35, -0.22)),
        v3(x + 0.25, lerp(spout.y, deck + 1.4, 0.72), z - 0.06),
        v3(x, deck + 1.36, z),
      ],
      0.05,
      8,
    ),
    PALETTE.rubber,
  );
  const cold = x + 0.86;
  const coil = Array.from({ length: 41 }, (_, i) => {
    const t = (i / 10) * Math.PI * 2;
    return v3(cold + Math.cos(t) * 0.23, deck + 1.12 - i * 0.013, z + Math.sin(t) * 0.23);
  });
  parts.add(
    'fittings',
    rope([v3(x, deck + 1.32, z), v3(x + 0.45, deck + 1.3, z), ...coil], 0.03, 6),
    PALETTE.accent,
  );
  parts.add(
    'hard',
    turned(
      [
        [0.17, 0.05],
        [0.19, 0.08],
        [0.19, 0.4],
        [0.08, 0.54],
        [0.07, 0.64],
      ],
      [cold, deck, z],
      16,
    ),
    PALETTE.linen,
  );
}
