import { type Color, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { blend, PALETTE, shade } from '../../kit/palette';
import { loftLoops, type PartBin, rod, rope, softBox } from '../../kit/shapes';
import { boxLoop, contactShade } from '../../kit/soft-parts';
import { liddedCrate } from '../../kit/worn';
import { pressed, stepAt, turnedAlong } from '../../kit/yard';
import { beam, slab } from '../house/plain';
import { ANCHOR_TOP, BAG_LEDGE, CRATE } from './form';
import { POLE_END } from './ground';

const at3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const [X, Y] = [at3(1, 0, 0), at3(0, 1, 0)];
const ASH = blend(PALETTE.wood, PALETTE.linen, 0.42);

/** From the mast to the middle of the walls around it, in meters. */
const RING = 3.35;
/** The page sets all of this at one height, and beside the walls the ground can lie 0.9 m lower. */
const DEEP = -1.25;

/** Dark rock from below the sand. Where the wind reaches it, dust has made it paler. */
const rockAt = (share: number): Color =>
  blend(shade(PALETTE.shellDark, 0.8), PALETTE.canvasSoil, 0.16 + 0.3 * share);

interface Block {
  /** Middle of its lower side. */
  at: Vector3;
  /** Runs along the wall. */
  along: Vector3;
  size: readonly [length: number, height: number, depth: number];
  paint: Color;
  /** How much longer its outer side is than its inner one, in a wall that runs around something. */
  flare?: number;
}

/** A block sawn from rock. Its upper edges are broken, so that each joint and each course shows. */
function addBlock(parts: PartBin, { at, along, size, paint, flare = 0 }: Block): void {
  const [length, height, depth] = size;
  const aside = at3(-along.z, 0, along.x);
  const loops = [
    [0, 0],
    [0, height - 0.035],
    [0.035, height],
  ].map(([inset, y]) =>
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([x, z]) =>
      at
        .clone()
        .addScaledVector(along, x! * (length / 2 - (z! * flare) / 2 - inset!))
        .addScaledVector(aside, z! * (depth / 2 - inset!))
        .add(at3(0, y!, 0)),
    ),
  );
  const rock = loftLoops(loops, { capEnd: true }).toNonIndexed();
  rock.setIndex(Array.from({ length: rock.getAttribute('position').count }, (_, i) => i));
  rock.computeVertexNormals();
  const edge = shade(paint, 1.3);
  parts.add('hard', rock, (_p, n) => (n.y > 0.3 && n.y < 0.9 ? edge : paint));
}

/** One block takes this much of the way around the mast, in radians. */
const STEP = 0.235;

/** Courses from below. Each has one block less, so that every joint lies over the middle of a block. */
const COURSES = [
  { count: 11, y: DEEP - 0.3, height: 0.75, depth: 0.92 },
  { count: 10, y: -0.8, height: 0.4, depth: 0.86 },
  { count: 9, y: -0.4, height: 0.38, depth: 0.8 },
  { count: 8, y: -0.02, height: 0.36, depth: 0.72 },
  { count: 7, y: 0.34, height: 0.34, depth: 0.64 },
  { count: 6, y: 0.68, height: 0.18, depth: 0.74 },
] as const;
/** Top of the walls. */
const COPING = 0.86;

/**
 * Wind pulls at the head of a mast of 26 m, and its foot has to weigh more than the wind can lift. So
 * people laid two walls on a footing that goes down to firm ground. They stay open to both sides
 * along x, because on that line the mast came up, and has to come down again when a bearing wears out.
 */
function addWalls(parts: PartBin, footing: Footing, random: () => number): void {
  if (footing === 'deck') return;
  for (const side of [-1, 1])
    for (const [course, { count, y, height, depth }] of COURSES.entries())
      for (let i = 0; i < count; i += 1) {
        const angle = (side * Math.PI) / 2 + (i - (count - 1) / 2) * STEP;
        const out = at3(Math.cos(angle), 0, Math.sin(angle));
        const isCoping = course === COURSES.length - 1;
        addBlock(parts, {
          at: out.clone().multiplyScalar(RING).setY(y),
          along: at3(-out.z, 0, out.x),
          // The joints stand open by a finger outside, and close toward the mast.
          size: [STEP * RING - 0.012, height, depth + 0.03 * random()],
          flare: STEP * depth - 0.024,
          paint: shade(rockAt(isCoping ? 1.5 : course / 5), 0.84 + 0.3 * random()),
        });
      }
  addThingsOnWall(parts);
}

