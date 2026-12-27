export interface EndsOptions {
  /** Length of the straight part, in meters. */
  straight: number;
  /** How far a round end reaches beyond it, and how long the way over that end is. */
  cap: number;
  turn: number;
  /** 2 makes the end a true round, and more makes it fuller. */
  power?: number;
}

/**
 * A long hall whose section shrinks to a point at its end. Places are given as the way over the
 * skin from where the straight part begins, so that straps on the round end keep their distance.
 */
export class RoundEnd {
  readonly wayMeters: number;

  constructor(private readonly options: EndsOptions) {
    this.wayMeters = options.straight + options.turn;
  }

  /** How far around the end a way leads: 0 where it begins, 1 at its last point. */
  private around(way: number): number {
    const { straight, turn } = this.options;
    return Math.sin((Math.min(1, Math.max(0, way - straight) / turn) * Math.PI) / 2);
  }

  /** Distance along the axis of the hall. */
  distanceAt(way: number): number {
    const { straight, cap } = this.options;
    return Math.min(way, straight) + cap * this.around(way);
  }

  /** The way over the skin to a distance along the axis. */
  wayTo(distance: number): number {
    const { straight, cap, turn } = this.options;
    if (distance <= straight) return distance;
    return straight + (Math.asin(Math.min(1, (distance - straight) / cap)) / (Math.PI / 2)) * turn;
  }

  /** Size of the section, as a share of the section in the straight part. */
  sizeAt(way: number, power = this.options.power ?? 2.5): number {
    return Math.max(0, 1 - this.around(way) ** power) ** (1 / power);
  }
}

/** A hall with two round ends: `t` runs from the left end to the right end. */
export class LongHall {
  private readonly end: RoundEnd;

  /** `straight` counts from the middle here. */
  constructor(
    readonly middle: number,
    options: EndsOptions,
  ) {
    this.end = new RoundEnd(options);
  }

  placeOf(x: number): number {
    const way = this.end.wayTo(Math.abs(x - this.middle));
    return 0.5 + (Math.sign(x - this.middle) * way) / (2 * this.end.wayMeters);
  }

  acrossAt(t: number): number {
    const way = (t * 2 - 1) * this.end.wayMeters;
    return this.middle + Math.sign(way) * this.end.distanceAt(Math.abs(way));
  }

  sizeAt(x: number): number {
    return this.end.sizeAt(this.end.wayTo(Math.abs(x - this.middle)));
  }
}
