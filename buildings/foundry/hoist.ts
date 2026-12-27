import { Color, Vector3 } from 'three';
import type { Footing } from '../../objects/src/contract';
import { crateShell } from '../../objects/src/kit/hard-parts';
import { blend, PALETTE, shade } from '../../objects/src/kit/palette';
import { gridSurface, lerp, type PartBin, rod, softBox } from '../../objects/src/kit/shapes';
import { boxLoop, contactShade } from '../../objects/src/kit/soft-parts';
import { lump } from '../hall-parts/lump';
import { Nook } from '../hall-parts/nook';
import { plainStrut } from '../hall-parts/plain';
import { plainLip, plainPlate, v } from '../power-kit/plain';
import { HOIST, TOWER } from './form';

const ORE = new Color(0x74402b);
const ALONG = HOIST.head.clone().sub(HOIST.foot).normalize();
const SLOPE = Math.atan2(ALONG.y, ALONG.x);
const UP = v(-ALONG.y, ALONG.x, 0);
const LENGTH = HOIST.head.distanceTo(HOIST.foot);

const onWay = (along: number, up: number, side: number): Vector3 =>
  HOIST.foot
    .clone()
    .addScaledVector(ALONG, along)
    .addScaledVector(UP, up)
    .add(v(0, 0, side));

const rock = (tone: number): Color =>
  blend(shade(ORE, 0.7 + 0.6 * tone), PALETTE.canvasSoil, 0.12 * tone);

/** Lumps of ore over a place. */
function addLumps(
  parts: PartBin,
  count: number,
  at: (a: number, b: number) => Vector3,
  size: number,
  random: () => number,
): void {
  for (let i = 0; i < count; i += 1) {
    const piece = size * (0.6 + 0.9 * random() ** 2);
    parts.add('canvas', lump(at(random(), random()), piece, random), rock(random()));
  }
}

/** A bridge with two rails on which one skip rides up to the top of the furnace. */
export function addHoist(
  parts: PartBin,
  footing: Footing,
  ride: number,
  random: () => number,
): void {
  const half = HOIST.gauge / 2;
  for (const side of [-half, half]) {
    // Upper and lower beam with a zigzag between them.
    parts.add(
      'hard',
      rod(onWay(-0.5, 0, side), onWay(LENGTH, 0, side), 0.085, 8),
      PALETTE.shellDark,
    );
    parts.add(
      'hard',
      rod(onWay(0.3, -0.62, side), onWay(LENGTH - 0.5, -0.62, side), 0.06, 8),
      PALETTE.shellDark,
    );
    const bays = 8;
    for (let i = 0; i < bays; i += 1) {
      const [a, b] = [lerp(0.3, LENGTH - 0.5, i / bays), lerp(0.3, LENGTH - 0.5, (i + 1) / bays)];
      parts.add(
        'hard',
        rod(onWay(a, -0.62, side), onWay((a + b) / 2, 0, side), 0.032, 6),
        PALETTE.fitting,
      );
      parts.add(
        'hard',
        rod(onWay((a + b) / 2, 0, side), onWay(b, -0.62, side), 0.032, 6),
        PALETTE.fitting,
      );
    }
  }
  for (let i = 0; i <= 8; i += 1) {
    const a = lerp(0.1, LENGTH - 0.2, i / 8);
    parts.add('hard', rod(onWay(a, -0.04, -half), onWay(a, -0.04, half), 0.05, 7), PALETTE.fitting);
  }
  // Two legs hold it halfway.
  const knee = onWay(LENGTH * 0.52, -0.62, 0);
  for (const side of [-1, 1]) {
    const foot = v(knee.x + 0.1, 0, knee.z + side * 1.55);
    parts.add(
      'hard',
      rod(foot, knee.clone().add(v(0, 0, side * half)), 0.085, 10),
      PALETTE.shellDark,
    );
    plainPlate(parts, footing, foot, 0.28, 12);
  }
  // The rope, and the wheel over which it runs.
  const top = onWay(LENGTH - 0.1, 0.62, 0);
  for (const side of [-1, 1])
    parts.add(
      'hard',
      rod(onWay(LENGTH - 0.4, 0, side * half), top.clone().add(v(0, 0, side * 0.2)), 0.06, 8),
      PALETTE.shellDark,
    );
  parts.add(
    'hard',
    rod(top.clone().add(v(0, 0, -0.09)), top.clone().add(v(0, 0, 0.09)), 0.36, 20),
    PALETTE.fitting,
  );
  parts.add(
    'fittings',
    rod(top.clone().add(v(0, 0, -0.26)), top.clone().add(v(0, 0, 0.26)), 0.06, 10),
    PALETTE.steel,
  );
  const place = lerp(1.9, LENGTH - 3.2, ride);
  parts.add(
    'hard',
    rod(onWay(place + 1.1, 0.95, 0), top.clone().addScaledVector(UP, 0.34), 0.022, 5),
    PALETTE.steel,
  );
  addSkip(parts, place, random);
  addCharge(parts);
}