/** What somebody takes up the mast waits on the wall: a box of tools and a line in reserve. */
function addThingsOnWall(parts: PartBin): void {
  const on = (angle: number): Vector3 =>
    at3(Math.cos(angle) * RING, COPING - 0.03, Math.sin(angle) * RING);
  const box = on(1.28);
  const turn = Math.PI / 2 - 1.28;
  liddedCrate(parts, {
    foot: box,
    size: [0.78, 0.36, 0.4],
    turnRadians: turn,
    color: PALETTE.shell,
    fields: 1,
  });
  const long = at3(Math.cos(turn), 0, -Math.sin(turn)).multiplyScalar(0.17);
  const grip = box.clone().setY(box.y + 0.47);
  parts.add('hard', rod(grip.clone().sub(long), grip.clone().add(long), 0.024, 8), PALETTE.accent);
  for (const end of [-1, 1]) {
    const post = grip.clone().addScaledVector(long, end * 0.88);
    parts.add('hard', rod(post.clone().setY(box.y + 0.36), post, 0.014, 6), PALETTE.steel);
  }
  const coil = on(1.83);
  const turns = Array.from({ length: 57 }, (_, i) => {
    const angle = (i / 14) * Math.PI * 2;
    const wide = 0.25 + 0.025 * Math.sin(i * 1.3);
    return coil.clone().add(at3(Math.cos(angle) * wide, 0.06 + i * 0.0036, Math.sin(angle) * wide));
  });
  parts.add('canvas', rope(turns, 0.032, 6), PALETTE.rope);
}

/** The guys would lift any plate that only lies there. They pull at blocks that reach firm ground. */
function addAnchorBlocks(parts: PartBin, footing: Footing, random: () => number): void {
  if (footing === 'deck') return;
  for (const out of [at3(-1, 0, 0), at3(0, 0, 1), at3(0, 0, -1)]) {
    const aside = at3(-out.z, 0, out.x);
    const spot = (along: number, across: number, y: number): Vector3 =>
      out.clone().multiplyScalar(along).addScaledVector(aside, across).setY(y);
    const paint = (share: number): Color => shade(rockAt(share), 0.86 + 0.26 * random());
    for (const across of [-0.48, 0.48])
      for (const along of [10.99, 11.91])
        addBlock(parts, {
          at: spot(along, across, DEEP),
          along: out,
          size: [0.905, ANCHOR_TOP - DEEP, 0.945],
          paint: paint(0.3),
        });
    // Three more lie on it, around the plate that holds the eyes.
    for (const across of [-0.65, 0.65])
      addBlock(parts, {
        at: spot(11.3, across, ANCHOR_TOP - 0.01),
        along: out,
        size: [1.36, 0.34, 0.5],
        paint: paint(0.9),
      });
    addBlock(parts, {
      at: spot(12.19, 0, ANCHOR_TOP - 0.01),
      along: aside,
      size: [1.8, 0.4, 0.38],
      paint: paint(1.1),
    });
    const across: [number, number, number] = out.x ? [1.3, 0.05, 0.42] : [0.42, 0.05, 1.3];
    parts.add(
      'hard',
      softBox(across, spot(11.35, 0, ANCHOR_TOP + 0.015).toArray(), 0.012),
      PALETTE.fitting,
    );
  }
}

/** The crate and the bags beside it lie on one course of blocks. */
function addCrateBed(parts: PartBin, footing: Footing, random: () => number): void {
  if (footing === 'deck') return;
  const { x, z, width, depth, lift } = CRATE;
  const count = 7;
  const long = (depth + 0.16) / count;
  const [near, far] = [x - width / 2 - 0.06, x + width / 2 + BAG_LEDGE];
  for (let i = 0; i < count; i += 1)
    addBlock(parts, {
      at: at3((near + far) / 2, DEEP, z + (i - (count - 1) / 2) * long),
      along: at3(0, 0, 1),
      size: [long - 0.02, lift - DEEP, far - near],
      paint: shade(rockAt(0.5), 0.86 + 0.26 * random()),
    });
}

