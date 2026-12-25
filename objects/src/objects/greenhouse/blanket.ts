import { Vector3 } from 'three';
import { PALETTE, shade } from '../../kit/palette';
import { button, gridSurface, lerp, type PartBin, rod, rope } from '../../kit/shapes';
import { type Spot, stitches } from '../../kit/soft-parts';
import { chest } from './beam';
import { BAY_METERS, type Hull, NECK_METERS } from './form';
import type { LitCloth } from './lit-cloth';
import { tape } from './tape';

/** The blanket hangs from a batten just below the lacing, and ends on top of the bags. */
const TOP = 0.86;
const BOTTOM = 0.14;
/** It lies on the crowns of the cushions. */
const LIFT_METERS = 0.112;
const CORE_METERS = 0.045;
const THICKNESS_METERS = 0.032;
const CHANNEL_METERS = 0.36;
const ROW_METERS = 0.12;

/**
 * The night blanket. One turns its roller from the far end, so that end leads and the roll lies
 * aslant: this is the one line of the object. What is still rolled up makes the roll thicker.
 */
export class Blanket {
  readonly from = NECK_METERS + 0.02;
  readonly to: number;
  private readonly fullMeters: number;

  constructor(
    private readonly hull: Hull,
    private readonly drawn: number,
    private readonly wear: number,
  ) {
    this.to = hull.length - 0.1;
    this.fullMeters = (TOP - BOTTOM) * hull.arcMeters(1);
  }

  /** Meters of blanket that lie on the film at one place. */
  private outAt(a: number): number {
    const along = (a - this.from) / (this.to - this.from);
    return this.fullMeters * Math.max(0, this.drawn) ** lerp(2.6, 0.5, along);
  }

  private shareAt(meters: number): number {
    return TOP - meters / this.hull.arcMeters(1);
  }

  private radiusAt(a: number): number {
    const rolled = this.fullMeters - this.outAt(a);
    return Math.sqrt(CORE_METERS ** 2 + (rolled * THICKNESS_METERS) / Math.PI);
  }

  /** The axis of the roll. */
  axis(a: number): Spot & { radius: number } {
    const radius = this.radiusAt(a);
    const { point, normal } = this.hull.base(a, this.shareAt(this.outAt(a)), 1);
    return { point: point.addScaledVector(normal, LIFT_METERS + radius), normal, radius };
  }

  private sheet(a: number, meters: number): Vector3 {
    const { point, normal } = this.hull.base(a, this.shareAt(meters), 1);
    const across = Math.abs(Math.sin((meters / CHANNEL_METERS) * Math.PI)) ** 0.55;
    const along = Math.abs(Math.sin(((a - NECK_METERS) / BAY_METERS) * Math.PI)) ** 0.3;
    const toRoll = Math.min(1, (this.outAt(a) - meters) / 0.12);
    const puff = 0.07 * across * along * Math.max(0, toRoll);
    return point.addScaledVector(normal, LIFT_METERS + puff);
  }

  add(parts: PartBin, cloth: LitCloth): void {
    this.addSheet(parts, cloth);
    this.addRoll(parts);
    this.addCords(parts);
    this.addCrank(parts);
    if (this.wear > 0.15) this.addPatch(parts);
  }

  private addSheet(parts: PartBin, cloth: LitCloth): void {
    const count = Math.round(((this.to - this.from) / BAY_METERS) * 4);
    const columns = Array.from({ length: count + 1 }, (_, i) =>
      lerp(this.from, this.to, i / count),
    );
    const reach = columns.map((a) => this.outAt(a));
    const longest = Math.max(...reach);
    const rowCount = Math.ceil(longest / ROW_METERS);
    const rows = Array.from({ length: rowCount + 1 }, (_, r) =>
      columns.map((a) => this.sheet(a, Math.min(r * ROW_METERS, this.outAt(a)))),
    );
    const seam = (row: number): number => {
      const meters = row * ROW_METERS;
      return Math.exp(-Math.abs(Math.sin((meters / CHANNEL_METERS) * Math.PI)) * 5);
    };
    // Dust stays in the seams, and by night the lamps shine through them.
    cloth.add(
      rows,
      (row) => shade(PALETTE.canvas, 0.96 - 0.36 * seam(row)),
      (row) => lerp(0.16, 0.4, seam(row)),
      { keep: (row, column) => row * ROW_METERS < Math.max(reach[column]!, reach[column + 1]!) },
    );
    for (const a of [this.from, this.to]) {
      const edge = Array.from({ length: 18 }, (_, i) => this.sheet(a, (i / 17) * this.outAt(a)));
      if (this.outAt(a) > 0.1) parts.add('canvas', rope(edge, 0.021, 5), PALETTE.rope);
    }
    const batten = [this.from - 0.03, this.to + 0.03].map((a) => {
      const { point, normal } = this.hull.base(a, TOP + 0.006, 1);
      return point.addScaledVector(normal, LIFT_METERS + 0.012);
    });
    parts.add('hard', rod(batten[0]!, batten[1]!, 0.026, 8), PALETTE.shellDark);
  }

