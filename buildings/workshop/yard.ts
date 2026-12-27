import { CylinderGeometry, Vector3 } from 'three';
import type { Footing } from '../../objects/src/contract';
import { blend, PALETTE, shade } from '../../objects/src/kit/palette';
import { gridSurface, type PartBin, place } from '../../objects/src/kit/shapes';
import { boxLoop, circleLoop, contactShade } from '../../objects/src/kit/soft-parts';
import { Nook, type Triple } from '../hall-parts/nook';
import { addShelves } from './shop';
import { addWheel, WHEEL_RADIUS } from './wheel';

const shadeBelow = (parts: PartBin, at: Triple, wide: number, deep: number, turn = 0): void => {
  contactShade(parts, boxLoop(new Vector3(...at), wide, deep, 0.08, turn), {
    reachMeters: 0.35,
    strength: 0.7,
    detail: 0.25,
    steps: 3,
  });
};

/** A bent sheet that once was the side of a tank or of a crate. */
function addSheet(
  nook: Nook,
  wide: number,
  tall: number,
  bend: number,
  paint: typeof PALETTE.shell,
): void {
  const rows = [0, 0.5, 1].map((v) =>
    Array.from({ length: 9 }, (_, i) => {
      const a = (i / 8 - 0.5) * bend;
      const r = wide / bend;
      return nook.place([
        Math.sin(a) * r,
        v * tall + 0.012 * Math.sin(i * 2 + v * 3),
        (Math.cos(a) - 1) * r,
      ]);
    }),
  );
  nook.parts.add(nook.group, gridSurface(rows), paint);
}

