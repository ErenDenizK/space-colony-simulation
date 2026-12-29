import { BufferGeometry, Color, Vector3 } from 'three';
import {
  BATTER,
  crestHeight,
  FACE_RADIUS,
  flankFrame,
  LEFT_END,
  pointAt,
  RIGHT_END,
} from './crescent';
import { box, buildGeometry, type PartBin } from './geometry';
import { ease, wobble } from './noise';
import type { Palette } from './palette';

const WHITE = new Color(1, 1, 1);
const INNER_DEPTH = 0.36;

/** Where rows of stones hold the back of the dune, as a share of its run-out. */
const KERBS = [0.2, 0.43, 0.67] as const;
const KERB_STEP_METERS = 0.13;

/** How far the earth runs out behind the wall: about twice its height, so that it holds itself. */
function runOut(angle: number): number {
  return 1.8 + 2.15 * crestHeight(angle) * (1 + 0.08 * wobble(angle * 2.1, 3.3));
}

const innerDepth = (angle: number): number => INNER_DEPTH + BATTER * crestHeight(angle);

/** The rows of stones end where the dune is too low to need them; each ends somewhere else. */
function kerbStrength(angle: number, row: number): number {
  const need = 3 - row * 0.2;
  return ease(need, need + 0.5, crestHeight(angle));
}

/** Height of the earth, by share of the run-out: sharp at the crest, stepped, thin at the toe. */
function heightAt(angle: number, t: number): number {
  const crest = crestHeight(angle) - 0.1;
  const slope = (1 - t) ** 2.15 * (1 + 1.95 * t);
  const depth = t * runOut(angle);
  // The dune swells a little where the rooms are, so that they stay covered up to their ceilings.
  const middle = Math.sin(Math.PI * Math.min(1, t));
  const overRooms = 0.26 * Math.exp(-(((angle + 0.02) / 0.3) ** 2)) * middle ** 2;
  const uneven = overRooms + 0.08 * wobble(angle * 5, depth * 0.55) * middle;
  const marks = [0, ...KERBS, 1];
  let step = 0;
  for (let row = 0; row < marks.length - 1; row += 1) {
    const from = marks[row] ?? 0;
    const to = marks[row + 1] ?? 1;
    if (t < from || t >= to) continue;
    const inside = (t - from) / (to - from);
    // Earth banks up behind the row below it and has slipped away under the row above it.
    const behind = row < KERBS.length ? kerbStrength(angle, row) * inside ** 1.5 : 0;
    const under = row > 0 ? kerbStrength(angle, row - 1) * (1 - inside) ** 2 : 0;
    step = (KERB_STEP_METERS / 2) * (behind - under);
  }
  return crest * slope + uneven + step + 0.004;
}

/** The dune's back without its steps, for things that follow the slope as a whole. */
export function plainSlope(angle: number, depth: number): number {
  const t = Math.min(1, Math.max(0, (depth - innerDepth(angle)) / runOut(angle)));
  return crestHeight(angle) * (1 - t) ** 2.15 * (1 + 1.95 * t);
}

/** Height of the earth at a depth behind the wall's face. */
export function moundHeight(angle: number, depth: number): number {
  const t = (depth - innerDepth(angle)) / runOut(angle);
  return heightAt(angle, Math.min(1, Math.max(0, t)));
}

