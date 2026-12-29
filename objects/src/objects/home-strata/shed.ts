import type { Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, type PartBin, rod, rope, turned } from '../../kit/shapes';
import { byWeight, type Colors, type LandedForm } from './form';
import { from, Furnisher } from './furniture';
import { addBag } from './sacks';
import { DEPTH } from './wall';

const REACH = 1.75;

/**
 * At the end of the low front a sheet of the hull lies on two legs of the lander. Here stands what
 * needs no air: tools, a barrel, soil for the greenhouse. Without rain a roof only keeps off the sun.
 */
export function addShed(parts: PartBin, form: LandedForm, colors: Colors): void {
  const { wall, front, about } = form;
  const [start, end] = front.shed!;
  const by = byWeight(about.weight);
  const { at, right } = wall.station(0);
  const [x0, x1] = [at.x + start * right.x, at.x + end - 0.12];
  const face = wall.atHeight(start, 1).z;
  const [high, low] = [by(3.05, 2.32, 1.98), by(2.7, 2.02, 1.78)];
  const thick = by(0.05, 0.08, 0.13);
  const cream = shade(PALETTE.canvas, 0.94);
  // The sheet kept its bend from the hull, and sags between its legs.
  const rowAt = (t: number, drop: number): Vector3[] =>
    Array.from({ length: 25 }, (_, i) => {
      const u = i / 24;
      const cut = t > 0.99 ? 0.014 * Math.sin(i * 1.9) : 0;
      const sag = by(0.01, 0.04, 0.03) * Math.sin(Math.PI * u);
      return from(
        lerp(x0, x1, u),
        lerp(high, low, t) + 0.1 * Math.sin(Math.PI * t) - sag - drop,
        face - 0.25 + (REACH + 0.25) * t + cut,
      );
    });
  const ts = [0, 0.12, 0.25, 0.4, 0.55, 0.7, 0.85, 1];
  parts.add('hard', gridSurface(ts.map((t) => rowAt(t, 0))), (p) =>
    p.x > x0 + 0.5 && p.x < x0 + 0.82 ? PALETTE.accent : cream,
  );
  parts.add(
    'hard',
    gridSurface(
      ts.map((t) => rowAt(t, thick)),
      { flip: true },
    ),
    shade(cream, 0.8),
  );
  parts.add('hard', gridSurface([rowAt(1, 0), rowAt(1, thick)]), PALETTE.fitting);
  for (const c of [0, 24])
    parts.add(
      'hard',
      gridSurface([ts.map((t) => rowAt(t, 0)[c]!), ts.map((t) => rowAt(t, thick)[c]!)], {
        flip: c === 0,
      }),
      PALETTE.fitting,
    );
  const leg = by(0.05, 0.07, 0.11);
  const z = face + REACH - 0.28;
  const beam = low + 0.03 - thick;
  parts.add(
    'hard',
    rod(from(x0 + 0.05, beam, z), from(x1 - 0.02, beam, z), leg * 0.8, 16),
    PALETTE.shellDark,
  );
  for (const x of [x0 + 0.24, x1 - 0.24]) {
    const foot = from(x, 0.02, z + 0.08);
    parts.add(
      'hard',
      rod(foot.clone().setY(DEPTH), from(x, beam * 0.52, z + 0.03), leg, 18),
      PALETTE.shell,
    );
    parts.add(
      'fittings',
      rod(from(x, beam * 0.5, z + 0.03), from(x, beam, z), leg * 0.66, 16),
      PALETTE.steel,
    );
    parts.add(
      'hard',
      turned(
        [
          [leg + 0.15, -0.06],
          [leg + 0.15, 0.01],
          [leg + 0.12, 0.04],
          [leg, 0.07],
        ],
        [x, 0, z + 0.075],
        24,
      ),
      PALETTE.shell,
    );
  }
  addStock(parts, form, colors, x0, x1, face);
}

function addStock(
  parts: PartBin,
  form: LandedForm,
  { strata }: Colors,
  x0: number,
  x1: number,
  face: number,
): void {
  const kit = new Furnisher(parts, from(0, 0, face), 'hard');
  const isHeavy = form.about.weight === 'heavy';
  // A barrel cut from a tank, full of sifted soil.
  const [bx, bz] = [x1 - 0.5, 0.55];
  kit.turned(
    [
      [0.28, DEPTH],
      [0.28, 0.02],
      [0.3, 0.05],
      [0.3, 0.3],
      [0.315, 0.33],
      [0.3, 0.36],
      [0.3, 0.6],
      [0.315, 0.63],
      [0.3, 0.66],
      [0.3, 0.86],
      [0.285, 0.86],
      [0.28, 0.79],
    ],
    [bx, 0, bz],
    blend(PALETTE.ink, PALETTE.shell, 0.25),
    30,
  );
  kit.turned(
    [
      [0.285, 0.79],
      [0.15, 0.84],
      [0.002, 0.88],
    ],
    [bx, 0, bz],
    strata[2]!,
    24,
  );
  // Sacks that wait to be carried, and a crate with the rammers that made the house.
  const sacks: [number, number, number][] = [
    [0, 0.1, 0.4],
    [0.02, 0.1, 0.88],
    [0.03, 0.31, 0.62],
  ];
  sacks.forEach(([dx, y, z], i) =>
    addBag(parts, from(x0 + 0.62 + dx, y, face + z), [0.72, 0.25, 0.46], 0, i + 40, 0.08 * i),
  );
  const mid = lerp(x0, x1, 0.56);
  kit.box([0.5, 0.36, 0.42], [mid, 0.17, 0.36], PALETTE.canvas, 0.035, [0, 0.1, 0], 2);
  for (const [dx, long, lean] of [
    [-0.12, isHeavy ? 1.25 : 1.65, 0.05],
    [0.08, isHeavy ? 1.15 : 1.5, -0.04],
  ] as const) {
    kit.bar([mid + dx, 0.3, 0.42], [mid + dx + lean * 2, long, 0.06], 0.018, PALETTE.wood, 10);
    kit.box([0.15, 0.1, 0.15], [mid + dx + lean * 2, long, 0.09], PALETTE.shellDark, 0.012);
  }
  // A coil of rope hangs where the hand finds it.
  const y = isHeavy ? 1.2 : 1.45;
  for (const r of [0.13, 0.15, 0.165])
    kit.add(
      rope(
        Array.from({ length: 21 }, (_, i) => {
          const t = (i / 20) * Math.PI * 2;
          return from(x0 + 0.62 + Math.cos(t) * r, y + Math.sin(t) * r * 1.25, 0.06 + (r - 0.13));
        }),
        0.014,
        6,
      ),
      PALETTE.rope,
    );
}
