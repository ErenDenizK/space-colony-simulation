import { type BufferGeometry, Vector3 } from 'three';
import { PALETTE } from '../../kit/palette';
import { gridSurface, lerp, smoothstep, turned } from '../../kit/shapes';
import { boxLoop, circleLoop, contactShade, type GroundAt, soilLip } from '../../kit/soft-parts';
import { addRetainingWalls } from './bags';
import { addBackOfHill, workedSlope } from './behind';
import { CRATE, DOOR, FLAP_LENGTH } from './form';
import { film } from './shade';
import { addDoorstep, addRidge } from './traces';
import type { Airlock } from './traits';

const HALF = CRATE.width / 2;
const { front: FRONT, back: BACK } = CRATE;

/** The buried room begins behind the throat; over the middle of it the hill is highest. */
const HILL = { top: 2.3, crest: -2.9, reach: 4.35 } as const;

/** Half the width of what stands in the bank, which gets narrower behind the crate. */
const halfAt = (z: number): number => lerp(HALF, 0.35, smoothstep(BACK, -3.4, z));

/**
 * The hill that the way leads into: one soft shape. It starts low beside the entrance, climbs along
 * the crate, closes over the throat, and lies over the room behind it. It keeps out the cold and
 * the radiation.
 */
export function bankOf({ form, traits }: Airlock): GroundAt {
  if (!form.isBuried) return () => 0;
  const { seed } = traits;
  return (x, z) => {
    const uneven =
      1 +
      0.03 * Math.sin(x * 0.9 + z * 0.7 + seed) +
      0.012 * Math.sin(z * 1.7 - x * 1.4 + seed * 2);
    const isRight = smoothstep(-0.9, 0.9, x);
    const top = lerp(lerp(0.5, 0.34, isRight), HILL.top, smoothstep(1.3, -3.2, z));
    // In front of the crate the bags hold it back, so that nothing slides before the door.
    const aside = Math.max(0, Math.abs(x) - halfAt(z));
    const open = smoothstep(FRONT - 0.04, FRONT + 0.06 + 1.1 * Math.min(0.5, aside), z);
    const reach = lerp(1.0, HILL.reach, smoothstep(0.3, HILL.top, top));
    // Level at the crest and level where it runs out into the plain, on every side.
    const away = Math.hypot(
      Math.max(0, aside - 0.34 * open) / reach,
      Math.max(0, HILL.crest - z) / HILL.reach,
    );
    const slope = Math.max(0, 1 - away * away) ** 2;
    const held = lerp(1, smoothstep(0.04, 0.46, aside), open);
    const front = 1 - smoothstep(0.1, lerp(1.6, 1.35, isRight), z - FRONT);
    // Beside the front frame it has slumped, so that no wall of loose soil stands in the open.
    const slump = 1 - 0.9 * (1 - smoothstep(0.03, 0.8, aside)) * smoothstep(0.1, FRONT - 0.02, z);
    // Soil that slid down the panel lies against it as a small uneven heap.
    const spill =
      0.04 *
      Math.exp(-((aside / 0.085) ** 2)) *
      (0.75 + 0.25 * Math.sin(z * 5.3 + seed)) *
      (1 - open) *
      smoothstep(BACK - 0.3, BACK, z);
    return workedSlope(x, z, top * slope * held * front * uneven * slump + spill);
  };
}

/** Normals of the soil itself, so that light does not show the grid. */
function smooth(geometry: BufferGeometry, heightAt: GroundAt): BufferGeometry {
  const position = geometry.getAttribute('position');
  const normals = geometry.getAttribute('normal');
  const e = 0.04;
  for (let i = 0; i < position.count; i += 1) {
    const [x, z] = [position.getX(i), position.getZ(i)];
    const share = smoothstep(-0.008, 0.05, position.getY(i));
    const normal = new Vector3(
      (heightAt(x - e, z) - heightAt(x + e, z)) * share,
      2 * e,
      (heightAt(x, z - e) - heightAt(x, z + e)) * share,
    ).normalize();
    normals.setXYZ(i, normal.x, normal.y, normal.z);
  }
  return geometry;
}

/** Where the bank meets the crate, light hardly gets in: a soft shade on the soil and the panel. */
function addFootShade({ parts }: Airlock, heightAt: GroundAt): void {
  const line = Array.from({ length: 40 }, (_, i) => lerp(FRONT - 0.01, BACK, i / 39));
  for (const side of [-1, 1]) {
    const soil = [
      [-0.01, 0.2],
      [0.03, 0.15],
      [0.08, 0.07],
      [0.16, 0],
    ] as const;
    parts.add(
      'contact',
      gridSurface(
        soil.map(([out]) =>
          line.map((z) => {
            const x = side * (HALF + out);
            return new Vector3(x, heightAt(x, z) + 0.012, z);
          }),
        ),
        { flip: side > 0 },
      ),
      (_p, _n, index) => film(soil[Math.floor(index / line.length)]![1]),
    );
    const panel = [
      [-0.02, 0.16],
      [0.03, 0.11],
      [0.08, 0.05],
      [0.15, 0],
    ] as const;
    parts.add(
      'contact',
      gridSurface(
        panel.map(([up]) =>
          line.map(
            (z) => new Vector3(side * (HALF + 0.003), heightAt(side * (HALF + 0.01), z) + up, z),
          ),
        ),
        { flip: side < 0 },
      ),
      (_p, _n, index) => film(panel[Math.floor(index / line.length)]![1]),
    );
  }
}

