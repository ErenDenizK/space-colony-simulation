import type { Vector3 } from 'three';
import { PALETTE } from '../../kit/palette';
import { gridSurface, lerp, rod, smoothstep, softBox, webbing } from '../../kit/shapes';
import type { Spot } from '../../kit/soft-parts';
import { CRATE } from '../house/crate';
import type { Side } from '../house/form';
import { bamboo, crateBox, facing, sack, sackAt, TINT, toward, UP, v3, vary } from './make';
import { addBank, addSkirt, around, range } from './mound';
import { coverMeters, shiftOf, type Site } from './site';
import { wall } from './walls';

/**
 * Thin air over soil, a few years on. Rays come from the whole sky, and nobody can cover a house in
 * one year of evenings. So people begin where they lie still for eight hours a day, at the tall end
 * with the berths: soil against its back and its end, filled crates before it, sacks on its roof.
 * From there the cover grows toward the door, course by course, and one sees how far it has come.
 */

const CRATE_COLORS = [PALETTE.shell, PALETTE.ballast, PALETTE.shellInside, PALETTE.shellDark];
/** Height of one crate in a wall, as an average. */
const BOX_METERS = 0.47;

/** A stack of the boxes that everything came in, filled with soil. Returns the height of its top. */
function boxStack(site: Site, x: number, z: number, count: number, turn: number): number {
  const { parts, random, between } = site;
  // The first one was set into the ground.
  let y = -0.14;
  for (let i = 0; i < count; i += 1) {
    const height = i === 0 ? 0.56 : between(0.43, 0.51);
    crateBox(
      parts,
      v3(x + between(-0.03, 0.03), y, z + between(-0.03, 0.03)),
      [between(0.68, 0.76), height, between(0.46, 0.52)],
      turn + between(-0.07, 0.07),
      vary(CRATE_COLORS[Math.floor(random() * 4)]!, random, 0.08),
    );
    y += height;
  }
  return y;
}

/** Sacks in courses along a line, their joints crossed. The lowest course lies in the ground. */
function sackWall(site: Site, from: Vector3, to: Vector3, courses: number): void {
  const { parts, random, between } = site;
  const length = from.distanceTo(to);
  const along = to.clone().sub(from).normalize();
  const count = Math.max(1, Math.round(length / 0.62));
  for (let course = 0; course < courses; course += 1)
    for (let i = 0; i < count; i += 1) {
      const share = (i + (course % 2 === 0 ? 0.5 : 0.75)) / count;
      if (share > 1) continue;
      const at = from.clone().lerp(to, share);
      at.y += course * 0.215 - 0.1 + between(-0.012, 0.012);
      const turned = along.clone().applyAxisAngle(UP, between(-0.08, 0.08));
      sackAt(
        parts,
        at,
        turned,
        [between(0.62, 0.72), between(0.25, 0.29), between(0.36, 0.42)],
        vary(TINT.sack, random),
        random() * 9,
      );
    }
}

/** The roof cloth lies on the hull down to here. Below, it hangs free and carries nothing. */
const CARRIES = 0.67;
/** Along the ridge the light from the room comes through, and nobody covers that. */
const RIDGE_METERS = 0.34;
const COURSE_METERS = 0.3;

/**
 * Sacks in courses on the roof over the beds. The lowest rests on a pole that hangs in slings over
 * the ridge, so that one side balances the other, and each course carries the next. Toward the door
 * they end in steps, as masons leave a wall on which they will go on tomorrow.
 */
