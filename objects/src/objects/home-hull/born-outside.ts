import { CatmullRomCurve3, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  gridSurface,
  lerp,
  orientOutward,
  type PartBin,
  rod,
  rope,
  smoothstep,
  softBox,
  stage,
  sweepInPlane,
  turned,
} from '../../kit/shapes';
import { circleLoop, contactShade, groundAnchor } from '../../kit/soft-parts';
import type { BornForm } from './born-form';
import { BAMBOO, BAMBOO_OLD, basket, CORD, Corner, culm, lashing, straight, v3 } from './furnish';
import { type Husk, type Opening, wrapAngle } from './husk';

const UP = v3(0, 1, 0);
/** Reed that rain has bleached, over reed that it has not reached. */
export const REED = blend(PALETTE.ballast, PALETTE.wood, 0.35);
const LEAF = blend(PALETTE.shell, PALETTE.ballast, 0.28);

/** The cage of a husk: ribs, hoops that weave through them, and the frames of its openings. */
function addCage(parts: PartBin, husk: Husk, ribRadius: number, hoops: readonly number[]): void {
  const cage = new Corner(parts, 'cane');
  const isLarge = husk.openings.some(({ halfWidth }) => halfWidth > 0.8);
  for (let i = 0; i < husk.form.ribs; i += 1) {
    // The eye stands close to the ribs that part around the window, so those bend in more steps.
    const isNear = isLarge && Math.abs(wrapAngle((i + 0.5) * husk.pitch)) < 0.85;
    const steps = isNear ? 44 : isLarge ? 21 : 15;
    const path = husk.rib(i, 0.03, 0.985, steps, ribRadius * 0.7);
    cage.add(
      culm(path, ribRadius, { every: isNear ? 8 : 5, phase: i * 2, sides: isNear ? 9 : 6 }),
      shade(BAMBOO, 0.86 + 0.16 * ((i * 0.37) % 1)),
    );
  }
  hoops.forEach((y, h) => {
    for (const run of husk.hoop(y, ribRadius * 0.5, ribRadius * 1.5, ribRadius * 0.2, {
      phase: h % 2,
      perGore: 4,
      sides: 4,
      // Tight over the ribs, and pushed out by the skin between them.
      swell: husk.form.puff * 0.72,
    }))
      cage.add(run, blend(BAMBOO, CORD, 0.3));
  });
  for (const opening of husk.openings)
    if (!isPassage(opening)) addFrame(parts, husk, opening, ribRadius);
}

/** Openings between two husks lie inside a sleeve, which has hoops of its own. */
const isPassage = ({ halfWidth, power }: Opening): boolean => halfWidth === 0.55 && power === 3;

/** Three withes bent around a hole and bound, so that no rib has to be cut. */
function addFrame(parts: PartBin, husk: Husk, opening: Opening, ribRadius: number): void {
  const cage = new Corner(parts, 'cane');
  const thick = Math.max(0.028, ribRadius * 0.85);
  const isLarge = opening.halfWidth > 0.45;
  const steps = isLarge ? 72 : 44;
  for (const [out, grow] of [
    [thick * 0.9, thick * 0.6],
    [thick * 0.4, thick * 2.3],
    [thick * 2.3, thick * 1.55],
  ] as const)
    cage.add(
      rope(husk.edge(opening, steps, out, grow), thick, 7, true),
      shade(BAMBOO, grow > thick * 2 ? 0.82 : 0.98),
    );
  // Bindings stand where the ribs touch the frame and halfway between.
  const loop = husk.edge(opening, 240, thick * 1.15, thick * 1.45);
  const count = isLarge ? 14 : 6;
  for (let i = 0; i < count; i += 1) {
    const k = Math.round(((i + 0.5) / count) * 240) % 240;
    const along = loop[(k + 1) % 240]!.clone().sub(loop[(k + 239) % 240]!);
    cage.add(lashing(loop[k]!, along, thick * 2.35, 0.062, 10), CORD);
  }
}

/** Leaves of woven reed over the tip. Each lies over the gap between two below, as scales do. */
function addLeaves(
  parts: PartBin,
  husk: Husk,
  options: { count: number; low: number; lift: number; brow?: { turn: number; low: number } },
): void {
  const { count, low, brow } = options;
  // Clear of the skin where it swells most.
  const lift = options.lift + husk.form.puff * 0.75;
  const isLarge = husk.openings.some(({ halfWidth }) => halfWidth > 0.8);
  const top = 0.955;
  for (const [layer, share] of [
    [0, 1],
    [1, 0.6],
  ] as const)
    for (let i = 0; i < count; i += 1) {
      const turn = ((i + layer * 0.5) / count) * Math.PI * 2 + 0.12;
      const isBrow =
        layer === 0 &&
        brow !== undefined &&
        Math.abs(Math.atan2(Math.sin(turn - brow.turn), Math.cos(turn - brow.turn))) <
          Math.PI / count;
      const end = husk.shareAt(isBrow ? brow.low : low);
      const tip = lerp(top, end, share) + 0.012 * Math.sin(i * 2.3 + layer);
      const half = (Math.PI / count) * 1.22;
      const steps = isLarge ? 14 : 10;
      const lanes = isLarge ? 6 : 4;
      const thickness = 0.022;
      const rows = Array.from({ length: steps + 1 }, (_, r) => {
        const u = r / steps;
        const at = lerp(top, tip, u);
        const wide = half * (1 - Math.max(0, (u - 0.45) / 0.55) ** 2.4) ** 0.6 + 0.004;
        const out =
          lift +
          0.035 +
          layer * 0.055 +
          0.11 * smoothstep(0.72, 1, u) +
          (isBrow ? 0.22 * u * u : 0);
        const point = (lane: number, depth: number): Vector3 => {
          const s = lane / lanes - 0.5;
          // The middle vein is a fold, and the edges curl down onto the husk.
          const crown = 0.05 * (1 - (2 * s) ** 2) * Math.sin(Math.PI * Math.min(1, u * 1.1));
          const vein = -0.012 * Math.exp(-((s / 0.06) ** 2));
          return husk.at(turn + 2 * s * wide, at, out + crown + vein - depth);
        };
        return [
          ...Array.from({ length: lanes + 1 }, (__, lane) => point(lane, 0)),
          ...Array.from({ length: lanes + 1 }, (__, lane) => point(lanes - lane, thickness)),
        ];
      });
      const tone = shade(LEAF, 0.88 + 0.2 * ((i * 0.41 + layer * 0.3) % 1));
      parts.add('cloth', orientOutward(gridSurface(rows, { closed: true })), (_p, _n, index) => {
        const lane = index % (lanes * 2 + 2);
        return shade(tone, lane === 0 || lane === lanes ? 1.22 : lane > lanes ? 0.6 : 1);
      });
    }
  const [neck, end] = [husk.at(0, 0.955), husk.at(0, 1)];
  const middle = v3(husk.form.center.x, 0, husk.form.center.z);
  const r = Math.hypot(neck.x - middle.x, neck.z - middle.z) + lift + 0.13;
  const cane = new Corner(parts, 'cane');
  cane.add(lashing(middle.clone().setY(neck.y - 0.02), UP, r, 0.16, 20), CORD);
  cane.add(
    turned(
      [
        [r * 0.72, -0.1],
        [r * 0.5, 0.0],
        [r * 0.28, 0.12],
        [r * 0.22, 0.2],
      ],
      [middle.x, end.y - 0.06, middle.z],
      18,
    ),
    BAMBOO_OLD,
  );
}

