import { type Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { clamp01, gridSurface, lerp } from '../../kit/shapes';
import { clothPaint, END_EDGE } from './cloth';
import { distanceTo, type HouseForm, type Side, snapToEdge } from './form';
import { hem } from './plain';
import { roofBelow } from './roof';
import type { House } from './traits';

/** The canvas is cut here, behind the clamp ring. */
const CUT_EDGE_METERS = 0.08;
/** Half the width of the band that is sewn over a seam between two panels. */
const BAND_METERS = 0.047;
/** Up to this share of the way to the ridge the wall follows the hull, which then turns in. */
export const UPRIGHT = 0.5;
/** At the front the apron ends a hand below the frames of the windows. */
const FRONT_APRON_METERS = 0.82;
/** No loom is wider: here the lower length of cloth ends and the upper one begins. */
const LOOM_METERS = 1.62;

/** A place that no soil reaches, to ask for the color of clean cloth. */
const HIGH = new Vector3(0, 9, 0);

/** A repeatable number from 0 to 1 for one small thing of this house. */
export const chance = (house: House, index: number): number => {
  const value = Math.sin((house.traits.seed + index) * 91.7) * 431.3;
  return value - Math.floor(value);
};

/** Upper edge of the apron, in meters. It hangs from the bands and sags between them. */
export function apronTop({ form, traits }: House, t: number, side: Side): number {
  const [from, to] = form.strapsAround(t);
  const b = clamp01((t - from) / (to - from));
  return (side === 1 ? FRONT_APRON_METERS : traits.apronMeters) - 0.24 * b * (1 - b);
}

/** Even steps that crowd toward both ends, where cloth turns. */
export const crowded = (from: number, to: number, count: number): number[] =>
  Array.from({ length: count + 1 }, (_, i) => {
    const u = i / count;
    return lerp(from, to, u - (Math.sin(u * Math.PI * 2) / (Math.PI * 2)) * 0.7);
  });

/** The place in a bay where a person of average height has cut out what was torn, and sewn cloth over it. */
function addPatch(house: House, from: number, to: number, side: Side): void {
  const { parts, form, traits } = house;
  const middle = lerp(1.35, 1.95, traits.repairUp);
  const [half, tall] = [0.22, 0.17];
  const center = lerp(from, to, 0.5);
  const at = (u: number, v: number, lift: number): Vector3 => {
    const y = middle + v * tall + 0.02 * u;
    const t = center + (u * half) / form.lengthMeters;
    const s = form.shareAt(t, y);
    return form.skinPoint(t, s, side, false).addScaledVector(form.baseNormal(t, s, side), lift);
  };
  const line = [-1, -0.5, 0, 0.5, 1];
  // A light tape is sewn over its raw edge, so the patch stands in a frame.
  for (const [size, lift, color] of [
    [1.13, 0.016, PALETTE.rope],
    [1, 0.02, blend(traits.repairCloth, PALETTE.canvas, 0.3)],
  ] as const)
    parts.add(
      'canvas',
      gridSurface(
        [-1, 0, 1].map((v) => line.map((u) => at(u * size, v * size, lift))),
        { flip: side === 1 },
      ),
      color,
    );
}

/** The band in the seam between two bays. Both panels lap over it, so that no light gets out. */
function addBand(house: House, strap: number, side: Side): void {
  const { parts, form } = house;
  const low = form.shareAt(strap, FRONT_APRON_METERS - 0.05);
  const strip = Array.from({ length: 5 }, (_, i) => {
    const s = lerp(low, UPRIGHT, i / 4);
    // It is flat and wide, and the panels rise on both sides of it.
    return [-1.8, 1.8].map((share) =>
      form
        .skinPoint(strap, s, side, false)
        .addScaledVector(form.baseNormal(strap, s, side), 0.004)
        .add(new Vector3(-share * BAND_METERS, 0, 0)),
    );
  });
  // It goes on up behind the collars to the roof.
  strip.push(
    strip[strip.length - 1]!.map((p) => p.clone().setY(roofBelow(house, strap, p.z, side) - 0.018)),
  );
  const cloth = clothPaint(house)(HIGH, 0);
  parts.add('canvas', gridSurface(strip, { flip: side === 1 }), shade(cloth, 0.72));
}

/**
 * The wall is pieced, one panel to a bay. All panels are of one undyed cloth and stay empty, so that
 * the house has one large light face between its roof and its foot; only the years have given each a
 * tone of its own.
 */
export function addWall(house: House, side: Side): void {
  const { parts, form, traits } = house;
  const openings = form.openings.filter((opening) => opening.side === side);
  const cloth = clothPaint(house);
  const half = BAND_METERS / form.lengthMeters;
  const holds = form.straps.filter((at) => side === -1 || at !== form.windowStrap);
  const tones: Color[] = [
    cloth(HIGH, 0),
    blend(PALETTE.canvas, PALETTE.linen, 0.5),
    blend(PALETTE.canvas, PALETTE.ballast, 0.16),
  ];
  holds.slice(0, -1).forEach((from, bay) => {
    const to = holds[bay + 1]!;
    const meters = (to - from) * form.lengthMeters;
    const isPierced = openings.some(({ center }) => {
      const t = form.tAt(center.x, center.y);
      return t > from && t < to;
    });
    // At both ends of the house the cloth goes on into its clamp.
    const first = bay === 0 ? 0.002 : from + half;
    const last = to === 1 ? END_EDGE : to - half;
    // Cloth turns in beside the bands and is nearly flat between them.
    const columns = isPierced
      ? crowded(first, last, Math.round(meters * 7))
      : [0, 0.05, 0.15, 0.36, 0.64, 0.85, 0.95, 1].map((u) => lerp(first, last, u));
    const rowCount = isPierced ? 9 : 4;
    const rows = Array.from({ length: rowCount + 1 }, (_, r) =>
      columns.map((t) => {
        const foot = form.shareAt(t, apronTop(house, t, side) - 0.05);
        const point = form.skinPoint(t, lerp(foot, UPRIGHT, r / rowCount), side, isPierced);
        if (r === 0) point.z -= side * 0.04;
        for (const opening of openings) snapToEdge(opening, point, CUT_EDGE_METERS, 0.11);
        return point;
      }),
    );
    const isCut = (r: number, c: number): boolean =>
      openings.some((opening) =>
        [rows[r]![c]!, rows[r]![c + 1]!, rows[r + 1]![c]!, rows[r + 1]![c + 1]!].some(
          (point) => distanceTo(opening, point.x, point.y) < CUT_EDGE_METERS - 0.004,
        ),
      );
    const share = chance(house, bay * 7 + side * 2);
    parts.add(
      'canvas',
      gridSurface(rows, { flip: side === 1, keep: (r, c) => !isCut(r, c) }),
      shade(tones[Math.floor(share * 2.999)]!, 1 - 0.05 * ((share * 7) % 1)),
    );
    const isFree = side === 1 ? !isPierced : traits.rear[bay] === 'none' && !isPierced;
    if (isFree) {
      // The upper length laps over the lower one, so that nothing runs in.
      const lap = [0.012, -0.008].map((above) =>
        columns.map((t) => {
          const s = form.shareAt(t, LOOM_METERS + above);
          return form
            .skinPoint(t, s, side, false)
            .addScaledVector(form.baseNormal(t, s, side), 0.012);
        }),
      );
      parts.add('canvas', hem(lap[0]!, lap[1]!, new Vector3(0, 0, side)), PALETTE.ballast);
    }
    if (side === -1 && traits.mendedBay === bay) addPatch(house, from, to, side);
    // Behind the eaves a collar of roof cloth closes the gap, so that no dust gets under the roof.
    const collar = [0, 1].map((up) =>
      columns.map((t) => {
        const point = form.skinPoint(t, UPRIGHT - 0.004, side, isPierced);
        point.z += side * (0.014 - 0.09 * up);
        return up === 1 ? point.setY(roofBelow(house, t, point.z, side) - 0.018) : point;
      }),
    );
    parts.add('canvas', gridSurface(collar, { flip: side === 1 }), shade(traits.roofs[0]!, 0.5));
    if (bay > 0) addBand(house, from, side);
  });
}

/** Where the lower edge of a wall lies at one place of the house. */
export const footOf = (form: HouseForm, t: number): number =>
  Math.min(form.shiftAlong(Math.min(t, END_EDGE), 0.2), 3.08);
