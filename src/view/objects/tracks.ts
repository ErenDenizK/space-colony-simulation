/**
 * How the motions of an object are stored in a file.
 *
 * For each of a few moments, eight numbers say where a joint is: its turn as a quaternion, its
 * place, and its size. A file holds them as differences from one moment to the next, which
 * compress well.
 */

export interface Tracks {
  joints: number;
  /** Where each joint is at rest, three numbers each, in meters. */
  rests: Float32Array;
  /** All moments of all motions, one after the other. Each holds `TRACK` numbers for every joint. */
  values: Float32Array;
}

/** Numbers of one joint at one moment: x, y, z, and w of its turn, its place, and its size. */
export const TRACK = 8;

const HEAD = 24;
const STEPS = 65535;

/**
 * Writes tracks for a file. Turns are kept to a 32,767th, places to a 65,000th of the space that
 * they fill, and sizes between 0 and 2 to a 32,767th.
 */
export function encodeTracks({ joints, rests, values }: Tracks): Uint8Array {
  const moments = joints > 0 ? values.length / joints / TRACK : 0;
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  const look = (list: Float32Array, at: number): void => {
    for (let k = 0; k < 3; k += 1) {
      low[k] = Math.min(low[k]!, list[at + k]!);
      high[k] = Math.max(high[k]!, list[at + k]!);
    }
  };
  for (let i = 0; i < rests.length; i += 3) look(rests, i);
  for (let i = 0; i < values.length; i += TRACK) look(values, i + 4);
  const size = Math.max(1e-6, ...low.map((value, k) => high[k]! - value));
  const head = new DataView(new ArrayBuffer(HEAD));
  head.setUint32(0, joints, true);
  head.setUint32(4, moments, true);
  [...low, size].forEach((value, i) => head.setFloat32(8 + i * 4, value, true));
  const place = (value: number, k: number): number =>
    Math.round(((value - low[k]!) / size) * STEPS);
  const numbers: number[] = [];
  for (let k = 0; k < 3; k += 1)
    for (let j = 0; j < joints; j += 1) numbers.push(place(rests[j * 3 + k]!, k));
  for (let k = 0; k < TRACK; k += 1)
    for (let j = 0; j < joints; j += 1) {
      let before = 0;
      for (let i = 0; i < moments; i += 1) {
        const value = values[(i * joints + j) * TRACK + k]!;
        const step =
          k < 4
            ? Math.round(value * 32767)
            : k < 7
              ? place(value, k - 4)
              : Math.round((value - 1) * 32767);
        numbers.push((step - before) & 0xffff);
        before = step;
      }
    }
  const out = new Uint8Array(HEAD + numbers.length * 2);
  out.set(new Uint8Array(head.buffer));
  numbers.forEach((value, i) => {
    out[HEAD + i] = value & 0xff;
    out[HEAD + numbers.length + i] = value >> 8;
  });
  return out;
}

export function decodeTracks(bytes: Uint8Array): Tracks {
  const head = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const joints = head.getUint32(0, true);
  const moments = head.getUint32(4, true);
  const low = [8, 12, 16].map((at) => head.getFloat32(at, true));
  const step = head.getFloat32(20, true) / STEPS;
  const count = (bytes.length - HEAD) / 2;
  let next = 0;
  const read = (): number => {
    const value = bytes[HEAD + next]! | (bytes[HEAD + count + next]! << 8);
    next += 1;
    return value;
  };
  const rests = new Float32Array(joints * 3);
  for (let k = 0; k < 3; k += 1)
    for (let j = 0; j < joints; j += 1) rests[j * 3 + k] = low[k]! + read() * step;
  const values = new Float32Array(moments * joints * TRACK);
  for (let k = 0; k < TRACK; k += 1)
    for (let j = 0; j < joints; j += 1) {
      let value = 0;
      for (let i = 0; i < moments; i += 1) {
        value = (value + read()) & 0xffff;
        const signed = value > 32767 ? value - 65536 : value;
        values[(i * joints + j) * TRACK + k] =
          k < 4 ? signed / 32767 : k < 7 ? low[k - 4]! + value * step : 1 + signed / 32767;
      }
    }
  return { joints, rests, values };
}
