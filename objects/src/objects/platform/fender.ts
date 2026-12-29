import { CatmullRomCurve3, Vector3 } from 'three';
import { stud } from '../../kit/hard-space';
import { PALETTE, shade } from '../../kit/palette';
import { gridSurface, orientOutward, type PartBin, rope } from '../../kit/shapes';
import { deltaRing, type Spot, stitches } from '../../kit/soft-parts';
import { cutBox, tape } from './form';

/** Outline of the filled bag, [height below the ring, radius]: it is heavy, so it hangs pear-shaped. */
const OUTLINE = [
  [0, 0.05],
  [0.05, 0.058],
  [0.12, 0.13],
  [0.26, 0.205],
  [0.5, 0.258],
  [0.78, 0.285],
  [1.0, 0.272],
  [1.13, 0.21],
  [1.19, 0.11],
  [1.2, 0.001],
] as const;
const SIDES = 26;

/** A sewn bag at each side of the gate, where a ship leans against the deck. */
export function addFender(parts: PartBin, x: number, wall: number, seed: number): void {
  const top = -0.36;
  const curve = new CatmullRomCurve3(OUTLINE.map(([y, r]) => new Vector3(r, y, 0)));
  const rings = curve.getPoints(15);
  const axis = wall + 0.27;
  const at = (ring: number, angle: number, lift = 0): Spot => {
    const { x: r, y } = rings[ring]!;
    // The mouth is gathered in pleats, and the bag lies flat where it leans on the deck.
    const pleat = 1 + 0.09 * Math.exp(-(((y - 0.12) / 0.11) ** 2)) * Math.sin(angle * 9 + seed);
    const sag = 0.012 * Math.sin(angle * 2 + seed) * Math.sin((y / 1.2) * Math.PI);
    const reach = Math.max(0.001, r * pleat + sag * (r / 0.28) + lift);
    const normal = new Vector3(Math.sin(angle), 0, Math.cos(angle));
    const point = normal
      .clone()
      .multiplyScalar(reach)
      .add(new Vector3(x, top - y, axis));
    point.z = Math.max(point.z, wall + 0.012);
    return { point, normal };
  };
  const rows = rings.map((_, ring) =>
    Array.from({ length: SIDES }, (_, i) => at(ring, (i / SIDES) * Math.PI * 2).point),
  );
  parts.add('canvas', orientOutward(gridSurface(rows, { closed: true })), (position) =>
    // Ships rub the lower half dark.
    shade(PALETTE.ballast, 1.04 - 0.2 * Math.max(0, (top - position.y - 0.5) / 0.7)),
  );
  const paint = shade(PALETTE.webbing, 1.1);
  // Two sheets, joined by a cord that runs down both sides and under the bag.
  for (const angle of [Math.PI / 2, -Math.PI / 2])
    parts.add(
      'canvas',
      rope(
        rings.slice(2).map((_, i) => at(i + 2, angle, 0.002).point),
        0.012,
        5,
      ),
      paint,
    );
  for (const ring of [6, 11]) {
    const belt = Array.from({ length: 41 }, (_, i) => at(ring, (i / 40) * Math.PI * 2, 0.001));
    parts.add('canvas', tape(belt, 0.055, 0.009), PALETTE.webbing);
    const front = belt.slice(0, 11).concat(belt.slice(30, 40));
    for (const half of [front.slice(0, 11), front.slice(11)])
      stitches(
        parts,
        half.map(({ point, normal }) => ({
          point: point.clone().addScaledVector(normal, 0.0095),
          normal,
        })),
        { lengthMeters: 0.02, spacingMeters: 0.045 },
      );
  }
  // A whipped cord closes the mouth.
  const cord = Array.from({ length: 37 }, (_, i) => {
    const angle = (i / 9) * Math.PI * 2;
    return new Vector3(
      x + Math.sin(angle) * 0.066,
      top - 0.022 - (i / 36) * 0.05,
      axis + Math.cos(angle) * 0.066,
    );
  });
  parts.add('canvas', rope(cord, 0.009, 4), PALETTE.rope);

  // It hangs in a ring from a plate, so that it gives way with a ship instead of tearing off.
  const plate = new Vector3(x, -0.035, wall);
  parts.add('hard', cutBox([0.24, 0.13, 0.024], plate.toArray(), 0.006), PALETTE.fitting);
  for (const dx of [-0.085, 0.085])
    parts.add(
      'fittings',
      stud(plate.clone().add(new Vector3(dx, 0, 0.012)), new Vector3(0, 0, 1), 0.02, 0.016, 6),
      PALETTE.steel,
    );
  const foot = new Vector3(x, -0.06, wall + 0.05);
  parts.add(
    'fittings',
    cutBox([0.03, 0.07, 0.09], [x, -0.05, wall + 0.045], 0.0057),
    PALETTE.steel,
  );
  const neck = new Vector3(x, top, axis);
  const ring = deltaRing(parts, {
    foot,
    pull: neck.clone().sub(foot),
    across: new Vector3(1, 0, 0),
    strapWidth: 0.075,
    heightMeters: 0.1,
    wireRadius: 0.0115,
    detail: 0.5,
  });
  const down = neck.clone().sub(ring.center).normalize();
  const out = new Vector3(1, 0, 0).cross(down).normalize();
  if (out.z < 0) out.negate();
  const r = ring.wireRadius + 0.002;
  const web: Spot[] = [
    {
      point: neck
        .clone()
        .addScaledVector(out, 0.03)
        .setY(top - 0.09),
      normal: out,
    },
    { point: neck.clone().addScaledVector(out, 0.03), normal: out },
    ...Array.from({ length: 9 }, (_, i) => {
      const angle = (i / 8) * Math.PI;
      const normal = out
        .clone()
        .multiplyScalar(Math.cos(angle))
        .addScaledVector(down, -Math.sin(angle));
      return { point: ring.center.clone().addScaledVector(normal, r), normal };
    }),
    { point: neck.clone().addScaledVector(out, -0.03), normal: out.clone().negate() },
    {
      point: neck
        .clone()
        .addScaledVector(out, -0.03)
        .setY(top - 0.09),
      normal: out.clone().negate(),
    },
  ];
  parts.add('canvas', tape(web, 0.07, 0.009), PALETTE.webbing);
}
