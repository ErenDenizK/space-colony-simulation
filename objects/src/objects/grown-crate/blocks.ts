import type { Vector3 } from 'three';
import { blend, PALETTE } from '../../kit/palette';
import { clamp01, gridSurface, lerp, rope, smoothstep } from '../../kit/shapes';
import { bamboo, facing, iceBlock, SUNK_METERS, TINT, toward, UP, v3, vary } from './make';
import { addBank, addSkirt, around, range, type Station } from './mound';
import { type Site, spineTop } from './site';
import { wall } from './walls';

/**
 * Thin air over ice, a few years on. Snow stops the rays as well as soil does, but a warm house
 * would melt whatever touches it. So the first shelter is a house around the house: walls of sawn
 * blocks a step away from the cloth, poles that lean on them and cross over the ridge, and more
 * blocks in steps on top of those. It begins where people sleep and ends in steps, open to the air
 * that keeps it frozen.
 */

const THICK = 0.4;
/** Clear of the eaves and of the stakes of the house. */
const WALL_Z = 3.34;
const WALL_TOP = 2.86;
const REACH = 2.7;

export function buildBlocks(site: Site): void {
  const { parts, form, endX, windowX, bed, random, between } = site;
  const left = endX - 1.24;
  const beside = (t: number): number => Math.min(form.shiftAlong(t, 3) + 0.35, windowX - 1.32);
  const right = beside(bed.t);
  /** Full height up to the last pole, and then down in steps, as one leaves work for tomorrow. */
  const stepped = (meters: number): number =>
    meters < 0.36 ? 0.38 : meters < 0.68 ? 1.52 : WALL_TOP;
  const { smallWindow } = form;
  const isBefore = smallWindow !== null && smallWindow.center.x < right;
  // Where somebody works under the eave at the back, the shelter reaches farther at the front.
  const ahead = Math.max(right, beside(Math.min(bed.t, form.coverStrap)));
  const isFree = smallWindow === null || smallWindow.center.x - 0.8 > ahead;
  const frontRight = isFree ? ahead : right;
  wall(site, 'ice', {
    from: v3(frontRight, 0, WALL_Z),
    to: v3(left, 0, WALL_Z),
    thick: THICK,
    height: (u) => (isBefore ? WALL_TOP : stepped(u * (frontRight - left))),
    ...(isBefore && {
      opening: {
        from: right - smallWindow.center.x - 0.5,
        to: right - smallWindow.center.x + 0.5,
        low: 0.9,
        high: 2.42,
      },
    }),
  });
  wall(site, 'ice', {
    from: v3(right, 0, -WALL_Z),
    to: v3(left, 0, -WALL_Z),
    thick: THICK,
    height: (u) => stepped(u * (right - left)),
  });
  wall(site, 'ice', {
    from: v3(left, 0, -WALL_Z - THICK / 2),
    to: v3(left, 0, WALL_Z + THICK / 2),
    thick: THICK,
    height: () => WALL_TOP,
  });

  addDrift(site, left, right, frontRight);
  addSteppedRoof(site, 1, left, frontRight - (isBefore ? 0.1 : 0.72));
  addSteppedRoof(site, -1, left, right - (isBefore ? 0.1 : 0.72));
  // The pairs of poles carry one along the ridge, on which the single ones at the front lean.
  parts.add(
    'hard',
    rope(
      range(left - 0.1, Math.max(right, frontRight) - 0.6, 6).map((x) =>
        v3(x, ridgeAt(site, x) - 0.1, 0),
      ),
      0.05,
      6,
    ),
    TINT.bamboo,
  );

  // Blocks that were sawn and not used yet.
  const heap = v3(left + 0.75, 0, 4.4);
  for (const [dx, y, turn, high] of [
    [0, 0.36 - SUNK_METERS / 2, 0.2, SUNK_METERS],
    [0.74, 0.36 - SUNK_METERS / 2, -0.1, SUNK_METERS],
    [0.36, 0.54, 0.06, 0.36],
  ] as const)
    parts.add(
      'ice',
      iceBlock([0.66, high, 0.42], v3(heap.x + dx, y, heap.z), facing(v3(1, 0, turn)), random),
      vary(TINT.iceDeep, random, between(0.02, 0.08)),
    );
}

/** Height at which the poles cross, a hand above the ridge of the house. */
const ridgeAt = ({ form, endX }: Site, x: number): number =>
  spineTop(form, Math.max(x, endX - 1)) + 0.3;

