import { Color, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { PALETTE } from '../../kit/palette';
import { gridSurface, lerp, type PartBin, smoothstep } from '../../kit/shapes';
import { ENGINES_X } from './engines';
import { CABIN } from './cabin';
import { BOX, LEGS } from './layout';

const AROUND = 96;
/** Where the flap with the stair touches the ground. */
const STAIR_FOOT_Z = 3.1;
/** The feet stand on a circle of this radius; the blast stripped the ground as far as this. */
const FOOT_CIRCLE = Math.max(...LEGS.map(({ foot }) => foot.length()));
const FLOOR = FOOT_CIRCLE + 0.6;
const CREST = FOOT_CIRCLE + 2;
const OUTER = FOOT_CIRCLE + 5.4;

/** Slow unevenness around the ship, from 0 to 1, so that the rim looks thrown and not turned. */
const uneven = (angle: number, seed: number): number =>
  0.5 + 0.27 * Math.sin(angle * 2 + seed) + 0.23 * Math.sin(angle * 5 + seed * 2.3);

/** The rim lies a little wider on some sides than on others. */
const spread = (angle: number, seed: number): number => 1 + 0.09 * (uneven(angle, seed + 4) - 0.5);

/**
 * Height of the ground after the landing. The plain cannot be dug into, so the hollow is what the
 * rim encloses: steep toward the engines, and running out over several meters on the outside.
 */
function rimHeight(angle: number, radius: number, seed: number): number {
  const r = radius / spread(angle, seed);
  // The feet came down after the blast and pressed the rim down where their own heaps lie.
  const point = place(angle, radius, 0);
  const free = Math.min(...LEGS.map(({ foot }) => foot.distanceTo(point)));
  const crest = (0.21 + 0.13 * uneven(angle, seed)) * smoothstep(1.05, 2.5, free);
  const inside = smoothstep(FLOOR, CREST, r) ** 1.2;
  const outside = (1 - smoothstep(CREST - 0.5, OUTER, r)) ** 1.7;
  return (
    crest *
    (r < CREST ? inside : 1) *
    (r < CREST ? 1 : outside / (1 - smoothstep(CREST - 0.5, OUTER, CREST)) ** 1.7)
  );
}

const place = (angle: number, radius: number, y: number): Vector3 =>
  new Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);

/** What the blast swept away lies in one low, soft rim just outside the feet. */
function addRim(parts: PartBin, seed: number): void {
  const steps = 20;
  const radii = Array.from({ length: steps + 1 }, (_, i) =>
    lerp(FLOOR - 0.5, OUTER * 1.06, (i / steps) ** 1.25),
  );
  const rows = radii.map((radius) =>
    Array.from({ length: AROUND }, (_, i) => {
      const angle = (i / AROUND) * Math.PI * 2;
      const height = rimHeight(angle, radius, seed);
      return place(angle, radius, height - 0.008 * (1 - smoothstep(0, 0.02, height)));
    }),
  );
  const geometry = gridSurface(rows, { closed: true });
  const normals = geometry.getAttribute('normal');
  const positions = geometry.getAttribute('position');
  const up = new Vector3(0, 1, 0);
  const normal = new Vector3();
  for (let i = 0; i < normals.count; i += 1) {
    normal.fromBufferAttribute(normals, i);
    if (normal.y < 0) normal.negate();
    // Where it runs out it takes the normal of the plain, so that no edge shows.
    normal.lerp(up, 1 - smoothstep(0, 0.05, positions.getY(i))).normalize();
    normals.setXYZ(i, normal.x, normal.y, normal.z);
  }
  parts.add('ground', geometry, PALETTE.linen);
}

/**
 * Bare, firm ground inside the rim, darker than the loose soil that lay on it, and burnt under the
 * bells. A deck has nothing to sweep away, so there only one scorched patch stays.
 */
export function addScour(parts: PartBin, footing: Footing, random: () => number): void {
  const seed = random() * 6;
  const isSoil = footing === 'soil';
  const firm = { soil: 0.3, ice: 0.16, deck: 0 }[footing];
  const burn = { soil: 0.42, ice: 0.34, deck: 0.6 }[footing];
  const radii = [
    0, 0.4, 0.8, 1.2, 1.6, 2, 2.4, 2.9, 3.4, 4, 4.8, 5.6, 6.1, 6.4, 6.7, 7, 7.3, 7.6, 8,
  ];
  const shades: number[] = [];
  const rows = radii.map((radius) =>
    Array.from({ length: AROUND }, (_, i) => {
      const angle = (i / AROUND) * Math.PI * 2;
      const height = isSoil ? rimHeight(angle, radius, seed) : 0;
      const point = place(angle, radius, height + 0.005);
      // Three jets side by side leave one long patch with a soft, uneven border.
      const jets = Math.max(
        ...ENGINES_X.map((x) =>
          Math.exp(
            -(((point.x - x) / 1.25) ** 2) - (point.z / lerp(1.25, 1.7, uneven(angle, seed))) ** 2,
          ),
        ),
      );
      const edge = radius / spread(angle, seed);
      const swept = 1 - smoothstep(FLOOR - 0.5, CREST - 0.15, edge);
      // Gas ran out between the legs and left faint, broad streaks.
      const streak = 0.5 + 0.5 * Math.sin(angle * 17 + 2.4 * Math.sin(angle * 3 + seed));
      const drawn = 0.16 * streak * smoothstep(1.4, 3, radius) * swept;
      // Around the feet and the stair lies loose soil that they pushed up after the blast.
      const heap = Math.min(...LEGS.map(({ foot }) => foot.distanceTo(point)));
      const beside = Math.max(0, Math.abs(point.x - CABIN.x) - BOX.width / 2);
      const step = Math.hypot(beside, point.z - STAIR_FOOT_Z);
      const bare = isSoil ? smoothstep(1.6, 2.6, heap) * smoothstep(0.45, 1.3, step) : 1;
      shades.push(1 - (1 - firm * bare * swept * (1 - drawn * 2)) * (1 - burn * jets));
      return point;
    }),
  );
  parts.add('contact', gridSurface(rows, { closed: true }), (_p, _n, index) => {
    const s = Math.min(0.85, shades[index]!);
    return new Color(1 - s * 0.86, 1 - s * 0.94, 1 - s);
  });
  if (isSoil) addRim(parts, seed);
}