/** Parts that still fit something are on the left, and what is only metal lies on the right. */
export function addYard(
  parts: PartBin,
  footing: Footing,
  stock: number,
  random: () => number,
): void {
  const yard = new Nook(parts, 'hard', [0, footing === 'ice' ? 0.02 : 0, 0]);
  // The rack stands on beams. It is as long as the longest strut.
  const rack: Triple = [-9.75, 0, 0.35];
  const turn = 0.05;
  for (const x of [-2.1, 0, 2.1])
    yard.nook(rack, turn).box([0.22, 0.1, 1.5], [x, 0.03, 0], PALETTE.fitting, 0.02);
  addShelves(
    yard.nook(rack, turn),
    [4.6, 3.35, 1.05],
    [0.42, 1.42, 2.42],
    random,
    0.55 + 0.45 * stock,
  );
  shadeBelow(parts, rack, 4.5, 1.1, turn);

  // Long goods lie on its top.
  const top = yard.nook([rack[0], 3.42, rack[2]], turn);
  for (let i = 0; i < 6; i += 1) {
    const x = [-0.3, 0.1, 0.4, -0.15, 0.2, 0][i]!;
    const z = -0.38 + i * 0.15;
    top.bar(
      [x - 2.45, 0.05, z],
      [x + 2.35, 0.05, z],
      0.05,
      i % 3 === 1 ? PALETTE.webbing : PALETTE.steel,
      8,
    );
  }

  // Wheels lean against its foot, and the last ones lean against those.
  const wheels = Math.round(2 + 3 * stock);
  for (let i = 0; i < wheels; i += 1) {
    const behind = i < 3;
    const lean = behind ? 0.2 : 0.3;
    const at: Triple = [
      -7.95 - 1.19 * (behind ? i : i - 2.5),
      WHEEL_RADIUS * Math.cos(lean) + (behind ? 0.02 : 0.05),
      behind ? 1.22 : 1.62,
    ];
    addWheel(new Nook(parts, 'hard', at, [-lean, -Math.PI / 2 + 0.05 * Math.sin(i * 4), 0]), 18);
  }
  shadeBelow(parts, [-9.1, 0, 1.36], 3.4, 0.5);

  // A drive unit on a pallet, with a cloth over half of it.
  const pallet = yard.nook([-11.1, 0, 2.5], 0.3);
  for (const z of [-0.45, 0, 0.45]) pallet.box([1.5, 0.1, 0.12], [0, 0.05, z], PALETTE.wood, 0.004);
  for (let i = 0; i < 6; i += 1)
    pallet.box(
      [0.18, 0.035, 1.1],
      [-0.64 + i * 0.256, 0.12, 0],
      shade(PALETTE.wood, 0.92 + 0.05 * (i % 3)),
      0.004,
    );
  pallet.box([1.0, 0.62, 0.72], [0.05, 0.46, 0], PALETTE.shell, 0.06);
  pallet.bar([-0.72, 0.5, 0], [-0.4, 0.5, 0], 0.27, PALETTE.shellInside, 20);
  pallet.bar([-0.86, 0.5, 0], [-0.7, 0.5, 0], 0.08, PALETTE.steel, 12);
  for (let i = 0; i < 4; i += 1)
    pallet.box([0.045, 0.66, 0.76], [-0.2 + i * 0.13, 0.46, 0], PALETTE.shellDark, 0.004);
  pallet
    .nook([0, 0, 0], 0, 'canvas')
    .box([0.44, 0.7, 0.86], [0.42, 0.46, 0], PALETTE.canvasSoil, 0.07);
  for (const z of [-0.3, 0.3])
    pallet
      .nook([0, 0, 0], 0, 'canvas')
      .box([0.46, 0.72, 0.06], [0.42, 0.46, z], PALETTE.webbing, 0.004);
  shadeBelow(parts, [-11.1, 0, 2.5], 1.5, 1.1, 0.3);

  // Scrap: a tank cut in half, sheets, struts, and a wheel without its band.
  const heap = yard.nook([10.35, 0, 0.7], -0.2);
  const cradle = heap.nook([0.1, 0, -0.65]);
  cradle
    .nook([0, 0.86, 0], 0)
    .add(
      place(
        new CylinderGeometry(0.84, 0.84, 2.3, 28, 1, true, 0.5, Math.PI * 1.45),
        [0, 0, 0],
        [0, 0, Math.PI / 2],
      ),
      PALETTE.linen,
    );
  for (const x of [-0.75, 0, 0.75])
    cradle
      .nook([x, 0.86, 0])
      .add(
        place(
          new CylinderGeometry(0.862, 0.862, 0.09, 28, 1, true, 0.5, Math.PI * 1.45),
          [0, 0, 0],
          [0, 0, Math.PI / 2],
        ),
        PALETTE.webbing,
      );
  for (const x of [-0.8, 0.8]) cradle.box([0.16, 0.34, 1.3], [x, 0.14, 0], PALETTE.fitting, 0.02);
  const bent = heap.nook([1.35, 0.02, 0.35], 0.55);
  addSheet(bent, 1.3, 1.5, 0.9, PALETTE.shell);
  addSheet(bent.nook([-0.42, 0, 0.3], -0.16), 0.8, 0.95, 0.55, PALETTE.shellInside);
  // A crate without its lid takes the small pieces.
  const bin = heap.nook([-0.55, 0, 1.25], 0.16);
  for (const z of [-0.5, 0.5]) bin.box([1.6, 0.72, 0.07], [0, 0.38, z], PALETTE.shell, 0.02);
  for (const x of [-0.78, 0.78]) bin.box([0.07, 0.72, 1.0], [x, 0.38, 0], PALETTE.shell, 0.02);
  bin.box([1.66, 0.09, 0.1], [0, 0.74, 0.5], PALETTE.shellDark, 0.012);
  bin.box([1.66, 0.09, 0.1], [0, 0.74, -0.5], PALETTE.shellDark, 0.012);
  bin.box([1.5, 0.05, 0.95], [0, 0.5, 0], PALETTE.shellDark);
  const paints = [
    PALETTE.steel,
    PALETTE.shellDark,
    PALETTE.wool,
    PALETTE.shellInside,
    PALETTE.clay,
    PALETTE.steel,
  ];
  const pieces = Math.round(6 + 7 * stock);
  for (let i = 0; i < pieces; i += 1) {
    const x = -0.62 + 1.24 * random();
    const z = -0.36 + 0.72 * random();
    const paint = paints[i % paints.length]!;
    const lean: Triple = [0.7 * (random() - 0.5), random() * 3, 0.9 * (random() - 0.5) + 0.3];
    if (i % 3 === 0) {
      const long = 0.5 + random() * 0.5;
      bin.bar(
        [x, 0.5, z],
        [x + (random() - 0.5) * 0.6, 0.55 + long, z + (random() - 0.5) * 0.4],
        0.035,
        paint,
        7,
      );
    } else if (i % 3 === 1)
      bin.box(
        [0.36, 0.05 + 0.2 * random(), 0.3],
        [x, 0.68 + 0.12 * random(), z],
        paint,
        0.02,
        lean,
      );
    else bin.add(place(new CylinderGeometry(0.16, 0.16, 0.09, 16), [x, 0.74, z], [...lean]), paint);
  }
  const rim = heap.nook([0.95, 0, 1.55]);
  rim.add(
    place(new CylinderGeometry(0.36, 0.36, 0.2, 22, 1, true), [0, 0.33, 0], [1.15, 0.4, 0]),
    PALETTE.shellDark,
  );
  rim.add(
    place(new CylinderGeometry(0.34, 0.34, 0.05, 22), [0, 0.33, 0], [1.15, 0.4, 0]),
    PALETTE.steel,
  );
  shadeBelow(parts, [10.4, 0, 0.1], 2.3, 1.5, -0.2);
  shadeBelow(parts, [10.05, 0, 2.05], 1.6, 1.0, 0);
  contactShade(parts, circleLoop(new Vector3(11.5, 0, 2.0), 0.4), {
    reachMeters: 0.25,
    strength: 0.6,
    detail: 0.3,
    steps: 3,
  });

  // Sheets that are too good for the heap stand against the lock.
  const sheets = yard.nook([8.05, 0, 1.0], Math.PI / 2 - 0.05);
  [blend(PALETTE.shell, PALETTE.linen, 0.3), PALETTE.shellInside, PALETTE.ballast].forEach(
    (paint, i) =>
      sheets.box(
        [1.5 - i * 0.25, 1.75 - i * 0.3, 0.03],
        [i * 0.2 - 0.1, 0.86 - i * 0.15, 0.06 + i * 0.07],
        paint,
        0.012,
        [-0.17, 0, 0],
      ),
  );
}
