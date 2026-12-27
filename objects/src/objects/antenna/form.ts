import { Vector3 } from 'three';
import type { Footing } from '../../contract';
import type { Spot } from '../../kit/soft-parts';

const RADIAN = Math.PI / 180;

/**
 * Everything is built along one line and then turned toward the sun: z runs from the mast to the
 * crate, x across the sails. Seen from the front, the line shows its whole sweep.
 */
export const TURN = -25 * RADIAN;

export const SAIL_COUNT = 4;
/** Half of the width across the tubes, at the crate and at the head. One long sail, cut in four. */
const HALF_WIDTH = { low: 1.2, high: 0.52 };
/**
 * The sails grow toward the crate in both directions, so that the chain reads as one sail that opens
 * out: each is this much longer than the one above it. The longest still fits on the lid.
 */
const GROWTH = 1.13;
/** Between two frames, where the hinges sit. */
export const JOINT_GAP = 0.07;
/** The tube a frame is bent from, and the bend in its corners. */
export const TUBE = { radius: 0.025, bend: 0.17 };

export const CRATE = { width: 2.5, height: 0.96, depth: 1.86, radius: 0.22, lift: 0.13 };
/** The shallow tray on the lid that the sails traveled in. `rise` is the height of its rim. */
export const TRAY = { width: 2.02, rise: 0.075, rim: 0.05, front: 0.055, floor: 0.012 };
/** Height of the lowest hinge above the lid. */
const HINGE_RISE = 0.135;

/** From one folded frame to the next. */
export const FOLD_PITCH = 0.064;

/** Half of the angle that the line turns through between the crate and the head of the mast. */
const HALF_BEND = 31 * RADIAN;
const MAST = { footZ: -0.28, footY: 0.2, length: 7.05, lean: 25 * RADIAN };

export interface MastSpot {
  point: Vector3;
  /** Up along the mast. */
  along: Vector3;
  /** Out of the face that looks at the sails. */
  front: Vector3;
}

/** A place on a sail: across from its middle, along from its lower edge, and above the skin. */
export type SailSpace = (across: number, along: number, above?: number) => Vector3;

export interface Sail {
  index: number;
  start: number;
  length: number;
  /** From the middle to the axis of the side tube. */
  half: (along: number) => number;
  /** How far the cloth stands out of its frame. */
  belly: number;
  at: SailSpace;
  normal: (along: number) => Vector3;
}

export class AntennaForm {
  readonly sails: Sail[];
  readonly folded: Sail[];
  readonly arcLength: number;
  readonly panels: number;
  /** Where the lowest frame is hinged to the crate. */
  readonly hinge: Vector3;
  readonly crateCenter: Vector3;
  /** Both guys and both hold-downs share two anchors. */
  readonly anchors: readonly [Vector3, Vector3];
  private readonly radius: number;
  private readonly startAngle: number;

  constructor(
    readonly footing: Footing,
    options: { panels: number; tiltDegrees: number },
  ) {
    this.panels = Math.round(options.panels);
    const tilt = options.tiltDegrees * RADIAN;
    const head = this.mast(0.925).point;
    const top = { y: head.y - 0.06, z: head.z + 0.34 };
    const lowY = CRATE.lift + CRATE.height + HINGE_RISE;
    // A steeper line brings the crate nearer to the mast; mast and frames stay the same.
    const chord = (top.y - lowY) / Math.sin(tilt);
    this.hinge = new Vector3(0, lowY, top.z + chord * Math.cos(tilt));
    this.radius = chord / (2 * Math.sin(HALF_BEND));
    this.startAngle = tilt - HALF_BEND;
    this.arcLength = this.radius * HALF_BEND * 2;
    this.crateCenter = new Vector3(
      0,
      CRATE.lift + CRATE.height / 2,
      this.hinge.z + CRATE.depth / 2 - 0.05,
    );
    const first = 0.1;
    const bridle = 0.6;
    const cloth = this.arcLength - first - bridle - JOINT_GAP * (SAIL_COUNT - 1);
    const shares = Array.from({ length: SAIL_COUNT }, (_, i) => GROWTH ** -i);
    const longest = cloth / shares.reduce((sum, share) => sum + share, 0);
    const all: Sail[] = [];
    let start = first;
    for (const [index, share] of shares.entries()) {
      const from = start;
      const length = longest * share;
      all.push({
        index,
        start: from,
        length,
        half: (along) => this.halfWidth(from + along),
        belly: 0.05 + 0.02 * this.halfWidth(from + length / 2),
        at: (across, along, above = 0) => this.line(from + along, across, above).point,
        normal: (along) => this.line(from + along).normal,
      });
      start += length + JOINT_GAP;
    }
    // Hoisted from the crate, so the first one out hangs highest.
    const waiting = SAIL_COUNT - this.panels;
    this.sails = all.slice(waiting);
    // What is not hoisted lies folded on the tray, face down, as it traveled.
    const bed = CRATE.lift + CRATE.height + TRAY.rise + TUBE.radius;
    const rear = this.hinge.z + 0.03;
    this.folded = all.slice(0, waiting).map((sail, layer) => ({
      ...sail,
      belly: 0.012,
      at: (across: number, along: number, above = 0) =>
        new Vector3(across, bed + layer * FOLD_PITCH - above, rear + along),
      normal: () => new Vector3(0, -1, 0),
    }));
    this.anchors = [new Vector3(-1.95, 0, -4.15), new Vector3(1.95, 0, -4.15)];
  }

  /** Both edges of the whole chain run in one line from the crate to the head. */
  halfWidth(arc: number): number {
    return HALF_WIDTH.low + (HALF_WIDTH.high - HALF_WIDTH.low) * (arc / this.arcLength);
  }

  /** The one gesture: an even curve from the lid of the crate to the head of the mast. */
  line(arc: number, across = 0, above = 0): Spot & { along: Vector3 } {
    const angle = this.startAngle + arc / this.radius;
    const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
    const normal = new Vector3(0, cos, sin);
    const point = new Vector3(
      across,
      this.hinge.y + this.radius * (Math.cos(this.startAngle) - cos),
      this.hinge.z - this.radius * (sin - Math.sin(this.startAngle)),
    ).addScaledVector(normal, above);
    return { point, normal, along: new Vector3(0, sin, -cos) };
  }

  /**
   * The mast leans away from the sails that pull on it and bends upright under that pull. Its last
   * piece is plumb, because the mount above turns around a vertical axis.
   */
  mast(share: number): MastSpot {
    const steps = 40;
    const point = new Vector3(0, MAST.footY, MAST.footZ);
    const leanAt = (t: number): number => MAST.lean * (1 - Math.min(1, t / 0.9) ** 1.7);
    for (let i = 0; i < steps; i += 1) {
      const lean = leanAt(((i + 0.5) / steps) * share);
      const step = (MAST.length * share) / steps;
      point.y += Math.cos(lean) * step;
      point.z -= Math.sin(lean) * step;
    }
    const lean = leanAt(share);
    return {
      point,
      along: new Vector3(0, Math.cos(lean), -Math.sin(lean)),
      front: new Vector3(0, Math.sin(lean), Math.cos(lean)),
    };
  }
}
