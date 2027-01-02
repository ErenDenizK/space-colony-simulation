import { type Quaternion, Vector3 } from 'three';
import { PALETTE } from '../../kit/palette';
import { blend, shade } from '../../kit/palette';
import { gridSurface, lerp, loftLoops, smoothstep, softBox } from '../../kit/shapes';
import type { Site } from './site';
import {
  brick,
  facing,
  iceBlock,
  stone,
  SUNK_METERS,
  TINT,
  toward,
  uneven,
  UP,
  v3,
  vary,
} from './make';

/** What a wall is made of: rammed soil, sawn ice, flat stones without mortar, or pressed bricks. */
export type Masonry = 'rammed' | 'ice' | 'stones' | 'bricks';

export interface WallPlan {
  /** Plan of the middle of the wall. */
  from: Vector3;
  to: Vector3;
  /** Height above the foot for each place along the wall, from 0 to 1. */
  height: (share: number) => number;
  thick: number;
  /** How much thinner it is for each meter upward, on the side to the right of its direction. */
  batter?: number;
  /** A rectangular opening: from and to along the wall in meters, and its lower and upper edge. */
  opening?: { from: number; to: number; low: number; high: number };
  /** How deep it starts below its foot. A wall on the ground goes on far enough for any slope. */
  sunk?: number;
  /** Size of its pieces, as a factor. Long and high walls get larger ones. */
  coarse?: number;
}

const COURSE: Record<Masonry, number> = { rammed: 0.17, ice: 0.38, stones: 0.17, bricks: 0.165 };

/** Parts of one course that stand below the outline of the wall and beside its opening. */
function runsOf(plan: WallPlan, length: number, low: number, high: number): [number, number][] {
  const steps = 96;
  const isWall = (i: number): boolean => plan.height((i + 0.5) / steps) >= high - 0.02;
  const runs: [number, number][] = [];
  for (let i = 0; i < steps; i += 1) {
    if (!isWall(i)) continue;
    const from = (i / steps) * length;
    const to = ((i + 1) / steps) * length;
    const last = runs[runs.length - 1];
    if (last && Math.abs(last[1] - from) < 1e-6) last[1] = to;
    else runs.push([from, to]);
  }
  const { opening } = plan;
  if (!opening || high <= opening.low + 0.03 || low >= opening.high - 0.03) return runs;
  return runs
    .flatMap(([from, to]): [number, number][] => [
      [from, Math.min(to, opening.from)],
      [Math.max(from, opening.to), to],
    ])
    .filter(([from, to]) => to - from > 0.08);
}

/** Heights at which the courses change. The edges of an opening always lie on a course. */
function coursesOf(kind: Masonry, plan: WallPlan, top: number): number[] {
  const size = COURSE[kind] * (plan.coarse ?? 1);
  const sunk = plan.sunk ?? SUNK_METERS;
  // One high course below the ground is enough: it only shows where the ground falls away.
  const marks = [
    ...(sunk > 0.2 ? [-sunk] : []),
    -Math.min(sunk, 0.06),
    ...(plan.opening ? [plan.opening.low, plan.opening.high] : []),
    top,
  ].filter((mark, i, all) => i === 0 || mark > all[i - 1]! + 0.02);
  const levels = [marks[0]!];
  marks.slice(1).forEach((mark, i) => {
    const isBelow = mark < 0;
    const count = isBelow ? 1 : Math.max(1, Math.round((mark - marks[i]!) / size));
    // Nobody measures how much soil goes into the form.
    const slip = kind === 'rammed' ? 0.3 : 0;
    for (let k = 1; k <= count; k += 1)
      levels.push(
        lerp(marks[i]!, mark, (k + (k < count ? slip * Math.sin(k * 4.7 + i) : 0)) / count),
      );
  });
  return levels;
}

/**
 * A wall by hand, course on course. Rammed soil shows the layers of its form, ice shows its joints,
 * and flat stones hold each other by their weight alone.
 */
