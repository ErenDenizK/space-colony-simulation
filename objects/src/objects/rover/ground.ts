import { type BufferGeometry, Color, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { PALETTE } from '../../kit/palette';
import { gridSurface, type PartBin, smoothstep } from '../../kit/shapes';
import { boxLoop, contactShade } from '../../kit/soft-parts';
import { AXLE_HEIGHT, FRONT_AXLE, REAR_AXLE, sinkMeters, TRACK_HALF, TREAD, WHEEL } from './form';

const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const UP = v(0, 1, 0);
const HALF = WHEEL.width / 2;
/** How far behind the rear axle the wind has filled the print of the cleats, and then the rut. */
const PRINT_METERS = 2.1;
const RUT_METERS = 7;

const film = (strength: number): Color =>
  new Color(1 - strength * 0.9, 1 - strength * 0.95, 1 - strength);

/** Lumps that repeat nowhere in sight, about -1 to 1. */
const uneven = (at: number, size: number, phase: number): number =>
  0.6 * Math.sin(at / size + phase) + 0.4 * Math.sin((at / size) * 2.3 + phase * 1.7);

/** The ground shades both sides alike, so all normals point up; at a rim they are the plain's. */
function layOnPlain(geometry: BufferGeometry, plainAt: (index: number) => number): BufferGeometry {
  const normals = geometry.getAttribute('normal');
  const normal = new Vector3();
  for (let i = 0; i < normals.count; i += 1) {
    normal.fromBufferAttribute(normals, i);
    if (normal.y < 0) normal.negate();
    normal.lerp(UP, plainAt(i)).normalize();
    normals.setXYZ(i, normal.x, normal.y, normal.z);
  }
  return geometry;
}

export function addGroundContact(
  parts: PartBin,
  footing: Footing,
  steer: number,
  seed: number,
): void {
  for (const x of [FRONT_AXLE, REAR_AXLE])
    for (const side of [-1, 1]) {
      const at = v(x, 0, side * TRACK_HALF);
      const turn = x > 0 ? steer : 0;
      if (footing === 'deck')
        contactShade(parts, boxLoop(at, 0.24, WHEEL.width - 0.02, 0.05, turn), {
          reachMeters: 0.24,
          strength: 0.8,
          liftMeters: 0.003,
        });
      else addNest(parts, { at, turn, footing, seed: seed + x + side, isInRut: x < 0 });
    }
  // What the wide sky cannot reach under the belly.
  const belly = [0, 0.02, 0.35, 0.65, 0.85, 1];
  const middle = v(0.3, 0.004, 0);
  const loops = belly.map((u, ring) =>
    boxLoop(v(0.3, 0, 0), 2.8 + 2.6 * u, 0.5 + 2.6 * u, 0.2 + 0.5 * u).map((p) =>
      ring === 0 ? middle : p.setY(0.004),
    ),
  );
  const count = loops[0]!.length;
  parts.add('contact', gridSurface(loops, { closed: true }), (_p, _n, index) =>
    film(0.45 * (1 - belly[Math.floor(index / count)]! ** 2) ** 1.5),
  );
  if (footing === 'deck') return;
  for (const side of [-1, 1]) addTrack(parts, side, footing, steer, seed);
}

/**
 * Ground around a standing wheel, as one height field that runs through the wheel: a bow pushed up
 * ahead of the band, a lip that buries the lower edge of each rim, and loose grains on the band
 * between them.
 */
function addNest(
  parts: PartBin,
  options: { at: Vector3; turn: number; footing: Footing; seed: number; isInRut: boolean },
): void {
  const { at, turn, footing, seed, isInRut } = options;
  const ahead = v(Math.cos(turn), 0, -Math.sin(turn));
  const across = v(Math.sin(turn), 0, Math.cos(turn));
  const isSoil = footing === 'soil';
  const [lip, bow] = isSoil ? [0.034, isInRut ? 0.03 : 0.055] : [0.008, 0.014];
  const axle = AXLE_HEIGHT - sinkMeters(footing);
  // Where the band dips below the crest of the bow, and below the plain.
  const reach = (height: number): number =>
    Math.sqrt(Math.max(0.0001, WHEEL.radius ** 2 - (axle - height) ** 2));
  const crest = reach(bow) + 0.035;
  const half = reach(lip * 0.7);
  const heightAt = (l: number, w: number): number => {
    const beside = Math.abs(w) - HALF;
    const lump = 1 + 0.3 * uneven(l + w * 0.4, 0.09, seed) + 0.12 * uneven(l - w, 0.034, seed * 2);
    // The lip is highest right at the rim and slides away from it. Along the wheel it ends softly.
    const fall =
      beside > 0
        ? (1 - smoothstep(0, 0.17, beside)) ** 1.3
        : 1 - smoothstep(0, 0.05, -beside) * 0.75;
    const length = 1 - smoothstep(half * 0.35, half + 0.2, l > 0 ? l * 0.8 : -l);
    // Lower at the middle than at the ends, so that the edge of the soil follows the round tire.
    const saddle = 0.45 + 0.55 * smoothstep(0, half * 0.8, Math.abs(l));
    const sides = lip * lump * fall * length * saddle;
    // The bow bends round the front of the tire like the wave of a boat.
    const bent = l + Math.max(0, Math.abs(w) - HALF * 0.55) * 0.75;
    const front =
      bow *
      lump *
      smoothstep(crest - 0.13, crest, bent) *
      (1 - smoothstep(crest, crest + (isSoil ? 0.27 : 0.12), bent)) *
      (1 - smoothstep(HALF * 0.6, HALF + 0.13, Math.abs(w)));
    return Math.max(sides, front) + 0.35 * Math.min(sides, front);
  };
  const rowsAt = (from: number, to: number, steps: number): number[] =>
    Array.from({ length: steps + 1 }, (_, i) => from + ((to - from) * i) / steps);
  const ls = rowsAt(-half - 0.22, crest + 0.34, isInRut ? 20 : 28);
  const beside = [0.2, 0.15, 0.1, 0.055, 0.02, 0, -0.022, -0.05];
  const ws = [
    ...beside.map((d) => -HALF - d),
    -0.07,
    0,
    0.07,
    ...[...beside].reverse().map((d) => HALF + d),
  ];
  const place = (l: number, w: number, lift: number): Vector3 =>
    at
      .clone()
      .addScaledVector(ahead, l)
      .addScaledVector(across, w)
      .setY(heightAt(l, w) + lift);
  const heights: number[] = [];
  const rows = ls.map((l) =>
    ws.map((w) => {
      const height = heightAt(l, w);
      heights.push(height);
      // Where nothing was pushed up, the sheet dives below the plain and the rut.
      return place(l, w, -0.006 * (1 - smoothstep(0, 0.005, height)));
    }),
  );
  parts.add(
    'ground',
    layOnPlain(gridSurface(rows, { flip: false }), (i) => 1 - smoothstep(0, 0.012, heights[i]!)),
    PALETTE.linen,
  );
  // The line of contact: dark in the joint, gone a hand's width away.
  const dark = [
    [-0.012, 0.9],
    [0.012, 0.95],
    [0.035, 0.6],
    [0.075, 0.22],
    [0.14, 0],
  ] as const;
  const long = reach(bow * 0.6);
  const steps = 48;
  const loops = dark.map(([d]) =>
    Array.from({ length: steps }, (_, i) => {
      const angle = (i / steps) * Math.PI * 2;
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      const [a, b] = [long + 0.012 + d, HALF + 0.004 + d];
      // A rectangle with round corners, by way of a superellipse.
      const r = (Math.abs(c / a) ** 7 + Math.abs(s / b) ** 7) ** (-1 / 7);
      const [l, w] = [c * r, s * r];
      const p = place(l, w, 0);
      const isBehind = isInRut || l < 0;
      const rut = isBehind ? shoulderAt(Math.abs(w) - HALF) * (isSoil ? 1 : 0.4) : 0;
      return p.setY(Math.max(p.y, rut) + 0.003);
    }),
  );
  parts.add('contact', gridSurface(loops, { closed: true }), (_p, _n, index) =>
    film(0.75 * dark[Math.floor(index / steps)]![1]),
  );
}

/** Soil that a rim pushed aside: distance from it, height, and how much it is shaded as the plain. */
const SHOULDER = [
  [0.19, -0.004, 1],
  [0.12, 0.004, 1],
  [0.07, 0.016, 0.6],
  [0.032, 0.026, 0.1],
  [0.008, 0.017, 0],
  [-0.018, 0.001, 0],
] as const;

function shoulderAt(distance: number): number {
  if (distance < -0.018) return 0.0135;
  for (let i = SHOULDER.length - 1; i > 0; i -= 1) {
    const [[near, low], [far, high]] = [SHOULDER[i]!, SHOULDER[i - 1]!];
    if (distance <= far) return low + ((high - low) * (distance - near)) / (far - near);
  }
  return 0;
}

/** A shallow rut as wide as the tire, with soft shoulders and the print of the same two rows. */
function addTrack(
  parts: PartBin,
  side: number,
  footing: Footing,
  steer: number,
  seed: number,
): void {
  const size = footing === 'soil' ? 1 : 0.4;
  // The rear axle stands at the end of the arc that it has driven.
  const bend = -Math.tan(steer) / (FRONT_AXLE - REAR_AXLE) / 2;
  const place = (x: number, z: number, y: number): Vector3 => {
    const back = Math.max(0, REAR_AXLE - x);
    return v(x, y, side * TRACK_HALF + bend * back * back + z);
  };
  const start = FRONT_AXLE - 0.12;
  const end = REAR_AXLE - RUT_METERS;
  const rutAt = (x: number): number =>
    smoothstep(end, REAR_AXLE - 2, x) * smoothstep(start, start - 0.2, x);
  // Below a wheel the print would come through the band; the curve of the tire hides where it ends.
  const printAt = (x: number): number =>
    smoothstep(REAR_AXLE - PRINT_METERS, REAR_AXLE - 1, x) *
    smoothstep(0.24, 0.34, FRONT_AXLE - x) *
    smoothstep(0.24, 0.34, Math.abs(x - REAR_AXLE));

  const profile = SHOULDER;
  const runs = Math.round((start - end) / 0.26);
  for (const hand of [-1, 1]) {
    const ordered = hand > 0 ? [...profile].reverse() : profile;
    const rows = Array.from({ length: runs + 1 }, (_, i) => {
      const x = start + ((end - start) * i) / runs;
      const lump = 1 + 0.26 * uneven(x, 0.21, seed + hand) + 0.12 * uneven(x, 0.07, seed * 3);
      return ordered.map(([d, h]) =>
        place(
          x,
          hand * (HALF + d * (d > 0 ? 1 + 0.16 * uneven(x, 0.33, seed + hand * 2) : 1)),
          h > 0 ? h * size * lump * rutAt(x) - 0.005 * (1 - rutAt(x)) : h - 0.002,
        ),
      );
    });
    parts.add(
      'ground',
      layOnPlain(gridSurface(rows, { flip: true }), (i) => ordered[i % ordered.length]![2]),
      PALETTE.linen,
    );
  }

  // The floor: what the plates pressed flat, with a groove for each cleat.
  const pitch = TREAD.pitchMeters;
  const [low, flat] = [0.002, footing === 'soil' ? 0.0135 : 0.007];
  const alongPlate = [
    [0, 1],
    [0.2, 1],
    [0.36, 0],
    [0.58, 0],
  ] as const;
  const plates = Math.floor((start - (REAR_AXLE - PRINT_METERS)) / pitch);
  for (const hand of [-1, 1]) {
    const across = [...TREAD.across].map(({ z, pressed }) => ({ z: hand * z, pressed }));
    if (hand < 0) across.reverse();
    const rows = Array.from({ length: plates * alongPlate.length }, (_, i) => {
      const [share, isFlat] = alongPlate[i % alongPlate.length]!;
      const from =
        start - (Math.floor(i / alongPlate.length) + share + (hand > 0 ? 0.5 : 0)) * pitch;
      return across.map(({ z, pressed }) => {
        const x = from + Math.abs(z) * TREAD.slant;
        const height = flat - (flat - low) * (1 - isFlat) * pressed;
        return place(x, z, height * printAt(x) - 0.006 * (1 - printAt(x)));
      });
    });
    parts.add(
      'ground',
      layOnPlain(gridSurface(rows, { flip: true }), () => 0),
      PALETTE.linen,
    );
  }

  // The floor lies lower than the plain, so less of the sky reaches it.
  const strip = Array.from({ length: 41 }, (_, i) => {
    const x = start + ((end - start) * i) / 40;
    return [-HALF - 0.02, -HALF + 0.02, 0, HALF - 0.02, HALF + 0.02].map((z) =>
      place(x, z, 0.0165),
    );
  });
  const depth = [0, 1, 0.7, 1, 0];
  parts.add('contact', gridSurface(strip, { flip: true }), (p, _n, index) =>
    film((footing === 'soil' ? 0.34 : 0.22) * depth[index % 5]! * rutAt(p.x)),
  );
}
