import './one-three';
import {
  BufferGeometry,
  Float32BufferAttribute,
  Matrix4,
  Mesh,
  type Material,
  Uint8BufferAttribute,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  type ArmPose,
  type Body,
  type Frames,
  fullOf,
  type LegPose,
  SIDES,
  solve,
} from '../resident/body';
import { dress, type Outfit } from '../resident/clothes';
import { addHand } from '../resident/hands';
import { addHead, type Look, PIVOT } from '../resident/head';
import { addThing, type Thing } from '../resident/things';
import {
  bindPose,
  boneIndex,
  type BoneName,
  type LifePose,
  PAGE_LEAN,
  rigOf,
  type Side,
  type Skeleton,
} from '../../body/life/figure.ts';
import { into, rotate, type V3 } from '../../body/life/math.ts';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, type Paint, PartBin, place, rope, smoothstep } from '../../kit/shapes';
import { faceOf, sitterOf } from './figures';
import { type Shares, weightsFor } from './weights';

/** Shares of a corner, by its place and by its number in its part. */
type Carried = (p: Vector3, index: number) => Shares;

const only = (name: BoneName): Carried => {
  const shares: Shares = [[boneIndex(name), 1]];
  return () => shares;
};

const NO_MATERIAL = new Mesh().material as Material;

/**
 * The two strongest bones of a corner. What the third one had is taken from both, so that nothing
 * jumps from one corner to the next when the second and the third change places.
 */
function strongest(shares: Shares): Shares {
  const sums = new Map<number, number>();
  for (const [bone, share] of shares)
    if (share > 0.002) sums.set(bone, (sums.get(bone) ?? 0) + share);
  const [first, second, third] = [...sums].sort((a, b) => b[1] - a[1]);
  const less = third?.[1] ?? 0;
  const best = [first!, ...(second ? [second] : [])].map(([bone, share], i): [number, number] => [
    bone,
    Math.max(share - less, i === 0 ? 1e-6 : 0),
  ]);
  const total = best.reduce((sum, [, share]) => sum + share, 0);
  return best.map(([bone, share]) => [bone, share / total]);
}

/** Collects parts like the kit's bin, and gives every corner at most two bones. */
class LivingBin {
  private readonly groups = new Map<string, BufferGeometry[]>();

  add(group: string, geometry: BufferGeometry, paint: Paint, carried: Carried): void {
    const part = new PartBin().add('part', geometry, paint).mesh('part', NO_MATERIAL).geometry;
    const position = part.getAttribute('position');
    const bones = new Uint8Array(position.count * 4);
    const weights = new Float32Array(position.count * 4);
    const point = new Vector3();
    for (let i = 0; i < position.count; i += 1)
      strongest(carried(point.fromBufferAttribute(position, i), i)).forEach(
        ([bone, share], slot) => {
          bones[i * 4 + slot] = bone;
          weights[i * 4 + slot] = share;
        },
      );
    part.setAttribute('skinIndex', new Uint8BufferAttribute(bones, 4));
    part.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4));
    this.groups.set(group, [...(this.groups.get(group) ?? []), part]);
  }

  merged(): Map<string, BufferGeometry> {
    return new Map([...this.groups].map(([group, list]) => [group, mergeGeometries(list)]));
  }
}

/** One part after another, in the order in which the sculptor puts them down. */
type Part = Carried | { small: Carried };
function inOrder(bin: LivingBin, what: string, parts: readonly Part[]) {
  let next = 0;
  return {
    put: (group: string, geometry: BufferGeometry, paint: Paint): void => {
      const part = parts[next];
      if (!part) throw new Error(`The ${what} has more parts than expected: ${next + 1}`);
      next += 1;
      if (typeof part === 'function') return bin.add(group, geometry, paint, part);
      // A button goes along as a whole, or it would be bent with the cloth.
      geometry.computeBoundingBox();
      const shares = part.small(geometry.boundingBox!.getCenter(new Vector3()), 0);
      bin.add(group, geometry, paint, () => shares);
    },
    done: (): void => {
      if (next !== parts.length)
        throw new Error(`The ${what} has ${next} parts instead of ${parts.length}`);
    },
  };
}