/** The skip: a tub on four wheels. It leans with the way, and the ore in it lies level. */
function addSkip(parts: PartBin, along: number, random: () => number): void {
  const origin = onWay(along, 0, 0);
  const skip = new Nook(parts, 'hard', [origin.x, origin.y, origin.z], [0, 0, SLOPE]);
  const [long, wide, deep] = [1.9, 1.3, 0.95];
  skip.box([long, 0.1, wide], [0, 0.32, 0], PALETTE.shell, 0.03);
  for (const side of [-1, 1]) {
    skip.box([long, deep, 0.09], [0, 0.32 + deep / 2, side * (wide / 2)], PALETTE.shell, 0.03);
    skip.box(
      [long + 0.08, 0.1, 0.14],
      [0, 0.32 + deep, side * (wide / 2)],
      PALETTE.shellDark,
      0.02,
    );
    for (const x of [-0.6, 0, 0.6])
      skip.box(
        [0.08, deep, 0.06],
        [x, 0.32 + deep / 2, side * (wide / 2 + 0.06)],
        PALETTE.shellDark,
      );
    for (const x of [-0.62, 0.62])
      skip.bar([x, 0.21, side * 0.68], [x, 0.21, side * 0.82], 0.2, PALETTE.fitting, 14);
  }
  for (const side of [-1, 1])
    skip.box([0.09, deep, wide], [side * (long / 2), 0.32 + deep / 2, 0], PALETTE.shell, 0.03);
  skip.bar([1.0, 1.15, -0.6], [1.0, 1.15, 0.6], 0.05, PALETTE.accent, 8);
  // Heaped level, against the lower wall.
  const rows = Array.from({ length: 6 }, (_, i) =>
    Array.from({ length: 6 }, (_, k) => {
      const [a, b] = [i / 5, k / 5];
      const dome = Math.sin(Math.PI * a) * Math.sin(Math.PI * b);
      return skip.place([lerp(-0.9, 0.9, a), 0.95 + 0.42 * dome - 0.22 * a, lerp(-0.6, 0.6, b)]);
    }),
  );
  parts.add('canvas', gridSurface(rows, { flip: true }), shade(ORE, 0.8));
  addLumps(
    parts,
    22,
    (a, b) =>
      skip.place([
        lerp(-0.75, 0.75, a),
        1.1 - 0.2 * a + 0.3 * Math.sin(Math.PI * a) * Math.sin(Math.PI * b),
        lerp(-0.5, 0.5, b),
      ]),
    0.27,
    random,
  );
}

/** The crate on the tower into which the skip tips. Its lid stands open toward the ore. */
function addCharge(parts: PartBin): void {
  const x = TOWER.x - 1.15;
  const y = TOWER.top + 0.62;
  crateShell(parts, {
    at: { position: [x, y, HOIST.foot.z], facing: [-1, 0, 0] },
    width: 2.5,
    height: 1.35,
    depth: 2.3,
    radius: 0.3,
    recess: 1.6,
    hoops: [-0.35],
  });
  parts.add('hard', softBox([0.1, 1.1, 2.2], [x + 0.55, y, HOIST.foot.z], 0.004), PALETTE.rubber);
  const lip = v(x - 1.15, y + 0.66, HOIST.foot.z);
  const lid = new Nook(parts, 'hard', [lip.x, lip.y, lip.z], [0, 0, -0.5]);
  lid.box([1.35, 0.1, 2.4], [-0.68, 0.05, 0], PALETTE.shell, 0.04);
  for (const side of [-1, 1])
    plainStrut(
      parts,
      lip.clone().add(v(0.02, -0.5, side * 1.18)),
      lid.place([-0.95, 0, side * 1.1]),
      0.026,
    );
}

