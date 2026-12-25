import { type Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, orientOutward } from '../../kit/shapes';
import { END_EDGE } from './cloth';
import { HALF_WIDTH_METERS, type Side } from './form';
import { hem } from './plain';
import { addSnowBlocks } from './snow';
import type { House } from './traits';
import { apronTop, chance, crowded, footOf } from './wall';

/**
 * Blown sand scours the lowest meter of everything. An apron of heavy cloth takes it in place of
 * the wall, and it can be changed without letting out the air. It has the color of the crate, so
 * that one dark, cool foot runs around the whole house.
 */
export function addApron(house: House, side: Side): void {
  const { parts, form, traits } = house;
  const columns = form.straps
    .slice(0, -1)
    .flatMap((from, bay) => crowded(from, form.straps[bay + 1]!, 6).slice(0, -1));
  const places = [...columns, 1].map((t) => Math.min(Math.max(t, 0.008), END_EDGE));
  const at = (t: number, share: number, lift: number): Vector3 => {
    const s = lerp(0.01, form.shareAt(t, apronTop(house, t, side)), share);
    return form.skinPoint(t, s, side, false).addScaledVector(form.baseNormal(t, s, side), lift);
  };
  const shares = [
    [0, 0.05],
    [0.5, 0.05],
    [1, 0.03],
  ] as const;
  const stain = house.footing === 'ice' ? PALETTE.linen : PALETTE.canvasSoil;
  parts.add(
    'canvas',
    gridSurface(
      shares.map(([share, lift]) => places.map((t) => at(t, share, lift))),
      { flip: side === 1 },
    ),
    (_position, _normal, index) =>
      blend(traits.apron, stain, index < places.length ? 0.5 * traits.dust : 0),
  );
  const tape = [1.01, 0.965].map((share) => places.map((t) => at(t, share, 0.036)));
  parts.add('canvas', hem(tape[0]!, tape[1]!, new Vector3(0, 0, side)), PALETTE.rope);
}

/** Along one length of the sleeve: where it is measured, and how full it is there. */
const LENGTHWISE = [
  [0, 0.5],
  [0.08, 0.82],
  [0.32, 1.02],
  [0.68, 1.02],
  [0.92, 0.82],
] as const;
/** Around it, from the ground at its outer side over the top to the wall. */
const AROUND = [-0.75, 0, 0.7, 1.4, 2.3] as const;

/**
 * The hem of the apron is a sleeve that people fill with what lies around: that is the ballast of the
 * house. Whoever filled it tied it off with a cord wherever the arm got tired, so no two lengths of it
 * are alike.
 */
function addSleeve(
  house: House,
  line: readonly Vector3[],
  outward: Vector3,
  seed: number,
  isSeen = true,
): void {
  const { parts, traits } = house;
  const rows: Vector3[][] = [];
  const paints: Color[] = [];
  let count = 0;
  const ringAt = (at: Vector3, size: number, full: number): Vector3[] =>
    AROUND.map((angle) =>
      at
        .clone()
        .addScaledVector(outward, Math.cos(angle) * 0.24 * size * full)
        .add(new Vector3(0, 0.12 + Math.sin(angle) * 0.27 * size * full, 0)),
    );
  line.slice(0, -1).forEach((from, i) => {
    const to = line[i + 1]!;
    const isSplit = isSeen && (traits.ballast[i] !== 'one' || to.distanceTo(from) > 1.4);
    const cut = lerp(0.4, 0.62, chance(house, seed + i));
    for (const [a, b] of isSplit ? [[0, cut] as const, [cut, 1] as const] : [[0, 1] as const]) {
      count += 1;
      const full = 0.88 + 0.26 * chance(house, seed + 20 + count);
      const tone = 0.88 + 0.12 * chance(house, seed + 50 + count);
      for (const [u, size] of LENGTHWISE) {
        rows.push(ringAt(from.clone().lerp(to, lerp(a, b, u)), size, u === 0 ? 1 : full));
        paints.push(shade(PALETTE.ballast, u === 0 ? 0.72 : tone));
      }
    }
  });
  rows.push(ringAt(line[line.length - 1]!, 0.5, 1));
  paints.push(shade(PALETTE.ballast, 0.72));
  const across = rows[1]![0]!.clone().sub(rows[0]![0]!);
  const up = rows[0]![1]!.clone().sub(rows[0]![0]!);
  parts.add(
    'canvas',
    gridSurface(rows, { flip: up.cross(across).dot(outward) < 0 }),
    (_position, _normal, index) => {
      const paint = paints[Math.floor(index / AROUND.length)]!;
      return index % AROUND.length === 0 ? shade(paint, 0.75) : paint;
    },
  );
}

/** A loose bag, set down in front of a place where the wind had found a way under the hem. */
function addBag(house: House, at: Vector3, turn: number): void {
  const [long, wide, tall] = [0.36, 0.2, 0.15];
  const around = 9;
  const rows = [-1, -0.86, -0.45, 0, 0.45, 0.86, 1].map((u) =>
    Array.from({ length: around }, (_, i) => {
      const angle = (i / around) * Math.PI * 2;
      const size = Math.max(0.16, (1 - Math.abs(u) ** 3.2) ** 0.5);
      const [x, z] = [u * long, Math.cos(angle) * wide * size];
      // It lies on its own weight: flat below, and sagging a little over its middle.
      const y = Math.max(-0.45, Math.sin(angle)) * tall * size;
      return new Vector3(
        at.x + x * Math.cos(turn) + z * Math.sin(turn),
        at.y + 0.05 + y,
        at.z - x * Math.sin(turn) + z * Math.cos(turn),
      );
    }),
  );
  house.parts.add(
    'canvas',
    orientOutward(gridSurface(rows, { closed: true })),
    (_position, _normal, index) => {
      const row = Math.floor(index / around);
      return shade(PALETTE.ballast, row === 0 || row === 6 ? 0.55 : 1.06);
    },
  );
}

export function addBallast(house: House): void {
  const { form, footing, ground, traits } = house;
  if (footing === 'deck') return;
  if (footing === 'ice') return addSnowBlocks(house);
  for (const side of [1, -1] as const) {
    const z = side * (HALF_WIDTH_METERS + 0.17);
    const line = form.straps.map(
      (t, i) => new Vector3(footOf(form, t), 0, i === 0 ? z - side * 0.26 : z),
    );
    // Toward the tall end the bank at the back has swallowed it.
    const buried = line.findIndex(({ x }) => ground.heightAt(x, z + side * 0.2) > 0.3);
    addSleeve(
      house,
      buried > 0 ? line.slice(0, buried + 1) : line,
      new Vector3(0, 0, side),
      40 + side,
      side === 1,
    );
  }
  // Under the large window one looks past it, so loose bags lie to the left of that.
  const bay = form.straps.length - 3;
  const x = lerp(footOf(form, form.straps[bay]!), footOf(form, form.straps[bay + 1]!), 0.5);
  const count = traits.ballast.filter((kind) => kind === 'stack').length;
  for (let i = 0; i < Math.min(2, count); i += 1) {
    const place = new Vector3(x + 0.75 * i, 0, HALF_WIDTH_METERS + 0.55 + 0.06 * i);
    place.y = ground.heightAt(place.x, place.z);
    addBag(house, place, 0.25 - 0.5 * i);
  }
  // Around the corner the sleeve goes on under the end frame, until the dune takes over.
  const end = form.shiftAlong(1, 0) + 0.1;
  addSleeve(
    house,
    [1.8, 0.9, 0, -0.9].map((z) => new Vector3(end, 0, z)),
    new Vector3(-1, 0, 0),
    60,
    false,
  );
}
