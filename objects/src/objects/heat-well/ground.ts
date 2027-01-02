import { BufferGeometry, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, type PartBin, smoothstep } from '../../kit/shapes';

/** No site is level: what stands here goes this far down, and banks run out as deep. */
export const DEEP = 1.6;
/** How far something goes below its foot. A deck is level and carries no foundations. */
export const below = (footing: Footing): number => (footing === 'deck' ? 0.04 : DEEP);

/** A cast block that goes down into the ground. `top` is the height of its face. */
export function block(
  parts: PartBin,
  footing: Footing,
  [x, z]: readonly [x: number, z: number],
  [width, depth]: readonly [width: number, depth: number],
  top: number,
  color = PALETTE.shellInside,
): void {
  const low = -below(footing);
  const edge = Math.min(0.035, width / 6);
  const frame = (inner: number, y: number): Vector3[] =>
    [
      [-1, -1],
      [-1, 1],
      [1, 1],
      [1, -1],
    ].map(
      ([sx, sz]) => new Vector3(x + sx! * (width / 2 - inner), y, z + sz! * (depth / 2 - inner)),
    );
  const [foot, rim, face] = [frame(0, low), frame(0, top - edge), frame(edge, top)];
  // Each side has corners of its own, so that it stays flat. Nobody sees it from below.
  const points: Vector3[] = [face[0]!, face[1]!, face[2]!, face[0]!, face[2]!, face[3]!];
  for (const [lower, upper] of [
    [foot, rim],
    [rim, face],
  ] as const)
    for (let i = 0; i < 4; i += 1) {
      const next = (i + 1) % 4;
      const [p, q, r, s] = [lower[i]!, lower[next]!, upper[next]!, upper[i]!];
      points.push(p, q, r, p, r, s);
    }
  const geometry = new BufferGeometry().setFromPoints(points);
  geometry.setIndex(points.map((_, i) => i));
  geometry.computeVertexNormals();
  parts.add('hard', geometry, shade(color, 0.94 + 0.06 * Math.sin(x * 3.1 + z)));
}

/**
 * Soil thrown against a box and trodden down. It does not end where the plain should be, but falls
 * on below it, so that it still meets the ground where that lies lower.
 */
export function bank(
  parts: PartBin,
  footing: Footing,
  options: {
    at: readonly [x: number, z: number];
    size: readonly [width: number, depth: number];
    height: number;
    /** How far it runs out on level ground. */
    reach: number;
    seed: number;
  },
): void {
  if (footing === 'deck') return;
  const { at, size, height, reach, seed } = options;
  const corner = 0.2;
  const [w, d] = [size[0] / 2 - corner, size[1] / 2 - corner];
  const corners = [
    [w, d],
    [-w, d],
    [-w, -d],
    [w, -d],
  ] as const;
  const line = corners.flatMap(([x, z], quarter) => {
    const [nextX, nextZ] = corners[(quarter + 1) % 4]!;
    const turn = [0, 1, 2, 3, 4, 5].map((i) => {
      const angle = ((quarter + i / 5) * Math.PI) / 2;
      return { x, z, out: new Vector3(Math.cos(angle), 0, Math.sin(angle)) };
    });
    const side = Math.floor(Math.hypot(nextX - x, nextZ - z) / 0.5);
    const { out } = turn[5]!;
    const along = Array.from({ length: side }, (_, i) => {
      const share = (i + 1) / (side + 1);
      return { x: lerp(x, nextX, share), z: lerp(z, nextZ, share), out };
    });
    return [...turn, ...along];
  });
  // Pairs of the way out and the height. The first lies hidden below what stands here.
  const profile = [
    [-0.15, height * 0.8],
    [0, height],
    [0.14 * reach, height * 0.9],
    [0.4 * reach, height * 0.52],
    [0.7 * reach, height * 0.2],
    [reach, 0],
    [reach + 0.6, -0.26],
    [reach + 2.9, -DEEP],
  ] as const;
  const rows = profile.map(([far, y]) =>
    line.map(({ x, z, out }) => {
      const wave =
        0.6 * Math.sin((x + out.x) * 2.3 + seed) + 0.4 * Math.sin((z + out.z) * 3.7 + seed * 2.1);
      const gone = corner + far * (far > 0 ? 1 + 0.16 * wave : 1);
      return new Vector3(
        at[0] + x + out.x * gone,
        y * (y > 0 ? 1 - 0.2 * wave : 1),
        at[1] + z + out.z * gone,
      );
    }),
  );
  const soil = gridSurface(rows, { closed: true });
  const [normal, position] = [soil.getAttribute('normal'), soil.getAttribute('position')];
  for (let i = 0; i < normal.count; i += 1) {
    // Where it runs out it takes the light of the plain, so that no edge shows.
    const own = smoothstep(-0.02, height * 0.8, position.getY(i));
    const sign = Math.sign(normal.getY(i)) || 1;
    const n = new Vector3(normal.getX(i) * own * sign, 1e-3, normal.getZ(i) * own * sign)
      .setY(Math.abs(normal.getY(i)))
      .normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  // Dark where it touches: the sky does not reach into that corner.
  const tones = [0.5, 0.55, 0.78, 0.94, 1, 1, 1, 1];
  parts.add('ground', soil, (_p, _n, index) =>
    shade(PALETTE.linen, tones[Math.floor(index / line.length)]!),
  );
}