/** What `dress` puts down for an outfit, in its order. */
function clothParts({ top, neck, bib, apron }: Outfit, w: ReturnType<typeof weightsFor>): Part[] {
  const upper = only('upper');
  const several = (count: number, part: Part): Part[] => Array.from({ length: count }, () => part);
  const open = top === 'vest' || top === 'cardigan';
  return [
    w.shirt,
    ...(open ? [w.shirt] : []),
    w.trousers,
    w.cuff('L'),
    w.cuff('R'),
    ...(top === 'sweater' && !bib ? [w.trunkOnly] : []),
    ...several(neck === 'roll' ? 2 : 1, upper),
    ...(top === 'cardigan' ? several(2, w.shirtTrunk) : []),
    ...(top === 'vest' || top === 'coat' ? several(3, { small: w.trunkOnly }) : []),
    ...(top === 'shirt' ? several(4, { small: w.trunkOnly }) : []),
    ...(bib ? [w.trunkOnly, { small: w.trunkOnly }, w.trunkOnly, { small: w.trunkOnly }] : []),
    ...(apron ? [w.apron, upper] : []),
    w.slipper('L'),
    w.slipper('R'),
  ];
}

/** What `addHead` puts down for a face, in its order. */
function headParts(body: Body, look: Look, rest: Skeleton, throatY: number): Part[] {
  const { eye, mouth, radius } = faceOf(body);
  const mouthY = mouth[1] + PIVOT.y;
  const [HEAD, UPPER, JAW] = [boneIndex('head'), boneIndex('upper'), boneIndex('jaw')];
  /** A place in the drawing of the head. */
  const drawn = (p: Vector3): V3 => {
    const [x, y, z] = into(rest.head, [p.x, p.y, p.z]);
    return [x / body.head, y / body.head + PIVOT.y, z / body.head + PIVOT.z];
  };
  const wide = lerp(0.0225, 0.0255, body.jaw) * lerp(1, 0.82, body.young) + 0.0016 * look.smile;
  const lineAt = (x: number): number => {
    const t = x / wide;
    return mouthY + 0.0032 * look.smile * Math.min(1, t * t) + 0.0012 * Math.max(0, t) ** 2;
  };
  /** The corners of a mouth stay together. */
  const corner = (x: number): number => 1 - 0.85 * Math.min(1, Math.abs(x) / wide) ** 3;
  const below = ([x, y, z]: V3): number =>
    smoothstep(0.0015, -0.0055, y - mouthY) *
    smoothstep(-0.012, 0.04, z) *
    lerp(1, corner(x), smoothstep(mouthY - 0.02, mouthY, y));
  const skin: Carried = (p) => {
    const q = drawn(p);
    const up = smoothstep(throatY, 0.1, q[1] + 0.55 * Math.max(-0.03, q[2]));
    // The throat goes with the trunk or with the jaw, but never with both.
    const jaw = below(q) * smoothstep(0.8, 1, up);
    return [
      [UPPER, 1 - up],
      [HEAD, up - jaw],
      [JAW, jaw],
    ];
  };
  const hair: Carried = (p) => {
    // What hangs lower than the chin lies on the shoulders.
    const up = smoothstep(-0.1, 0.05, drawn(p)[1]);
    return [
      [HEAD, up],
      [UPPER, 1 - up],
    ];
  };
  const beard: Carried = (p) => {
    const jaw = below(drawn(p));
    return [
      [HEAD, 1 - jaw],
      [JAW, jaw],
    ];
  };
  const head = only('head');
  const lidShare = (side: Side, lean: number, share: number): Shares => {
    const w = Math.cos(Math.min(1.2, Math.abs(lean)) * 1.28) ** 0.8 * share;
    return [
      [boneIndex(`lid${side}`), w],
      [HEAD, 1 - w],
    ];
  };
  const LID_COLUMNS = 9;
  const upperLid =
    (side: Side): Carried =>
    (_p, index) =>
      lidShare(
        side,
        -1.12 + (2.24 * (index % LID_COLUMNS)) / (LID_COLUMNS - 1),
        [1, 0.96, 0.5, 0][Math.floor(index / LID_COLUMNS)]!,
      );
  const lash =
    (side: Side): Carried =>
    (p) => {
      const [x] = drawn(p);
      return lidShare(
        side,
        Math.asin(Math.min(1, Math.max(-1, (Math.abs(x) - eye[0]) / radius))),
        1,
      );
    };
  const eyeParts = (side: Side): Part[] => {
    const ball = only(`eye${side}`);
    return [ball, ball, upperLid(side), lash(side), head];
  };
  const lowerLip: Carried = (p) => {
    const w = corner(drawn(p)[0]);
    return [
      [JAW, w],
      [HEAD, 1 - w],
    ];
  };
  // The dark line between the lips is drawn apart into an open mouth.
  const between: Carried = (p) => {
    const [x, y] = drawn(p);
    const w = smoothstep(0.0004, -0.0004, y - lineAt(x)) * corner(x);
    return [
      [JAW, w],
      [HEAD, 1 - w],
    ];
  };
  return [
    skin,
    look.hair === 'cap' ? head : hair,
    ...(look.beard === undefined ? [] : [beard]),
    ...eyeParts('R'),
    ...eyeParts('L'),
    only('brows'),
    only('brows'),
    head,
    lowerLip,
    between,
    ...(look.glasses ? Array.from({ length: 5 }, () => head) : []),
  ];
}