/** Lines of the grid: close together at the panel and the front frame, where the soil bends most. */
const ACROSS = [
  ...[
    0.15,
    0.3,
    0.45,
    0.6,
    0.75,
    0.9,
    1.04,
    HALF - 0.02,
    1.23,
    1.28,
    1.35,
    1.44,
    1.54,
    1.65,
    1.78,
    1.92,
    2.08,
  ],
  ...Array.from({ length: 15 }, (_, i) => 2.25 + i * 0.18),
];
const DOWN = [
  ...[2.75, 2.6, 2.45, 2.3, 2.15, 2, 1.85, 1.7, 1.56, 1.43, 1.32, 1.24, 1.18, 1.13, 1.08, 1.04],
  ...[1, 0.95, 0.88, 0.78, 0.66, 0.52, 0.38, 0.24, 0.1, -0.04, -0.18, -0.32, -0.46, -0.6, -0.75],
  ...[-0.9, BACK - 0.03],
  ...Array.from({ length: 36 }, (_, i) => BACK - 0.2 - i * 0.17),
];

/** A grid over the hill, left out inside the crate, below the throat, and where the plain begins. */
function addHill({ parts }: Airlock, heightAt: GroundAt): void {
  const sink = 0.008;
  const columns = [...ACROSS.map((x) => -x).reverse(), 0, ...ACROSS];
  const rows = DOWN.map((z) => columns.map((x) => new Vector3(x, heightAt(x, z) - sink, z)));
  const isSeen = (row: number, column: number): boolean => {
    const x = Math.abs(columns[column]! + columns[column + 1]!) / 2;
    const z = (DOWN[row]! + DOWN[row + 1]!) / 2;
    if (x < HALF - 0.02 && z > BACK - 0.03) return false;
    if (x < 0.8 && z > -1.6) return false;
    return [0, 1].some((i) => [0, 1].some((k) => rows[row + i]![column + k]!.y > 0.001 - sink));
  };
  parts.add('ground', smooth(gridSurface(rows, { keep: isSeen }), heightAt), PALETTE.linen);
}

/** The room below breathes: a short pipe with a rain cap stands on the hill, over its middle. */
function addVent({ parts, form }: Airlock, heightAt: GroundAt): void {
  const [x, z] = [0.78, -2.85];
  const foot: [number, number, number] = [x, heightAt(x, z) - 0.12, z];
  const pieces = [
    [
      PALETTE.shell,
      [
        [0.078, 0],
        [0.078, 0.44],
        [0.088, 0.445],
        [0.088, 0.475],
        [0.07, 0.48],
      ],
    ],
    [
      PALETTE.rubber,
      [
        [0.058, 0.47],
        [0.058, 0.54],
      ],
    ],
    [
      PALETTE.shellDark,
      [
        [0.13, 0.535],
        [0.162, 0.52],
        [0.168, 0.53],
        [0.16, 0.56],
        [0.12, 0.592],
        [0.05, 0.606],
      ],
    ],
  ] as const;
  for (const [paint, outline] of pieces) parts.add('hard', turned(outline, foot, 24), paint);
  soilLip(parts, form.footing, circleLoop(new Vector3(x, 0, z), 0.078), {
    heightMeters: 0.04,
    reachMeters: 0.2,
    overlapMeters: 0.01,
    innerMeters: 0.02,
    shade: 0.55,
    detail: 0.5,
    groundAt: heightAt,
  });
}

export function addGround(airlock: Airlock, heightAt: GroundAt): void {
  const { parts, form } = airlock;
  const crate = boxLoop(new Vector3(0, 0, 0), CRATE.width - 0.02, FRONT - CRATE.back, 0.05);
  const middle = FRONT + 0.045 + FLAP_LENGTH / 2;
  const deck = boxLoop(new Vector3(0, 0, middle), CRATE.width - 0.08, FLAP_LENGTH, 0.09);
  if (!form.isBuried) {
    contactShade(parts, crate, { reachMeters: 0.4, strength: 0.62 });
    contactShade(parts, deck, { reachMeters: 0.3, strength: 0.4 });
    return;
  }
  addHill(airlock, heightAt);
  addFootShade(airlock, heightAt);
  addVent(airlock, heightAt);
  addBackOfHill(airlock, heightAt);
  soilLip(parts, form.footing, deck, {
    heightMeters: 0.05,
    reachMeters: 0.26,
    overlapMeters: 0.012,
    innerMeters: 0.046,
    shade: 0.62,
    detail: 0.6,
  });
  // What the broom pushes sideways fills the gap between the deck and what holds back the bank.
  for (const side of [-1, 1])
    addRidge(
      airlock,
      Array.from(
        { length: 15 },
        (_, i) => new Vector3(side * (HALF + 0.03), 0, middle + lerp(-0.62, 0.56, i / 14)),
      ),
      { height: form.deck * 0.78, width: 0.13, seed: airlock.traits.seed + side },
    );
  addRetainingWalls(airlock);
  addDoorstep(airlock, new Vector3(DOOR.x, 0, middle + FLAP_LENGTH / 2));
}
