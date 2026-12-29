/** Smooth value noise in two dimensions, in [0, 1], matching `valueNoise` in `glsl.ts` in spirit. */
function lattice(x: number, z: number): number {
  let hash = Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263);
  hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
  return ((hash ^ (hash >>> 16)) >>> 0) / 4294967296;
}

export function valueNoise(x: number, z: number): number {
  const cellX = Math.floor(x);
  const cellZ = Math.floor(z);
  const fx = x - cellX;
  const fz = z - cellZ;
  const sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const sz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const near = lattice(cellX, cellZ) * (1 - sx) + lattice(cellX + 1, cellZ) * sx;
  const far = lattice(cellX, cellZ + 1) * (1 - sx) + lattice(cellX + 1, cellZ + 1) * sx;
  return near * (1 - sz) + far * sz;
}

export function fractalNoise(x: number, z: number, octaves: number): number {
  let sum = 0;
  let amplitude = 0.5;
  let frequency = 1;
  for (let octave = 0; octave < octaves; octave += 1) {
    sum += amplitude * valueNoise(x * frequency + octave * 17.3, z * frequency - octave * 9.1);
    amplitude *= 0.5;
    frequency *= 2.03;
  }
  return sum / (1 - 0.5 ** octaves);
}

export function smoothstep(low: number, high: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - low) / (high - low)));
  return t * t * (3 - 2 * t);
}