  /** One repair, sewn on where the quilt is let down most often, and only if it lies open. */
  private addPatch(parts: PartBin): void {
    const [a, m, wide, high] = [this.to - 1.42, 0.45, 0.34, 0.26];
    if (this.outAt(a) < m + high + 0.1) return;
    const { normal } = this.hull.base(a, this.shareAt(m + high / 2), 1);
    const steps = [0, 0.001, 0.2, 0.4, 0.6, 0.8, 0.999, 1];
    const at = (u: number, v: number, lift: number): Vector3 =>
      this.sheet(a + u * wide, m + v * high).addScaledVector(normal, lift);
    const rows = steps.map((v) =>
      steps.map((u) => at(u, v, Math.min(u, v, 1 - u, 1 - v) <= 0 ? -0.004 : 0.008)),
    );
    parts.add('canvas', gridSurface(rows), shade(PALETTE.ballast, 0.93));
    const corners = [
      [0.07, 0.08],
      [0.93, 0.08],
      [0.93, 0.92],
      [0.07, 0.92],
      [0.07, 0.08],
    ] as const;
    const thread = corners.slice(1).flatMap(([u, v], i) =>
      Array.from({ length: 8 }, (_, step) => {
        const [fromU, fromV] = corners[i]!;
        return { point: at(lerp(fromU, u, step / 8), lerp(fromV, v, step / 8), 0.0095), normal };
      }),
    );
    stitches(parts, [...thread, thread[0]!]);
  }

  private addRoll(parts: PartBin): void {
    const steps = this.hull.bays * 2;
    const around = 8;
    const places = Array.from({ length: steps + 1 }, (_, i) => lerp(this.from, this.to, i / steps));
    const ring = (a: number, scale = 1, push = 0): Vector3[] => {
      const { point, normal, radius } = this.axis(a);
      const side = new Vector3(1, 0, 0).cross(normal);
      const bay = (a - NECK_METERS) / BAY_METERS;
      const toCord = Math.abs(bay - Math.round(bay)) * BAY_METERS;
      const pinch = 1 - 0.1 * Math.exp(-((toCord / 0.07) ** 2));
      return Array.from({ length: around }, (_, i) => {
        // Three channels of the quilt show around the roll, with a sunken seam between them.
        const angle = (i / around) * Math.PI * 2 + 0.35;
        const channel = Math.abs(Math.sin((i / around) * Math.PI * 3)) ** 0.5;
        const quilted = 0.026 * channel - 0.016 + 0.004 * Math.sin(a * 9 + angle * 2);
        const r = (radius * pinch + quilted) * scale;
        return point
          .clone()
          .addScaledVector(normal, Math.cos(angle) * r)
          .addScaledVector(side, Math.sin(angle) * r)
          .add(new Vector3(push, 0, 0));
      });
    };
    // Each end closes over a round edge: a roll of quilt has no sharp rim.
    const rows = [
      ring(this.from, 0.8, 0.022),
      ring(this.from, 0.93, 0.016),
      ...places.map((a) => ring(a)),
      ring(this.to, 0.93, -0.016),
      ring(this.to, 0.8, -0.022),
    ];
    parts.add('canvas', gridSurface(rows, { closed: true, flip: true }), (_p, _n, index) => {
      // The seams of the channels show as soft lines along the roll.
      const seam = 1 - Math.abs(Math.sin(((index % around) / around) * Math.PI * 3));
      return shade(PALETTE.canvas, 0.98 - 0.2 * seam ** 4);
    });
    for (const [a, out] of [
      [this.from, 1],
      [this.to, -1],
    ] as const)
      this.addRollEnd(parts, a, out);
  }