/** Half a culm bent around the husk: what runs down the skin is caught here and led to a chain. */
function addGutter(parts: PartBin, form: BornForm): void {
  const { main, floor, build } = form;
  const share = main.shareAt(floor + build.gutter);
  const out = 0.19;
  const y = floor + build.gutter;
  const spout = form.isTwin ? 0.78 : -0.78;
  const ring = (offset: number, turn: number): Vector3 => {
    const point = main.at(turn, share, offset);
    // It falls a hand's width toward the spout, so that nothing stands in it.
    return point.setY(y + 0.09 * (1 - Math.cos(turn - spout)) - 0.09);
  };
  const steps = 72;
  const path = Array.from({ length: steps }, (_, i) => ring(out, (i / steps) * Math.PI * 2));
  const section: [number, number][] = [
    [0.062, 0.03],
    [0.05, -0.02],
    [0.022, -0.046],
    [-0.022, -0.046],
    [-0.05, -0.02],
    [-0.062, 0.03],
    [-0.05, 0.03],
    [-0.038, -0.012],
    [0, -0.032],
    [0.038, -0.012],
    [0.05, 0.03],
  ];
  parts.add('cane', sweepInPlane(path, UP, section, true), shade(BAMBOO, 0.9));
  for (let i = 0; i < build.ribs; i += 2) {
    const turn = main.ribTurn(i, y);
    parts.add('cane', rod(ring(0, turn), ring(out + 0.05, turn), 0.016, 6), BAMBOO_OLD);
  }
  // A chain of small cups leads the water down without a splash.
  const from = ring(out + 0.03, spout);
  const rim = 0.62;
  const cups = Math.max(3, Math.round((from.y - rim) / 0.21));
  const cane = new Corner(parts, 'cane');
  cane.add(rod(from, from.clone().setY(rim - 0.1), 0.006, 5), CORD);
  for (let i = 0; i < cups; i += 1) {
    const at = from.clone().setY(lerp(from.y - 0.16, rim + 0.1, i / Math.max(1, cups - 1)));
    cane.add(
      turned(
        [
          [0.016, 0],
          [0.042, 0.03],
          [0.056, 0.085],
          [0.046, 0.085],
          [0.03, 0.03],
        ],
        at.toArray(),
        12,
      ),
      i % 2 ? BAMBOO : BAMBOO_OLD,
    );
  }
  const foot = from.clone().setY(0);
  basket(cane, foot.clone().setY(0.07), (u) => 0.3 + 0.1 * Math.sin(u * 2), 0.52, {
    color: REED,
    sides: 28,
  });
  parts.add(
    'film belly',
    turned(
      [
        [0.33, 0],
        [0.33, 0.004],
      ],
      [foot.x, 0.5, foot.z],
      28,
    ),
    PALETTE.linen,
  );
  for (let i = 0; i < 3; i += 1) {
    const angle = (i / 3) * Math.PI * 2 + 0.4;
    const p = foot.clone().add(v3(Math.cos(angle) * 0.24, 0, Math.sin(angle) * 0.24));
    cane.add(rod(p, p.clone().setY(0.12), 0.03, 8), BAMBOO_OLD);
  }
  contactShade(parts, circleLoop(foot, 0.3), { reachMeters: 0.16, strength: 0.5 });
}