/** The lowest peg is higher than a head. One climbs to it over a stand that came as a crate lid. */
function addStand(parts: PartBin, footing: Footing): void {
  const [x, z, top] = [0, -1.02, 1.62];
  const deck: [number, number] = [1.5, 0.86];
  const low = footing === 'deck' ? 0.02 : DEEP;
  parts.add('hard', slab([deck[0], 0.07, deck[1]], [x, top, z]), ASH);
  for (const dx of [-0.66, 0.66]) {
    for (const [dz, out] of [
      [-0.36, -0.24],
      [0.3, 0.02],
    ] as const)
      parts.add(
        'hard',
        beam(
          at3(x + dx, top - 0.03, z + dz),
          at3(x + dx * 1.12, 0.02, z + dz + out).lerp(at3(x + dx, top, z + dz), (low - 0.02) / top),
          [0.08, 0.08],
          X,
        ),
        PALETTE.shellDark,
      );
    // Rails for the hands, and one across behind.
    parts.add(
      'hard',
      rod(at3(x + dx, top, z - 0.38), at3(x + dx, top + 1.0, z - 0.38), 0.026, 7),
      PALETTE.shellDark,
    );
    parts.add(
      'hard',
      rod(at3(x + dx, top + 0.98, z - 0.38), at3(x + dx, top + 0.98, z + 0.36), 0.026, 7),
      PALETTE.accent,
    );
    parts.add(
      'hard',
      rod(at3(x + dx, top, z + 0.36), at3(x + dx, top + 1.0, z + 0.36), 0.026, 7),
      PALETTE.shellDark,
    );
  }
  parts.add(
    'hard',
    beam(at3(-0.66, 0.35, z - 0.52), at3(0.66, 1.45, z - 0.4), [0.05, 0.05]),
    PALETTE.shellDark,
  );
  // Steps to one side, where the ring of stones is open.
  const [foot, head] = [
    at3(-2.05, footing === 'deck' ? 0 : -0.03, z - 0.05),
    at3(-0.76, top + 0.02, z - 0.05),
  ];
  const sunk = foot.clone().lerp(head, footing === 'deck' ? 0 : -0.65);
  for (const dz of [-0.34, 0.34])
    parts.add(
      'hard',
      beam(sunk.clone().add(at3(0, 0, dz)), head.clone().add(at3(0, 0, dz)), [0.05, 0.16]),
      PALETTE.shellDark,
    );
  // The first steps show only where the ground has sunk away.
  for (let i = footing === 'deck' ? 1 : -3; i < 6; i += 1)
    parts.add('hard', slab([0.26, 0.045, 0.66], foot.clone().lerp(head, i / 6)), ASH);
}

/**
 * All that pulls at the winch comes down here: a crib of the timbers that packed the mast, crossed in
 * layers, with the pole lashed to it, and legs that push against the crate.
 */
function addWinchBed(parts: PartBin, footing: Footing): void {
  const middle = at3(POLE_END.x - 0.72, 0, 0);
  const timber: Color = blend(PALETTE.woodDark, PALETTE.linen, 0.16);
  const layer = 0.17;
  for (let k = 0; k < 4; k += 1) {
    const isAlong = k % 2 === 0;
    const low = k === 0 && footing !== 'deck' ? DEEP : -0.06 + layer * k;
    const top = -0.06 + layer * (k + 1);
    const [y, tall] = [(top + low) / 2, top - low];
    const long = k < 2 ? 1.75 : 1.35;
    for (const side of [-1, 1]) {
      const off = side * (0.5 + 0.015 * Math.sin(k * 5 + side));
      const size: [number, number, number] = isAlong ? [long, tall, 0.22] : [0.22, tall, long];
      const place = isAlong ? at3(middle.x, y, off) : at3(middle.x + off, y, 0);
      parts.add(
        'hard',
        slab(size, place, {
          rotation: [0, 0.03 * Math.sin(k * 3 + side * 2), 0],
          hidden: ['bottom'],
        }),
        shade(timber, 0.88 + 0.12 * ((k + side + 1) % 3)),
      );
    }
  }
  const pole = at3(middle.x, POLE_END.y + 0.02, 0);
  parts.add('canvas', slab([0.16, 0.35, 0.42], pole), PALETTE.webbing);
  const wall = CRATE.x - CRATE.width / 2;
  const leg = footing === 'deck' ? 1 : 2.3;
  for (const side of [-1, 1]) {
    const head = at3(wall, POLE_END.y + 0.2, side * 0.44);
    const foot = head.clone().lerp(at3(wall - 0.62, 0.02, side * 0.95), leg);
    parts.add('hard', beam(head, foot, [0.1, 0.1]), PALETTE.shellDark);
  }
  contactShade(parts, boxLoop(middle, 1.6, 1.5, 0.1), {
    reachMeters: 0.5,
    strength: 0.7,
    detail: 0.4,
    steps: 3,
  });
}

