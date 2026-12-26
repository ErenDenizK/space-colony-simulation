import { SphereGeometry } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { type PartBin, rod, turned } from '../../kit/shapes';
import { pressed } from '../../kit/yard';
import { type Bank, holdOf } from './bank';
import type { LandedForm } from './form';
import { from, Furnisher } from './furniture';
import { addBag } from './sacks';
import { DEPTH } from './wall';

/**
 * Behind the house the empty crates of the ship hold the heap, with sacks where one is too low. From
 * the hills this is what one sees first: people used what they had.
 */
export function addHeld(parts: PartBin, form: LandedForm): void {
  const hold = holdOf(form);
  const kit = new Furnisher(parts, from(0, 0, hold.z), 'hard');
  // No two came with the same load, so no two are equally wide.
  const shares =
    form.about.plan === 0 ? [1.2, 0.8, 1.15, 0.75, 1.1] : [0.8, 1.35, 0.75, 1.25, 0.85];
  const count = shares.length;
  const whole = shares.reduce((sum, share) => sum + share, 0);
  let edge = hold.from;
  const paints = [PALETTE.shell, PALETTE.shell, PALETTE.canvas, PALETTE.shellDark, PALETTE.shell];
  const fields = form.about.plan === 0 ? [2, 1, 3, 1, 1] : [1, 3, 1, 2, 1];
  for (let i = 0; i < count; i += 1) {
    const wide = ((hold.to - hold.from) * shares[i]!) / whole;
    const x = edge + wide / 2;
    edge += wide;
    const low = i === (form.about.plan === 0 ? 3 : 1) ? 0.5 : [0, 0.24, 0, 0.3, 0.1][i]!;
    const high = hold.high - low;
    const paint = blend(paints[i]!, PALETTE.shell, 0.25);
    const turn = 0.05 * Math.sin(i * 2.3);
    const z = -0.42 - 0.07 * (i % 2);
    kit.box(
      [wide - 0.05, high - DEPTH, 0.86],
      [x, (high + DEPTH) / 2, z],
      paint,
      0.09,
      [0, turn, 0],
      2,
    );
    // A lid laps over the rim, and each crate was pressed by another tool: one field, two, or three.
    kit.box(
      [wide - 0.03, 0.13, 0.94],
      [x, high - 0.045, z],
      blend(paint, PALETTE.shellInside, 0.45),
      0.045,
      [0, turn, 0],
      2,
    );
    const count = fields[i]!;
    const [w, h] = [(wide - 0.34) / count, high - 0.36];
    const right = from(-Math.cos(turn), 0, Math.sin(turn));
    const out = from(-Math.sin(turn), 0, -Math.cos(turn));
    if (h > 0.2)
      for (let k = 0; k < count; k += 1)
        kit.add(
          pressed(
            from(x, high / 2, z)
              .addScaledVector(out, 0.428)
              .addScaledVector(right, (k - (count - 1) / 2) * w),
            right,
            from(0, 1, 0),
            [w - 0.06, h],
            0.035,
          ),
          shade(paint, 0.86),
        );
    for (const side of [-1, 1])
      kit.box(
        [0.07, high - DEPTH + 0.02, 0.9],
        [x + side * (wide / 2 - 0.12), (high + DEPTH) / 2, z],
        shade(paint, 0.75),
        0.02,
        [0, turn, 0],
      );
    for (let row = 0; row * 0.22 < low; row += 1)
      for (const dx of row % 2 || wide < 1.2 ? [0] : [-0.31, 0.31])
        addBag(
          parts,
          from(x + dx, high + 0.11 + row * 0.215, hold.z - 0.36 - 0.03 * row),
          [0.66, 0.25, 0.44],
          0.03 * Math.sin(i + dx * 9),
          i * 3 + row + dx,
        );
  }
  // Somebody has to sweep the pane in the roof, so the ladder of the ship stays here.
  const x = form.about.plan === 0 ? form.glass.x + 0.6 : form.glass.x - 0.75;
  const top = hold.high + 0.75;
  const spot = (side: number, t: number) =>
    from(x + side * 0.22, DEPTH + 0.05 + (top - DEPTH) * t, hold.z - 1.05 + 0.62 * t);
  for (const side of [-1, 1])
    parts.add('hard', rod(spot(side, 0), spot(side, 1), 0.024, 10), PALETTE.accent);
  const rungs = Math.round((top - DEPTH) / 0.3);
  for (let i = 1; i < rungs; i += 1)
    parts.add('fittings', rod(spot(-1, i / rungs), spot(1, i / rungs), 0.014, 8), PALETTE.steel);
}

