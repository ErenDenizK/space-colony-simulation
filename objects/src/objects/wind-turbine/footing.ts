import { type Color, Vector3 } from 'three';
import { plainBag } from '../../../../buildings/power-kit/plain';
import type { Footing } from '../../contract';
import { blend, PALETTE, shade } from '../../kit/palette';
import { loftLoops, type PartBin, rod } from '../../kit/shapes';
import { boxLoop, contactShade } from '../../kit/soft-parts';
import { berm, dune, pressed, stepAt, turnedAlong } from '../../kit/yard';
import { beam, slab } from '../house/plain';
import { ANCHOR_METERS, CRATE } from './form';
import { POLE_END } from './ground';

const at3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const [X, Y] = [at3(1, 0, 0), at3(0, 1, 0)];
const ASH = blend(PALETTE.wood, PALETTE.linen, 0.42);

/** Inner radius of the ring of stones, in meters. */
const RING = 3.35;

/** Dark rock from below the sand. Where the wind reaches it, dust has made it paler. */
const rockAt = (share: number): Color =>
  blend(shade(PALETTE.shellDark, 0.8), PALETTE.canvasSoil, 0.16 + 0.3 * share);

interface Slab {
  /** Middle of its lower side. */
  at: Vector3;
  /** Runs along the wall. */
  along: Vector3;
  size: readonly [length: number, height: number, depth: number];
  paint: Color;
}

/** Rock breaks in flat pieces. Each has six uneven corners, a flat top, and edges the wind has cut. */
function addSlab(parts: PartBin, { at, along, size, paint }: Slab, random: () => number): void {
  const [length, height, depth] = size;
  const aside = at3(-along.z, 0, along.x);
  const corners = [
    [-0.5, -0.3],
    [-0.28, -0.5],
    [0.34, -0.48],
    [0.5, -0.12],
    [0.36, 0.5],
    [-0.4, 0.44],
  ].map(([x, z]) => [x! + 0.2 * (random() - 0.5), z! + 0.24 * (random() - 0.5)] as const);
  const lean = 0.12 * (random() - 0.5);
  const loops = [
    [0.95, 0],
    [1, 0.8],
    [0.9, 1],
  ].map(([wide, up]) =>
    corners.map(([x, z]) =>
      at
        .clone()
        .addScaledVector(along, x * length * wide!)
        .addScaledVector(aside, z * depth * wide!)
        .add(at3(0, up! * height + lean * x * length, 0)),
    ),
  );
  // Broken and not worn: every side is a plane of its own.
  const rock = loftLoops(loops, { capEnd: true }).toNonIndexed();
  rock.setIndex(Array.from({ length: rock.getAttribute('position').count }, (_, i) => i));
  rock.computeVertexNormals();
  parts.add('hard', rock, paint);
}

/** Courses of the wall from below: how many stones, how high they lie, and how large they are. */
const COURSES = [
  { count: 6, y: -0.06, size: [1.2, 0.46, 0.78], from: 0 },
  { count: 7, y: 0.38, size: [0.94, 0.34, 0.66], from: 0.03 },
  { count: 5, y: 0.7, size: [0.98, 0.25, 0.6], from: 0.13 },
  { count: 4, y: 0.93, size: [0.78, 0.2, 0.5], from: 0.27 },
] as const;

/**
 * Wind pulls at the head of a mast of 26 m, and its foot has to weigh more than the wind can lift. So
 * people carried stones: two half rings with soil behind them. They stay open to both sides along x,
 * because on that line the mast came up, and has to come down again when a bearing wears out.
 */