/** A bundle of culms along a path, bound every meter and a half. */
function addBundle(
  parts: PartBin,
  path: Vector3[],
  count: number,
  radius: number,
  taper = 1,
): void {
  const cane = new Corner(parts, 'cane');
  const last = path.length - 1;
  const spread = count === 1 ? 0 : radius * (count > 3 ? 1.35 : 1.12);
  const wide = (t: number): number => 1 + (taper - 1) * t;
  const frames = path.map((point, i) => {
    const along = path[Math.min(last, i + 1)]!.clone()
      .sub(path[Math.max(0, i - 1)]!)
      .normalize();
    const side = v3(0, 0, 1).addScaledVector(along, -along.z).normalize();
    return { point, along, side, other: along.clone().cross(side) };
  });
  for (let k = 0; k < count; k += 1) {
    const angle = (k / count) * Math.PI * 2 + 0.5;
    const line = frames.map(({ point, side, other }, i) =>
      point
        .clone()
        .addScaledVector(side, Math.cos(angle) * spread * wide(i / last))
        .addScaledVector(other, Math.sin(angle) * spread * wide(i / last)),
    );
    cane.add(
      culm(line, radius, { taper, every: 5, phase: k * 2, sides: 7 }),
      shade(BAMBOO, 0.78 + 0.12 * (k % 3)),
    );
  }
  if (count === 1) return;
  let since = 1;
  for (let i = 1; i < last; i += 1) {
    since += path[i]!.distanceTo(path[i - 1]!);
    if (since < 1.25) continue;
    since = 0;
    const { point, along } = frames[i]!;
    cane.add(lashing(point, along, (spread + radius) * wide(i / last), 0.11, 12), CORD);
  }
}

/** A turned block that spreads the load of a post over the deck, tied to a ring beside it. */
function addShoe(parts: PartBin, at: Vector3, radius: number, isTied = true): void {
  const foot = at.clone().setY(0);
  const cane = new Corner(parts, 'cane');
  cane.add(
    turned(
      [
        [radius * 1.75, 0],
        [radius * 1.75, 0.035],
        [radius * 1.45, 0.07],
        [radius * 1.25, 0.17],
        [radius * 1.1, 0.19],
      ],
      foot.toArray(),
      isTied ? 24 : 14,
    ),
    BAMBOO_OLD,
  );
  contactShade(parts, circleLoop(foot, radius * 1.75), {
    reachMeters: 0.14,
    strength: 0.55,
    detail: isTied ? 0.4 : 0.3,
    steps: isTied ? 4 : 3,
  });
  if (!isTied) return;
  const out = foot.clone().normalize();
  for (const side of [-1, 1]) {
    const across = v3(-out.z, 0, out.x).multiplyScalar(side);
    const ring = groundAnchor(parts, 'deck', {
      at: foot.clone().addScaledVector(across, radius + 0.24),
      pull: across
        .clone()
        .negate()
        .add(v3(0, 0.9, 0))
        .normalize(),
      detail: 0.3,
    });
    cane.add(
      rope([ring.center, foot.clone().addScaledVector(across, radius).setY(0.36)], 0.011, 6),
      CORD,
    );
  }
  cane.add(lashing(foot.clone().setY(0.37), UP, radius * 1.02, 0.09, 12), CORD);
}

/** A taut cord from the husk to a ring in the deck. A toggle of wood tightens it. */
function addMooring(parts: PartBin, from: Vector3, to: Vector3): void {
  const pull = from.clone().sub(to).normalize();
  const ring = groundAnchor(parts, 'deck', { at: to, pull, detail: 0.3 });
  const cane = new Corner(parts, 'cane');
  cane.add(rod(ring.center, from, 0.013, 6), CORD);
  const length = from.distanceTo(ring.center);
  const toggle = ring.center.clone().addScaledVector(pull, Math.min(0.55, length * 0.4));
  cane.add(
    rod(
      toggle.clone().addScaledVector(pull, -0.09),
      toggle.clone().addScaledVector(pull, 0.09),
      0.027,
      10,
    ),
    BAMBOO,
  );
}

/** Each bow is bent on the deck, and then turned up as a whole. */
function addBows(parts: PartBin, bows: BornForm['bows']): void {
  bows.forEach(({ path, culms, radius }, i) => {
    stage(`bow ${i}`, () => addBundle(parts, path, culms, radius));
    stage('shoes', () => {
      addShoe(parts, path[0]!, 0.125);
      addShoe(parts, path[path.length - 1]!, 0.125);
    });
  });
}

