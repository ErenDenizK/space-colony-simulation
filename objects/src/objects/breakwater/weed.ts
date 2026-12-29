/**
 * The weed itself: ropes on which it grows, held in rows by warps, with its blades drifting away from the
 * wind. Short waves lose their strength in it. The town also eats from it, so one row is always cut.
 */
import { type Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { layRope, SEA, tube } from '../../kit/sea';
import { gridSurface, lerp, type PartBin, smoothstep } from '../../kit/shapes';
import { bamboo, v3 } from '../raft-stand/pieces';
import { type Field } from './bar';
import { BACK, BAR, HALF, onRow, ROWS, sagAt, WARPS } from './plan';

/** Blades are olive where they are thick, and amber toward their ragged ends. */
const OLIVE = shade(blend(PALETTE.leafDark, PALETTE.woodDark, 0.25), 0.5);
const AMBER = shade(blend(PALETTE.woodDark, PALETTE.accent, 0.35), 0.55);

/** The row from which the weed was cut last, and the part of it. */
const CUT = { row: 3, from: -2.15, to: 6.4 };
/** In the worn field, this rope has parted there. What hung on it drifts back over the next rows. */
const PARTED = { row: 2, from: 2.15 };

/** How the water lifts what lies on it. */
const swellAt = (x: number, z: number): number =>
  0.035 * Math.sin(z * 2.9 + x * 0.55) + 0.025 * Math.sin(z * 5.3 - x * 1.7);

const isCut = (row: number, x: number, { isWorn }: Field): boolean =>
  !isWorn && row === CUT.row && x > CUT.from && x < CUT.to;

/** Where a row of weed is rooted. */
function rootAt(row: number, x: number, { isWorn }: Field): Vector3 {
  const on = onRow(row, x);
  if (isWorn && row === PARTED.row && x > PARTED.from) {
    const away = x - PARTED.from;
    on.set(PARTED.from + away * 0.55, on.y + 0.05, ROWS[row]! - away * 0.72 - 0.05 * away ** 2);
  }
  // Under the part of the bar that sinks, the first row hangs lower too.
  return row === 0 ? on.setY(on.y - 0.25 * sagAt(x, isWorn)) : on;
}

interface Blade {
  root: Vector3;
  long: number;
  wide: number;
  /** The way it drifts, away from -z. */
  aside: number;
  tone: Color;
}

/** One blade: narrow at its root, wide soon after, with a wavy edge, and torn off at its end. */
function addBlade(parts: PartBin, { root, long, wide, aside, tone }: Blade, wobble: number): void {
  const count = long < 0.8 ? 2 : 5;
  const rows = Array.from({ length: count + 1 }, (_, i) => {
    const t = i / count;
    const drift = aside * t + 0.07 * Math.sin(t * 5 + wobble);
    const middle = v3(root.x + drift * long, 0, root.z - t * long);
    const swells = smoothstep(0, 0.22, t) * (1 - 0.62 * smoothstep(0.7, 1, t));
    const half = (wide / 2) * (0.2 + swells * (0.8 + 0.16 * Math.sin(t * 11 + wobble)));
    // The edges roll by turns, so the light runs along it.
    const roll = 0.24 * Math.sin(t * 5.2 + wobble);
    return [-1, 1].map((side) => {
      const p = middle.clone().add(v3(side * half, 0, 0));
      p.y = root.y + 0.03 * Math.min(1, t * 5) + swellAt(p.x, p.z) + side * half * roll;
      return p.setZ(p.z + (i === count ? side * half * Math.sin(wobble * 7) : 0));
    });
  });
  parts.add('cloth', gridSurface(rows), (p) => {
    const t = (root.z - p.z) / long;
    return blend(tone, AMBER, 0.5 * smoothstep(0.35, 1.05, t));
  });
}

/** Weed below the blades that one sees: one dark, uneven strip, which holds its row together from afar. */
function addMass(parts: PartBin, row: number, field: Field): void {
  const steps = 20;
  const grid = Array.from({ length: steps + 1 }, (_, i) => {
    const x = lerp(-HALF, HALF, i / steps);
    const root = rootAt(row, x, field);
    const ragged = 0.2 * Math.sin(i * 2.3 + row) + 0.13 * Math.sin(i * 5.1);
    const long = isCut(row, x, field) ? 0.16 : 1.42 + ragged;
    return [0, 0.45, 1].map((t) => {
      const z = root.z + 0.05 - t * long;
      return v3(root.x, root.y - 0.03 - 0.05 * t + swellAt(root.x, z), z);
    });
  });
  parts.add('cloth', gridSurface(grid, { flip: true }), shade(OLIVE, 0.7));
}

function addRow(parts: PartBin, row: number, field: Field, random: () => number): void {
  const step = field.isWorn ? 0.19 : 0.21;
  let x = -HALF + 0.1;
  while (x < HALF - 0.1) {
    const cut = isCut(row, x, field);
    // Nobody seeds a rope evenly, and some of it is torn off.
    const thin = 0.5 + 0.5 * Math.sin(x * 1.7 + row * 2.1);
    addBlade(
      parts,
      {
        root: rootAt(row, x, field),
        long: cut ? lerp(0.22, 0.5, random()) : lerp(1.15, 2.25, random() ** 0.8),
        wide: cut ? 0.07 : lerp(0.12, 0.23, random()),
        aside: lerp(-0.16, 0.16, random()) + 0.08 * Math.sin(x * 0.9 + row),
        tone: shade(cut ? blend(OLIVE, PALETTE.leaf, 0.25) : OLIVE, lerp(0.8, 1.35, random())),
      },
      random() * 6,
    );
    x += (cut ? 0.2 : step) * lerp(0.7, 1.15 + 0.5 * thin, random());
  }
  addMass(parts, row, field);
  const stations = 15;
  const line = Array.from({ length: stations + 1 }, (_, i) =>
    rootAt(row, lerp(-HALF, HALF, i / stations), field).add(v3(0, 0.035, 0)),
  );
  layRope(parts, line, { radius: 0.022, color: shade(SEA.oldRope, 0.9) });
}

/** A length of bamboo is a float by itself: it has a wall at each node. One is bound to each crossing. */
function addKeepers(parts: PartBin, field: Field, random: () => number): void {
  for (const [row] of ROWS.entries())
    for (const x of WARPS) {
      if (field.isWorn && row === PARTED.row && x > PARTED.from) continue;
      const half = lerp(0.17, 0.25, random());
      const inward = x - Math.sign(x) * (Math.abs(x) > 5 ? 0.08 : 0);
      const at = rootAt(row, inward, field).add(v3(0, 0.1, 0));
      const lean = v3(half, 0, lerp(-0.07, 0.07, random()));
      const line = [-1, -0.86, 0.86, 1].map((t) => at.clone().addScaledVector(lean, t));
      const tone = shade(blend(SEA.bamboo, SEA.oldBamboo, random()), 0.9);
      parts.add(
        'wood',
        tube(line, (t) => (t < 0.01 || t > 0.99 ? 0.04 : 0.056), 7),
        tone,
      );
    }
}

function addWarps(parts: PartBin): void {
  for (const x of WARPS) {
    const line = [BAR.z - 0.1, ...ROWS, BACK].map((z, i) =>
      v3(x, i === 0 ? BAR.y - 0.1 : 0.055 + (z === BACK ? 0.03 : 0), z),
    );
    layRope(parts, line, { radius: 0.026, color: SEA.oldRope });
  }
}

export function addWeed(parts: PartBin, field: Field, random: () => number): void {
  for (const [row] of ROWS.entries()) addRow(parts, row, field, random);
  addKeepers(parts, field, random);
  addWarps(parts);
  const [from, to] = [v3(-HALF - 0.1, 0.07, BACK), v3(HALF + 0.1, 0.07, BACK)];
  bamboo(parts, from, to, { radius: 0.058, tone: SEA.oldBamboo, step: 1.3, sides: 6 }, field.place);
}