function addSackRoof(site: Site): void {
  const { parts, form, random, between, bed } = site;
  const lengthAt = (t: number, side: Side): number =>
    form.basePoint(t, 1, side).distanceTo(form.basePoint(t, CARRIES, side));
  /** A place on the roof, by its distance from the line where the cloth is still carried. */
  const spotAt = (x: number, up: number, side: Side, lift = 0): Spot => {
    const t = form.tAt(x, 4);
    const s = CARRIES + (up / lengthAt(t, side)) * (1 - CARRIES);
    const normal = form.baseNormal(t, s, side);
    const over = coverMeters(site, t, s, side);
    return {
      point: form
        .skinPoint(t, Math.min(s, 0.99), side, false)
        .addScaledVector(normal, 0.03 + over + lift),
      normal,
    };
  };
  const coursesAt = (x: number, side: Side): number =>
    Math.max(1, Math.floor((lengthAt(form.tAt(x, 4), side) - RIDGE_METERS) / COURSE_METERS));
  const left = form.shiftAlong(1, 4) + 0.3;
  const over = form.shiftAlong(bed.t, 3.6);
  for (const side of [1, -1] as const) {
    const steps = coursesAt(over, side);
    const most = coursesAt(left, side);
    // The front, where everybody passes, is a little ahead of the back.
    const ahead = side === 1 ? 0.5 : 0.1;
    const rightOf = (course: number): number =>
      Math.min(over + ahead + Math.max(0, steps - course) * 0.42, CRATE.left - 0.5);
    for (let course = 0; course < most; course += 1) {
      let run = left - (course % 2) * 0.37;
      while (run < rightOf(course) - 0.25) {
        const start = Math.max(run, left);
        const end = run + between(0.64, 0.8);
        run = end;
        if (end - start < 0.26 || coursesAt((start + end) / 2, side) <= course) continue;
        const spots = range(start + 0.01, end - 0.01, 5).map((x) =>
          spotAt(x, 0.13 + course * COURSE_METERS + 0.012 * Math.sin(x * 9 + course), side),
        );
        sack(parts, spots, 0.38, 0.23, vary(TINT.sack, random), course * 7 + end);
      }
    }
    const [a, b] = [left - 0.12, rightOf(0) + 0.12].map((x) => spotAt(x, -0.09, side, 0.07));
    bamboo(parts, a!.point, b!.point, 0.04, { knotMeters: 0.55 });
  }
  for (let x = left + 0.32; x < over + 0.9; x += 0.66) {
    const loop = ([-1, 1] as const).map((side) => {
      const top = Math.min(
        coursesAt(x, side) * COURSE_METERS,
        lengthAt(form.tAt(x, 4), side) - 0.1,
      );
      return [
        spotAt(x, -0.17, side, 0.09),
        ...range(0.02, top, 5).map((up) => spotAt(x, up, side, 0.215)),
        spotAt(x, lengthAt(form.tAt(x, 4), side) - 0.03, side, 0.07),
      ];
    });
    const path = [...loop[0]!, ...loop[1]!.reverse()];
    parts.add(
      'cloth',
      webbing(
        path.map(({ point }) => point),
        path.map(({ normal }) => normal),
        0.055,
        0.008,
      ),
      PALETTE.webbing,
    );
  }
}

/** Middle of the wall of crates before the front, clear of the straps of the house. */
const FACE = 3.16;
/** Half the width that a settlement keeps free for a house. */
const HALF_PLOT_METERS = 7.5;

/** The bank against the back and the tall end, and the wall of crates that holds it at the front. */
export function buildBerm(site: Site): void {
  const { parts, form, endX, windowX, bed, household, random, between } = site;
  // It ends before the round window in the back, and clear of the pole that props up an eave there.
  const pole = household.raised ? bed.x - 0.34 : bed.x;
  const right = Math.min(pole, form.porthole.center.x - 0.95);
  const line = { right, end: endX - 0.3, back: -2.05, front: FACE - 0.1, corner: 0.5 };
  // The bank before the end of the longest house is steeper, because the plot ends there.
  const reach = Math.min(1.86, HALF_PLOT_METERS + shiftOf(form, site.footing) + line.end - 0.62);
  const stations = around(line, { back: 12, corner: 7, end: 18 });
  const lineHeight = 0.8;
  const bankAt = (offset: number, { at }: { at: Vector3 }): number => {
    const q = Math.min(1, Math.max(0, offset) / reach);
    const bump =
      0.05 * Math.sin(at.x * 2.3 + offset * 2) + 0.03 * Math.sin(at.z * 4.1 - offset * 5);
    return lerp(2.36, lineHeight, q ** 0.94) + bump * Math.sin(Math.PI * q);
  };
  addBank(parts, stations, [-0.1, 0.2, 0.5, 0.85, 1.15, 1.4, reach], bankAt);

  // The wall below it. Everything that was empty was filled and stacked.
  const out = reach + 0.16;
  const [backZ, sideX] = [line.back - out, line.end - out];
  const low = Math.min(windowX - 1.4, bed.x + 0.55);
  addSkirt(parts, [
    v3(line.right + 0.5, 0, backZ - 0.2),
    ...range(0, 1, 5).map((u) => {
      const angle = (u * Math.PI) / 2;
      return v3(
        line.end + line.corner - Math.sin(angle) * (out + line.corner + 0.2),
        0,
        line.back + line.corner - Math.cos(angle) * (out + line.corner + 0.2),
      );
    }),
    ...[sideX - 0.2, low - 0.3].map((x) => v3(x, 0, FACE + 0.27)),
    v3(low - 0.05, 0, 2.62),
    v3(CRATE.left + 0.05, 0, 2.62),
  ]);
  const bend = range(0, 1, 4).map((u) => {
    const angle = (u * Math.PI) / 2;
    const radius = out + line.corner;
    return v3(
      line.end + line.corner - Math.sin(angle) * radius,
      0,
      line.back + line.corner - Math.cos(angle) * radius,
    );
  });
  wall(site, 'stones', {
    from: v3(line.right + 0.1, 0, backZ),
    to: bend[0]!,
    thick: 0.36,
    height: () => 0.88,
  });
  // Around the corner, where nothing square fits, sacks.
  for (let i = 0; i < 4; i += 1) sackWall(site, bend[i]!, bend[i + 1]!, 4);
  wall(site, 'stones', {
    from: bend[4]!,
    to: v3(sideX, 0, 1.6),
    thick: 0.36,
    height: (u) => 0.88 + 0.08 * Math.sin(u * 9),
  });
  sackWall(site, v3(sideX, 0, 1.6), v3(sideX, 0, FACE - 0.1), 4);

  // Toward the next bay the bank ends upright, so that nobody loses the use of the wall there.
  for (const [i, boxes] of [4, 3, 2].entries())
    boxStack(site, line.right + 0.22, -2.42 - i * 0.7, boxes, Math.PI / 2);

  // At the front, crates stand as high as the soil behind them, up to the first window.
  const { smallWindow } = form;
  const high =
    smallWindow && smallWindow.center.x < low + 0.5
      ? smallWindow.center.x - smallWindow.width / 2 - 0.3
      : low;
  const fillAt = (x: number): number => {
    if (x < line.end) return bankAt(line.end - x, { at: v3(x, 0, FACE) });
    if (x > high) return 0.72;
    return lerp(2.2, 0.95, smoothstep(line.end + 0.3, Math.max(high, line.end + 1.2), x));
  };
  for (let x = sideX + 0.2; x < low - 0.3; x += 0.75) {
    const count = Math.max(1, Math.round((fillAt(x) + 0.12) / BOX_METERS));
    const top = boxStack(site, x, FACE, count, 0);
    if (random() < 0.75)
      sackAt(
        parts,
        v3(x + between(-0.05, 0.05), top - 0.02, FACE - 0.04),
        v3(1, 0, between(-0.1, 0.1)),
        [0.7, 0.26, 0.42],
        vary(TINT.sack, random),
        x,
      );
  }
  const inner = range(line.end - 0.1, low - 0.1, 12);
  parts.add(
    'ground',
    toward(
      gridSurface(
        inner.map((x) =>
          [2.02, 2.3, 2.65, FACE - 0.12].map((z) =>
            v3(x, Math.min(fillAt(x), fillAt(x + 0.3)) - 0.1 + 0.03 * Math.sin(x * 5 + z * 4), z),
          ),
        ),
      ),
      UP,
    ),
    PALETTE.linen,
  );
  addSackRoof(site);
  addNextSacks(site, v3(low - 1.5, 0, 4.35));
}

