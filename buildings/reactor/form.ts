import { Vector3 } from 'three';
import { lerp } from '../../objects/src/kit/shapes';
import { v } from '../power-kit/plain';

const RADIAN = Math.PI / 180;

/** Nobody goes nearer than this without a reason. */
export const FENCE_METERS = 7.1;
/** The collar of pipes from which all ribs start. */
export const COLLAR = { radius: 0.66, height: 2.5 } as const;
export const RIBS = 15;
/** Half of the opening of the fan. The gap lies in front. */
const HALF_OPEN = 116 * RADIAN;
/** The highest ribs stand behind and to the left. */
const HIGHEST = -34 * RADIAN;
/** The folded sheet begins and ends here, as shares of a rib. The rest is a bare spine. */
export const SHEET = { from: 0.13, to: 0.93 } as const;

const STEPS = 24;

/**
 * The radiator: ribs that spring from one collar and bend outward, like the frill of a lizard that
 * wants to be left alone. `rib` counts from the right front over the back to the left front.
 */
export class Fan {
  /** Points along each rib, by whole number of the rib. */
  private readonly lines: Vector3[][];

  constructor(readonly open: number) {
    this.lines = Array.from({ length: RIBS }, (_, i) => this.line(i));
  }

  /** Direction of a rib seen from above, from the back. */
  private azimuth(rib: number): number {
    return lerp(HALF_OPEN, -HALF_OPEN, rib / (RIBS - 1));
  }

  outward(rib: number): Vector3 {
    const angle = this.azimuth(rib);
    return v(Math.sin(angle), 0, -Math.cos(angle));
  }

  length(rib: number): number {
    const away = Math.abs(this.azimuth(rib) - HIGHEST) / (HALF_OPEN - HIGHEST);
    return lerp(8.6, 4.1, Math.min(1, away) ** 1.3);
  }

  private line(rib: number): Vector3[] {
    const out = this.outward(rib);
    const length = this.length(rib);
    const points = [out.clone().multiplyScalar(COLLAR.radius).setY(COLLAR.height)];
    for (let i = 1; i <= STEPS; i += 1) {
      const s = (i - 0.5) / STEPS;
      // Upright at the collar, and leaning out more and more. Short ribs lean out further.
      const lean = lerp(8, lerp(76, 60, length / 8.6) * this.open, s ** 0.75) * RADIAN;
      points.push(
        points[i - 1]!.clone()
          .addScaledVector(out, (Math.sin(lean) * length) / STEPS)
          .add(v(0, (Math.cos(lean) * length) / STEPS, 0)),
      );
    }
    return points;
  }

  /** A place on a rib, from the collar (0) to its tip (1). */
  rib(index: number, s: number): Vector3 {
    const line = this.lines[index]!;
    const at = Math.min(STEPS - 1e-6, Math.max(0, s * STEPS));
    const i = Math.floor(at);
    return line[i]!.clone().lerp(line[i + 1]!, at - i);
  }

  /** Out of the fan, away from the core, square to a rib. */
  normal(index: number, s: number): Vector3 {
    const along = this.rib(index, Math.min(1, s + 0.03))
      .sub(this.rib(index, Math.max(0, s - 0.03)))
      .normalize();
    const out = this.outward(index);
    return out.addScaledVector(along, -out.dot(along)).normalize();
  }
}