/** A wing in reserve lies rolled on the roof of the crate: this is what gets torn first. */
function addSpareWing(parts: PartBin): void {
  const { x, z, width, height, depth, lift } = CRATE;
  const top = lift + height;
  const at = at3(x + 0.28, top + 0.36, z - 0.35);
  const half = 2.55;
  const sides = 16;
  const straps = [-1.95, -0.5, 1.15, 2.1];
  const outline: [number, number][] = [
    [0.07, -half - 0.55],
    [0.07, -half - 0.02],
    [0.17, -half],
  ];
  const places = [-half + 0.04, ...straps, half - 0.04];
  places.slice(0, -1).forEach((from, i) => {
    const to = places[i + 1]!;
    // Thick at the root and thin at the tip, like the wing itself.
    const size = (along: number): number => 0.235 - 0.022 * (along / half);
    const inner = 0.12 * Math.min(1, to - from);
    outline.push([size(from) + 0.045, from + inner], [size(to) + 0.045, to - inner]);
    if (i < straps.length)
      outline.push([size(to) - 0.012, to - 0.05], [size(to) - 0.012, to + 0.05]);
  });
  outline.push([0.14, half], [0.05, half + 0.02], [0.05, half + 0.3]);
  const strapAt = 0.235 + 0.022 - 0.01;
  parts.add('canvas', turnedAlong(at, at3(0, 0, 1), outline, sides), (_point, _normal, index) => {
    const step = stepAt(index, sides);
    if (step < 2 || step >= outline.length - 2) return PALETTE.shellDark;
    const isStrap = [step, step + 1].every((k) => k > 2 && outline[k]![0] < strapAt);
    return isStrap ? PALETTE.webbing : PALETTE.canvas;
  });
  for (const dz of [-1.95, 1.15])
    for (const side of [-1, 1])
      parts.add(
        'hard',
        beam(
          at3(at.x + side * 0.1, top - 0.01, at.z + dz),
          at3(at.x + side * 0.36, top + 0.36, at.z + dz),
          [0.12, 0.08],
          at3(0, 0, 1),
        ),
        PALETTE.woodDark,
      );
  // Fields in the wall that looks away from the mast, and in the one behind.
  const wall = x + width / 2 + 0.002;
  const y = lift + height / 2 + 0.06;
  for (const [dz, long] of [
    [-2.62, 0.72],
    [-1.05, 1.75],
    [0.72, 1.4],
    [2.36, 0.95],
  ] as const)
    parts.add(
      'hard',
      pressed(at3(wall, y, z + dz), at3(0, 0, -1), Y, [long, 0.86], 0.035),
      shade(PALETTE.shell, 1.07),
    );
  parts.add(
    'hard',
    pressed(at3(x + 0.3, y + 0.12, z - depth / 2 + 0.025), X.clone().negate(), Y, [0.9, 0.7], 0.03),
    shade(PALETTE.shell, 1.07),
  );
}

export function addFooting(parts: PartBin, footing: Footing, random: () => number): void {
  addWalls(parts, footing, random);
  addAnchorBlocks(parts, footing, random);
  addCrateBed(parts, footing, random);
  addStand(parts, footing);
  addWinchBed(parts, footing);
  addSpareWing(parts);
}
