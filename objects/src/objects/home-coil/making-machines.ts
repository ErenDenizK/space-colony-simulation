import { type Color, Vector3 } from 'three';
import { beam, cane, type Site, type Start, type Stay, tilted } from '../../kit/making-site';
import { PALETTE } from '../../kit/palette';
import { HERE } from './born';
import { middleAt } from './form';
import { type Printed, roundsOf } from './making-wound';
import { mix } from './plan-curve';
import { facePoint } from './printed-wall';
import type { ShellPlan } from './shell';

export interface MachineTimes {
  /** When it is set up. */
  machine: readonly [number, number];
  /** When the last coils have set, and it is taken away. */
  clear: number;
}

/** Where the arm points for a stretch of the way, and when. */
interface Stop {
  /** On the wall, at the height of the coils that it lays. */
  at: Vector3;
  stay: Stay;
}

/** How long the arm needs to come down, and to be pulled up again. */
const SWING = 0.014;

/**
 * An arm goes up against its mast and comes down again a stretch farther on. A corner knows one
 * straight way only, so it cannot turn around the mast while one looks.
 */
function stopsOf(one: Printed, perRound: number): Stop[] {
  const { wall, ring, body } = one.volume;
  return roundsOf(one).flatMap(({ courses, window }) => {
    const y = wall.levels[courses[1] + 1]!;
    // Where the ring is narrow, a stretch is short.
    const count = y > body.top - 0.8 ? 1 : perRound;
    return Array.from({ length: count }, (_, i): Stop => {
      const [comes, goes] = [i, i + 1].map((n) => mix(...window, n / count));
      const at = facePoint(wall, ((i + 0.5) / count) * ring.lengthMeters, y, 0.22);
      return {
        at: new Vector3(at[0], y, at[2]),
        stay: { comes: comes! - SWING / 2, done: comes! + SWING / 2, goes: goes! - SWING / 2 },
      };
    });
  });
}

const PAINT = PALETTE.shell;
const DARK = PALETTE.shellDark;

/**
 * Folds an arm up against its mast: what is far out lies high up, and the other end hangs down. All
 * of it hides in the mast, so an arm longer than what is left above it draws in a little.
 */
const foldedAt = (pivot: Vector3, out: Vector3, long: number, above: number): Start => {
  const much = Math.min(1, above / long);
  return (corner) => pivot.clone().setY(pivot.y + corner.sub(pivot).setY(0).dot(out) * much);
};

/** How far the mast of the crane goes on above its arm. */
const KING_METERS = 2.6;

/** Where the crane of the landed stands: on the side where nothing else runs into the yard. */
export function towerAt({ main, form }: ShellPlan): number {
  const { halfLength, halfDepth, x } = main.body;
  return form.plan === 2
    ? main.ring.nearest(x + halfLength * 0.55, -halfDepth)
    : main.ring.nearest(x - halfLength * 0.92, -halfDepth * 0.5);
}

/**
 * A crane on a short rail. Its arm reaches over the whole house, and from it hangs the pipe through
 * which the ground is pressed.
 */
export function addCrane(
  site: Site,
  plan: ShellPlan,
  printed: Printed,
  { machine: [comes, done], clear }: MachineTimes,
): void {
  const { ring, body } = plan.main;
  const at = towerAt(plan);
  const gap = 1.35;
  const on = (s: number, away: number, y: number): Vector3 => {
    const p = ring.at((s + ring.lengthMeters) % ring.lengthMeters);
    return new Vector3(p.x + p.nx * away, y, p.z + p.nz * away);
  };
  const reach = 2.4;
  const rail: Stay = { comes: comes - 0.01, done: comes + 0.015, goes: clear + 0.05 };
  for (const away of [gap - 0.36, gap + 0.36])
    for (let i = 0; i < 4; i += 1) {
      const [a, b] = [i, i + 1].map((n) => on(at + mix(-reach, reach, n / 4), away, 0.1));
      site.add('machine', cane(a!, b!, 0.05, 4), PALETTE.steel, rail, a!.clone().setY(-0.15));
    }
  for (let i = 0; i < 5; i += 1) {
    const s = at + mix(-reach, reach, (i + 0.5) / 5);
    const [a, b] = [on(s, gap - 0.65, 0.03), on(s, gap + 0.65, 0.03)];
    site.add('machine', beam(a, b, 0.08, 0.2), DARK, rail, a.clone().setY(-0.15));
  }

  const foot = on(at, gap, 0);
  const p = ring.at(at);
  const [out, side] = [new Vector3(p.nx, 0, p.nz), new Vector3(-p.nz, 0, p.nx)];
  const high = body.top + 1.05;
  const mast: Stay = { comes, done, goes: clear + 0.01 };
  const add = (geometry: ReturnType<typeof beam>, paint: Color): void =>
    void site.add('machine', geometry, paint, mast, tilted(foot, side));
  const corner = (a: number, b: number, y: number): Vector3 =>
    foot
      .clone()
      .addScaledVector(out, a * 0.2)
      .addScaledVector(side, b * 0.2)
      .setY(y);
  add(beam(foot.clone().setY(0.14), foot.clone().setY(0.4), 0.95), PAINT);
  for (const [a, b] of [
    [-1, -1],
    [-1, 1],
    [1, 1],
    [1, -1],
  ] as const)
    add(cane(corner(a, b, 0.3), corner(a, b, high + 0.55), 0.042, 4), PAINT);
  const rungs = Math.round(high / 1.05);
  for (let i = 0; i < rungs; i += 1) {
    const [low, up] = [i, i + 1].map((n) => mix(0.4, high, n / rungs));
    const [a, b] = i % 2 === 0 ? [-1, 1] : [1, -1];
    for (const face of [1, -1]) {
      add(cane(corner(face, a!, low!), corner(face, b!, up!), 0.024, 3), DARK);
      add(cane(corner(a!, face, low!), corner(b!, face, up!), 0.024, 3), DARK);
    }
  }
  add(cane(foot.clone().setY(high - 0.3), foot.clone().setY(high + KING_METERS), 0.06, 5), PAINT);
  // Each stop a hair higher than the last, because two pieces may not share a corner.
  stopsOf(printed, 2).forEach((stop, i) => {
    addBoom(site, foot.clone().setY(high + 0.004 * i), stop);
  });
}