/** Ore as it came from the ground, and the bin from which the skip takes it. */
export function addOre(parts: PartBin, footing: Footing, load: number, random: () => number): void {
  const bin = { x: HOIST.foot.x - 0.05, z: HOIST.foot.z } as const;
  const crate = new Nook(parts, 'hard', [bin.x, 0, bin.z]);
  for (const side of [-1, 1]) {
    crate.box([2.6, 1.25, 0.12], [0, 0.6, side * 1.25], PALETTE.shell, 0.03);
    crate.box([2.7, 0.13, 0.22], [0, 1.24, side * 1.25], PALETTE.shellDark, 0.03);
    for (const x of [-0.85, 0.85])
      crate.box([0.12, 1.2, 0.1], [x, 0.6, side * 1.34], PALETTE.shellDark, 0.01);
  }
  crate.box([0.12, 1.25, 2.6], [-1.28, 0.6, 0], PALETTE.shell, 0.03);
  crate.box([0.22, 0.13, 2.7], [-1.28, 1.24, 0], PALETTE.shellDark, 0.03);
  const loop = boxLoop(v(bin.x, 0, bin.z), 2.5, 2.5, 0.1);
  contactShade(parts, loop, { reachMeters: 0.4, strength: 0.7, detail: 0.3, steps: 3 });
  plainLip(parts, footing, loop, { height: 0.08, reach: 0.4, seed: 5 });

  // The heap reaches the rim of the bin at the front.
  const center = v(-9.55, 0, 3.55);
  const radius = 2.35;
  const tall = 1.1 + 0.95 * load;
  const heightAt = (x: number, z: number): number => {
    const r = Math.hypot((x - center.x) / radius, (z - center.z) / radius);
    // Loose rock lies at one slope, and its top is round.
    const cone = Math.max(0, 1.06 - Math.sqrt(r * r + 0.02));
    return tall * cone * (1 + 0.12 * Math.sin(x * 3.1 + z * 2.3));
  };
  const sides = 34;
  const rows = [0.02, 0.18, 0.36, 0.55, 0.75, 0.92, 1.02].map((r, k) =>
    Array.from({ length: sides }, (_, i) => {
      const angle = (i / sides) * Math.PI * 2;
      const uneven = 1 + 0.07 * Math.sin(angle * 3 + 1) + 0.04 * Math.sin(angle * 7);
      const x = center.x + Math.cos(angle) * r * radius * uneven;
      const z = center.z + Math.sin(angle) * r * radius * uneven;
      return v(
        x,
        k === 6
          ? -0.06
          : heightAt(
              center.x + Math.cos(angle) * r * radius,
              center.z + Math.sin(angle) * r * radius,
            ),
        z,
      );
    }),
  );
  parts.add('canvas', gridSurface(rows, { closed: true, flip: true }), (p) =>
    shade(ORE, 0.86 + 0.06 * Math.sin(p.x * 5) * Math.sin(p.z * 6)),
  );
  addLumps(
    parts,
    Math.round(125 + 45 * load),
    (a, b) => {
      const angle = a * Math.PI * 2;
      const r = radius * 0.98 * Math.sqrt(b);
      const [x, z] = [center.x + Math.cos(angle) * r, center.z + Math.sin(angle) * r];
      return v(x, heightAt(x, z) + 0.02, z);
    },
    0.3,
    random,
  );
  // What is in the bin.
  addLumps(
    parts,
    26,
    (a, b) => v(bin.x - 1.1 + 1.6 * a, 0.95 + 0.25 * a * (1 - a), bin.z - 1.1 + 2.2 * b),
    0.34,
    random,
  );
  parts.add('canvas', softBox([1.9, 0.9, 2.4], [bin.x - 0.25, 0.45, bin.z], 0.1), shade(ORE, 0.75));
}