/** What will be laid next: sacks that are full, soil for more, and the shovel that somebody left. */
function addNextSacks(site: Site, at: Vector3): void {
  const { parts, random, between } = site;
  const rings = [0, 0.3, 0.55, 0.85, 1.25].map((radius, i) =>
    Array.from({ length: 12 }, (_, k) => {
      const angle = (k / 12) * Math.PI * 2;
      const far = radius * (1 + 0.12 * Math.sin(angle * 2 + 1));
      return v3(
        // Its foot runs out below the full sacks, which lie beside it.
        at.x + Math.cos(angle) * far * (i > 2 && Math.cos(angle) > 0 ? 2.1 : 1.15),
        [0.78, 0.68, 0.42, 0.14, -0.6][i]! + 0.02 * Math.sin(angle * 3 + i),
        at.z + Math.sin(angle) * far * 0.85,
      );
    }),
  );
  parts.add('ground', toward(gridSurface(rings, { closed: true }), UP), PALETTE.linen);
  for (const [dx, y, dz] of [
    [1.0, 0.1, 0.1],
    [1.6, 0.0, -0.05],
    [1.28, 0.27, 0],
  ] as const)
    sackAt(
      parts,
      v3(at.x + dx, y, at.z + dz),
      v3(1, 0, between(-0.4, 0.4)),
      [0.66, 0.27, 0.4],
      vary(TINT.sack, random),
      dx,
    );
  const blade = v3(at.x - 0.15, 0.62, at.z + 0.12);
  const grip = blade.clone().add(v3(-0.16, 1.02, 0.12));
  parts.add('hard', rod(blade, grip, 0.018, 6), PALETTE.wood);
  parts.add(
    'hard',
    rod(grip.clone().add(v3(-0.08, 0, 0)), grip.clone().add(v3(0.08, 0, 0)), 0.02, 6),
    PALETTE.woodDark,
  );
  const plate = softBox([0.2, 0.28, 0.015], [0, 0, 0], 0);
  parts.add(
    'fittings',
    plate.applyQuaternion(facing(v3(1, 0.15, 0.1))).translate(blade.x, blade.y, blade.z),
    PALETTE.steel,
  );
}
