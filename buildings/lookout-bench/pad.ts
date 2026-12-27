import { type Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../objects/src/kit/palette';
import { gridSurface, lerp, type PartBin, rope, smoothstep } from '../../objects/src/kit/shapes';
import { camBuckle, ribbon } from '../../objects/src/kit/soft-strap';
import { v } from '../power-kit/plain';
import { aroundSpar, PAD, PLACES, SPAR } from './form';

/** How far the cushion hangs down behind and in front. */
const BEHIND = 0.05;
const AHEAD = 0.045;
const THICK = 0.012;
const CORNER = 0.034;
const HALF = SPAR.half + THICK;
const TOP = SPAR.top + THICK;

/** 1 between two seams, 0 on them. */
function fillAt(x: number): number {
  const { seams } = PAD;
  for (let i = 0; i + 1 < seams.length; i += 1) {
    const [a, b] = [seams[i]!, seams[i + 1]!];
    if (x < a || x > b) continue;
    return 1 - Math.abs((2 * (x - a)) / (b - a) - 1) ** 2.6;
  }
  return 0;
}

/** How deep the cushion has been sat in, in meters. Most people like the same two places. */
const worn = (x: number, z: number): number =>
  PLACES.reduce(
    (sum, place, i) =>
      sum +
      (0.024 - i * 0.005) *
        Math.exp(-((Math.abs(x - place) / 0.19) ** 3)) *
        Math.exp(-((Math.abs(z - 0.02) / 0.16) ** 3)),
    0,
  );

/**
 * A place on the cushion. `along` counts meters from its hem behind, up over the back edge of the
 * spar, across the top, and down in front.
 */
function padAt(x: number, share: number): Vector3 {
  const arc = (CORNER * Math.PI) / 2;
  const across = 2 * (HALF - CORNER);
  const slack = 0.016 * Math.sin(x * 9.1 + 1) * fillAt(x);
  const total = BEHIND + slack + arc + across + arc + AHEAD;
  let s = share * total;
  const fill = fillAt(x);
  // The filling thins toward both hems.
  const swell = 0.026 * fill * smoothstep(0, 0.2, share) * smoothstep(0, 0.16, 1 - share) + 0.003;
  const down = BEHIND + slack;
  let y: number;
  let z: number;
  let ny: number;
  let nz: number;
  if (s < down) [y, z, ny, nz] = [TOP - CORNER - (down - s), -HALF, 0, -1];
  else if ((s -= down) < arc) {
    const a = s / CORNER;
    [ny, nz] = [Math.sin(a), -Math.cos(a)];
    [y, z] = [TOP - CORNER + ny * CORNER, -HALF + CORNER + nz * CORNER];
  } else if ((s -= arc) < across) [y, z, ny, nz] = [TOP, -HALF + CORNER + s, 1, 0];
  else if ((s -= across) < arc) {
    const a = s / CORNER;
    [ny, nz] = [Math.cos(a), Math.sin(a)];
    [y, z] = [TOP - CORNER + ny * CORNER, HALF - CORNER + nz * CORNER];
  } else [y, z, ny, nz] = [TOP - CORNER - (s - arc), HALF, 0, 1];
  // Old filling has moved to where nobody sits.
  const lump = 0.0035 * Math.sin(x * 31 + z * 17) * Math.sin(z * 26 - x * 9) * fill;
  const pressed = ny > 0 ? worn(x, z) * ny : 0;
  const hem = Math.max(0, 1 - share / 0.14);
  const flare = 0.012 * hem * (0.5 + 0.5 * Math.sin(x * 14.3)) * fill;
  const out = swell + lump - Math.min(pressed, swell + 0.004) + flare;
  return v(x, y + ny * out, z + nz * out);
}

/** A cushion cut from the cloth of the ship, laid over the spar and tied down at its seams. */
export function addPad(parts: PartBin, dust: number): void {
  const xs = PAD.seams.slice(1).flatMap((to, i) => {
    const from = PAD.seams[i]!;
    return [0, 0.035, 0.12, 0.28, 0.5, 0.72, 0.88, 0.965].map((share) => lerp(from, to, share));
  });
  xs.push(PAD.right);
  const shares = Array.from({ length: 27 }, (_, i) => i / 26);
  const rows = xs.map((x) => shares.map((share) => padAt(x, share)));
  const cloth = gridSurface(rows, { flip: false });
  const normal = cloth.getAttribute('normal');
  if (normal.getY(Math.floor(rows.length / 2) * shares.length + 13) < 0) {
    cloth.copy(gridSurface(rows, { flip: true }));
  }
  parts.add('canvas', cloth, (p, n) => {
    const seam = 1 - 0.3 * (1 - smoothstep(0, 0.3, fillAt(p.x)));
    // What suits leave behind stays in the hollows and does not wash out.
    const soiled = Math.min(1, worn(p.x, p.z) * 34 * Math.max(0, n.y)) * (0.3 + dust * 0.5);
    // Old cloth, far grayer than the suits of those who sit on it.
    const cloth = blend(PALETTE.canvas, PALETTE.ballast, 0.62);
    return shade(blend(cloth, PALETTE.canvasSoil, soiled), seam);
  });
  const cord = shade(PALETTE.webbing, 1.15);
  const last = shares.length - 1;
  const hem = [
    ...rows.map((row) => row[0]!),
    ...rows.at(-1)!.slice(1, last),
    ...rows.map((row) => row[last]!).reverse(),
    ...rows[0]!.slice(1, last).reverse(),
  ];
  parts.add('canvas', rope(hem, 0.0075, 6, true), cord);
  for (const [i, x] of PAD.ties.entries()) {
    const path = aroundSpar(x, THICK + 0.004);
    parts.add('canvas', ribbon(path, 0.036, 0.005), PALETTE.webbing);
    const y = SPAR.top - 0.062 - 0.012 * (i % 2);
    camBuckle(parts, { point: v(x, y, -HALF - 0.009), normal: v(0, 0, -1) }, v(0, 1, 0), {
      width: 0.036,
    });
  }
}
