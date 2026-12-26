import { Color, Vector3 } from 'three';
import { blend, shade } from '../../kit/palette';
import { clamp01, lerp, smoothstep } from '../../kit/shapes';
import { SHADE_GRAY, type Spot, sprayAt } from './bush';
import { LEAFLET_METERS, type Outline } from './foliage';
import { GREEN, LEAFLET, PALE, type Planting, STRAW, TOMATO, vary } from './greens';

const UP = new Vector3(0, 1, 0);

/** Where a leaf stands: a place on a plant or on a string, and how it is lit there. */
export interface Perch extends Spot {
  name: 'tomato' | 'bean';
  /** The stem that carries it. */
  stem: Stem;
  /** How far out in front of that place, in meters. */
  out: number;
  /** How near to its stem it starts: 0 at that place and 1 on the stem itself. */
  pull?: number;
  /** 1 in the light, 0 in the shade of the leaves before it. */
  light: number;
  /** 1 is a full-grown leaf. */
  size: number;
  /** 0 is an old leaf that hangs, 1 a young one that still stands up to the light. */
  youth: number;
}

type GrowLeaf = (planting: Planting, perch: Perch) => void;

/** The middle line of a stem, from the bed to its growing tip. */
export class Stem {
  constructor(readonly path: readonly Vector3[]) {}

  /** The place on it at one height. Below and above it, that is one of its ends. */
  at(y: number): Vector3 {
    const next = Math.max(
      1,
      this.path.findIndex((point) => point.y >= y),
    );
    const [from, to] =
      y > this.tip.y ? [this.tip, this.tip] : [this.path[next - 1]!, this.path[next]!];
    return from.clone().lerp(to, clamp01((y - from.y) / Math.max(1e-6, to.y - from.y)));
  }

  get tip(): Vector3 {
    return this.path[this.path.length - 1]!;
  }
}

/** The way a leaf hangs: heavy, but turned to the light, and each in its own way. */
interface Pose {
  root: Vector3;
  along: Vector3;
  side: Vector3;
  face: Vector3;
  facing: Vector3;
}

function poseAt(
  random: () => number,
  { point, outward: up, out, youth, stem, pull = 0 }: Perch,
): Pose {
  const root = point.clone().addScaledVector(up, out + 0.03 * Math.max(0, up.y));
  root.lerp(stem.at(root.y), pull);
  const away = root.clone().sub(stem.at(root.y)).setY(0);
  if (away.lengthSq() > 0) away.normalize();
  // Those on top lean to one side or the other, so that nobody sees only their edges.
  const outward = new Vector3(up.x, up.y * 0.5, up.z)
    .add(new Vector3((random() - 0.5) * up.y, 0, (random() - 0.5) * up.y))
    .normalize();
  const aside = new Vector3(0, 0, 1).cross(outward);
  if (aside.lengthSq() < 0.05) aside.set(1, 0, 0);
  aside.normalize();
  const droop = lerp(1.15, 0.15, youth) + (random() - 0.5) * 0.7;
  const along = new Vector3(0, -droop, 0)
    .addScaledVector(outward, 0.2 + 0.4 * random())
    // It goes on the way that its stalk came.
    .addScaledVector(away, 0.45)
    .addScaledVector(aside, (random() - 0.5) * 1.2)
    .normalize();
  const face = outward
    .clone()
    .addScaledVector(UP, 0.4 + 0.5 * random())
    .addScaledVector(aside, (random() - 0.5) * 0.8);
  face.addScaledVector(along, -face.dot(along)).normalize();
  return {
    root,
    along,
    side: along.clone().cross(face),
    face,
    // Light falls through leaves, so those that look away from the lamps are not black.
    facing: up.clone().multiplyScalar(0.55).addScaledVector(UP, 0.5).addScaledVector(face, 0.6),
  };
}

/** Leaves above stand in the light of the lamps and are young; those below are older and darker. */
const toneOf = ({ share, light }: Perch): number =>
  lerp(0.78, 1.22, share) * lerp(0.3, 1.08, light);

const turnedBy = ({ along, side }: Pose, angle: number): Vector3 =>
  along.clone().multiplyScalar(Math.cos(angle)).addScaledVector(side, Math.sin(angle));

/** Longest piece of a stalk that is gone from afar. */
const STALK_PIECE_METERS = 0.095;