function smoothGrid(
  rows: number,
  columns: number,
  sample: (row: number, column: number) => Vector3,
): BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let row = 0; row <= rows; row += 1) {
    for (let column = 0; column <= columns; column += 1) {
      sample(row / rows, column / columns).toArray(positions, positions.length);
      if (row === rows || column === columns) continue;
      const a = row * (columns + 1) + column;
      const b = a + columns + 1;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geometry = buildGeometry(positions, positions, indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** A low heap of blown earth. `turn` points its long side. */
export function createDrift(
  center: Vector3,
  length: number,
  width: number,
  height: number,
  turn: number,
): BufferGeometry {
  return smoothGrid(11, 32, (row, column) => {
    const angle = column * Math.PI * 2;
    const edge = 1 + 0.16 * wobble(Math.cos(angle) + center.x * 3, Math.sin(angle) + 7);
    const along = Math.cos(angle) * row * length * edge;
    const across = Math.sin(angle) * row * width * edge;
    const rise = (1 - row ** 2) ** 2;
    return new Vector3(
      center.x + along * Math.cos(turn) - across * Math.sin(turn),
      center.y + height * rise + 0.002,
      center.z + along * Math.sin(turn) + across * Math.cos(turn),
    );
  });
}

/** Rough blocks set by hand in a row, each a little out of line with its neighbor. */
function addKerbs(bin: PartBin, palette: Palette, random: () => number): void {
  KERBS.forEach((share, row) => {
    let along = LEFT_END + 0.03;
    while (along < RIGHT_END - 0.1) {
      const depth = innerDepth(along) + share * runOut(along);
      const length = 0.45 + random() ** 1.5 * 0.75;
      const turn = length / (FACE_RADIUS + depth);
      const angle = along + turn / 2;
      along += turn + 0.004;
      if (kerbStrength(angle, row) < 0.25 + random() * 0.25) continue;
      const here = innerDepth(angle) + share * runOut(angle);
      const top = heightAt(angle, share - 0.004) - 0.005 + random() * 0.04;
      const slope =
        (heightAt(angle + 0.05, share - 0.004) - heightAt(angle - 0.05, share - 0.004)) /
        (0.1 * (FACE_RADIUS + here));
      const stone = box(length - 0.02 - random() * 0.03, 0.3, 0.26 + random() * 0.1, 0.05, 1);
      stone.rotateX((random() - 0.5) * 0.24);
      stone.rotateZ(Math.atan(slope) + (random() - 0.5) * 0.09);
      stone.rotateY(-angle + (random() - 0.5) * 0.1);
      const { x, z } = pointAt(angle, here, 0);
      stone.translate(x, top - 0.15, z);
      const tone = 0.86 + random() * 0.2;
      bin.add('stone', stone, palette.stoneDark.clone().multiplyScalar(tone));
    }
  });
}

export function addMound(bin: PartBin, palette: Palette, random: () => number): void {
  const overlap = 0.03;
  const shares = KERBS.flatMap((kerb) => [kerb - 0.004, kerb + 0.004]);
  const marks = [0, ...shares, 1];
  const rows: number[] = [];
  for (let index = 0; index < marks.length - 1; index += 1) {
    const from = marks[index] ?? 0;
    const to = marks[index + 1] ?? 1;
    const steps = to - from < 0.02 ? 1 : 7;
    for (let step = 0; step < steps; step += 1) rows.push(from + ((to - from) * step) / steps);
  }
  rows.push(1);
  const back = smoothGrid(rows.length - 1, 120, (row, column) => {
    const angle = LEFT_END + (RIGHT_END - LEFT_END + overlap) * column;
    const t = rows[Math.round(row * (rows.length - 1))] ?? 1;
    return pointAt(angle, innerDepth(angle) + runOut(angle) * t, heightAt(angle, t));
  });
  bin.add('ground', back, WHITE);
  addKerbs(bin, palette, random);
  const horn = pointAt(RIGHT_END + 0.1, 0.9, 0);
  bin.add('ground', createDrift(horn, 1.25, 3.1, 0.3, RIGHT_END), WHITE);
}

/** The same along the straight cut. `size` takes meters from the prow. */
export function createFlankBank(
  length: number,
  size: (distance: number) => number,
): BufferGeometry {
  const { along, x: inward } = flankFrame(0);
  return smoothGrid(7, Math.round(length / 0.25), (row, column) => {
    const distance = length * column;
    const height = size(distance);
    return pointAt(LEFT_END, 0, height * (1 - row) ** 2.2 + 0.002)
      .addScaledVector(along, distance)
      .addScaledVector(inward, 0.03 - height * 3.4 * row);
  });
}

/** A concave fillet of dust along the foot of the wall, higher where the wind can reach. */
export function createFootBank(
  from: number,
  to: number,
  depthAtTop: number,
  size: (angle: number) => number,
): BufferGeometry {
  const columns = Math.max(8, Math.round(((to - from) * FACE_RADIUS) / 0.18));
  return smoothGrid(7, columns, (row, column) => {
    const angle = to + (from - to) * column;
    const height = size(angle);
    const reach = height * 3.2;
    const slope = (1 - row) ** 2.2;
    return pointAt(angle, depthAtTop - reach * row, height * slope + 0.002);
  });
}
