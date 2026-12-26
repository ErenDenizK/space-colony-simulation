import { type BufferGeometry, type Color, CylinderGeometry, SphereGeometry, Vector3 } from 'three';
import { beam, cane, type Site, type Start, type Stay } from './making-site';
import { blend, PALETTE, shade } from './palette';

/**
 * What two people need to put up a house that arrived folded, and what shows that somebody is at
 * work: the plan staked out with a cord, a ladder, props, a stack that gets lower, a cart, and a heap
 * of dug soil. All of it is light enough to be carried, and all of it goes again.
 */

/** Bamboo grows in every greenhouse, but the first poles are cut from the crates. */
const POLE = blend(PALETTE.wood, PALETTE.linen, 0.45);
const HIDDEN_METERS = 0.1;
/** A corner goes straight, so what turns up has to start longer, or it looks short halfway. */
const LONGER = 1.35;

/** Every corner of a piece starts at one place. */
const atPoint = (place: Vector3): Start => place.clone();

/** What leans on something is turned up about its foot. Until then it lies flat below the ground. */
function lain(foot: Vector3, away: Vector3): Start {
  const side = away.clone().setY(0).normalize();
  return (corner) => {
    const reach = corner.clone().sub(foot);
    const along = Math.hypot(reach.y, reach.dot(side)) * LONGER;
    const across = reach.addScaledVector(side, -reach.dot(side)).setY(0);
    return foot.clone().add(across).addScaledVector(side, along).setY(-HIDDEN_METERS);
  };
}

/** One of `count` that follow each other. Each is there for as long as the others. */
const inOrder = ({ comes, done, goes }: Stay, i: number, count: number): Stay => {
  const each = (done - comes) / 2;
  const late = count > 1 ? (i / (count - 1)) * each : 0;
  return { comes: comes + late, done: comes + late + each, goes };
};

/** The plan of the house, staked out on the ground before the first load comes. */
export function addPlan(site: Site, corners: readonly Vector3[], stay: Stay): void {
  corners.forEach((corner, i) => {
    const own = inOrder(stay, i, corners.length);
    const top = corner.clone().setY(corner.y + 0.55);
    const peg = beam(corner.clone().setY(corner.y - 0.12), top, 0.055);
    site.add('pegs', peg, POLE, own, atPoint(corner.clone().setY(corner.y - HIDDEN_METERS)));
    const cap = beam(top, top.clone().setY(top.y + 0.1), 0.075);
    site.add('pegs', cap, PALETTE.accent, own, atPoint(corner.clone().setY(corner.y - 0.2)));
    const next = corners[(i + 1) % corners.length]!;
    const [from, to] = [corner, next].map((p) => p.clone().setY(p.y + 0.42)) as [Vector3, Vector3];
    site.add('cord', cane(from, to, 0.011, 3), PALETTE.accent, own, atPoint(corner));
  });
}

export interface Leaning {
  foot: Vector3;
  top: Vector3;
  /** The way in which it lay before, on the ground. */
  away: Vector3;
}

export function addLadder(site: Site, { foot, top, away }: Leaning, stay: Stay): void {
  const line = top.clone().sub(foot);
  const side = line
    .clone()
    .setY(0)
    .cross(new Vector3(0, 1, 0))
    .normalize()
    .multiplyScalar(0.21);
  const start = lain(foot, away);
  for (const hand of [-1, 1]) {
    const shift = side.clone().multiplyScalar(hand);
    const rail = beam(foot.clone().add(shift), top.clone().add(shift), 0.045, 0.06);
    site.add('ladder', rail, POLE, stay, start);
  }
  const rungs = Math.floor(line.length() / 0.32);
  for (let i = 1; i < rungs; i += 1) {
    const at = foot.clone().addScaledVector(line, i / rungs);
    const rung = cane(at.clone().sub(side), at.clone().add(side), 0.017, 4);
    site.add('ladder', rung, shade(POLE, 0.85), stay, start);
  }
}

/** A pole on a foot board, below what does not hold itself yet. */
export function addProp(site: Site, { foot, top, away }: Leaning, stay: Stay): void {
  site.add('props', cane(foot, top, 0.036, 6), POLE, stay, lain(foot, away));
  const board = beam(foot.clone().setY(foot.y - 0.05), foot.clone().setY(foot.y + 0.03), 0.3);
  site.add('props', board, shade(POLE, 0.8), stay, atPoint(foot.clone().setY(-HIDDEN_METERS)));
}

export interface Stack {
  /** The middle of the stack on the ground. */
  at: Vector3;
  /** Length, height, and width of one piece. The length lies along x or z. */
  size: readonly [number, number, number];
  along?: 'x' | 'z';
  rows: number;
  layers: number;
  paint: Color;
  /** Where the pieces come from and go to, such as the floor that is made of them. */
  from: Vector3;
}

/**
 * It lies there in one go, and gets lower while its pieces are used: the last one is taken at
 * `emptyAt`.
 */
