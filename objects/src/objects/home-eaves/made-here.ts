import { type Color, SphereGeometry, type Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  gridSurface,
  lerp,
  type PartBin,
  place,
  rod,
  rope,
  softBox,
  turned,
} from '../../kit/shapes';
import { lashing } from './shapes';
import { at, pot } from './things';
import { CANE, CORD, FIRED, REED, REED_NEW } from './tints';

/** What stands in the middle of a room: what was baked, sown, or made here, and what weight did to it. */

type Weight = 0 | 1 | 2;

/**
 * The first wheat of the greenhouse, baked as at home. The dough rises until its own weight holds it
 * down, so the same recipe gives a dome on a light world and a flat cake on a heavy one.
 */
export function addBread(parts: PartBin, center: Vector3, weight: Weight): void {
  const { x, y, z } = center;
  const [high, wide, deep] = (
    [
      [0.215, 0.165, 0.135],
      [0.135, 0.17, 0.12],
      [0.05, 0.215, 0.155],
    ] as const
  )[weight];
  const crust = blend(PALETTE.wood, PALETTE.accent, 0.35);
  parts.add('room', softBox([0.56, 0.022, 0.36], [x, y + 0.012, z], 0.009), PALETTE.woodDark);
  const top = y + 0.023;
  const middle = x - 0.05;
  const [rings, sides] = [10, 24];
  const rows = Array.from({ length: rings + 1 }, (_, r) => {
    const v = r / rings;
    // Fuller than a half ball, with a shoulder where the crust tore.
    const out = Math.max(0.002, (1 - v ** 2.6) ** 0.5);
    return Array.from({ length: sides }, (_, i) => {
      const angle = (i / sides) * Math.PI * 2;
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      const tuck = 1 - 0.1 * Math.max(0, 1 - v * 7);
      return at(middle + c * wide * out * tuck, top + v * high, z + s * deep * out * tuck);
    });
  });
  parts.add('room', gridSurface(rows, { closed: true, flip: true }), (p) => {
    const v = (p.y - top) / high;
    // Cuts opened across the crown and stayed pale.
    const cuts = weight === 0 ? [0] : [-0.42, 0, 0.42];
    const cut = Math.min(...cuts.map((c) => Math.abs((p.x - middle) / wide - c)));
    if (v > [0.7, 0.45, 0.45][weight]! && cut < 0.09) return blend(crust, PALETTE.linen, 0.62);
    return shade(crust, 1.12 - 0.42 * v);
  });
  // Two slices lie in front of the end they came from.
  for (const [i, dx] of [0.03, 0.075].entries())
    parts.add(
      'room',
      place(
        softBox([deep * 1.15, 0.018, Math.max(0.05, high * 0.8)], [0, 0, 0], 0.008),
        [middle + wide + dx, top + 0.012 + i * 0.014, z + 0.05 + i * 0.02],
        [0, 1.2 + i * 0.25, i * 0.12],
      ),
      blend(PALETTE.linen, PALETTE.accent, 0.16),
    );
  parts.add(
    'room',
    softBox([0.17, 0.004, 0.026], [x - 0.06, top + 0.002, z + 0.155], 0.002, [0, 0.12, 0]),
    PALETTE.steel,
  );
  parts.add(
    'room',
    softBox([0.1, 0.018, 0.024], [x - 0.19, top + 0.006, z + 0.171], 0.007, [0, 0.12, 0]),
    PALETTE.ink,
  );
}

/**
 * Tomatoes from the seed bank on canes tied with string. Water climbs higher where it weighs little;
 * where it weighs much, a vine lies on its supports.
 */