/** A stalk rises from its stem and comes down to the leaf, which pulls at its end. */
function stalkTo(random: () => number, stem: Stem, leaf: Vector3): Vector3[] {
  const apart = leaf.distanceTo(stem.at(leaf.y));
  const from = stem.at(leaf.y - 0.02 - lerp(0.15, 0.75, random()) * apart);
  const bow = lerp(0.12, 0.5, random()) * from.distanceTo(leaf);
  const pieces = Math.max(2, Math.ceil((from.distanceTo(leaf) * 1.06) / STALK_PIECE_METERS));
  return Array.from({ length: pieces + 1 }, (_, i) => {
    const t = i / pieces;
    return from
      .clone()
      .lerp(leaf, t)
      .addScaledVector(UP, bow * t * (1 - t));
  });
}

/** Length of the leaflet in the middle of a full-grown leaf of a bean, in meters. */
const BEAN_LEAFLET = 0.166;
/** A quarter of a longer one would still be there when the eye is 60 meters away. */
const LONGEST_LEAFLET = 0.178;

/** A leaf inside a bush. From afar it becomes one plain leaf, and those are what one still sees. */
export const shadedLeaf: GrowLeaf = ({ foliage, random }, perch) => {
  const { root } = poseAt(random, perch);
  const { name, share } = perch;
  const path = stalkTo(random, perch.stem, root);
  const color = shade(
    vary(blend(GREEN[name], SHADE_GRAY, 0.12), random, 0.1),
    lerp(0.55, 0.9, share),
  );
  foliage.stalk(path, 0.0036, () => shade(color, 0.8));
  const outward = new Vector3(perch.outward.x, 0, perch.outward.z).normalize();
  foliage.spray(sprayAt(name, { root, outward, lean: random() - 0.5, color }, random), null);
};

/** Outline of one that others hide in part. */
const BEHIND: Outline = [
  [0.16, 0.32],
  [0.5, 0.5],
];

/** Three broad leaflets on one stalk, the one in the middle a little longer. */
export const beanLeaf: GrowLeaf = ({ foliage, random }, perch) => {
  const pose = poseAt(random, perch);
  const { root, along, side, face, facing } = pose;
  const tone = toneOf(perch);
  const color = shade(vary(GREEN.bean, random, 0.14), tone);
  const long = BEAN_LEAFLET * perch.size;
  const rib = shade(blend(GREEN.bean, PALE, 0.3), tone);
  foliage.stalk(stalkTo(random, perch.stem, root), 0.0036, (u) => shade(rib, lerp(0.7, 1, u)));
  // Young leaflets are still half closed.
  const spread = lerp(1.45, 0.95, perch.youth);
  const { outline, wide } = LEAFLET.bean;
  const isInFront = perch.light > 0.5;
  for (const hand of [0, 1, -1]) {
    const way = turnedBy(pose, hand * spread * lerp(0.85, 1.12, random()))
      .addScaledVector(face, (random() - 0.6) * 0.5)
      .normalize();
    // Each leaflet turns on its own little joint.
    const upper = face
      .clone()
      .addScaledVector(side, hand * 0.25 + (random() - 0.5) * 0.4)
      .addScaledVector(along, 0.15 * random());
    upper.addScaledVector(way, -upper.dot(way)).normalize();
    const length = Math.min(
      LONGEST_LEAFLET,
      long * (hand === 0 ? 1.1 : 0.9) * lerp(0.94, 1.06, random()),
    );
    foliage.blade({
      root,
      along: way,
      face: upper,
      facing: facing.clone().addScaledVector(upper, 0.35),
      length,
      width: length * wide,
      outline: isInFront ? outline : BEHIND,
      covered: hand === 0 ? undefined : hand > 0 ? 1 : -1,
      fold: 0.08 + 0.1 * random(),
      bend: lerp(0.34, 0.08, perch.youth) + 0.16 * random(),
      color: shade(color, lerp(0.94, 1.06, random())),
      rib,
    });
  }
};

/**
 * A long rib that hangs over, with small narrow leaflets in pairs and a larger one at its end. The
 * stalk runs on through the leaf as this rib.
 */
