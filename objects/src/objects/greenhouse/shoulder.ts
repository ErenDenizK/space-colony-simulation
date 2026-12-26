import { Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, type PartBin } from '../../kit/shapes';
import { BAY_METERS, type Hull, NECK_METERS, SHOULDER } from './form';
import { tallCropOf } from './bush';
import type { LitCloth } from './lit-cloth';

/** Channels of wadding run along it, one above the other like shingles. */
const CHANNELS = 2;
/** The bay whose panel tore, and was sewn again from the cloth of ballast bags. */
const MENDED_BAY = 7;
/** Undyed wadding that has stood in the weather, a step darker than the skin of a house. */
const WADDING = shade(blend(PALETTE.canvas, PALETTE.rope, 0.35), 0.86);

/** Maize needs the height and the sun, so over its bays the quilt is rolled up to the ridge. */
export const isRolledUp = (bay: number): boolean => tallCropOf(bay) === 'maize';

/**
 * The quilt on the shoulder. The side of the wind sees only cold sky, so it is wadded where the
 * roof turns over, and its pale lining throws the light of the lamps back down on the beds. Each
 * channel laps over the one below. Seams and straps are dark from years of dust in their folds, so
 * the channels can be told apart without a sun. By night the lamps shine through where the wadding
 * is thin: at the seams and along the lower lip.
 */
export function addShoulder(parts: PartBin, cloth: LitCloth, hull: Hull): void {
  const { low, high } = SHOULDER;
  const at = (a: number, up: number, lift: number): Vector3 => {
    const { point, normal } = hull.base(a, lerp(low, high, up / CHANNELS), -1);
    return point.addScaledVector(normal, lift);
  };
  const shares = [0, 0.22, 0.5, 0.78, 1];
  for (let bay = 0; bay < hull.bays; bay += 1) {
    const start = NECK_METERS + bay * BAY_METERS;
    if (isRolledUp(bay)) {
      addRolledUp(parts, hull, start);
      continue;
    }
    const color =
      bay === MENDED_BAY
        ? shade(PALETTE.ballast, 0.92)
        : shade(WADDING, [1, 0.92, 1.04, 0.95][bay % 4]!);
    for (let channel = 0; channel < CHANNELS; channel += 1) {
      const isHem = channel === 0;
      // The lip turns under, back to the film. Above, the channel goes below the lip of the next.
      const rows = [
        { share: 0.05, thick: -0.28, tone: 0.3, light: 0.85 },
        { share: 0, thick: 1, tone: 0.92, light: isHem ? 0.62 : 0.3 },
        { share: 0.42, thick: 0.95, tone: 1.06, light: 0.2 },
        { share: 1.02, thick: 0.42, tone: 0.55, light: 0.42 },
      ];
      cloth.add(
        rows.map(({ share, thick }) =>
          shares.map((u) => {
            // Straps pinch it at both ends of a bay, and between them its hem hangs lower.
            const free = (4 * u * (1 - u)) ** 0.45;
            const sag = isHem && share < 0.1 ? 0.09 * free : 0;
            return at(start + u * BAY_METERS, channel + share - sag, 0.045 + free * 0.115 * thick);
          }),
        ),
        (row, column) => {
          const u = shares[column]!;
          return shade(color, rows[row]!.tone * (u === 0 || u === 1 ? 0.55 : 1));
        },
        (row, column) => {
          const u = shares[column]!;
          return u === 0 || u === 1 ? 0.45 : rows[row]!.light;
        },
      );
    }
  }
  for (let bay = 0; bay < hull.bays; bay += 1)
    if (!isRolledUp(bay)) addLining(parts, NECK_METERS + bay * BAY_METERS, at);
}