export function addTomatoes(
  parts: PartBin,
  foot: Vector3,
  weight: Weight,
  random: () => number,
): void {
  const high = [1.5, 1.02, 0.66][weight]!;
  const { x, y, z } = foot;
  pot(parts, foot, 0.17, 0.27, PALETTE.canvas);
  const soil = y + 0.24;
  parts.add(
    'room',
    turned(
      [
        [0.15, 0],
        [0.01, 0.012],
      ],
      [x, soil, z],
      16,
    ),
    PALETTE.woodDark,
  );
  const stakes = [2, 3, 5][weight]!;
  const heads: Vector3[] = [];
  for (let i = 0; i < stakes; i += 1) {
    const angle = (i / stakes) * Math.PI * 2 + 0.5;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const head = at(x + c * 0.045, soil + high * 0.96, z + s * 0.045);
    heads.push(head);
    parts.add(
      'room',
      rod(at(x + c * 0.12, soil, z + s * 0.12), head, 0.007 + weight * 0.004, 6),
      CANE,
    );
  }
  lashing(parts, 'room', at(x, soil + high * 0.86, z), at(0, 1, 0), 0.05, CORD, 3);
  const vine = Array.from({ length: 15 }, (_, i) => {
    const v = i / 14;
    return at(x + 0.07 * Math.sin(v * 8.5), soil + high * v, z + 0.07 * Math.cos(v * 8.5));
  });
  parts.add(
    'room',
    rope(vine, (t) => 0.011 - 0.006 * t, 5),
    PALETTE.leafDark,
  );
  const droop = [0.05, 0.35, 0.95][weight]!;
  const leaves = [26, 23, 20][weight]!;
  for (let i = 0; i < leaves; i += 1) {
    const v = 0.14 + (0.88 * i) / leaves;
    const root = vine[Math.min(14, Math.round(v * 14))]!;
    const angle = i * 2.4 + 0.7;
    const long = (0.25 - 0.1 * v) * (0.85 + 0.3 * random());
    const lift = 0.2 + 0.55 * random();
    const ahead = at(Math.cos(angle), 0, Math.sin(angle));
    const across = at(-Math.sin(angle), 0, Math.cos(angle));
    const rows = Array.from({ length: 6 }, (_, k) => {
      const u = k / 5;
      const middle = root
        .clone()
        .addScaledVector(ahead, long * u * (1 - 0.3 * droop * u))
        .add(at(0, long * ((0.2 + lift) * u * (1 - droop) - (0.25 + droop) * u * u), 0));
      // A stalk first, then a leaf with teeth.
      const half = u < 0.25 ? 0.004 : 0.074 * Math.sin(((u - 0.2) / 0.8) * Math.PI) ** 0.7 + 0.003;
      return [-1, 0, 1].map((lane) =>
        middle
          .clone()
          .addScaledVector(across, half * lane)
          .add(at(0, -0.012 * Math.abs(lane), 0)),
      );
    });
    const color = blend(PALETTE.leafDark, PALETTE.leaf, 0.2 + 0.7 * random());
    parts.add('room', gridSurface(rows), (_p, _n, index) =>
      shade(color, index % 3 === 1 ? 1.2 : 1),
    );
  }
  // Clusters hang toward the room and the glass.
  for (const [i, v] of [0.2, 0.42, 0.63].entries()) {
    const root = vine[Math.round(v * 14)]!;
    const side = i % 2 ? -1 : 1;
    for (let k = 0; k < 3; k += 1) {
      const r = 0.027 - 0.003 * i;
      parts.add(
        'room',
        new SphereGeometry(r, 12, 9).translate(
          root.x + side * (0.075 + 0.02 * k),
          root.y - 0.05 - 0.045 * k,
          root.z + 0.08 + 0.018 * (k % 2),
        ),
        i === 2
          ? blend(PALETTE.leaf, PALETTE.accent, 0.45)
          : blend(PALETTE.wool, PALETTE.clay, 0.15 * k),
      );
    }
  }
}

/** The reed of the roof grows in every house as well: straight stems, each with a crown of threads. */
export function addPapyrus(
  parts: PartBin,
  foot: Vector3,
  weight: Weight,
  high: number,
  random: () => number,
): void {
  const { x, y, z } = foot;
  pot(parts, foot, 0.19, 0.3, FIRED);
  const soil = y + 0.27;
  parts.add(
    'room',
    turned(
      [
        [0.165, 0],
        [0.01, 0.01],
      ],
      [x, soil, z],
      16,
    ),
    PALETTE.woodDark,
  );
  const stems = [9, 11, 13][weight]!;
  const rays = 13;
  for (let i = 0; i < stems; i += 1) {
    const angle = i * 2.4;
    const own = high * (0.52 + 0.48 * ((i * 0.618 + 0.35) % 1));
    const lean = (0.09 + 0.11 * (i / stems)) * (0.8 + 0.4 * random());
    const [c, s] = [Math.cos(angle), Math.sin(angle) * 0.7];
    const stem = Array.from({ length: 6 }, (_, k) => {
      const u = k / 5;
      const out = 0.05 + lean * u * u;
      return at(x + c * out, soil + own * u, z + s * out);
    });
    const green = blend(PALETTE.leafDark, PALETTE.leaf, 0.35 + 0.5 * random());
    parts.add('room', rope(stem, 0.0065 + weight * 0.0025, 5), green);
    const top = stem.at(-1)!;
    const long = [0.17, 0.145, 0.11][weight]!;
    for (let k = 0; k < rays; k += 1) {
      const turn = (k / rays) * Math.PI * 2 + i;
      const [rc, rs] = [Math.cos(turn), Math.sin(turn)];
      const lift = 0.35 + 0.35 * (k % 3) - weight * 0.12;
      const path = [0, 0.5, 1].map((u) =>
        top
          .clone()
          .add(at(rc * long * u, long * (lift * u - (0.35 + 0.3 * weight) * u * u), rs * long * u)),
      );
      parts.add(
        'room',
        rope(path, (t) => 0.0045 * (1 - 0.6 * t), 3),
        shade(green, 1.15),
      );
    }
  }
}

/**
 * A basket that somebody is in the middle of. Everything here begins as one: roofs, chairs, screens.
 * Long fine canes stand by themselves where they weigh little; elsewhere one coils a low, thick one.
 */