export const tomatoLeaf: GrowLeaf = ({ foliage, random }, perch) => {
  const pose = poseAt(random, perch);
  const { root, along, side, face, facing } = pose;
  const tone = toneOf(perch);
  const color = shade(vary(GREEN.tomato, random, 0.16), tone);
  const rib = shade(blend(GREEN.tomato, PALE, 0.18), tone);
  const long = 0.23 * perch.size;
  // It rises at first and then hangs, and it swings to one side.
  const swing = (random() - 0.5) * 0.5;
  const at = (t: number): Vector3 =>
    root
      .clone()
      .addScaledVector(along, t * long * (1 - 0.12 * t))
      .addScaledVector(side, swing * long * t * t)
      .addScaledVector(face, 0.5 * long * t * (1 - 1.5 * t));
  const bends = [0, 0.36, 0.7, 1].map((t) => ({ t, point: at(t) }));
  /** The place on the rib as it is drawn, in straight pieces. */
  const onRib = (t: number): Vector3 => {
    const next = bends.findIndex((bend) => bend.t >= t);
    const [a, b] = [bends[next - 1]!, bends[next]!];
    return a.point.clone().lerp(b.point, (t - a.t) / (b.t - a.t));
  };
  const stalk = [...stalkTo(random, perch.stem, root), ...bends.slice(1).map(({ point }) => point)];
  foliage.stalk(stalk, 0.0044, (u) => shade(rib, lerp(0.7, 1, u)));
  const { outline, wide } = LEAFLET.tomato;
  const leaflet = (t: number, turn: number, length: number): void => {
    const way = turnedBy(pose, turn + swing * t)
      .addScaledVector(face, -0.45 * t + (random() - 0.5) * 0.5)
      .normalize();
    const upper = face.clone().addScaledVector(side, (random() - 0.5) * 0.5);
    upper.addScaledVector(way, -upper.dot(way)).normalize();
    const size = Math.min(LEAFLET_METERS, length * perch.size * lerp(0.9, 1.1, random()));
    foliage.blade({
      root: onRib(t),
      along: way,
      face: upper,
      facing: facing.clone().addScaledVector(upper, 0.3),
      length: size,
      width: size * wide,
      outline,
      fold: 0.12 + 0.12 * random(),
      bend: 0.12 + 0.25 * random(),
      color: shade(color, lerp(0.92, 1.08, random())),
      rib,
    });
  };
  leaflet(1, 0, 0.108);
  for (const hand of [1, -1]) {
    leaflet(0.9, hand * 0.95, 0.1);
    leaflet(0.52, hand * lerp(1.05, 1.3, random()), 0.096);
    if (perch.light > 0.75) leaflet(0.14, hand * lerp(1.15, 1.45, random()), 0.07);
  }
};

/** A truss of tomatoes. Those next to the stem are ripe first, and the last ones are still green. */
export function addTruss({ foliage, random }: Planting, root: Vector3, outward: Vector3): void {
  const side = new Vector3(-outward.z, 0, outward.x);
  const count = random() < 0.5 ? 4 : 5;
  const at = (i: number): Vector3 =>
    root
      .clone()
      .addScaledVector(outward, 0.045 + 0.008 * i)
      .add(new Vector3(0, 0.02 - 0.045 * i, 0));
  const green = blend(GREEN.tomato, PALE, 0.4);
  foliage.cane([root, at(0), at(2), at(count - 1)], 0.005, () => green);
  const unripe = new Color(0x9fae4a);
  const ripe = 1.4 + random() * 2.4;
  for (let i = 0; i < count; i += 1)
    foliage.fruit(
      at(i).addScaledVector(side, (i % 2 === 0 ? 1 : -1) * 0.032),
      lerp(0.041, 0.03, i / count) * lerp(0.94, 1.06, random()),
      blend(TOMATO, unripe, smoothstep(ripe, ripe + 2, i)),
      0.9,
      6,
      4,
    );
}

/** Two pods that hang from one knot of the stem. */
export function addPods({ foliage, random }: Planting, root: Vector3, outward: Vector3): void {
  const color = blend(GREEN.bean, PALE, 0.45);
  const side = new Vector3(-outward.z, 0, outward.x);
  const count = 2;
  for (let i = 0; i < count; i += 1) {
    const apart = (i - (count - 1) / 2) * 0.03;
    const long = lerp(0.13, 0.18, random());
    const path = [0, 0.4, 1].map((t) =>
      root
        .clone()
        .addScaledVector(outward, 0.06 * Math.min(1, t * 2.5))
        .addScaledVector(side, apart * 1.3 * Math.sqrt(t) + 0.02 * t * t)
        .addScaledVector(UP, -long * t),
    );
    foliage.cane(path, 0.0085, (t) => shade(color, lerp(0.85, 1.1, t)), 0.45);
  }
}

