import { Color, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { blend, PALETTE } from '../../kit/palette';
import { gridSurface, lerp, type PartBin, smoothstep } from '../../kit/shapes';
import { ENGINES_X } from './engines';
import { CABIN } from './cabin';
import { BOX, LEGS } from './layout';

const AROUND = 96;
/** Where the flap with the stair touches the ground. */
const STAIR_FOOT_Z = 3.1;
/** The feet stand on a circle of this radius. */
const FOOT_CIRCLE = Math.max(...LEGS.map(({ foot }) => foot.length()));

/** A rim of what the blast threw out, by distance from the middle, in meters. */
interface Rim {
  floor: number;
  crest: number;
  outer: number;
  lowest: number;
  varies: number;
  /** How far the rim is broken down in a tongue, from 0 to 1. */
  broken: number;
}
const RIMS = {
  // Loose soil is stripped as far as the feet and beyond.
  soil: {
    floor: FOOT_CIRCLE + 0.6,
    crest: FOOT_CIRCLE + 2,
    outer: FOOT_CIRCLE + 5.4,
    lowest: 0.13,
    varies: 0.25,
    broken: 0.78,
  },
  // Ice melts only where the gas is hot, and the snow that blew off settles close around it.
  ice: { floor: 4.1, crest: 4.95, outer: 7.6, lowest: 0.09, varies: 0.17, broken: 0.45 },
} as const satisfies Record<'soil' | 'ice', Rim>;

/**
 * The gas broke through the rim between the legs and ran out there: direction, half width, both in
 * radians, and how far it stretched the rim, as a share.
 */
const TONGUES = [
  { angle: 1.98, half: 0.3, reach: 0.34 },
  { angle: 3.3, half: 0.22, reach: 0.2 },
  { angle: 4.8, half: 0.36, reach: 0.27 },
] as const;

const bump = (angle: number, middle: number, half: number): number => {
  const away = Math.atan2(Math.sin(angle - middle), Math.cos(angle - middle));
  return Math.exp(-((away / half) ** 2));
};
/** 1 in the middle of a tongue, 0 where the rim is whole. */
const openAt = (angle: number): number =>
  Math.max(...TONGUES.map(({ angle: middle, half }) => bump(angle, middle, half)));

/** Slow unevenness around the ship, from 0 to 1, so that the rim looks thrown and not turned. */
const uneven = (angle: number, seed: number): number =>
  0.5 + 0.27 * Math.sin(angle * 2 + seed) + 0.23 * Math.sin(angle * 5 + seed * 2.3);

/** The rim lies wider on some sides than on others, and widest in the tongues. */
const spread = (angle: number, seed: number): number =>
  1 +
  0.17 * (uneven(angle, seed + 4) - 0.4) +
  TONGUES.reduce((sum, { angle: middle, half, reach }) => {
    return sum + reach * bump(angle, middle, half);
  }, 0);

const place = (angle: number, radius: number, y: number): Vector3 =>
  new Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);

/** Distance to the nearest foot, and to the lower edge of the stair, in meters. */
const toFoot = (point: Vector3): number =>
  Math.min(...LEGS.map(({ foot }) => Math.hypot(foot.x - point.x, foot.z - point.z)));
const toStair = (point: Vector3): number =>
  Math.hypot(
    Math.max(0, Math.abs(point.x - CABIN.x) - BOX.width / 2),
    Math.max(0, point.z - STAIR_FOOT_Z, STAIR_FOOT_Z - 1 - point.z),
  );

/**
 * A place on the ground after the landing; `r` is the distance before the rim is spread. The plain
 * cannot be dug into, so the hollow is what the rim encloses: steep toward the engines, and running
 * out over several meters on the outside.
 */
function groundAt(rim: Rim, angle: number, r: number, seed: number): Vector3 {
  const point = place(angle, r * spread(angle, seed), 0);
  const { floor, crest, outer } = rim;
  // The feet came down after the blast and pressed the rim down where their own heaps lie.
  const free = smoothstep(1.05, 2.5, toFoot(point)) * smoothstep(0.1, 1.2, toStair(point));
  const top =
    (rim.lowest + rim.varies * uneven(angle, seed)) * free * (1 - rim.broken * openAt(angle));
  const outside = (at: number): number => (1 - smoothstep(crest - 0.5, outer, at)) ** 1.7;
  point.y = top * (r < crest ? smoothstep(floor, crest, r) ** 1.2 : outside(r) / outside(crest));
  return point;
}