/** Which parts of a thing are loose, or do not move at all. */
function thingParts(thing: Thing, frame: Matrix4, isSecond: boolean): Part[] {
  const back = frame.clone().invert();
  const q = new Vector3();
  const [THING, PART] = [boneIndex('thing'), boneIndex('part')];
  const loose =
    (from: number, to: number): Carried =>
    (p) => {
      const w = smoothstep(from, to, q.copy(p).applyMatrix4(back).y);
      return [
        [THING, 1 - w],
        [PART, w],
      ];
    };
  const whole = only(isSecond ? 'part' : 'thing');
  const times = (count: number, part: Part): Part[] => Array.from({ length: count }, () => part);
  switch (thing) {
    case 'can':
      return times(4, whole);
    case 'mug':
    case 'glider':
      return [whole];
    case 'driver':
      return times(2, whole);
    case 'book':
      return times(10, whole);
    case 'seedling':
      return [whole, ...times(14, loose(0.036, 0.15))];
    case 'radio':
      // Its lid stays on the table.
      return [...times(7, whole), only('floor')];
    case 'dough':
      return [only('floor'), whole];
    case 'rabbit':
      return [loose(0.092, 0.14), whole, whole];
  }
}

/** The page that is turned. Until then it lies unseen inside the cover on the right of the reader. */
function addPage(bin: LivingBin, frame: Matrix4): void {
  const [half, tall] = [0.1245, 0.186];
  const rows = [-1, 1].map((end) =>
    Array.from({ length: 5 }, (_, i) => new Vector3((-half * i) / 4, 0, (end * tall) / 2)),
  );
  const page = place(gridSurface(rows), [0, 0, 0], [0, 0, -PAGE_LEAN]).applyMatrix4(frame);
  bin.add('things', page, shade(PALETTE.linen, 0.9), only('part'));
}

/** Tea that can rock, just above the tea that is painted into the mug. */
function addTea(bin: LivingBin, frame: Matrix4): void {
  const rim = Array.from({ length: 14 }, (_, i) => {
    const angle = (i / 14) * Math.PI * 2;
    return new Vector3(0.0348 * Math.sin(angle), 0.0312, 0.0348 * Math.cos(angle));
  });
  const tea = gridSurface([rim.map(() => new Vector3(0, 0.0312, 0)), rim], { closed: true });
  bin.add('things', tea.applyMatrix4(frame), shade(PALETTE.woodDark, 0.6), only('part'));
}

/** How far the water goes forward and falls, in meters. Plants on a sill catch it there. */
const WATER = { far: 0.1, falls: 0.3, jets: 5, rows: 7, sides: 5 };

/**
 * Water from the rose of the can: a fan of thin jets. Its bend is the same on every planet, for the
 * weight that pulls it down has also driven it out.
 */