/** The stem of a climber, wound around its string from the bed to its tip at `top`. */
export function addVine(
  { foliage, random }: Planting,
  stringAt: (y: number) => Vector3,
  span: { low: number; top: number },
  look: { radius: number; color: Color; turns: number; isHidden?: boolean },
): Stem {
  const { low, top } = span;
  const steps = Math.max(2, Math.ceil((top - low) / 0.092));
  const start = random() * 6;
  const stem = new Stem(
    Array.from({ length: steps + 1 }, (_, i) => {
      const y = lerp(low, top, i / steps);
      const angle = start + (y - low) * look.turns;
      const away = look.radius + 0.008;
      return stringAt(y).add(new Vector3(Math.cos(angle) * away, 0, Math.sin(angle) * away));
    }),
  );
  const paint = (u: number): Color => shade(look.color, lerp(0.62, 1.05, u));
  // Behind leaves a flat band looks the same as a stem.
  if (look.isHidden) foliage.stalk(stem.path, look.radius, paint);
  else foliage.cane(stem.path, look.radius, paint, 0.4);
  return stem;
}

/**
 * Maize stands free, higher than all else here: a stout stalk, long leaves that rise and fall over
 * in two rows, an ear in the middle, and a tassel.
 */
export function addMaize({ foliage, random, growth }: Planting, foot: Vector3, roof: number): void {
  const high = (roof - foot.y) * lerp(0.35, 1, growth ** 0.7) * lerp(0.9, 1, random());
  const lean = (random() - 0.5) * 0.1;
  const at = (share: number): Vector3 =>
    new Vector3(foot.x + lean * share, foot.y + high * share, foot.z);
  const color = vary(GREEN.maize, random, 0.08);
  const stalk = blend(color, PALE, 0.25);
  const joints = Math.ceil(high / 0.095);
  foliage.cane(
    Array.from({ length: joints + 1 }, (_, i) => at((i / joints) * 0.92)),
    0.017,
    // Each joint of the stalk is lighter than the leaf that sheathes it.
    (u) => shade(stalk, lerp(0.55, 1.1, u) * (Math.round(u * joints) % 2 === 0 ? 1.1 : 0.88)),
    0.5,
  );
  const count = 6;
  // The two rows of leaves reach along the bed, a little toward the walkway or away from it.
  const turn = (random() - 0.5) * 1.5;
  for (let i = 0; i < count; i += 1) {
    const share = lerp(0.2, 0.88, i / (count - 1));
    const middle = Math.sin(Math.PI * lerp(0.25, 0.9, share));
    foliage.leaf({
      root: at(share),
      heading: turn + (i % 2) * Math.PI + (random() - 0.5) * 0.7,
      rise: 1.2,
      tipRise: lerp(-1.5, -0.5, share) - 0.3 * random(),
      length: lerp(0.45, 0.78, middle) * lerp(0.5, 1, growth),
      width: 0.09,
      opens: 0.24,
      closes: 0.7,
      fold: 0.24,
      segments: 5,
      color: shade(color, lerp(0.7, 1.25, share)),
      heart: blend(color, PALE, 0.5),
    });
  }
  if (growth < 0.55) return;
  const ear = at(0.46).add(new Vector3(0.03, 0.02, foot.z > -1 ? 0.035 : -0.035));
  foliage.fruit(ear, 0.03, blend(color, PALE, 0.35), 1.65, 6, 4);
  const silk = blend(STRAW, new Color(0x8a4a2a), 0.45);
  foliage.cane(
    [ear.clone().addScaledVector(UP, 0.045), ear.clone().add(new Vector3(0.012, 0.085, 0))],
    0.011,
    () => silk,
    0.3,
  );
  if (growth < 0.7) return;
  const top = at(0.92);
  for (let i = 0; i < 5; i += 1) {
    const angle = turn + i * 2.4;
    const out = new Vector3(Math.cos(angle), 0, Math.sin(angle)).multiplyScalar(i === 0 ? 0 : 0.5);
    const along = out.add(UP).normalize();
    const root = top.clone().addScaledVector(UP, i * 0.012);
    const [half, end] = [0.085, i === 0 ? 0.17 : 0.14].map((d) =>
      root
        .clone()
        .addScaledVector(along, d)
        .addScaledVector(UP, -d * d * (i === 0 ? 0 : 1.6)),
    ) as [Vector3, Vector3];
    foliage.cane([root, half, end], 0.0055, () => STRAW, 0.5);
  }
}