/** What the blast swept away lies in one low, soft rim with three gaps. */
function addRim(parts: PartBin, rim: Rim, seed: number): void {
  const steps = 18;
  const radii = Array.from({ length: steps + 1 }, (_, i) =>
    lerp(rim.floor - 0.3, rim.outer * 1.03, (i / steps) ** 1.25),
  );
  const rows = radii.map((radius) =>
    Array.from({ length: AROUND }, (_, i) => {
      const point = groundAt(rim, (i / AROUND) * Math.PI * 2, radius, seed);
      point.y -= 0.008 * (1 - smoothstep(0, 0.02, point.y));
      return point;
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

const CLEAR_ICE = new Color(0.035, 0.115, 0.165);
const MILKY_ICE = new Color(0.3, 0.43, 0.49);
const SNOW = new Color(0.72, 0.77, 0.8);
/** Clear ice stands a little above the plain, so that the two never fight for one pixel. */
const MELT_Y = 0.012;

/** The jets melted the ice, and it froze again as clear glass with the last waves still in it. */
function addMelt(parts: PartBin, rim: Rim, seed: number): void {
  const radii = [0.05, 0.6, 1.2, 1.7, 2.2, 2.6, 3, 3.3, 3.6, 3.9, 4.2, 4.45];
  const angles = Array.from({ length: AROUND }, (_, i) => (i / AROUND) * Math.PI * 2);
  const rows = radii.map((r) =>
    angles.map((angle) => place(angle, r * spread(angle, seed), MELT_Y)),
  );
  const geometry = gridSurface(rows, { closed: true });
  const normals = geometry.getAttribute('normal');
  for (let i = 0; i < normals.count; i += 1) {
    const angle = angles[i % AROUND]!;
    const r = radii[Math.floor(i / AROUND)]!;
    const wave = 0.05 * Math.sin(r * 5 + 2 * Math.sin(angle * 3 + seed));
    const twist = 0.035 * Math.sin(angle * 9 + r * 2.6 + seed);
    const normal = new Vector3(
      Math.cos(angle) * wave - Math.sin(angle) * twist,
      1,
      Math.sin(angle) * wave + Math.cos(angle) * twist,
    ).normalize();
    normals.setXYZ(i, normal.x, normal.y, normal.z);
  }
  parts.add('melt', geometry, (_p, _n, index) => {
    const angle = angles[index % AROUND]!;
    const r = radii[Math.floor(index / AROUND)]!;
    const cloud = 0.5 + 0.5 * Math.sin(angle * 4 + r * 1.7 + 1.5 * Math.sin(angle * 2 + seed));
    // Air froze into the ice at its edge, which makes it white there.
    const milk = smoothstep(rim.floor - 1.7, rim.floor, r + 0.8 * (cloud - 0.5));
    const ice = blend(CLEAR_ICE, MILKY_ICE, Math.min(1, 0.2 * cloud + milk));
    // Blown snow thins out over its edge, so that no line shows where the rim is low.
    return blend(ice, SNOW, smoothstep(rim.floor - 0.5, rim.floor + 0.3, r));
  });
}

/** Three jets side by side leave one long patch with a soft, uneven border. */
const jetsAt = (point: Vector3, reachZ: number): number =>
  Math.max(
    ...ENGINES_X.map((x) => Math.exp(-(((point.x - x) / 1.25) ** 2) - (point.z / reachZ) ** 2)),
  );

const FILM_RADII = [0, 0.4, 0.8, 1.2, 1.6, 2, 2.4, 2.9, 3.4, 4, 4.8, 5.6, 6.1, 6.5, 6.9, 7.3, 7.7];

/**
 * Traces of the blast as a dark film: bare, firm ground inside the rim on soil, burnt under the
 * bells everywhere, and on a deck a scorched fan, because there is nothing to sweep away.
 */
export function addScour(parts: PartBin, footing: Footing, random: () => number): void {
  const seed = random() * 6;
  const soil = RIMS.soil;
  const burn = { soil: 0.42, ice: 0.3, deck: 0.62 }[footing];
  const lift = footing === 'ice' ? MELT_Y + 0.006 : 0.005;
  const shades: number[] = [];
  const rows = FILM_RADII.map((r) =>
    Array.from({ length: AROUND }, (_, i) => {
      const angle = (i / AROUND) * Math.PI * 2;
      const point = footing === 'soil' ? groundAt(soil, angle, r, seed) : place(angle, r * 0.95, 0);
      point.y += lift;
      const jets = jetsAt(point, lerp(1.25, 1.7, uneven(angle, seed)));
      // Gas ran out between the legs and left faint, broad streaks.
      const streak = 0.5 + 0.5 * Math.sin(angle * 17 + 2.4 * Math.sin(angle * 3 + seed));
      let film = 0;
      if (footing === 'soil') {
        const swept = 1 - smoothstep(soil.floor - 0.8, soil.crest - 0.15, r);
        const drawn = 0.16 * streak * smoothstep(1.4, 3, r) * swept;
        // Around the feet and the stair lies loose soil that they pushed up after the blast.
        const bare = smoothstep(1.6, 2.6, toFoot(point)) * smoothstep(0.45, 1.3, toStair(point));
        // In a tongue the swept ground pales on its way out.
        const pale = 1 - 0.3 * openAt(angle) * smoothstep(3.5, 7, r);
        film = 0.44 * bare * swept * pale * (1 - drawn * 2);
      } else if (footing === 'deck') {
        const reach = lerp(3.8, 5.4, uneven(angle, seed)) * (1 + 0.3 * openAt(angle));
        const fan = Math.exp(-((r / reach) ** 2)) * (1 - smoothstep(4.8, 7.7, r));
        film = 0.62 * fan * (1 - 0.6 * streak * smoothstep(1, 3, r));
      }
      shades.push(1 - (1 - film) * (1 - burn * jets));
      return point;
    }),
  );
  parts.add('contact', gridSurface(rows, { closed: true }), (_p, _n, index) => {
    const s = Math.min(0.85, shades[index]!);
    return new Color(1 - s * 0.86, 1 - s * 0.94, 1 - s);
  });
  if (footing !== 'deck') addRim(parts, RIMS[footing], seed);
  if (footing === 'ice') addMelt(parts, RIMS.ice, seed);
}