export function wall(site: Site, kind: Masonry, plan: WallPlan): void {
  const { parts, random, between } = site;
  const { from, to, thick, batter = 0, coarse = 1 } = plan;
  const length = from.distanceTo(to);
  const along = to.clone().sub(from).normalize();
  const right = along.clone().cross(UP).normalize();
  const turn = facing(along);
  let top = 0;
  for (let i = 0; i < 96; i += 1) top = Math.max(top, plan.height((i + 0.5) / 96));
  const levels = coursesOf(kind, plan, top);
  const at = (run: number, y: number, across: number): Vector3 =>
    from
      .clone()
      .addScaledVector(along, run)
      .addScaledVector(right, across)
      .setY(from.y + y);
  const seed = random() * 50;
  for (let level = 0; level + 1 < levels.length; level += 1) {
    const [low, high] = [levels[level]!, levels[level + 1]!];
    const deep = Math.max(0.16, thick - batter * high);
    // The left face stays plumb; only the right one leans back.
    const middle = -(thick - deep) / 2;
    for (const [start, end] of runsOf(plan, length, low, high)) {
      if (kind === 'rammed') {
        rammedLift(site, { start, end, low, high, deep, middle, level, seed }, at);
        continue;
      }
      let run = start;
      const usual = (kind === 'ice' ? 0.74 : 0.44) * coarse;
      // The first one of every second course is a half one, so that no joint runs through.
      let first = level % 2 === 0 ? 1 : 0.55;
      if (kind === 'bricks') {
        brickCourse(
          site,
          { start, end, low, high, deep, middle, level, seed },
          0.46 * coarse,
          turn,
          at,
        );
        continue;
      }
      while (run < end - 0.02) {
        let size =
          usual * between(kind === 'ice' ? 0.72 : 0.65, kind === 'ice' ? 1.25 : 1.4) * first;
        first = 1;
        if (end - run - size < usual * 0.4) size = end - run;
        const height = high - low;
        const center = at(run + size / 2, (low + high) / 2, middle + between(-0.012, 0.012));
        if (kind === 'ice') {
          const block = iceBlock([size - 0.012, height - 0.01, deep], center, turn, random);
          const tone = vary(blend(TINT.ice, TINT.iceDeep, 0.15 + random() * 0.75), random, 0.07);
          parts.add('ice', block, tone);
        } else {
          const slab = stone(
            [size * 1.02, height * between(0.94, 1.1), deep * between(0.94, 1.14)],
            center,
            turn,
            random,
            7,
          );
          parts.add('earth', slab, vary(blend(TINT.stone, TINT.stoneDark, random()), random));
        }
        run += size;
      }
    }
    if (kind === 'ice')
      snowOnSteps(site, plan, length, [low, high, levels[level + 2]], (run, y, share) =>
        at(run, y, middle + (share * deep) / 2),
      );
  }
}

/** Snow lies on every step that no block covers. */
function snowOnSteps(
  { parts }: Site,
  plan: WallPlan,
  length: number,
  [low, high, next]: readonly [number, number, number | undefined],
  onTop: (run: number, y: number, share: number) => Vector3,
): void {
  const above = next === undefined ? [] : runsOf(plan, length, high, next);
  for (const [start, end] of runsOf(plan, length, low, high)) {
    let bare: [number, number][] = [[start, end]];
    for (const [from, to] of above)
      bare = bare.flatMap(([a, b]): [number, number][] => [
        [a, Math.min(b, from)],
        [Math.max(a, to), b],
      ]);
    for (const [from, to] of bare) {
      if (to - from < 0.15) continue;
      const columns = Math.max(3, Math.round((to - from) / 0.2));
      const rows = Array.from({ length: columns + 1 }, (_, i) => {
        const u = i / columns;
        const end = Math.min(u, 1 - u) * (to - from);
        return [-1, -0.8, -0.3, 0.3, 0.8, 1].map((share) => {
          const full = Math.min(1, end / 0.12) * (1 - Math.abs(share) ** 5);
          const run = lerp(from, to, u);
          const bump = 0.8 + 0.3 * Math.sin(run * 5 + high * 9);
          return onTop(run, high - 0.02 + 0.085 * full * bump, share);
        });
      });
      parts.add('ground', toward(gridSurface(rows), UP), PALETTE.linen);
    }
  }
}

/** One course of bricks of one size, laid in bond. Only the last one is cut to fit. */
function brickCourse(
  { parts, random, between }: Site,
  { start, end, low, high, deep, middle, level }: Lift,
  usual: number,
  turn: Quaternion,
  at: (run: number, y: number, across: number) => Vector3,
): void {
  const count = Math.max(1, Math.round((end - start) / usual));
  const size = (end - start) / count;
  const isOdd = level % 2 === 1;
  for (let i = 0; i < count + (isOdd ? 1 : 0); i += 1) {
    const from = isOdd ? Math.max(0, i - 0.5) : i;
    const to = Math.min(count, isOdd ? i + 0.5 : i + 1);
    const place = at(
      start + ((from + to) / 2) * size,
      (low + high) / 2,
      middle + between(-0.008, 0.008),
    );
    parts.add(
      'earth',
      brick([(to - from) * size - 0.014, high - low, deep], place, turn),
      vary(blend(TINT.earth, TINT.earthDark, random()), random, 0.09),
    );
  }
}

