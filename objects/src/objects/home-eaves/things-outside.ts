import { type Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, orientOutward, place, rod, rope, softBox, turned } from '../../kit/shapes';
import { DEEP, type House } from './form';
import { at } from './things';
import { CANE, CORD, REED_NEW, SAGE, STONE, vary } from './tints';

/**
 * A crate of the ship, dug in below the edge of the roof and filled with stones. Ropes run from its
 * corners to a ring, and from there one tight line goes up to `hook`.
 */
export function ballastCrate(house: House, hook: Vector3, z: number, turn: number): void {
  const { parts, random } = house;
  const [wide, deep, rim] = [0.86, 0.6, 0.44];
  const { x } = hook;
  const corner = (sx: number, sz: number, y: number): Vector3 =>
    at((sx * wide) / 2, 0, (sz * deep) / 2)
      .applyAxisAngle(at(0, 1, 0), turn)
      .add(at(x, y, z));
  parts.add(
    'hard',
    softBox([wide, rim - DEEP, deep], [x, (rim + DEEP) / 2, z], 0.05, [0, turn, 0]),
    SAGE,
  );
  parts.add(
    'hard',
    softBox([wide + 0.05, 0.07, deep + 0.05], [x, rim - 0.03, z], 0.014, [0, turn, 0]),
    PALETTE.shellDark,
  );
  for (const [dx, dz, size] of [
    [-0.24, 0.02, 0.21],
    [0.08, -0.08, 0.24],
    [0.27, 0.1, 0.18],
  ] as const)
    stone(
      house,
      corner((dx * 2) / wide, (dz * 2) / deep, rim + 0.03 + 0.05 * random()),
      size,
      shade(STONE, 0.72),
    );
  const ring = at(x, 1.18, z).lerp(hook, 0.02);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      parts.add('hard', rod(corner(sx, sz, rim - 0.02), ring, 0.016, 5), PALETTE.webbing);
  tightLine(house, hook, ring);
}

/** A rope under tension. The grip that tightens it sits where a hand reaches it. */
export function tightLine({ parts }: House, hook: Vector3, low: Vector3): void {
  parts.add('hard', rod(hook, low, 0.019, 6), PALETTE.webbing);
  const along = (meters: number): Vector3 => low.clone().lerp(hook, meters / low.distanceTo(hook));
  const from = Math.max(0.05, 1.3 - low.y);
  parts.add('hard', rod(along(from), along(from + 0.3), 0.036, 8), PALETTE.accent);
}

/** A round stone, a little different each time. */
export function stone(
  house: House,
  center: Vector3,
  radius: number,
  color: Color = STONE,
  squash = 0.72,
): void {
  const { parts, random } = house;
  const [a, b, c] = [random() * 6, random() * 6, 0.86 + random() * 0.3];
  const rows = Array.from({ length: 8 }, (_, ring) => {
    const tilt = -Math.PI / 2 + (ring / 7) * Math.PI;
    return Array.from({ length: 12 }, (_, i) => {
      const angle = (i / 12) * Math.PI * 2;
      const wide =
        Math.max(0.001, Math.cos(tilt)) *
        radius *
        (1 + 0.09 * Math.sin(angle * 2 + a) + 0.05 * Math.sin(angle * 3 + b));
      return at(
        Math.cos(angle) * wide * c,
        Math.sin(tilt) * radius * squash,
        Math.sin(angle) * wide,
      );
    });
  });
  parts.add(
    'hard',
    place(orientOutward(gridSurface(rows, { closed: true })), center),
    vary(color, 0.14, random),
  );
}

/** A stone in a sling of cord, hanging below a point. */
export function slungStone(house: House, hook: Vector3, drop: number, radius: number): void {
  const { parts } = house;
  const center = hook.clone().add(at(0, -drop, 0));
  stone(house, center, radius, STONE, 0.86);
  parts.add('hard', rod(hook, center.clone().add(at(0, radius * 1.15, 0)), 0.012, 6), CORD);
  for (let i = 0; i < 2; i += 1) {
    const turn = (i * Math.PI) / 2 + 0.4;
    const ring = Array.from({ length: 16 }, (_, k) => {
      const angle = (k / 16) * Math.PI * 2;
      const wide = Math.sin(angle) * radius * 1.12;
      return center
        .clone()
        .add(at(Math.cos(turn) * wide, Math.cos(angle) * radius * 1.02, Math.sin(turn) * wide));
    });
    parts.add('hard', rope(ring, 0.011, 4, true), CORD);
  }
}

/** A fired jar for water, with a wooden lid. On a pole it is a weight, beside a door it is a supply. */
export function waterJar(house: House, foot: Vector3, height: number, color: Color): void {
  const { parts, random } = house;
  const h = height;
  parts.add(
    'hard',
    turned(
      [
        [h * 0.2, 0],
        [h * 0.23, h * 0.02],
        [h * 0.35, h * 0.28],
        [h * 0.39, h * 0.5],
        [h * 0.35, h * 0.72],
        [h * 0.24, h * 0.87],
        [h * 0.22, h * 0.91],
        [h * 0.255, h * 0.965],
        [h * 0.25, h],
        [h * 0.2, h],
        [h * 0.19, h * 0.9],
      ],
      foot.toArray(),
      24,
    ),
    (position) => {
      const v = (position.y - foot.y) / h;
      // The upper third was dipped in pale glaze.
      return v > 0.62 && v < 0.99 ? shade(PALETTE.linen, 0.82) : color;
    },
  );
  parts.add(
    'hard',
    turned(
      [
        [h * 0.21, h * 0.955],
        [h * 0.21, h * 0.99],
        [h * 0.05, h * 1.0],
        [h * 0.045, h * 1.05],
      ],
      foot.toArray(),
      16,
    ),
    vary(PALETTE.woodDark, 0.1, random),
  );
}

export function basket(
  { parts, random }: Pick<House, 'parts' | 'random'>,
  foot: Vector3,
  radius: number,
  height: number,
  group = 'hard',
): void {
  const color = vary(blend(CANE, REED_NEW, 0.4), 0.08, random);
  const rings = 6;
  const rows: Vector3[][] = [];
  for (let r = 0; r <= rings * 2; r += 1) {
    const v = r / (rings * 2);
    rows.push(
      Array.from({ length: 20 }, (_, i) => {
        const angle = (i / 20) * Math.PI * 2;
        const wide =
          radius * (0.78 + 0.26 * Math.sin(v * 2.2)) + (r % 2 ? 0.008 : 0) * (i % 2 ? 1 : 0.4);
        return at(
          foot.x + Math.cos(angle) * wide,
          foot.y + v * height,
          foot.z + Math.sin(angle) * wide,
        );
      }),
    );
  }
  parts.add(group, gridSurface([...rows].reverse(), { closed: true }), color);
  parts.add(
    group,
    turned(
      [
        [radius * 0.9, height * 0.8],
        [radius * 0.2, height * 0.86],
      ],
      foot.toArray(),
      14,
    ),
    shade(color, 0.45),
  );
}