/** How the lining runs from its hem up to the ridge, and how dark it is there. */
const LINING = [
  // The hem is rolled inward around a cord.
  { up: 0.1, sag: 0.01, tone: 0.3 },
  { up: 0.06, sag: 0.05, tone: 0.52 },
  { up: 0.2, sag: 0.03, tone: 0.3 },
  { up: 0.5, sag: 0.055, tone: 0.52 },
  { up: 0.82, sag: 0.03, tone: 0.3 },
  { up: 1.14, sag: 0.055, tone: 0.47 },
  { up: 1.46, sag: 0.03, tone: 0.27 },
  { up: 2, sag: 0.02, tone: 0.26 },
] as const;

/**
 * The lining of one panel, as one sees it from the walkway: old linen that hangs down a little
 * between two hoops, with three seams along it and a rolled hem that two ties hold up. Leaves and
 * damp have stained it, so it is far darker than the lamps beside it.
 */
function addLining(
  parts: PartBin,
  start: number,
  at: (a: number, up: number, lift: number) => Vector3,
): void {
  const shares = [0.03, 0.26, 0.74, 0.97];
  const color = blend(PALETTE.linen, PALETTE.rope, 0.35);
  const hang = (u: number): number => Math.sqrt(Math.max(0, 4 * u * (1 - u)));
  parts.add(
    'room',
    gridSurface(
      LINING.map(({ up, sag }) =>
        shares.map((u) =>
          at(start + u * BAY_METERS, up + 0.07 * hang(u) * (1 - up / 2) - 0.07, -sag * hang(u)),
        ),
      ),
      { flip: true },
    ),
    (_p, _n, index) => {
      const [row, u] = [Math.floor(index / shares.length), shares[index % shares.length]!];
      return shade(color, LINING[row]!.tone * lerp(0.62, 1, hang(u)));
    },
  );
  // The hem hangs from the hoops by ties of webbing.
  for (const u of [0.2, 0.8]) {
    const tie = [0, 0.3].map((up) =>
      [-0.016, 0.016].map((aside) => at(start + u * BAY_METERS + aside, up, -0.075 * hang(u))),
    );
    parts.add('room', gridSurface(tie, { flip: true }), shade(PALETTE.webbing, 0.55));
  }
}

/** A panel rolled up against the ridge, with two ties around it. */
function addRolledUp(parts: PartBin, hull: Hull, start: number): void {
  const radius = 0.088;
  const around = 8;
  const ring = (a: number, scale: number): Vector3[] => {
    const { point, normal } = hull.base(a, SHOULDER.high - 0.035, -1);
    const side = new Vector3(1, 0, 0).cross(normal);
    point.addScaledVector(normal, radius + 0.015);
    return Array.from({ length: around }, (_, i) => {
      const angle = (i / around) * Math.PI * 2;
      const r = radius * scale;
      return point
        .clone()
        .addScaledVector(normal, Math.cos(angle) * r)
        .addScaledVector(side, Math.sin(angle) * r);
    });
  };
  const [from, to] = [start + 0.05, start + BAY_METERS - 0.05];
  const places: [number, number][] = [
    [from, 0.02],
    [from, 0.9],
    [lerp(from, to, 0.14), 1.04],
    [lerp(from, to, 0.27), 0.82],
    [lerp(from, to, 0.5), 1.06],
    [lerp(from, to, 0.73), 0.82],
    [lerp(from, to, 0.86), 1.04],
    [to, 0.9],
    [to, 0.02],
  ];
  parts.add(
    'canvas',
    gridSurface(
      places.map(([a, scale]) => ring(a, scale)),
      { closed: true, flip: true },
    ),
    (_p, _n, index) => shade(WADDING, [1, 0.8, 0.98, 0.72][index % 4]!),
  );
  for (const share of [0.27, 0.73]) {
    const a = lerp(from, to, share);
    parts.add(
      'canvas',
      gridSurface([ring(a - 0.022, 0.9), ring(a + 0.022, 0.9)], { closed: true, flip: true }),
      PALETTE.shellDark,
    );
  }
}