/** How the husks are carried. Less weight needs fewer supports, which can stand farther away. */
function addSupports(parts: PartBin, form: BornForm): void {
  const { main, nest, lock, floor, weight } = form;
  const cane = new Corner(parts, 'cane');
  const hang = (husk: Husk, to: Vector3): void => {
    const tip = husk.at(0, 1).setX(husk.form.center.x).setZ(husk.form.center.z);
    stage('hangers', () => {
      cane.add(rope(straight(tip.clone().add(v3(0, -0.05, 0)), to, 4), 0.026, 8), CORD);
      cane.add(lashing(tip.clone().add(v3(0, 0.16, 0)), UP, 0.05, 0.14, 12), BAMBOO_OLD);
    });
  };
  const moor = (husk: Husk, turns: readonly number[], reach: number): void => {
    for (const turn of turns) {
      const share = husk.shareAt(floor - 0.05);
      const from = husk.at(turn, share, 0.05);
      const to = husk.at(turn, share, reach).setY(0);
      stage('moorings', () => addMooring(parts, from, to));
    }
  };

  if (form.isTwin) {
    if (weight === 2) addRidge(parts, form);
    else {
      const bows = form.bows;
      addBows(parts, bows);
      // Where the arches meet, short yokes are tied across both, one over every husk.
      const middle = bows[0]!.path.map((p, i) => p.clone().lerp(bows[1]!.path[i]!, 0.5));
      for (const husk of [main, nest, lock]) {
        const { x } = husk.form.center;
        const k = middle.reduce((best, p, i) => {
          return Math.abs(p.x - x) < Math.abs(middle[best]!.x - x) ? i : best;
        }, 0);
        const [a, b] = bows.map(({ path }) => path[k]!) as [Vector3, Vector3];
        const over = a.clone().sub(b).normalize().multiplyScalar(0.22);
        const lift = v3(0, 0.12, 0);
        cane.add(
          culm(straight(a.clone().add(over).add(lift), b.clone().sub(over).add(lift), 10), 0.06),
          BAMBOO_OLD,
        );
        const along = middle[k + 1]!.clone().sub(middle[k - 1]!);
        for (const p of [a, b]) cane.add(lashing(p, along, 0.15, 0.16, 14), CORD);
        hang(husk, middle[k]!.clone().add(lift));
      }
    }
    moor(main, [-0.62, 0.62, 2.5, -2.5], weight === 0 ? 1.15 : 0.95);
    moor(nest, [0.5, 2.6], 0.8);
    if (weight < 2) moor(lock, [-2.4], 0.7);
    return;
  }
  if (weight === 0) {
    const curve = new CatmullRomCurve3(form.stalk, false, 'centripetal');
    const path = curve.getSpacedPoints(120);
    stage('bow 0', () => addBundle(parts, path, 5, 0.062, 0.42));
    const foot = form.stalk[0]!;
    stage('shoes', () => addShoe(parts, foot, 0.17));
    // Two raking struts and two stays keep the stalk from turning around its foot.
    const knee = curve.getPointAt(0.2);
    for (const end of [v3(3.9, 0, -4.7), v3(6.75, 0, 0.1)]) {
      addBundle(parts, straight(end, knee, 18), 1, 0.055);
      addShoe(parts, end, 0.085, false);
    }
    cane.add(lashing(knee, curve.getTangentAt(0.2), 0.19, 0.26, 18), CORD);
    const high = curve.getPointAt(0.38);
    stage('stays', () => {
      addMooring(parts, high, v3(6.7, 0, -4.6));
      addMooring(parts, high, v3(6.9, 0, -0.9));
    });
    hang(main, curve.getPoint(5 / 8));
    hang(nest, path[path.length - 1]!);
    // A twig of the stalk reaches forward for the lock.
    const fork = curve.getPoint(2.7 / 8);
    const over = lock.at(0, 1).setX(lock.form.center.x).setZ(lock.form.center.z);
    over.y += 1.15;
    const bend = fork
      .clone()
      .lerp(over, 0.5)
      .add(v3(0, 0.75, 0));
    const twig = new CatmullRomCurve3([fork, bend, over], false, 'centripetal');
    addBundle(parts, twig.getSpacedPoints(24), 3, 0.036, 0.6);
    cane.add(lashing(fork, curve.getTangent(2.7 / 8), 0.17, 0.3, 16), CORD);
    hang(lock, over);
    moor(main, [-0.75, 0.62, 2.4, 3.6], 1.15);
    moor(nest, [-0.6, -2.4], 0.75);
    moor(lock, [2.3], 0.7);
    return;
  }
  if (weight === 1) {
    const bows = form.bows;
    addBows(parts, bows);
    const crown = bows[0]!.path[36]!;
    cane.add(lashing(crown.clone().add(v3(0, 0.05, 0)), v3(1, 0, 0), 0.17, 0.34, 18), CORD);
    hang(main, crown);
    // The second bow leans over both small husks and carries them too.
    for (const husk of [nest, lock]) {
      const { x } = husk.form.center;
      const near = bows[1]!.path.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a));
      hang(husk, near);
      cane.add(lashing(near, v3(1, x > 0 ? -0.7 : 0.7, 0.2), 0.15, 0.2, 14), CORD);
    }
    moor(main, [-0.62, 0.62, 2.1, 3.14, -2.3], 0.95);
    moor(nest, [-0.5, -2.5], 0.7);
    moor(lock, [2.3], 0.6);
    return;
  }
  moor(main, [2.54, 3.14, -2.63], 1.2);
  addRingBeam(parts, form);
  // The small husks sit on three stout legs each, spread like those of a stool.
  for (const [husk, first] of [
    [nest, -0.5],
    [lock, 0.75],
  ] as const) {
    const { center } = husk.form;
    const reach = Math.max(...husk.form.profile.map(([r]) => r));
    for (let i = 0; i < 3; i += 1) {
      const turn = first + (i / 3) * Math.PI * 2;
      const at = (r: number, y: number): Vector3 =>
        v3(center.x + Math.sin(turn) * r, y, center.z + Math.cos(turn) * r);
      const foot = at(reach * 0.92, 0.07);
      parts.add('cane', rod(foot, at(reach * 0.5, floor - 0.1), 0.105, 12), BAMBOO_OLD);
      addShoe(parts, foot, 0.125, false);
    }
  }
}

/**
 * Much weight and two husks of one size: they hang from a pole as thick as a thigh, each in a fan of
 * short cords. Three trestles carry the pole, two at its ends and one in the gap between the husks.
 */
