/** The way of a slider: which value stands where, on an even scale or in orders of magnitude. */

export interface Range {
  readonly minimum: number;
  readonly maximum: number;
  readonly logarithmic?: boolean;
  readonly whole?: boolean;
}

export interface Scale {
  /** Where a value stands, from 0 to 1. */
  readonly shareOf: (value: number) => number;
  /** The value at a place, with as many digits as a hand can tell apart. */
  readonly valueAt: (share: number) => number;
}

export function scaleOf({ minimum, maximum, logarithmic, whole }: Range): Scale {
  // Orders of magnitude need a lowest value, so the first step of the control stands for zero.
  const lowest = minimum > 0 ? minimum : maximum * 1e-6;
  return {
    shareOf: (value) => {
      if (!logarithmic) return (value - minimum) / (maximum - minimum);
      return value <= lowest ? 0 : Math.log(value / lowest) / Math.log(maximum / lowest);
    },
    valueAt: (share) => {
      let value: number;
      if (!logarithmic) value = minimum + share * (maximum - minimum);
      else if (share <= 0) value = minimum;
      else value = lowest * Math.pow(maximum / lowest, share);
      return whole ? Math.round(value) : Number(value.toPrecision(3));
    },
  };
}
