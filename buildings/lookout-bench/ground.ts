import type { BufferGeometry, Vector3 } from 'three';
import type { Footing } from '../../objects/src/contract';
import { PALETTE, shade } from '../../objects/src/kit/palette';
import {
  button,
  gridSurface,
  loftLoops,
  orientOutward,
  type PartBin,
  roundedRectangle,
  smoothstep,
  softBox,
} from '../../objects/src/kit/shapes';
import { ballastBag, boxLoop, contactShade, soilLip } from '../../objects/src/kit/soft-parts';
import { v } from '../power-kit/plain';
import { bottomAt, SUPPORTS } from './form';

const CRATE = { width: 0.5, depth: 0.52, corner: 0.085 } as const;

/** Half of a crate, put down on its open side. Its latches have nothing left to hold. */
function addHalfCrate(parts: PartBin, footing: Footing, x: number): void {
  const top = bottomAt(x) + 0.004;
  const loop = (inset: number, y: number): Vector3[] =>
    roundedRectangle(
      CRATE.width - inset * 2,
      CRATE.depth - inset * 2,
      CRATE.corner - inset * 0.7,
      6,
    ).map((p) => v(x + p.x, y, p.y));
  const base = footing === 'deck' ? 0.012 : -0.03;
  const worn = (_p: Vector3, n: Vector3) =>
    shade(PALETTE.shell, Math.abs(n.y) > 0.3 && Math.abs(n.y) < 0.94 ? 1.6 : 1);
  parts.add(
    'hard',
    loftLoops(
      [
        loop(-0.012, base),
        loop(-0.014, base + 0.004),
        loop(-0.014, 0.05),
        loop(-0.009, 0.056),
        loop(0, 0.058),
      ],
      { capStart: footing === 'deck' },
    ),
    shade(PALETTE.shellDark, 1.05),
  );
  parts.add(
    'hard',
    loftLoops(
      [
        loop(0, 0.056),
        loop(0, top - 0.03),
        loop(0.005, top - 0.012),
        loop(0.017, top - 0.002),
        loop(0.03, top),
        loop(0.06, top),
        loop(0.068, top - 0.008),
      ],
      { capEnd: true },
    ),
    worn,
  );
  // One pressed field on each side that shows, as on every crate.
  for (const [dx, dz, turn, width] of [
    [0, -1, 0, 0.26],
    [0, 1, 0, 0.26],
    [-1, 0, Math.PI / 2, 0.28],
  ] as const)
    parts.add(
      'hard',
      softBox(
        [width, 0.095, 0.008],
        [x + (dx * CRATE.width) / 2, 0.158, (dz * CRATE.depth) / 2],
        0,
        [0, turn, 0],
      ),
      shade(PALETTE.shell, 0.78),
    );
  for (const dx of [-0.165, 0.165]) {
    const z = -CRATE.depth / 2 - 0.004;
    parts.add('fittings', softBox([0.034, 0.05, 0.012], [x + dx, 0.082, z], 0.002), PALETTE.steel);
    parts.add(
      'fittings',
      softBox([0.026, 0.062, 0.011], [x + dx, 0.066, z - 0.012], 0.002, [0.16, 0, 0]),
      PALETTE.fitting,
    );
  }
  const outline = boxLoop(v(x, 0, 0), CRATE.width + 0.02, CRATE.depth + 0.02, 0.09);
  contactShade(parts, outline, { reachMeters: 0.16, strength: 0.6, detail: 0.5 });
  if (footing === 'deck') {
    for (const side of [-1, 1])
      for (const dz of [-0.16, 0.16]) {
        const edge = x + side * (CRATE.width / 2 + 0.036);
        parts.add('hard', softBox([0.06, 0.012, 0.09], [edge, 0.006, dz], 0.002), PALETTE.fitting);
        parts.add(
          'fittings',
          button(v(edge + side * 0.008, 0.012, dz), v(0, 1, 0), 0.012, 0.01, 6),
          PALETTE.steel,
        );
      }
    return;
  }
  soilLip(parts, footing, outline, {
    heightMeters: 0.052,
    reachMeters: 0.24,
    overlapMeters: 0.01,
    detail: 0.55,
    seed: 4,
  });
}

/** A closed sheet that is seen from above. */
function facingUp(rows: Vector3[][]): BufferGeometry {
  const sheet = gridSurface(rows, { closed: true });
  const normal = sheet.getAttribute('normal');
  const isUp = normal.getY(Math.floor(normal.count / 2)) >= 0;
  return isUp ? sheet : gridSurface(rows, { closed: true, flip: true });
}

/** Loose ground that has been pushed into a low ridge by the heels of whoever sat there. */
function addScuffs(parts: PartBin, footing: Footing, places: readonly number[]): void {
  if (footing !== 'soil') return;
  for (const [i, x] of places.entries()) {
    const profile = [
      [-0.16, -0.004],
      [-0.09, 0.01],
      [-0.03, 0.03],
      [0.02, 0.034],
      [0.09, 0.016],
      [0.2, -0.004],
    ] as const;
    const rows = profile.map(([out, up], r) =>
      Array.from({ length: 19 }, (_, k) => {
        const angle = ((k / 18) * 2 - 1) * 1.25;
        const radius = 0.34 + out + 0.025 * Math.sin(k * 1.7 + i * 2);
        const fade = 1 - smoothstep(0.75, 1.25, Math.abs(angle));
        const uneven = 0.75 + 0.35 * Math.sin(k * 2.1 + r + i * 4);
        return v(
          x + Math.sin(angle) * radius,
          up > 0 ? up * fade * uneven - 0.004 * (1 - fade) : up,
          0.46 + Math.cos(angle) * radius,
        );
      }),
    );
    const ridge = gridSurface(rows);
    const normal = ridge.getAttribute('normal');
    if (normal.getY(19 * 3 + 9) < 0) ridge.copy(gridSurface(rows, { flip: true }));
    parts.add('ground', ridge, PALETTE.linen);
  }
}

