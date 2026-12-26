/**
 * How the corners of an object are stored, on the graphics card and in files.
 *
 * 24 bytes hold a corner: its place, its direction, its color, and what its
 * surface is like. A file holds the same in fewer bytes, as differences from
 * one corner to the next, which compress well.
 */

/** A mesh as the graphics card takes it. */
export interface Corners {
  /** Meters, three for each corner. */
  position: Float32Array;
  /** Direction from -127 to 127, and the share of the light around that arrives, from 0 to 127. */
  normal: Int8Array;
  /** Square roots of the linear color from 0 to 255, and the finish. */
  paint: Uint8Array;
  /** Gloss, room or lamp, height where dust stops, and radius of a thin bar. See `traitBytes`. */
  trait: Uint8Array;
  /** Only for objects that move: the strongest joint, the next one, the share of the first, and 0. */
  joint?: Uint8Array;
  index: Uint16Array | Uint32Array;
  /** Number of indices for solid parts, thin bars, and clear films, in this order. */
  parts: readonly [solid: number, bars: number, films: number];
}

/** Largest height where dust stops, and largest radius of a bar, in meters. */
export const SOILED_MOST = 2.55;
export const BAR_MOST = 0.25;

/** Bytes of a corner that say what moves it. */
const JOINT_VALUES = 3;

const byte = (value: number): number => Math.max(0, Math.min(255, Math.round(value)));

export function normalBytes(x: number, y: number, z: number, open: number): number[] {
  return [x, y, z, Math.max(0, open)].map((value) =>
    Math.max(-127, Math.min(127, Math.round(value * 127))),
  );
}

export function paintBytes(r: number, g: number, b: number, finish: number): number[] {
  return [...[r, g, b].map((value) => byte(Math.sqrt(Math.max(0, value)) * 255)), finish];
}

/** Most light of outside lamps that a corner can store. */
export const SPILL_MOST = 4;

/** Outside, a corner belongs to no room. Its place holds the light of lamps over doors instead. */
export function spillByte(light: number): number {
  return byte(Math.sqrt(Math.max(0, light) / SPILL_MOST) * 255);
}

/** Small bars need finer steps than thick ones, so their radius is stored as a square root. */
export function traitBytes(gloss: number, slot: number, soiled: number, bar: number): number[] {
  return [
    byte(gloss * 255),
    slot,
    byte((soiled / SOILED_MOST) * 255),
    bar > 0 ? Math.max(1, byte(Math.sqrt(bar / BAR_MOST) * 255)) : 0,
  ];
}

/** Writes a mesh for a file. Places are kept to a 65,000th of its size. */
export function encodeCorners(mesh: Corners): Uint8Array {
  const count = mesh.position.length / 3;
  const low = [0, 1, 2].map((axis) => {
    let least = Infinity;
    for (let i = axis; i < mesh.position.length; i += 3) least = Math.min(least, mesh.position[i]!);
    return count > 0 ? least : 0;
  });
  let size = 1e-6;
  for (let i = 0; i < mesh.position.length; i += 1)
    size = Math.max(size, mesh.position[i]! - low[i % 3]!);
  const head = new DataView(new ArrayBuffer(32));
  [count, ...mesh.parts].forEach((value, i) => head.setUint32(i * 4, value, true));
  [...low, size].forEach((value, i) => head.setFloat32(16 + i * 4, value, true));
  const step = size / 65535;
  const bytes: number[] = [];
  for (let axis = 0; axis < 3; axis += 1) {
    const steps = Array.from({ length: count }, (_, i) =>
      Math.round((mesh.position[i * 3 + axis]! - low[axis]!) / step),
    );
    const change = steps.map((value, i) => (value - (steps[i - 1] ?? 0)) & 0xffff);
    for (const value of change) bytes.push(value & 0xff);
    for (const value of change) bytes.push(value >> 8);
  }
  for (const list of [mesh.normal, mesh.paint, mesh.trait])
    for (let k = 0; k < 4; k += 1)
      for (let i = 0; i < count; i += 1)
        bytes.push((list[i * 4 + k]! - (i > 0 ? list[i * 4 - 4 + k]! : 0)) & 0xff);
  // Corners are numbered in the order of their use, so most are new or were used a moment ago.
  let next = 0;
  for (const corner of mesh.index) {
    let back = next - corner;
    if (back === 0) next += 1;
    while (back > 127) {
      bytes.push((back & 127) | 128);
      back >>= 7;
    }
    bytes.push(back);
  }
  // Nothing else follows, so a mesh that never moves takes no byte more.
  if (mesh.joint)
    for (let k = 0; k < JOINT_VALUES; k += 1)
      for (let i = 0; i < count; i += 1)
        bytes.push((mesh.joint[i * 4 + k]! - (i > 0 ? mesh.joint[i * 4 - 4 + k]! : 0)) & 0xff);
  const out = new Uint8Array(32 + bytes.length);
  out.set(new Uint8Array(head.buffer));
  out.set(bytes, 32);
  return out;
}

export function decodeCorners(bytes: Uint8Array): Corners {
  const head = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = head.getUint32(0, true);
  const parts = [1, 2, 3].map((i) => head.getUint32(i * 4, true)) as [number, number, number];
  const step = head.getFloat32(28, true) / 65535;
  const position = new Float32Array(count * 3);
  let at = 32;
  for (let axis = 0; axis < 3; axis += 1) {
    const low = head.getFloat32(16 + axis * 4, true);
    let value = 0;
    for (let i = 0; i < count; i += 1) {
      value = (value + bytes[at + i]! + (bytes[at + count + i]! << 8)) & 0xffff;
      position[i * 3 + axis] = low + value * step;
    }
    at += count * 2;
  }
  const read = <T extends Int8Array | Uint8Array>(list: T, values = 4): T => {
    for (let k = 0; k < values; k += 1) {
      let value = 0;
      for (let i = 0; i < count; i += 1) {
        value = (value + bytes[at + i]!) & 0xff;
        list[i * 4 + k] = value;
      }
      at += count;
    }
    return list;
  };
  const normal = read(new Int8Array(count * 4));
  const paint = read(new Uint8Array(count * 4));
  const trait = read(new Uint8Array(count * 4));
  const total = parts[0] + parts[1] + parts[2];
  const index = count > 65535 ? new Uint32Array(total) : new Uint16Array(total);
  let next = 0;
  for (let i = 0; i < total; i += 1) {
    let back = 0;
    for (let shift = 0; ; shift += 7) {
      const one = bytes[at]!;
      at += 1;
      back |= (one & 127) << shift;
      if (one < 128) break;
    }
    index[i] = next - back;
    if (back === 0) next += 1;
  }
  const mesh = { position, normal, paint, trait, index, parts };
  return at < bytes.length ? { ...mesh, joint: read(new Uint8Array(count * 4), JOINT_VALUES) } : mesh;
}