function addRidge(parts: PartBin, form: BornForm): void {
  const { main, nest, lock, floor } = form;
  const cane = new Corner(parts, 'cane');
  const [a, b] = [lock.form.center, nest.form.center];
  const y = main.tip.y + 0.5;
  const alongX = (x: number): Vector3 => v3(x, y, a.z + ((x - a.x) / (b.x - a.x)) * (b.z - a.z));
  const edge = (husk: Husk, side: number): number =>
    husk.form.center.x + side * Math.max(...husk.form.profile.map(([r]) => r));
  const gap = (edge(main, 1) + edge(nest, -1)) / 2;
  const stands = [edge(lock, -1) - 0.16, gap, edge(nest, 1) + 0.16];
  const line = straight(alongX(stands[0]! - 0.22), alongX(stands[2]! + 0.22), 60);
  addBundle(parts, line, 5, 0.075);
  const across = v3(-(b.z - a.z), 0, b.x - a.x).normalize();
  for (const x of stands) {
    const head = alongX(x);
    for (const side of [-1, 1]) {
      const foot = head
        .clone()
        .addScaledVector(across, side * 2.1)
        .setY(0);
      const top = head
        .clone()
        .addScaledVector(across, side * -0.22)
        .add(v3(0, 0.42, 0));
      addBundle(parts, straight(foot.clone().setY(0.06), top, 12), 3, 0.07);
      addShoe(parts, foot, 0.18, false);
    }
    cane.add(lashing(head, v3(1, 0, 0), 0.27, 0.3, 18), CORD);
    const tie = head.clone().setY(y * 0.56);
    const half = 2.1 * 0.44 + 0.12;
    cane.add(
      culm(
        straight(
          tie.clone().addScaledVector(across, -half),
          tie.clone().addScaledVector(across, half),
          14,
        ),
        0.06,
      ),
      BAMBOO_OLD,
    );
  }
  for (const husk of [main, nest, lock]) {
    const { x } = husk.form.center;
    const low = husk.shareAt(floor + (husk.tip.y - floor) * 0.66);
    const count = husk === main ? 8 : 6;
    const spread = husk === main ? 0.75 : 0.45;
    for (let i = 0; i < count; i += 1) {
      const turn = ((i + 0.5) / count) * Math.PI * 2;
      const from = husk.at(turn, low, 0.08);
      const to = alongX(x + Math.sin(turn) * spread);
      cane.add(rod(from, to, 0.022, 7), CORD);
      cane.add(lashing(to, v3(1, 0, 0), 0.24, 0.05, 12), CORD);
    }
  }
}

/**
 * Where everything weighs much, a husk cannot hang from one point. A beam runs around it at the
 * height of its shoulders. The ribs are tied to the beam, and six thick posts carry it.
 */
function addRingBeam(parts: PartBin, form: BornForm): void {
  const { main, floor, build } = form;
  const cane = new Corner(parts, 'cane');
  const y = floor + 2.0;
  const out = 0.52;
  const share = main.shareAt(y);
  const beamAt = (turn: number): Vector3 => main.at(turn, share, out).setY(y);
  const steps = 96;
  for (const [dr, dy, r] of [
    [0.055, 0, 0.062],
    [-0.055, 0.015, 0.06],
    [0, 0.09, 0.055],
  ] as const) {
    const path = Array.from({ length: steps }, (_, i) =>
      main.at((i / steps) * Math.PI * 2, share, out + dr).setY(y + dy),
    );
    cane.add(rope(path, r, 7, true), shade(BAMBOO, 0.9 + dr));
  }
  // Slings from the beam to every second rib.
  for (let i = 0; i < build.ribs; i += 2) {
    const turn = main.ribTurn(i, y - 0.42);
    const low = main.at(turn, main.shareAt(y - 0.42), 0.07);
    const high = beamAt(turn);
    cane.add(rod(low, high, 0.02, 6), CORD);
    const along = v3(Math.cos(turn), 0, -Math.sin(turn));
    cane.add(lashing(high.clone().add(v3(0, 0.03, 0)), along, 0.135, 0.075, 12), CORD);
  }
  for (const turn of [-0.8, 0.8, 2.22, 2.86, -2.86, -2.4]) {
    const head = beamAt(turn).add(v3(0, -0.02, 0));
    const flat = v3(Math.sin(turn), 0, Math.cos(turn));
    const foot = head.clone().addScaledVector(flat, 0.46).setY(0);
    addBundle(parts, straight(foot, head.clone().add(v3(0, 0.1, 0)), 10), 3, 0.078);
    addShoe(parts, foot, 0.19, false);
    const up = head.clone().sub(foot).normalize();
    // The post forks around the beam, and cord goes crosswise over both.
    cane.add(lashing(head.clone().addScaledVector(up, -0.2), up, 0.17, 0.2, 14), CORD);
    const along = v3(flat.z, 0, -flat.x);
    cane.add(lashing(head.clone().add(v3(0, 0.05, 0)), along, 0.165, 0.3, 14), CORD);
    // Short braces hand the load of the beam to the post on both sides.
    for (const side of [-0.2, 0.2])
      cane.add(
        rod(foot.clone().lerp(head, 0.6), beamAt(turn + side).add(v3(0, -0.03, 0)), 0.045, 8),
        BAMBOO_OLD,
      );
  }
}

/** Mats that hang below the floor. They swing back when wind gets under the husk and break it up. */
function addFlaps(parts: PartBin, form: BornForm): void {
  const { main, floor, weight } = form;
  if (weight === 2) return;
  const drop = weight === 0 ? 0.5 : 0.36;
  const y = floor - 0.05;
  const share = main.shareAt(y);
  const count = weight === 0 ? 14 : 18;
  for (let i = 0; i < count; i += 1) {
    const middle = ((i + 0.5) / count) * Math.PI * 2;
    const half = (Math.PI / count) * 0.84;
    const swing = 0.1 + 0.05 * Math.sin(i * 2.1);
    const slats = 6;
    for (let s = 0; s < slats; s += 1) {
      const u = (s + 0.5) / slats;
      const path = Array.from({ length: 4 }, (_, k) => {
        const turn = middle + half * (k / 1.5 - 1);
        return main.at(turn, share, 0.1 + swing * u).setY(y - 0.06 - drop * u);
      });
      parts.add(
        'cloth',
        rope(path, 0.034, 5),
        shade(REED, 0.82 + 0.16 * ((s * 0.43 + i * 0.3) % 1)),
      );
    }
    for (const side of [-0.6, 0.6]) {
      const turn = middle + half * side;
      parts.add(
        'cane',
        rod(
          main.at(turn, share, 0.09).setY(y + 0.05),
          main.at(turn, share, 0.14 + swing).setY(y - 0.08 - drop),
          0.009,
          5,
        ),
        CORD,
      );
    }
  }
}