export function addWeaving(parts: PartBin, center: Vector3, weight: Weight, tone: Color): void {
  const { x, y, z } = center;
  const [woven, ribs, count, radius] = (
    [
      [0.17, 0.5, 15, 0.125],
      [0.13, 0.33, 15, 0.14],
      [0.1, 0.15, 13, 0.165],
    ] as const
  )[weight];
  const wide = (v: number): number => radius * (0.8 + 0.42 * v ** 0.8);
  const point = (angle: number, up: number, away = 0): Vector3 => {
    const r = wide(up / ribs) + away;
    return at(x + Math.cos(angle) * r, y + up, z + Math.sin(angle) * r);
  };
  parts.add(
    'room',
    turned(
      [
        [radius * 0.86, 0.004],
        [0.004, 0.014],
      ],
      [x, y, z],
      20,
    ),
    shade(REED, 0.7),
  );
  const coil = [0.017, 0.019, 0.028][weight]!;
  const turns = Math.round(woven / coil);
  for (let t = 0; t < turns; t += 1) {
    const ring = Array.from({ length: 30 }, (_, i) =>
      point((i / 30) * Math.PI * 2, coil * (t + 0.5), i % 2 === t % 2 ? 0.006 : -0.004),
    );
    parts.add(
      'room',
      rope(ring, coil * 0.56, 5, true),
      t % 4 === 2 ? tone : t % 2 ? REED : REED_NEW,
    );
  }
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2;
    const own = ribs * (0.92 + 0.1 * Math.sin(i * 2.7));
    const path = [0.3, 0.6, 0.85, 1].map((v) =>
      point(angle, own * v, 0.012 * Math.sin(i * 1.7) * v),
    );
    parts.add('room', rope(path, [0.004, 0.0055, 0.009][weight]!, 5), shade(CANE, 1.12));
  }
  // The strand in hand, and more of them soaked soft in a dish.
  const loose = [0, 0.2, 0.4, 0.6, 0.8, 1].map((u) =>
    at(
      x + lerp(radius, 0.42, u),
      y + 0.01 + 0.07 * Math.sin(u * Math.PI) * (1 - weight * 0.35),
      z + 0.1 + 0.12 * Math.sin(u * 4),
    ),
  );
  parts.add('room', rope(loose, 0.005, 5), REED_NEW);
  for (let i = 0; i < 7; i += 1)
    parts.add(
      'room',
      rod(
        at(x - 0.6, y + 0.012 + 0.009 * (i % 3), z + 0.05 + i * 0.016),
        at(x - 0.2, y + 0.012 + 0.009 * ((i + 1) % 3), z + 0.17 + i * 0.01),
        0.006,
        5,
      ),
      shade(i % 2 ? REED_NEW : CANE, 1.05),
    );
}

/** Reed, herbs, and seed heads hang head down to dry, tied with one turn of cord. */
export function addDryBundle(
  parts: PartBin,
  hook: Vector3,
  long: number,
  thick: number,
  color: Color,
): void {
  parts.add('room', rod(hook, hook.clone().add(at(0, -0.05, 0)), 0.003, 4), CORD);
  parts.add(
    'room',
    turned(
      [
        [thick * 0.42, -0.045],
        [thick * 0.3, -0.045 - long * 0.18],
        [thick * 0.75, -0.045 - long * 0.62],
        [thick, -0.045 - long * 0.9],
        [thick * 0.72, -0.045 - long],
        [0.004, -0.045 - long * 0.96],
      ],
      hook.toArray(),
      9,
    ),
    (p) => shade(color, 0.84 + 0.3 * Math.abs(Math.sin(p.x * 160 + p.z * 90))),
  );
  lashing(
    parts,
    'room',
    hook.clone().add(at(0, -0.045 - long * 0.18, 0)),
    at(0, 1, 0),
    thick * 0.3,
    CORD,
    2,
  );
}

/** A bowl of plain fired clay, as deep as a hand. */
export function bowl(parts: PartBin, foot: Vector3, radius: number, color: Color): void {
  const r = radius;
  parts.add(
    'room',
    turned(
      [
        [r * 0.45, 0],
        [r * 0.8, r * 0.2],
        [r, r * 0.58],
        [r * 0.94, r * 0.58],
        [r * 0.7, r * 0.22],
      ],
      foot.toArray(),
      20,
    ),
    color,
  );
}

/** Color tries for the roof: pressed tiles as big as a hand, from one pit after the other. */
export function addTileTries(parts: PartBin, foot: Vector3, tones: readonly Color[]): void {
  for (const [i, tone] of tones.entries())
    parts.add(
      'room',
      softBox(
        [0.1, 0.14, 0.018],
        [foot.x + i * 0.122, foot.y + 0.069, foot.z],
        0.005,
        [-0.16, 0, 0],
      ),
      tone,
    );
}