function addRing(parts: PartBin, footing: Footing, random: () => number): void {
  if (footing === 'deck') return;
  const half = 0.9;
  for (const side of [-1, 1]) {
    const middle = (side * Math.PI) / 2;
    const wayAt = (share: number): Vector3 => {
      const angle = middle + (share * 2 - 1) * half;
      return at3(Math.cos(angle), 0, Math.sin(angle));
    };
    const count = 13;
    const line = Array.from({ length: count }, (_, i) => {
      const out = wayAt(i / (count - 1));
      return { at: out.clone().multiplyScalar(RING + 0.52), outward: out };
    });
    const heightAt = (share: number): number =>
      0.5 * Math.sin(Math.PI * Math.min(1, Math.max(0, share))) ** 0.5;
    // It covers half of the wall, so that the dark courses above it still show from all around.
    berm(parts, footing, line, heightAt, 2.9);
    for (const [course, { count: stones, y, size, from }] of COURSES.entries())
      for (let i = 0; i < stones; i += 1) {
        // Joints never lie above each other, or the wall would open there.
        const share = (i + 0.5 + 0.22 * (random() - 0.5)) / stones;
        const out = wayAt(from + share * (1 - 2 * from));
        const [length, height, depth] = size;
        const bulk = 0.8 + 0.42 * random();
        addSlab(
          parts,
          {
            at: out
              .clone()
              .multiplyScalar(RING + 0.07 * course + 0.1 * random())
              .setY(y),
            along: at3(-out.z, 0, out.x),
            size: [length * bulk, height * (0.9 + 0.2 * random()), depth],
            paint: rockAt(course / 3 + 0.25 * (random() - 0.5)),
          },
          random,
        );
      }
  }
}

/** Every stay ends in a hill of its own: a plate buried deep, soil on it, and slabs on the soil. */
function addAnchorHills(parts: PartBin, footing: Footing, random: () => number): void {
  for (const [i, out] of [at3(-1, 0, 0), at3(0, 0, 1), at3(0, 0, -1)].entries()) {
    const at = out.clone().multiplyScalar(ANCHOR_METERS + 0.15);
    dune(parts, footing, {
      at,
      reach: [1.3, 1.3, 1.3],
      height: 0.62,
      sides: 14,
      seed: i * 2 + 1,
    });
    if (footing === 'deck') continue;
    const aside = at3(-out.z, 0, out.x);
    for (const [a, b, y, long] of [
      [-0.42, 0.42, 0.2, 1.05],
      [0.46, 0.5, 0.18, 0.8],
      [-0.02, 0.5, 0.48, 0.72],
    ] as const)
      addSlab(
        parts,
        {
          at: at.clone().addScaledVector(aside, a).addScaledVector(out, b).setY(y),
          along: aside
            .clone()
            .addScaledVector(out, 0.5 * (random() - 0.5))
            .normalize(),
          size: [long, 0.3 * (0.8 + 0.3 * random()), 0.66],
          paint: rockAt(y),
        },
        random,
      );
  }
}

/** The lowest peg is higher than a head. One climbs to it over a stand that came as a crate lid. */
function addStand(parts: PartBin, footing: Footing): void {
  const [x, z, top] = [0, -1.02, 1.62];
  const deck: [number, number] = [1.5, 0.86];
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
          at3(x + dx * 1.12, 0.02, z + dz + out),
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
  for (const dz of [-0.34, 0.34])
    parts.add(
      'hard',
      beam(foot.clone().add(at3(0, 0, dz)), head.clone().add(at3(0, 0, dz)), [0.05, 0.16]),
      PALETTE.shellDark,
    );
  for (let i = 1; i < 6; i += 1)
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
    const y = -0.06 + layer * (k + 0.5);
    const long = k < 2 ? 1.75 : 1.35;
    for (const side of [-1, 1]) {
      const off = side * (0.5 + 0.015 * Math.sin(k * 5 + side));
      const size: [number, number, number] = isAlong ? [long, layer, 0.22] : [0.22, layer, long];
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
  for (const side of [-1, 1]) {
    parts.add(
      'hard',
      beam(
        at3(wall, POLE_END.y + 0.2, side * 0.44),
        at3(wall - 0.62, 0.02, side * 0.95),
        [0.1, 0.1],
      ),
      PALETTE.shellDark,
    );
    const at = at3(middle.x - 0.1, 0, side * 1.14);
    plainBag(parts, footing, {
      from: at.clone().add(at3(-0.62, 0, side * 0.04)),
      to: at.clone().add(at3(0.6, 0, -side * 0.03)),
      depth: 0.6,
      height: 0.46,
      seed: side * 2 + 4,
      detail: [9, 9],
    });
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
  addRing(parts, footing, random);
  addAnchorHills(parts, footing, random);
  addStand(parts, footing);
  addWinchBed(parts, footing);
  addSpareWing(parts);
  dune(parts, footing, {
    at: at3(CRATE.x + 1.05, 0, CRATE.z - CRATE.depth / 2 + 0.1),
    reach: [2.1, 0.9, 1.5],
    height: 0.42,
    turnRadians: 0.35,
    seed: 7,
  });
}