/** Two rails around a landing: one for the hands of a grown-up, one for those of a child. */
export function rail(
  parts: PartBin,
  path: Vector3[],
  posts: readonly number[],
  isStout = false,
): void {
  // Tired hands want a rail low and thick enough to lean on.
  const heights = isStout ? [0.84, 0.42] : [0.98, 0.56, 0.2];
  const cane = new Corner(parts, 'cane');
  const [hand, post] = isStout ? [0.052, 0.05] : [0.03, 0.026];
  for (const [i, height] of heights.entries())
    cane.add(
      culm(
        path.map((p) => p.clone().add(v3(0, height, 0))),
        i === 0 ? hand : hand * 0.62,
        { every: 4, phase: i },
      ),
      i === 0 ? shade(BAMBOO, 1.08) : BAMBOO_OLD,
    );
  for (const k of posts) {
    const p = path[k]!;
    cane.add(rod(p, p.clone().add(v3(0, heights[0]! + 0.05, 0)), post, 8), BAMBOO_OLD);
    for (const height of heights)
      cane.add(lashing(p.clone().add(v3(0, height, 0)), UP, post * 1.3, 0.05, 10), CORD);
  }
}

/** The landing before the door, and the way down: hops, steps, or a ramp. */
function addWayIn(parts: PartBin, form: BornForm): void {
  const { floor, weight } = form;
  const { x, near, far, end, width } = form.landing;
  const cane = new Corner(parts, 'cane');
  const board = (from: Vector3, to: Vector3, wide: number, tone: number): void => {
    const middle = from.clone().lerp(to, 0.5);
    const slope = Math.atan2(to.y - from.y, to.z - from.z);
    cane.add(
      softBox([wide, 0.042, from.distanceTo(to)], middle.toArray(), 0.014, [-slope, 0, 0]),
      shade(BAMBOO, tone),
    );
  };
  const top = floor - 0.025;
  // Split culms, laid across. Those that every foot meets are paler.
  const slats = Math.round((far - near + 0.35) / 0.115);
  for (let i = 0; i < slats; i += 1) {
    const z = lerp(near - 0.35, far, (i + 0.5) / slats);
    cane.add(
      softBox(
        [width - 0.02 * (i % 2), 0.04, (far - near + 0.35) / slats - 0.014],
        [x, top - 0.02, z],
        0.014,
      ),
      (p) =>
        shade(
          BAMBOO,
          0.78 + 0.05 * Math.sin(i * 2.4) + 0.26 * Math.exp(-(((p.x - x) / 0.42) ** 2)),
        ),
    );
  }
  for (const side of [-1, 1]) {
    cane.add(
      rod(
        v3(x + side * (width / 2 - 0.12), top - 0.09, near - 0.3),
        v3(x + side * (width / 2 - 0.12), top - 0.09, far - 0.02),
        0.045,
        10,
      ),
      BAMBOO_OLD,
    );
    const post = v3(x + side * (width / 2 - 0.12), 0, far - 0.14);
    addBundle(parts, straight(post, post.clone().setY(top - 0.05), 6), weight === 2 ? 2 : 1, 0.05);
    addShoe(parts, post, 0.08, false);
  }
  cane.add(
    rod(
      v3(x - width / 2 + 0.02, top - 0.1, far - 0.08),
      v3(x + width / 2 - 0.02, top - 0.1, far - 0.08),
      0.042,
      10,
    ),
    BAMBOO_OLD,
  );

  const way = weight === 2 ? 1.35 : 0.95;
  const inner = x - way / 2;
  const outer = x + way / 2;
  if (weight === 2) {
    // A child of two with a full bucket walks up here, and so does somebody of eighty.
    const count = Math.round((end - far) / 0.13);
    for (let i = 0; i < count; i += 1) {
      const at = (u: number): Vector3 => v3(x, lerp(top - 0.01, 0.03, u), lerp(far, end, u));
      board(at((i + 0.06) / count), at((i + 0.94) / count), way, 0.86 + 0.14 * ((i * 0.38) % 1));
    }
    for (const side of [-1, 1])
      cane.add(
        rod(
          v3(x + side * (way / 2 - 0.1), top - 0.09, far - 0.03),
          v3(x + side * (way / 2 - 0.1), 0.03, end - 0.22),
          0.045,
          10,
        ),
        BAMBOO_OLD,
      );
  } else {
    const count = weight === 0 ? 3 : 5;
    const rise = floor / (count + 1);
    const run = (end - far) / count;
    for (let i = 0; i < count; i += 1) {
      const y = floor - rise * (i + 1);
      const z = far + run * (i + 0.5);
      for (const dz of [-0.075, 0.075])
        board(v3(x, y - 0.02, z + dz - 0.068), v3(x, y - 0.02, z + dz + 0.068), way, 0.96);
    }
    {
      // Every step is as high as a knee where little weighs, and still two cheeks carry them all.
      for (const side of [-1, 1]) {
        const cheek = x + side * (way / 2 - 0.09);
        cane.add(
          rod(v3(cheek, top - 0.12, far - 0.05), v3(cheek, 0.02, end - 0.02), 0.05, 10),
          BAMBOO_OLD,
        );
      }
    }
  }
  // The rail follows the edge of the landing and then the way down.
  const slope = (u: number): number => lerp(top, 0, u);
  for (const side of [-1, 1]) {
    const edge = x + side * (width / 2 - 0.07);
    const gate = side < 0 ? inner - 0.02 : outer + 0.02;
    const path = [
      ...straight(v3(edge, top, near + 0.02), v3(edge, top, far - 0.07), 6),
      ...straight(v3(edge, top, far - 0.07), v3(gate, top, far - 0.05), 3).slice(1),
      ...straight(v3(gate, top, far - 0.05), v3(gate, slope(0.93), lerp(far, end, 0.93)), 8).slice(
        1,
      ),
    ];
    rail(parts, path, weight === 2 ? [0, 6, 9, 17] : [0, 6, 9, 17], weight === 2);
  }
  // Somebody made the sill of the hardest wood, and still it is hollow in the middle.
  const { x: doorX, z: doorZ } = form.lock.beside(form.door, 0, -form.door.halfHeight, 0.05);
  cane.add(
    softBox(
      [form.door.halfWidth * 1.7, 0.07, 0.3],
      [doorX, floor + 0.015, doorZ],
      0.03,
      [0, form.door.turn, 0],
      3,
    ),
    (p) => shade(BAMBOO_OLD, 0.85 + 0.5 * Math.exp(-(((p.x - doorX) / 0.2) ** 2))),
  );
}