  /** The cut end shows the layers of the quilt around the steel core. */
  private addRollEnd(parts: PartBin, a: number, out: 1 | -1): void {
    const { point, normal, radius } = this.axis(a);
    const face = point.clone().add(new Vector3(out * 0.016, 0, 0));
    const side = new Vector3(1, 0, 0).cross(normal);
    parts.add(
      'canvas',
      button(
        face.clone().add(new Vector3(-out * 0.012, 0, 0)),
        new Vector3(out, 0, 0),
        radius * 0.9,
        0.012,
        14,
      ),
      shade(PALETTE.canvasSoil, 0.72),
    );
    const turns = Math.max(1, Math.floor((radius - CORE_METERS) / (THICKNESS_METERS * 2)));
    for (let i = 0; i < turns; i += 1) {
      const r = lerp(CORE_METERS + 0.02, radius * 0.86, i / turns);
      const ring = [r, r + 0.03].map((away) =>
        Array.from({ length: 16 }, (_, step) => {
          const angle = (step / 16) * Math.PI * 2;
          return face
            .clone()
            .addScaledVector(normal, Math.cos(angle) * away)
            .addScaledVector(side, Math.sin(angle) * away);
        }),
      );
      parts.add('canvas', gridSurface(ring, { closed: true }), shade(PALETTE.canvas, 0.96));
    }
    parts.add(
      'fittings',
      rod(point, point.clone().add(new Vector3(out * 0.12, 0, 0)), 0.024, 8),
      PALETTE.steel,
    );
  }

  /** One cord in every strap line holds the roll and lets it down. */
  private addCords(parts: PartBin): void {
    // At the first strap the roll ends, and its core is held by the batten itself.
    const places = this.hull.straps.slice(1, -1);
    for (const a of places) {
      const out = this.outAt(a);
      const path: Spot[] = [];
      const steps = Math.max(2, Math.round(out / 0.12));
      for (let i = 0; i < steps; i += 1) {
        const m = (i / steps) * (out - 0.03);
        const { normal } = this.hull.base(a, this.shareAt(m), 1);
        path.push({ point: this.sheet(a, m).addScaledVector(normal, 0.004), normal });
      }
      const { point, normal, radius } = this.axis(a);
      const side = new Vector3(1, 0, 0).cross(normal).negate();
      // From the sheet it climbs over the roll and runs around its front.
      for (let i = 0; i <= 4; i += 1) {
        const angle = lerp(-1.15, 2.7, i / 4);
        const away = normal
          .clone()
          .multiplyScalar(Math.cos(angle))
          .addScaledVector(side, Math.sin(angle));
        path.push({
          point: point.clone().addScaledVector(away, radius * 0.93 + 0.004),
          normal: away,
        });
      }
      parts.add('canvas', tape(path, 0.06, 0.012), shade(PALETTE.webbing, 0.8));
    }
  }

  /** The crank that rolls it: a gear on the end of the core and a tube down to the hand. */
  private addCrank(parts: PartBin): void {
    const { point } = this.axis(this.to);
    const gear = point.clone().add(new Vector3(-0.17, 0, 0));
    parts.add('hard', chest([0.11, 0.15, 0.15], gear.toArray(), 0.03), PALETTE.fitting);
    const foot = new Vector3(gear.x, 0, 2.72);
    const along = foot.clone().sub(gear).normalize();
    const hand = gear.clone().lerp(foot, (gear.y - 1.12) / gear.y);
    parts.add('fittings', rod(gear, hand, 0.017, 6), PALETTE.steel);
    parts.add('fittings', rod(hand, foot, 0.023, 6), PALETTE.fitting);
    parts.add(
      'hard',
      rod(
        hand.clone().addScaledVector(along, -0.07),
        hand.clone().addScaledVector(along, 0.07),
        0.036,
        8,
      ),
      PALETTE.fitting,
    );
    const arm = hand.clone().add(new Vector3(-0.2, 0, 0));
    parts.add('fittings', rod(hand, arm, 0.013, 6), PALETTE.steel);
    const grip = new Vector3(0, along.z, -along.y).normalize();
    parts.add(
      'hard',
      rope(
        [0.0, 0.004, 0.02, 0.13, 0.146, 0.15].map((m) => arm.clone().addScaledVector(grip, m)),
        (u) => (u < 0.1 || u > 0.9 ? 0.014 : 0.024),
        7,
      ),
      PALETTE.accent,
    );
  }
}
