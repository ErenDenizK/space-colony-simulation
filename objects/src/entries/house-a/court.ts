import { type Color, type Matrix4, Vector3 } from 'three';
import { angleOf, arcFrame, degrees, FACE_RADIUS, LEFT_END, pointAt } from './crescent';
import { bar, type PartBin, roundCorners, sweepBlock, turned } from './geometry';
import { createDrift, createFlankBank, createFootBank } from './mound';
import { ease, wobble } from './noise';
import type { Palette } from './palette';
import { FLANK_END } from './strata';

const BENCH_HEIGHT = 0.43;

/** A cast bench keeps blown dust off the foot of the wall and gives everyone a seat in the lee. */
function addBench(bin: PartBin, palette: Palette, joints: readonly number[]): void {
  const profile = roundCorners(
    [
      [-0.33, -0.05],
      [0.25, -0.05],
      [0.25, BENCH_HEIGHT],
      [-0.43, BENCH_HEIGHT - 0.012, 0.028],
      [-0.43, BENCH_HEIGHT - 0.11, 0.018],
      [-0.35, BENCH_HEIGHT - 0.125, 0.02],
    ],
    true,
    2,
  );
  joints.slice(0, -1).forEach((start, index) => {
    const end = joints[index + 1] ?? start;
    bin.add(
      'stone',
      sweepBlock(
        profile,
        (distance) => arcFrame(angleOf(distance)),
        degrees(start) * FACE_RADIUS + 0.006,
        degrees(end) * FACE_RADIUS - 0.006,
        0.018,
        0.36,
      ),
      palette.stone.clone().multiplyScalar(0.97 + 0.05 * wobble(index * 3.1, 9)),
    );
  });
}

/** Thin cast slabs, laid along the wall and half taken back by the dust. */
function addPaving(bin: PartBin, palette: Palette, random: () => number): void {
  const rows = [
    { near: -0.56, far: -1.42, from: -57, to: 24 },
    { near: -1.45, far: -2.3, from: -52, to: 2 },
    { near: -2.33, far: -3.15, from: -44, to: -20 },
  ];
  for (const { near, far, from, to } of rows) {
    const radius = FACE_RADIUS + (near + far) / 2;
    let along = degrees(from) * radius + random() * 0.5;
    const end = degrees(to) * radius + random() * 0.6;
    while (along < end) {
      const length = 0.85 + random() * 0.75;
      const top = 0.04 + random() * 0.014;
      const profile = roundCorners(
        [
          [far, -0.08],
          [near, -0.08],
          [near, top, 0.012],
          [far, top, 0.012],
        ],
        true,
        2,
      );
      const slab = sweepBlock(
        profile,
        (distance) => arcFrame(distance / radius, 0),
        along,
        along + length - 0.022,
        0.012,
        0.6,
      );
      bin.add('stone', slab, palette.stoneDark.clone().multiplyScalar(0.95 + random() * 0.16));
      along += length;
    }
  }
}

/** The broom that stands beside every door on a dusty world. */
function addBroom(bin: PartBin, palette: Palette, place: Matrix4): void {
  const foot = new Vector3(-0.93, 0.36, 0.3);
  const head = new Vector3(-1.0, 1.72, 0.0);
  bin.add(
    'enamel',
    bar((t) => foot.clone().lerp(head, t), 0.013, 4, 10),
    palette.enamelShade,
    { place },
  );
  bin.add(
    'dark',
    turned(
      [
        [0, 0],
        [0.075, 0, 0.004],
        [0.055, 0.16, 0.03],
        [0.02, 0.22, 0.01],
        [0, 0.22],
      ],
      14,
    )
      .scale(1.7, 1, 0.62)
      .rotateX(-0.14)
      .rotateZ(0.06)
      .translate(-0.92, 0.165, 0.33),
    palette.dark.clone().multiplyScalar(2.4),
    { place },
  );
}

/** Stones that someone brought home from walks and set out on the bench, the best one first. */
function addFinds(bin: PartBin, palette: Palette): void {
  const [darkest, dark, , , palest] = palette.strata;
  const finds: [size: number, color: Color | undefined][] = [
    [0.075, darkest],
    [0.058, palest],
    [0.05, dark],
    [0.036, palette.dark.clone().multiplyScalar(2)],
    [0.028, palest],
  ];
  let along = degrees(-25.5) * FACE_RADIUS;
  finds.forEach(([size, color], index) => {
    const stone = turned(
      [
        [0, 0],
        [size * 0.8, 0, size * 0.3],
        [size, size * 0.6, size * 0.4],
        [size * 0.55, size * 1.25, size * 0.3],
        [0, size * 1.3],
      ],
      7 + (index % 3),
      1,
    );
    stone.rotateZ(0.1 - index * 0.05).rotateY(index * 1.7);
    const { x, y, z } = pointAt(angleOf(along), -0.2 + 0.012 * (index % 2), BENCH_HEIGHT - 0.012);
    bin.add('stone', stone.scale(1.15, 1, 0.9).translate(x, y, z), color ?? palette.stone);
    along += size * 2 + 0.05;
  });
}

export function addCourt(
  bin: PartBin,
  palette: Palette,
  random: () => number,
  doorPlace: Matrix4,
  benchJoints: readonly number[],
): void {
  addBench(bin, palette, benchJoints);
  addPaving(bin, palette, random);
  addBroom(bin, palette, doorPlace);
  addFinds(bin, palette);
  const last = degrees(benchJoints[benchJoints.length - 1] ?? 0);
  // Past the bench the wall runs into the ground, and dust climbs it.
  const bank = createFootBank(
    last + 0.02,
    degrees(87.5),
    0.02,
    (angle) => 0.03 + 0.24 * ease(last, last + 0.6, angle) + 0.03 * wobble(angle * 7, 3),
  );
  bin.add('ground', bank, palette.stone);
  // Thinner everywhere else: along the straight cut, beside the step, and under the bench.
  const flank = createFlankBank(
    FLANK_END,
    (distance) => 0.17 * ease(0.1, 2.5, distance) * (1 + 0.5 * wobble(distance * 0.8, 4)),
  );
  bin.add('ground', flank, palette.stone);
  const beside = createFootBank(LEFT_END, degrees(-49), 0.02, () => 0.045);
  bin.add('ground', beside, palette.stone);
  const underBench = createFootBank(
    degrees(-2),
    last,
    -0.34,
    (angle) => 0.09 * ease(degrees(-2), degrees(30), angle) * (1 + 0.4 * wobble(angle * 6, 8)),
  );
  bin.add('ground', underBench, palette.stone);
  // Dust takes the court back from its edges.
  for (const [angle, depth, length, width, height] of [
    [-54, -1.9, 1.5, 0.8, 0.075],
    [-20, -2.75, 2.1, 0.8, 0.07],
    [6, -2.1, 1.7, 0.7, 0.07],
    [27, -1.15, 1.6, 0.6, 0.1],
  ] as const) {
    const at = pointAt(degrees(angle), depth, 0);
    bin.add('ground', createDrift(at, length, width, height, degrees(angle)), palette.stone);
  }
}