/** Where the two hinges sit, in shares of half the height of the door. */
const HINGES = [-0.62, 0.3] as const;
const hingeAt = ({ lock, door }: BornForm, up: number): Vector3 =>
  lock.beside(door, -door.halfWidth - 0.005, up, 0);

/** The line around which the door turns. The wall leans, and so does the door that stands open. */
export function doorHinge(form: BornForm): { at: Vector3; axis: Vector3; radians: number } {
  const [low, high] = HINGES.map((share) => hingeAt(form, share * form.door.halfHeight));
  return { at: low!, axis: high!.clone().sub(low!).normalize(), radians: -1.75 };
}

/** The husk's own door: a leaf of split culms in a bent rim, with a pane at the height of the eyes. */
function addDoor(parts: PartBin, form: BornForm): void {
  const { lock, door, weight } = form;
  const cane = new Corner(parts, 'cane');
  const leaf = new Corner(parts, 'leaf');
  const back = -0.07;
  const { halfWidth: a, halfHeight: b, power } = door;
  const paneUp = b * 0.42;
  const paneRadius = 0.15;
  const count = 9;
  for (let i = 0; i < count; i += 1) {
    const [left, right] = [lerp(-a, a, (i + 0.07) / count), lerp(-a, a, (i + 0.93) / count)];
    const middle = (left + right) / 2;
    const tall = b * (1 - Math.min(1, Math.abs(middle / a)) ** power) ** (1 / power);
    const spans: [number, number][] = [];
    const cut = Math.sqrt(
      Math.max(0, (paneRadius + 0.02) ** 2 - Math.min(Math.abs(left), Math.abs(right)) ** 2),
    );
    if (cut > 0.02) spans.push([-tall, paneUp - cut], [paneUp + cut, tall]);
    else spans.push([-tall, tall]);
    for (const [low, high] of spans) {
      const steps = Math.max(2, Math.round((high - low) / 0.16));
      const rows = Array.from({ length: steps + 1 }, (_, r) => {
        const up = lerp(low, high, r / steps);
        return [
          [left, -0.02],
          [left, 0.006],
          [(left * 3 + right) / 4, 0.02],
          [(left + right * 3) / 4, 0.02],
          [right, 0.006],
          [right, -0.02],
        ].map(([x, out]) => lock.beside(door, x!, up, back + out!));
      });
      leaf.add(
        gridSurface(rows),
        shade(blend(PALETTE.clay, PALETTE.shell, 0.26), 0.98 + 0.12 * ((i * 0.43) % 1)),
      );
    }
  }
  leaf.add(rope(lock.edge(door, 72, back + 0.012, -0.035), 0.036, 8, true), BAMBOO);
  const eye: Opening = {
    ...door,
    y: door.y + paneUp,
    halfWidth: paneRadius,
    halfHeight: paneRadius,
    power: 2,
  };
  leaf.add(rope(lock.edge(eye, 32, back + 0.02, 0.012), 0.026, 8, true), BAMBOO);
  // Felt behind the slats keeps the warmth in.
  const felt = [lock.edge(door, 48, back - 0.012, -0.01), lock.edge(eye, 48, back - 0.012, 0.004)];
  leaf.add(gridSurface(felt, { closed: true }), shade(PALETTE.clay, 0.42));
  parts.add('leafGlass', lock.pane(eye, back + 0.01).geometry, PALETTE.linen);
  // Two battens, a pull of cord, and hinges that are only cord as well.
  for (const up of HINGES.map((share) => share * b)) {
    const half = a * 0.86;
    leaf.add(
      rope(
        Array.from({ length: 7 }, (_, i) =>
          lock.beside(door, lerp(-half, half, i / 6), up, back + 0.036),
        ),
        0.026,
        8,
      ),
      BAMBOO_OLD,
    );
    const hinge = hingeAt(form, up);
    cane.add(lashing(hinge, UP, 0.062, 0.14, 12), CORD);
  }
  const hand = Array.from({ length: 9 }, (_, i) => {
    const u = i / 8;
    return lock.beside(
      door,
      a * 0.62,
      lerp(-0.26, 0.12, u),
      back + 0.045 + 0.06 * Math.sin(u * Math.PI),
    );
  });
  leaf.add(rope(hand, 0.017, 8), PALETTE.accent);
  // The lamp hangs from a bent withe beside the door, where no head meets it.
  const lamp = lampOverDoor(form);
  parts.add(
    'glow',
    turned(
      [
        [0.03, -0.1],
        [0.075, -0.05],
        [0.082, 0.02],
        [0.05, 0.085],
      ],
      lamp.toArray(),
      18,
    ),
    PALETTE.linen,
  );
  for (const [dy, r] of [
    [0.09, 0.055],
    [-0.1, 0.035],
  ] as const)
    cane.add(lashing(lamp.clone().add(v3(0, dy, 0)), UP, r, 0.03, 14), BAMBOO_OLD);
  const root = lock.beside(door, door.halfWidth * 1.02, door.halfHeight * 0.46, 0.04);
  const hook = lamp.clone().add(v3(0, 0.24, 0));
  const arm = [
    root,
    root
      .clone()
      .lerp(hook, 0.35)
      .add(v3(0, 0.06, 0)),
    root
      .clone()
      .lerp(hook, 0.75)
      .add(v3(0, 0.09, 0)),
    hook,
  ];
  cane.add(
    rope(new CatmullRomCurve3(arm).getPoints(12), (t) => 0.02 - 0.007 * t, 7),
    BAMBOO,
  );
  cane.add(lashing(root, v3(0, 1, 0), 0.055, 0.06, 10), CORD);
  cane.add(rod(lamp, hook, 0.006, 5), CORD);
  if (weight === 2) addBench(parts, form);
}