/** The wind packs snow against the back and carries it past the corners. */
function addDrift({ parts }: Site, left: number, right: number, frontRight: number): void {
  const edge = WALL_Z + THICK / 2;
  const line = { right, end: left - THICK / 2, back: -edge, front: edge, corner: 0.35 };
  const stations = around(line, { back: 14, corner: 6, end: 18 });
  const driftAt = (offset: number, { at, out }: Station): number => {
    const q = clamp01(offset / REACH);
    const along = at.x - at.z;
    const high =
      1.6 *
      smoothstep(edge, 0.2, at.z) *
      (out.z < -0.99 ? lerp(0.12, 1, smoothstep(right, right - 1.9, at.x)) : 1) *
      (1 + 0.1 * Math.sin(along * 1.9));
    // Where the plain lies deeper than the doorstep, the drift goes on down to it.
    const deeper = 0.6 * smoothstep(REACH, REACH + 0.9, offset);
    return (
      high * (1 - q) ** 1.75 * (1 + 0.05 * Math.sin(along * 4 + offset * 5)) - 0.05 * q - deeper
    );
  };
  addBank(parts, stations, [-0.12, 0.12, 0.3, 0.6, 1, 1.5, 2, REACH, REACH + 0.9], driftAt);
  addSkirt(
    parts,
    [
      v3(left - THICK / 2, 0, edge),
      v3(frontRight + 0.08, 0, edge),
      v3(frontRight + 0.08, 0, 2.5),
      v3(3.2, 0, 2.42),
    ],
    0.42,
  );
}

/** Height of one course of the roof, and how thick its blocks are. */
const [COURSE_METERS, DEEP] = [0.4, 0.34];

/**
 * One slope of the roof: poles that cross those of the other slope over the ridge, a sheet on them,
 * and courses of blocks that lie level and step back toward the ridge. Loose snow would slide off a
 * slope like this, so there is only as much of it as finds a hold on each step.
 */
function addSteppedRoof(site: Site, side: 1 | -1, left: number, right: number): void {
  const { parts, random, between } = site;
  /** `w` runs from the ridge (0) down to the wall (1). */
  const lineAt = (x: number, w: number): Vector3 =>
    v3(x, lerp(ridgeAt(site, x), WALL_TOP + 0.08, w), WALL_Z * w * side);
  const poles = Math.max(3, Math.round((right - left) / 0.62));
  for (let i = 0; i <= poles; i += 1) {
    const x = lerp(left - 0.05, right, i / poles) + 0.04 * side;
    const head = lineAt(x, 0).lerp(lineAt(x, 1), -0.09 - between(0, 0.05));
    bamboo(parts, lineAt(x, 1.09), head, 0.05, { tint: TINT.bambooOld, knotMeters: 0.6 });
  }
  const [from, to] = [left - 0.1, right + 0.06];
  // Both of its sides show: one over the beds, and one where the upper courses have ended.
  for (const [up, lift] of [
    [-1, 0.05],
    [1, 0.062],
  ] as const)
    parts.add(
      'cloth',
      toward(
        gridSurface(
          range(from, to, 8).map((x) =>
            range(0, 1.04, 4).map((w) => lineAt(x, w).setY(lineAt(x, w).y + lift)),
          ),
        ),
        v3(0, up, 0),
      ),
      PALETTE.canvas,
    );
  /** How far from the ridge the outer face of a course lies. */
  const faceAt = (x: number, course: number): number => {
    const [ridge, foot] = [ridgeAt(site, x), WALL_TOP + 0.08];
    return WALL_Z * (1 - (course * COURSE_METERS) / (ridge - foot)) + 0.1;
  };
  const most = Math.floor((ridgeAt(site, left) - WALL_TOP) / COURSE_METERS);
  for (let course = 0; course < most; course += 1) {
    const y = WALL_TOP + 0.1 + course * COURSE_METERS;
    // Toward the door each course ends before the one below it.
    const end = to - 0.06 - course * 0.13;
    const tread: Vector3[][] = [];
    const layTread = (x: number): void => {
      const [outer, inner] = [faceAt(x, course), Math.max(0, faceAt(x, course + 1) - DEEP * 0.6)];
      if (outer - inner < 0.1) return;
      const bump = 0.05 + 0.025 * Math.sin(x * 4 + course * 2);
      tread.push(
        [
          [outer - 0.03, 0],
          [outer - 0.1, bump],
          [lerp(outer, inner, 0.6), bump * 1.6],
          [inner, bump * 2.4],
        ].map(([z, up]) => v3(x, y + COURSE_METERS + up!, z! * side)),
      );
    };
    let run = from + (course % 2 === 0 ? 0 : -0.34);
    while (run < end - 0.2) {
      const start = Math.max(run, from);
      let next = run + between(0.74, 0.98) * (side === 1 ? 1 : 1.35);
      if (end - next < 0.3) next = end;
      run = next;
      const [a, b] = [start, next].map((x) => faceAt(x, course)) as [number, number];
      // Where the ridge sinks below a course, it has ended.
      if (Math.min(a, b) < DEEP * 0.8 || next - start < 0.15) continue;
      const middle = v3((start + next) / 2, y + COURSE_METERS / 2, ((a + b) / 2 - DEEP / 2) * side);
      const along = v3(next - start, 0, (b - a) * side);
      parts.add(
        'ice',
        iceBlock(
          [along.length() - 0.012, COURSE_METERS - 0.01, DEEP],
          middle,
          facing(along),
          random,
          course === 0,
        ),
        vary(blend(TINT.ice, TINT.iceDeep, 0.1 + 0.6 * random()), random, 0.06),
      );
      if (tread.length === 0) layTread(start + 0.02);
      layTread(next - 0.02);
    }
    if (tread.length > 1) parts.add('ground', toward(gridSurface(tread), UP), PALETTE.linen);
  }
}
