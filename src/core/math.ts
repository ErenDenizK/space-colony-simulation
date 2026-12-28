/**
 * Mathematical functions that return the same bits in every JavaScript engine.
 *
 * Engines may approximate `Math.sin`, `Math.exp`, `Math.log`, and similar
 * functions differently. IEEE 754 fixes the results of `+`, `-`, `*`, `/`, and
 * `Math.sqrt`, so everything here is built from those alone. Accuracy is about
 * 1e-15 relative, which `test/core/math.test.ts` checks.
 */

export const PI = 3.141592653589793;
export const TAU = 6.283185307179586;
export const DEGREES = PI / 180;

const LN2_HIGH = 0.6931471803691238;
const LN2_LOW = 1.9082149292705877e-10;
const LN2 = 0.6931471805599453;
const SQRT2 = 1.4142135623730951;

const HALF_PI_HIGH = 1.5707963267341256;
const HALF_PI_LOW = 6.077100506506192e-11;

const scratch = new DataView(new ArrayBuffer(8));

/** Every power of two in the range of normal numbers. Doubling is exact, so this holds no error. */
const POWERS_OF_TWO = new Float64Array(2046);
POWERS_OF_TWO[0] = 2.2250738585072014e-308;
for (let i = 1; i < POWERS_OF_TWO.length; i += 1) POWERS_OF_TWO[i] = POWERS_OF_TWO[i - 1]! * 2;

/** Returns 2 to the power of an integer in the range of normal numbers. */
function powerOfTwo(exponent: number): number {
  return POWERS_OF_TWO[exponent + 1022]!;
}

/** Returns e to the power of `x`. */
export function exp(x: number): number {
  if (Number.isNaN(x)) return NaN;
  if (x > 709) return Infinity;
  if (x < -708) return 0;
  const k = Math.round(x / LN2);
  const r = x - k * LN2_HIGH - k * LN2_LOW;
  let term = 1;
  let sum = 1;
  for (let n = 1; n <= 14; n += 1) {
    term *= r / n;
    sum += term;
  }
  return sum * powerOfTwo(k);
}

/** Returns the natural logarithm of `x`. */
export function log(x: number): number {
  if (Number.isNaN(x) || x < 0) return NaN;
  if (x === 0) return -Infinity;
  if (x === Infinity) return Infinity;
  let value = x;
  let exponent = 0;
  if (value < 2.2250738585072014e-308) {
    value *= 18014398509481984;
    exponent -= 54;
  }
  scratch.setFloat64(0, value);
  const high = scratch.getUint32(0);
  exponent += ((high >>> 20) & 0x7ff) - 1023;
  scratch.setUint32(0, (high & 0x000fffff) | 0x3ff00000);
  let mantissa = scratch.getFloat64(0);
  if (mantissa > SQRT2) {
    mantissa /= 2;
    exponent += 1;
  }
  const s = (mantissa - 1) / (mantissa + 1);
  const s2 = s * s;
  let sum = 0;
  for (let n = 21; n >= 1; n -= 2) sum = sum * s2 + 1 / n;
  return exponent * LN2_HIGH + (2 * s * sum + exponent * LN2_LOW);
}

/** Returns `base` to the power of `exponent`, for a base of zero or more. */
export function power(base: number, exponent: number): number {
  if (exponent === 0) return 1;
  if (base === 0) return exponent > 0 ? 0 : Infinity;
  return exp(exponent * log(base));
}

function sineSeries(r: number): number {
  const r2 = r * r;
  let sum = 0;
  for (let n = 19; n >= 3; n -= 2) sum = (sum + 1) * (-r2 / (n * (n - 1)));
  return r + r * sum;
}

function cosineSeries(r: number): number {
  const r2 = r * r;
  let sum = 0;
  for (let n = 20; n >= 2; n -= 2) sum = (sum + 1) * (-r2 / (n * (n - 1)));
  return 1 + sum;
}

/** Returns the sine of an angle in radians. Meant for angles below about 1e6. */
export function sin(x: number): number {
  const k = Math.round(x / (PI / 2));
  const r = x - k * HALF_PI_HIGH - k * HALF_PI_LOW;
  const quadrant = ((k % 4) + 4) % 4;
  if (quadrant === 0) return sineSeries(r);
  if (quadrant === 1) return cosineSeries(r);
  if (quadrant === 2) return -sineSeries(r);
  return -cosineSeries(r);
}

/** Returns the cosine of an angle in radians. Meant for angles below about 1e6. */
export function cos(x: number): number {
  const k = Math.round(x / (PI / 2));
  const r = x - k * HALF_PI_HIGH - k * HALF_PI_LOW;
  const quadrant = ((k % 4) + 4) % 4;
  if (quadrant === 0) return cosineSeries(r);
  if (quadrant === 1) return -sineSeries(r);
  if (quadrant === 2) return -cosineSeries(r);
  return sineSeries(r);
}

/** Returns the arctangent of `x` in radians. */
export function atan(x: number): number {
  if (x < 0) return -atan(-x);
  if (x > 1) return PI / 2 - atan(1 / x);
  // Halving the angle twice brings the argument below 0.2, where the series is short.
  let y = x;
  for (let i = 0; i < 2; i += 1) y /= 1 + Math.sqrt(1 + y * y);
  const y2 = y * y;
  let sum = 0;
  for (let n = 23; n >= 1; n -= 2) sum = 1 / n - y2 * sum;
  return 4 * y * sum;
}

/** Returns the angle of the point (`x`, `y`) in radians, from -PI to PI. */
export function atan2(y: number, x: number): number {
  if (x > 0) return atan(y / x);
  if (x < 0) return y >= 0 ? atan(y / x) + PI : atan(y / x) - PI;
  if (y > 0) return PI / 2;
  if (y < 0) return -PI / 2;
  return 0;
}

/** Returns the arccosine of `x` in radians. Values outside [-1, 1] are clamped. */
export function acos(x: number): number {
  const c = clamp(x, -1, 1);
  return atan2(Math.sqrt((1 - c) * (1 + c)), c);
}

/** Returns the arcsine of `x` in radians. Values outside [-1, 1] are clamped. */
export function asin(x: number): number {
  return PI / 2 - acos(x);
}

/** Length of an arrow with two or three parts. `Math.hypot` differs between engines. */
export function hypot(x: number, y: number, z = 0): number {
  return Math.sqrt(x * x + y * y + z * z);
}

export function squared(x: number): number {
  return x * x;
}

export function clamp(value: number, minimum: number, maximum: number): number {
  return value < minimum ? minimum : value > maximum ? maximum : value;
}

export function lerp(from: number, to: number, amount: number): number {
  return from + (to - from) * amount;
}

/** Returns 0 below `from`, 1 above `to`, and a smooth curve between them. */
export function smoothstep(from: number, to: number, value: number): number {
  const t = clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
}