interface Lift {
  start: number;
  end: number;
  low: number;
  high: number;
  deep: number;
  middle: number;
  level: number;
  seed: number;
}

/** One layer of damp soil, rammed between two boards. */
function rammedLift(
  { parts, random }: Site,
  { start, end, low, high, deep, middle, level, seed }: Lift,
  at: (run: number, y: number, across: number) => Vector3,
): void {
  const length = end - start;
  const count = Math.max(1, Math.round(length / 0.6));
  const slip = 0.005 * Math.sin(level * 2.4 + seed);
  const corner = Math.min(0.07, length / 4, deep / 4);
  const loop = (y: number, inset: number): Vector3[] => {
    const points: Vector3[] = [];
    const add = (run: number, across: number): void => {
      const p = at(run, y, across);
      const bump = 0.016 * uneven(p.x, p.y * 1.4, p.z, 0.75, seed);
      points.push(at(run, y, across + Math.sign(across - middle) * (bump + slip * 0.5)));
    };
    const [a, b] = [start + inset, end - inset];
    const half = deep / 2 - inset;
    for (let i = 0; i <= count; i += 1) add(lerp(a + corner, b - corner, i / count), middle + half);
    points.push(at(b, y, middle + half - corner), at(b, y, middle - half + corner));
    for (let i = count; i >= 0; i -= 1) add(lerp(a + corner, b - corner, i / count), middle - half);
    points.push(at(a, y, middle - half + corner), at(a, y, middle + half - corner));
    return points;
  };
  const layer = random();
  const base = blend(
    layer < 0.3 ? TINT.earthDark : TINT.earth,
    TINT.earthPale,
    layer > 0.8 ? 0.7 : 0.35 * random(),
  );
  const seam = 0.012;
  parts.add(
    'earth',
    loftLoops([loop(low, 0.004), loop(low + seam, 0), loop(high, 0.007)], {
      capEnd: true,
    }),
    (p, normal) =>
      shade(
        base,
        (1 + 0.09 * uneven(p.x, p.y * 3, p.z, 1.1, seed) + 0.1 * Math.max(0, normal.y)) *
          // Damp climbs out of the bank, and blown soil clings to it.
          lerp(0.58, 1, smoothstep(0.35, 1.05, p.y)) *
          // Soil of the next layer never quite fills the edge of the one below.
          (p.y < at(start, low, 0).y + seam * 0.5 ? 0.74 : 1),
      ),
  );
}

/** A plank or beam that carries a wall over an opening, or a seat on two stones. */
export function plank(
  site: Site,
  middle: Vector3,
  size: readonly [number, number, number],
  turn = 0,
  tint = PALETTE.woodDark,
): void {
  site.parts.add('hard', softBox([...size], middle.toArray(), 0.016, [0, turn, 0]), tint);
}

/** A bench: a slab of the place on two blocks, and a cushion that somebody carried out. */
export function bench(
  site: Site,
  kind: Masonry,
  at: Vector3,
  length: number,
  turn: number,
  cushion = PALETTE.ink,
): void {
  const { parts, random } = site;
  const along = v3(Math.cos(turn), 0, -Math.sin(turn));
  for (const side of [-1, 1]) {
    const foot = at.clone().addScaledVector(along, side * (length / 2 - 0.24));
    if (kind === 'ice')
      parts.add(
        'ice',
        iceBlock(
          [0.26, 0.4 + SUNK_METERS, 0.36],
          foot.setY(at.y + 0.19 - SUNK_METERS / 2),
          facing(along),
          random,
        ),
        TINT.ice,
      );
    else
      for (const [y, size, high] of [
        [0.18 - SUNK_METERS / 2, 0.36, SUNK_METERS],
        [0.28, 0.31, 0.21],
      ] as const)
        parts.add(
          'earth',
          stone([size, high, 0.38], foot.clone().setY(at.y + y), facing(along), random),
          vary(TINT.stone, random),
        );
  }
  // The boards of a transport pallet, planed smooth by years of trousers.
  const out = v3(Math.sin(turn), 0, Math.cos(turn));
  for (const step of [-1, 0, 1]) {
    const p = at.clone().addScaledVector(out, step * 0.135);
    plank(
      site,
      p.setY(at.y + 0.42),
      [length + 0.02 * step, 0.045, 0.125],
      turn,
      vary(PALETTE.wood, random),
    );
  }
  const seat = at.clone().addScaledVector(along, length * 0.2);
  parts.add(
    'cloth',
    softBox([0.42, 0.07, 0.36], [seat.x, at.y + 0.47, seat.z], 0.033, [0, turn + 0.06, 0], 2),
    cushion,
  );
}