/** A broken stone: a ball cut by a few planes. Its faces stay flat. */
function stone(at: Vector3, size: readonly [number, number, number], random: () => number) {
  const turn = random() * Math.PI * 2;
  const cuts = Array.from({ length: 9 }, (_, i) => {
    // One cut lies level above and one below, so that the next stone finds a bed.
    const y = i === 0 ? 0.98 : i === 1 ? -0.98 : random() * 1.4 - 0.7;
    const angle = turn + i * 2.4 + random();
    const flat = Math.sqrt(1 - y * y);
    return { n: v(flat * Math.cos(angle), y, flat * Math.sin(angle)), d: 0.72 + 0.2 * random() };
  });
  const rows = Array.from({ length: 8 }, (_, r) =>
    Array.from({ length: 12 }, (__, k) => {
      const [a, b] = [(r / 7) * Math.PI, (k / 12) * Math.PI * 2];
      const way = v(Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b));
      const reach = cuts.reduce((least, { n, d }) => {
        const facing = way.dot(n);
        return facing > 0.05 ? Math.min(least, d / facing) : least;
      }, 1);
      return way
        .multiplyScalar(reach)
        .multiply(v(...size))
        .applyAxisAngle(v(0, 1, 0), turn)
        .add(at);
    }),
  );
  const faceted = orientOutward(gridSurface(rows, { closed: true })).toNonIndexed();
  faceted.computeVertexNormals();
  return faceted;
}

/** Whoever comes up here brings a stone. After some years it is a heap. */
function addCairn(parts: PartBin, footing: Footing, middle: Vector3, random: () => number): void {
  if (footing === 'deck') return;
  for (const [count, radius, y, size] of [
    [6, 0.145, 0.028, 0.092],
    [4, 0.088, 0.098, 0.082],
    [2, 0.045, 0.168, 0.074],
    [1, 0.008, 0.226, 0.064],
  ] as const)
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2 + y * 30 + random() * 0.5;
      const at = middle
        .clone()
        .add(v(Math.cos(angle) * radius, y + 0.012 * random(), Math.sin(angle) * radius));
      const grow = size * (0.85 + 0.35 * random());
      parts.add(
        'ground',
        stone(at, [grow * 1.12, grow * (0.55 + 0.16 * random()), grow], random),
        PALETTE.linen,
      );
    }
  for (const [dx, dz, grow] of [
    [0.24, -0.09, 0.05],
    [-0.13, -0.25, 0.038],
  ] as const)
    parts.add(
      'ground',
      stone(middle.clone().add(v(dx, 0.012, dz)), [grow * 1.2, grow * 0.7, grow], random),
      PALETTE.linen,
    );
  soilLip(parts, footing, boxLoop(middle, 0.42, 0.4, 0.18), {
    heightMeters: 0.024,
    reachMeters: 0.14,
    overlapMeters: 0.02,
    detail: 0.4,
    seed: 9,
  });
}

/** Radii of the rings of trodden ground around the lantern, in meters. */
const TRODDEN = [0.001, 0.07, 0.14, 0.21, 0.28, 0.36, 0.45, 0.58];

/**
 * Trodden ground around the lantern. The page has no lamp here that could shine on the terrain, so
 * the light can only fall on what belongs to the bench, and it has to fade out on it.
 */
function addTroddenGround(parts: PartBin, footing: Footing, x: number): void {
  if (footing === 'deck') return;
  const reach = TRODDEN.at(-1)!;
  const rows = TRODDEN.map((radius) =>
    Array.from({ length: 20 }, (_, k) => {
      const angle = (k / 20) * Math.PI * 2;
      const far = radius / reach;
      const up = 0.013 * (1 - smoothstep(0, 1, far)) - 0.004 * far ** 6;
      return v(x + Math.sin(angle) * radius, up, Math.cos(angle) * radius);
    }),
  );
  const sheet = facingUp(rows);
  // Level all over, so that no edge shows where it meets the ground around it.
  const normal = sheet.getAttribute('normal');
  for (let i = 0; i < normal.count; i += 1) normal.setXYZ(i, 0, 1, 0);
  // Soil shows the color of the planet, not this paint. Neighbors differ in it only so that no
  // corner is left out as needless, because the light of the lantern is stored in the corners.
  parts.add('ground', sheet, (_p, _n, index) =>
    shade(PALETTE.linen, (index + Math.floor(index / 20)) % 2 ? 1 : 0.2),
  );
}

/** What the spar lies on, and what lies around it. */
export function addGround(
  parts: PartBin,
  footing: Footing,
  places: readonly number[],
  lanternX: number,
  random: () => number,
): void {
  addTroddenGround(parts, footing, lanternX);
  addHalfCrate(parts, footing, SUPPORTS.crate);
  if (footing === 'deck') addHalfCrate(parts, footing, SUPPORTS.bag);
  else
    ballastBag(parts, footing, {
      from: v(SUPPORTS.bag - 0.33, 0, 0.02),
      to: v(SUPPORTS.bag + 0.33, 0, -0.02),
      outward: v(0, 0, -1),
      depthMeters: 0.62,
      heightMeters: bottomAt(SUPPORTS.bag) + 0.05,
      presses: [],
      collarReachMeters: 0.3,
      detail: 0.6,
      seed: 3,
    });
  addScuffs(parts, footing, places);
  addCairn(parts, footing, v(1.0, 0, -0.58), random);
}