export function addStack(site: Site, stack: Stack, stay: Stay, emptyAt: number): void {
  const { at, size, along = 'x', rows, layers, paint, from } = stack;
  const [long, high, wide] = size;
  const count = rows * layers;
  const half = new Vector3(along === 'x' ? long / 2 : 0, 0, along === 'z' ? long / 2 : 0);
  for (let i = 0; i < count; i += 1) {
    const [layer, row] = [layers - 1 - Math.floor(i / rows), i % rows];
    const aside = (row - (rows - 1) / 2) * wide * 1.06;
    const middle = at.clone().add(new Vector3(0, high * (layer + 0.5) * 1.02 + 0.07, 0));
    middle[along === 'x' ? 'z' : 'x'] += aside;
    // No two pieces of a real stack lie exactly the same.
    middle[along] += 0.05 * Math.sin(i * 2.4) * Math.min(1, long);
    const goes = stay.goes + (count > 1 ? (i / (count - 1)) * (emptyAt - stay.goes) : 0);
    const tone = shade(paint, 0.9 + 0.1 * Math.cos(i * 1.9));
    const piece =
      along === 'x'
        ? beam(middle.clone().sub(half), middle.clone().add(half), high, wide)
        : beam(middle.clone().sub(half), middle.clone().add(half), wide, high);
    site.add('stack', piece, tone, { ...stay, goes }, atPoint(from));
  }
  for (const end of [-0.32, 0.32]) {
    const across = new Vector3(along === 'z' ? 1 : 0, 0, along === 'x' ? 1 : 0);
    across.multiplyScalar((rows * wide) / 2 + 0.1);
    const middle = at.clone().add(new Vector3(0, 0.03, 0));
    middle[along] += end * long;
    const bearer = beam(middle.clone().sub(across), middle.clone().add(across), 0.075);
    const own = { ...stay, goes: Math.max(stay.goes, emptyAt) };
    site.add('stack', bearer, PALETTE.woodDark, own, atPoint(from));
  }
}

/** A handcart with two wheels, standing on its rest. Its handles point along `toward`. */
export function addCart(
  site: Site,
  { at, toward, from }: { at: Vector3; toward: Vector3; from: Vector3 },
  stay: Stay,
): void {
  const ahead = toward.clone().setY(0).normalize();
  const side = new Vector3(-ahead.z, 0, ahead.x);
  const p = (x: number, y: number, z: number): Vector3 =>
    at
      .clone()
      .addScaledVector(ahead, x)
      .addScaledVector(side, z)
      .setY(at.y + y);
  const add = (geometry: BufferGeometry, paint: Color): unknown =>
    site.add('cart', geometry, paint, stay, atPoint(from));
  add(beam(p(-0.62, 0.46, 0), p(0.62, 0.46, 0), 0.05, 0.86), PALETTE.wood);
  for (const z of [-0.44, 0.44]) {
    add(beam(p(-0.62, 0.6, z), p(0.62, 0.6, z), 0.28, 0.03), PALETTE.shell);
    add(beam(p(0.55, 0.44, z * 0.8), p(1.35, 0.62, z * 0.8), 0.045), POLE);
    const wheel = new CylinderGeometry(0.31, 0.31, 0.07, 14);
    wheel.rotateX(Math.PI / 2).rotateY(Math.atan2(-ahead.z, ahead.x));
    add(wheel.translate(...p(-0.12, 0.31, z * 1.2).toArray()), PALETTE.rubber);
  }
  add(beam(p(1.33, 0.62, -0.4), p(1.33, 0.62, 0.4), 0.04), PALETTE.accent);
  add(beam(p(0.5, 0, 0), p(0.5, 0.44, 0), 0.05), PALETTE.fitting);
}

/**
 * Soil that was dug and waits for its bags. It leaves as slowly as it came, so that it gets lower
 * with every bag. Its name lets the page give it the color of the ground.
 */
export function addHeap(
  site: Site,
  { at, radius, high, paint }: { at: Vector3; radius: number; high: number; paint: Color },
  stay: Stay,
): void {
  const heap = new SphereGeometry(1, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  const position = heap.getAttribute('position');
  const corner = new Vector3();
  for (let i = 0; i < position.count; i += 1) {
    corner.fromBufferAttribute(position, i);
    const turn = Math.atan2(corner.z, corner.x);
    const out = Math.acos(Math.min(1, corner.y)) / (Math.PI / 2);
    // Loose soil lies in a cone with a round top, wider on the side where it was thrown.
    const reach = radius * out * (1 + 0.1 * Math.sin(turn * 2 + 0.6) + 0.05 * Math.sin(turn * 5));
    const y = high * (1 - out) ** 0.9 * (1 + 0.08 * Math.sin(turn * 3 + 1) * out) - 0.03;
    position.setXYZ(i, at.x + Math.cos(turn) * reach, at.y + y, at.z + Math.sin(turn) * reach);
  }
  heap.computeVertexNormals();
  site.add('soil', heap, paint, stay, (p) =>
    at
      .clone()
      .lerp(p, 0.55)
      .setY(-HIDDEN_METERS - 0.05),
  );
}