function addBoom(site: Site, pivot: Vector3, { at, stay }: Stop): void {
  const way = at.clone().setY(pivot.y).sub(pivot);
  const long = way.length();
  const out = way.clone().normalize();
  const on = (far: number, up: number): Vector3 =>
    pivot
      .clone()
      .addScaledVector(out, far)
      .setY(pivot.y + up);
  const add = (geometry: ReturnType<typeof beam>, paint: Color): void =>
    void site.add(
      'arm',
      geometry,
      paint,
      stay,
      foldedAt(pivot, out, long + 0.4, KING_METERS - 0.1),
    );
  add(cane(on(-1.3, 0), on(long + 0.35, 0), 0.055, 4), PAINT);
  add(cane(on(0, 0.5), on(long, 0.06), 0.032, 3), PAINT);
  // Two ropes from the top of the mast carry both ends.
  add(cane(on(0, KING_METERS - 0.2), on(long * 0.8, 0.12), 0.014, 3), DARK);
  add(cane(on(0, KING_METERS - 0.2), on(-1.3, 0.05), 0.014, 3), DARK);
  const bays = Math.min(4, Math.max(2, Math.round(long / 1.7)));
  for (let i = 1; i < bays; i += 1) {
    const far = (long * i) / bays;
    add(cane(on(far, 0.02), on(far - long / bays / 2, 0.47 - (0.4 * i) / bays), 0.02, 3), DARK);
  }
  add(beam(on(-1.35, 0.12), on(-1.35, -0.5), 0.42), PALETTE.steel);
  const low = at.y - pivot.y;
  add(cane(on(long, 0), on(long, low + 0.3), 0.04, 4), PALETTE.canvas);
  add(beam(on(long, low + 0.55), on(long, low + 0.26), 0.24), PALETTE.accent);
  add(beam(on(long, low + 0.27), on(long, low + 0.05), 0.1), DARK);
}

/** The born put a post of cane into the middle, and lead the arm around it by hand. */
export function addPost(
  site: Site,
  plan: ShellPlan,
  one: Printed,
  { machine, clear }: MachineTimes,
): void {
  const { body } = one.volume;
  if (body.from !== undefined) return;
  const isMain = one.volume === plan.main;
  const [x, z] = middleAt(body, body.top);
  const start = isMain ? machine[0] : one.lifts[0]!.window[0] - 0.05;
  const high = body.top + 1.15;
  const mast: Stay = { comes: start, done: start + 0.04, goes: clear };
  const on = (y: number): Vector3 => new Vector3(x, y, z);
  site.add('machine', cane(on(-0.1), on(high), 0.075), HERE.bamboo, mast, (p) => p.setY(-0.15));
  // It cannot leave through a house that has closed around it. So a second one waits in it, and is
  // pulled up and out through the opening in the roof.
  const inner: Stay = { comes: clear - 0.12, done: clear - 0.04, goes: clear + 0.005 };
  site.add('machine', cane(on(-0.1), on(high), 0.072), HERE.bamboo, inner, on(high));
  const legs: Stay = { ...mast, comes: start + 0.02, done: start + 0.05 };
  for (const turn of [0, 2.1, 4.2]) {
    const off = new Vector3(Math.sin(turn), 0, Math.cos(turn));
    const leg = cane(
      on(-0.1).addScaledVector(off, 1.05),
      on(1.7).addScaledVector(off, 0.04),
      0.045,
    );
    site.add('machine', leg, HERE.bambooDark, legs, (p) => on(p.y));
  }
  const stops = stopsOf(one, isMain ? 2 : 1);
  for (const { at, stay } of stops) {
    const pivot = on(at.y + 0.62);
    const out = at.clone().sub(on(at.y)).normalize();
    const long = at.distanceTo(on(at.y));
    const along = (far: number, y: number): Vector3 =>
      pivot
        .clone()
        .addScaledVector(out, far)
        .setY(at.y + y);
    const add = (geometry: ReturnType<typeof beam>, paint: Color): void =>
      void site.add('arm', geometry, paint, stay, foldedAt(pivot, out, long + 0.2, high - pivot.y));
    const tail = -Math.min(1.1, 0.35 + long * 0.24);
    add(cane(along(tail, 0.62), along(long, 0.62), 0.05), HERE.bamboo);
    add(cane(along(0, 1.12), along(long * 0.9, 0.66), 0.016, 3), HERE.rope);
    add(cane(along(0, 1.12), along(tail, 0.66), 0.016, 3), HERE.rope);
    // A basket of clay hangs at the head, and a stone at the other end.
    add(cane(along(long, 0.66), along(long, 0.3), 0.15, 7), HERE.clay);
    add(cane(along(long, 0.3), along(long, 0.06), 0.045, 5), HERE.bambooDark);
    add(beam(along(tail, 0.6), along(tail, 0.22), 0.24), PALETTE.steel);
  }
}