function addWater(bin: LivingBin, frame: Matrix4): void {
  const rose = new Vector3(0, -0.045, 0.27).applyMatrix4(frame);
  const ahead = new Vector3(0, 0, 1).transformDirection(frame).setY(0).normalize();
  const aside = new Vector3(ahead.z, 0, -ahead.x);
  const { far, falls, jets, rows, sides } = WATER;
  for (let jet = 0; jet < jets; jet += 1) {
    const out = (2 * jet) / (jets - 1) - 1;
    const path = Array.from({ length: rows }, (_, i) => {
      const t = i / (rows - 1);
      return rose
        .clone()
        .addScaledVector(ahead, far * t * (1 - 0.18 * out * out))
        .addScaledVector(aside, out * (0.01 + 0.035 * t))
        .add(new Vector3(0, -falls * t * t, 0));
    });
    const jetOf = rope(path, (t) => lerp(0.0042, 0.0028, t), sides);
    bin.add('things', jetOf, blend(PALETTE.linen, PALETTE.steel, 0.15), only('part'));
  }
}

/**
 * Corners of page, tea, and water, which the sculpted figure does not have. They come last in
 * `things`.
 */
export const LOOSE_CORNERS: Partial<Record<string, number>> = { book: 10, mug: 30, can: 175 };

/** Arms for the sculptor, from a pose of the skeleton. */
const armsOf = ({ hands, poles }: LifePose): Record<Side, ArmPose> => {
  const arm = (side: Side): ArmPose => {
    const { p, q } = hands[side];
    const [down, behind] = [rotate(q, [0, -1, 0]), rotate(q, [0, 0, 1])];
    return { wrist: [...p], pole: [...poles[side]], fingers: [...down], back: [...behind] };
  };
  return { L: arm('L'), R: arm('R') };
};

/**
 * The mesh of a figure, as `buildings/resident` sculpts it, with `skinIndex` and `skinWeight` for the
 * bones of `src/body/life/figure.ts`. One geometry for each finish. Arms and seated legs are made in
 * the pose of `bindPose`; bones bring them back to the sculpted one.
 */
export function sculptLiving(version: number): Map<string, BufferGeometry> {
  const { body, scene, life } = sitterOf(version);
  const { rest, bind } = rigOf(life);
  const made = bindPose(life, rest);
  const legOf = (side: Side): LegPose => ({ ...scene.legs[side], ankle: [...made.ankles[side]] });
  const frames: Frames = solve(body, {
    ...scene.trunk,
    arms: armsOf(made),
    legs: { L: legOf('L'), R: legOf('R') },
  });
  const w = weightsFor(body, bind, life.seated);
  const bin = new LivingBin();

  const cloth = inOrder(bin, 'dress', clothParts(scene.outfit, w));
  const { covered } = dress(cloth.put, body, frames, scene.outfit);
  cloth.done();

  const toDrawing = frames.head
    .clone()
    .multiply(new Matrix4().makeTranslation(-PIVOT.x, -PIVOT.y, -PIVOT.z))
    .invert();
  const throat = new Vector3(0, body.neckUp - 0.02, 0)
    .applyMatrix4(frames.chest)
    .applyMatrix4(toDrawing);
  const head = inOrder(bin, 'head', headParts(body, scene.look, rest, throat.y));
  addHead(head.put, body, scene.look, frames.head, throat, covered);
  head.done();

  for (const side of SIDES)
    addHand(
      (group, geometry, paint) => bin.add(group, geometry, paint, w.hand(side)),
      side,
      scene.grips[side],
      frames.hand[side],
      frames.arm[side],
      body.hand,
      Math.max(0.12, (scene.outfit.bare ?? 0) + 0.08),
      covered,
      fullOf(body),
    );
  scene.things.forEach(({ thing, frame }, i) => {
    const parts = inOrder(bin, thing, thingParts(thing, frame, i > 0));
    addThing(parts.put, thing, frame);
    parts.done();
    if (thing === 'book') addPage(bin, frame);
    if (thing === 'mug') addTea(bin, frame);
    if (thing === 'can') addWater(bin, frame);
  });
  return bin.merged();
}