/** A porthole of the ship lies in the heap over the table: by day it is the best lamp they have. */
export function addSkylight(parts: PartBin, { glass, about }: LandedForm, bank: Bank): void {
  const [x, z] = [glass.x - 0.35, glass.z - (about.plan === 0 ? 1.35 : 1.9)];
  const r = about.weight === 'heavy' ? 0.34 : 0.44;
  const y =
    Math.min(...[-1, 0, 1].flatMap((i) => [bank(x + i * r, z - r), bank(x + i * r, z + r)])) + 0.16;
  const highest = Math.max(
    ...[-1, 0, 1].flatMap((i) => [bank(x + i * r, z - r), bank(x + i * r, z + r)]),
  );
  const rim = Math.max(y, highest + 0.05);
  parts.add(
    'hard',
    turned(
      [
        [r + 0.16, y - rim - 0.6],
        [r + 0.16, -0.02],
        [r + 0.14, 0.02],
        [r + 0.02, 0.03],
        [r, 0.01],
      ],
      [x, rim, z],
      36,
    ),
    PALETTE.shell,
  );
  for (let i = 0; i < 10; i += 1) {
    const t = (i / 10) * Math.PI * 2;
    const p = from(x + Math.cos(t) * (r + 0.085), rim + 0.02, z + Math.sin(t) * (r + 0.085));
    parts.add('fittings', rod(p, p.clone().setY(rim + 0.045), 0.02, 8), PALETTE.steel);
  }
  parts.add(
    'port',
    new SphereGeometry(1, 28, 6, 0, Math.PI * 2, 0, Math.PI / 2)
      .scale(r, 0.13, r)
      .translate(x, rim + 0.005, z),
    PALETTE.linen,
  );
}

/** A pipe through the roof, with its flange from the ship and a hood against rain that never falls. */
export function addVentPipe(parts: PartBin, { glass }: LandedForm, bank: Bank): void {
  const [x, z] = [glass.x + 1.05, glass.z - 3.1];
  const y = bank(x, z);
  const at: [number, number, number] = [x, y, z];
  parts.add(
    'hard',
    turned(
      [
        [0.24, -0.1],
        [0.24, 0.03],
        [0.22, 0.05],
        [0.13, 0.06],
      ],
      at,
      24,
    ),
    PALETTE.shellDark,
  );
  parts.add(
    'hard',
    turned(
      [
        [0.1, 0],
        [0.1, 0.62],
        [0.092, 0.63],
      ],
      at,
      20,
    ),
    PALETTE.shell,
  );
  parts.add(
    'hard',
    turned(
      [
        [0.112, 0.3],
        [0.118, 0.32],
        [0.118, 0.38],
        [0.112, 0.4],
      ],
      at,
      20,
    ),
    PALETTE.steel,
  );
  parts.add(
    'hard',
    turned(
      [
        [0.18, 0.7],
        [0.185, 0.715],
        [0.05, 0.84],
        [0.01, 0.85],
      ],
      at,
      24,
    ),
    PALETTE.shell,
  );
  for (let i = 0; i < 3; i += 1) {
    const t = i * 2.094;
    parts.add(
      'hard',
      rod(
        from(x + Math.cos(t) * 0.09, y + 0.58, z + Math.sin(t) * 0.09),
        from(x + Math.cos(t) * 0.12, y + 0.74, z + Math.sin(t) * 0.12),
        0.008,
        6,
      ),
      PALETTE.steel,
    );
  }
}
