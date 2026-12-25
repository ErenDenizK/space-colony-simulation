import { type BufferGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { gridSurface } from './geometry';

/** Canvas rolled around itself, lying along x. The spiral shows at the ends; ties pinch it. */
export function clothRoll(
  center: Vector3,
  length: number,
  radius: number,
  ties: readonly number[],
): BufferGeometry {
  const turns = 2.5;
  const steps = 45;
  const half = length / 2;
  const outline = Array.from({ length: steps + 1 }, (_, step): [number, number] => {
    const angle = (step / steps) * turns * Math.PI * 2;
    const r = radius * (0.3 + (0.7 * step) / steps);
    return [Math.cos(angle) * r, Math.sin(angle) * r];
  });
  const stations = [
    -half,
    -half + 0.02,
    ...ties.flatMap((tie) => [tie - 0.09, tie, tie + 0.09]),
    0,
    half - 0.02,
    half,
  ].sort((a, b) => a - b);
  const rows = stations.map((x) => {
    const nearest = Math.min(...ties.map((tie) => Math.abs(x - tie)));
    const pinch = 1 - 0.1 * Math.exp(-((nearest / 0.05) ** 2));
    return outline.map(
      ([a, b]) => new Vector3(center.x + x, center.y + a * pinch, center.z + b * pinch),
    );
  });
  // The cut edge at both ends: a thin band that follows the spiral and shows the cloth's thickness.
  const band = 0.13;
  const edges = [-half, half].map((x) =>
    gridSurface(
      [0, 1].map((row) =>
        outline.map(([a, b]) => {
          const r = Math.hypot(a, b);
          const inner = row === 0 ? 1 : Math.max(0, r - radius * band) / r;
          return new Vector3(center.x + x, center.y + a * inner, center.z + b * inner);
        }),
      ),
    ),
  );
  // Something closes the core, or one could look through the roll.
  const plugs = [-half + 0.05, half - 0.05].map((x) =>
    gridSurface([
      outline.slice(-19).map(([a, b]) => new Vector3(center.x + x, center.y + a, center.z + b)),
      outline.slice(-19).map(() => new Vector3(center.x + x, center.y, center.z)),
    ]),
  );
  return mergeGeometries([gridSurface(rows), ...edges, ...plugs]);
}
