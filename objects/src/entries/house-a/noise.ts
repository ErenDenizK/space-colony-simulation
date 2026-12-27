/** Slow, smooth unevenness for earth and hand-made surfaces. Same input, same value, in [-1, 1]. */
function lattice(x: number, y: number): number {
  let hash = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
  return ((hash ^ (hash >>> 16)) >>> 0) / 2147483648 - 1;
}

export function wobble(x: number, y: number): number {
  const cellX = Math.floor(x);
  const cellY = Math.floor(y);
  const fx = x - cellX;
  const fy = y - cellY;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const low = lattice(cellX, cellY) * (1 - sx) + lattice(cellX + 1, cellY) * sx;
  const high = lattice(cellX, cellY + 1) * (1 - sx) + lattice(cellX + 1, cellY + 1) * sx;
  return low * (1 - sy) + high * sy;
}

export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function ease(from: number, to: number, value: number): number {
  const t = clamp01((value - from) / (to - from));
  return t * t * (3 - 2 * t);
}
