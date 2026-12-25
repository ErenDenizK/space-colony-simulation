import { Vector3 } from 'three';
import { lerp, type PartBin } from '../../objects/src/kit/shapes';
import { clampRing, type Spot } from '../../objects/src/kit/soft-parts';
import { HELD_METERS } from './skin';

export interface SeatOptions {
  /** Middle of the crate in the elevation. */
  center: readonly [x: number, y: number];
  size: readonly [width: number, height: number];
  radius: number;
  /** Runs down both sides to its foot and leaves out the lower edge. */
  toGround?: boolean;
  /** Where the bar ends when it runs down. By default that is just below the soil. */
  footMeters?: number;
  /** The place on the taut skin behind a point of the elevation. */
  spotAt: (x: number, y: number) => Spot;
  /** Any point on the inner side of the skin. */
  inside: Vector3;
  /** Turns a direction of the elevation into the space of the object, for a wall at the side. */
  turn?: (way: Vector3) => Vector3;
  boltSpacingMeters?: number;
}

/** The bolted bar that grips the skin all around a crate that stands in it. */
export function seat(parts: PartBin, options: SeatOptions): void {
  const { center, size, toGround = false, footMeters = -0.08, spotAt, inside } = options;
  const { boltSpacingMeters = 1.25, turn = (way: Vector3) => way.clone() } = options;
  const gap = 0.055;
  const [cx, cy] = center;
  const half = size[0] / 2 + gap;
  const r = options.radius + gap;
  const top = cy + size[1] / 2 + gap;
  const low = toGround ? footMeters : cy - size[1] / 2 - gap;
  const path: { x: number; y: number; toHard: Vector3 }[] = [];
  const line = (
    from: [number, number],
    to: [number, number],
    steps: number,
    way: Vector3,
  ): void => {
    for (let i = 0; i < steps; i += 1)
      path.push({
        x: lerp(from[0], to[0], i / steps),
        y: lerp(from[1], to[1], i / steps),
        toHard: way,
      });
  };
  const corner = (x: number, y: number, from: number): void => {
    for (let i = 0; i < 6; i += 1) {
      const a = from - (i / 6) * (Math.PI / 2);
      const way = new Vector3(-Math.cos(a), -Math.sin(a), 0);
      path.push({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, toHard: way });
    }
  };
  const side = Math.max(4, Math.round((top - low) * 3));
  const long = Math.max(4, Math.round(half * 2.5));
  const bottom = toGround ? low : low + r;
  line([-half, bottom], [-half, top - r], side, new Vector3(1, 0, 0));
  corner(-half + r, top - r, Math.PI);
  line([-half + r, top], [half - r, top], long, new Vector3(0, -1, 0));
  corner(half - r, top - r, Math.PI / 2);
  line([half, top - r], [half, bottom], side, new Vector3(-1, 0, 0));
  if (toGround) path.push({ x: half, y: bottom, toHard: new Vector3(-1, 0, 0) });
  else {
    corner(half - r, low + r, 0);
    line([half - r, low], [-half + r, low], long, new Vector3(0, 1, 0));
    corner(-half + r, low + r, -Math.PI / 2);
  }
  const spots = path.map(({ x, y, toHard }) => {
    const { point, normal } = spotAt(cx + x, Math.max(0.01, y));
    const way = turn(toHard);
    way.addScaledVector(normal, -way.dot(normal)).normalize();
    return { point: point.setY(y).addScaledVector(normal, HELD_METERS), way };
  });
  clampRing(
    parts,
    spots.map(({ point }) => point),
    {
      toHard: (index) => spots[index]!.way,
      inside,
      closed: !toGround,
      barWidthMeters: 0.075,
      barHeightMeters: 0.05,
      barDepthMeters: 0.1,
      stitched: false,
      boltSpacingMeters,
      boltsAboveMeters: 0.5,
    },
  );
}