export const lampOverDoor = (form: BornForm): Vector3 =>
  form.lock.beside(form.door, form.door.halfWidth * 1.16, form.door.halfHeight * 0.52, 0.4);

/** Where weight tires everybody, there is a seat wherever one stops. */
function addBench(parts: PartBin, form: BornForm): void {
  const { x, near, far, width } = form.landing;
  const cane = new Corner(parts, 'cane');
  const left = x - width / 2 + 0.29;
  const y = form.floor - 0.03;
  for (let i = 0; i < 4; i += 1)
    cane.add(
      rod(
        v3(left - 0.14 + i * 0.095, y + 0.42, near + 0.12),
        v3(left - 0.14 + i * 0.095, y + 0.42, far - 0.12),
        0.045,
        10,
      ),
      shade(BAMBOO, 0.95 + 0.05 * (i % 2)),
    );
  for (const z of [near + 0.22, far - 0.22])
    for (const dx of [-0.12, 0.13])
      cane.add(rod(v3(left + dx, y, z), v3(left + dx, y + 0.4, z), 0.045, 10), BAMBOO_OLD);
}

/** What bridges the gap between two husks: a sleeve on hoops that lets both of them sway. */
function addSleeve(
  parts: PartBin,
  a: Husk,
  from: Opening,
  b: Husk,
  to: Opening,
  lining: number,
): void {
  const steps = 48;
  const mirrored = (loop: Vector3[]): Vector3[] =>
    loop.map((_, i) => loop[(steps * 1.5 - i) % steps]!);
  const loft = (out: number, grow: number, swell: number, count: number): Vector3[][] => {
    const start = a.edge(from, steps, out, grow);
    const end = mirrored(b.edge(to, steps, out, grow));
    const middle = start
      .reduce((sum, p, i) => sum.add(p).add(end[i]!), v3(0, 0, 0))
      .divideScalar(steps * 2);
    return Array.from({ length: count * 4 + 1 }, (_, r) => {
      const u = r / (count * 4);
      const full = swell * Math.abs(Math.sin(u * count * Math.PI)) ** 0.7;
      return start.map((p, i) => {
        const point = p.clone().lerp(end[i]!, u);
        const away = point
          .clone()
          .sub(middle)
          .setY(point.y - middle.y);
        const axis = end[i]!.clone().sub(p).normalize();
        away.addScaledVector(axis, -away.dot(axis)).normalize();
        return point.addScaledVector(away, full);
      });
    });
  };
  const outside = loft(0.01, 0.07, 0.06, 2);
  parts.add(
    'cloth',
    orientOutward(gridSurface(outside, { closed: true })),
    shade(PALETTE.canvas, 0.92),
  );
  for (const k of [0, 4, 8]) parts.add('cane', rope(outside[k]!, 0.034, 8, true), BAMBOO_OLD);
  parts.add('room', gridSurface(loft(-lining, 0.02, 0, 1), { closed: true }), PALETTE.lining);
}

export function addBornOutside(parts: PartBin, form: BornForm): void {
  const { main, nest, lock, build, floor } = form;
  const lowHoops = build.hoops.map((y) => floor + y);
  stage('main cage', () => addCage(parts, main, build.ribRadius, lowHoops));
  const small = build.ribRadius * 0.82;
  const hoopsOf = (tall: number): number[] =>
    lowHoops.map((y) => (y > floor ? floor + (y - floor) * tall : y));
  const nestHoops = [...hoopsOf(build.nest.tall), floor - 0.28];
  stage('nest cage', () =>
    addCage(
      parts,
      nest,
      small,
      nestHoops.filter((y) => y > nest.heightAt(0.05)),
    ),
  );
  stage('lock cage', () => addCage(parts, lock, small, hoopsOf(build.lock.tall)));
  const count = form.weight === 0 ? 7 : form.weight === 1 ? 9 : 11;
  stage('leaves', () => {
    addLeaves(parts, main, { count, low: floor + build.leaves, lift: build.ribRadius });
    addLeaves(parts, nest, {
      count: 7,
      low:
        floor +
        (form.isTwin
          ? lerp(build.leaves, build.profile[build.profile.length - 1]![1], 0.35)
          : build.leaves - 0.1) *
          build.nest.tall,
      lift: small,
    });
    const { door } = form;
    addLeaves(parts, lock, {
      count: 7,
      low: floor + Math.max(build.leaves * build.lock.tall, door.halfHeight * 2 + 0.25),
      lift: small,
      brow: { turn: door.turn, low: floor + door.halfHeight * 2 + 0.16 },
    });
  });
  stage('gutter', () => addGutter(parts, form));
  stage('supports', () => addSupports(parts, form));
  stage('flaps', () => addFlaps(parts, form));
  stage('sleeves', () => {
    addSleeve(parts, main, main.openings[1]!, nest, nest.openings[0]!, form.lining);
    addSleeve(parts, main, main.openings[2]!, lock, lock.openings[0]!, form.lining);
  });
  stage('door', () => addDoor(parts, form));
  stage('way in', () => addWayIn(parts, form));
  contactShade(parts, circleLoop(v3(0, 0, 0), 1.4), {
    reachMeters: 1.9,
    strength: form.weight === 2 ? 0.5 : 0.32,
  });
}
