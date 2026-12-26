import { Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { clamp01, gridSurface, lerp, rod, softBox, stage } from '../../kit/shapes';
import type { Spot } from '../../kit/soft-parts';
import { CRATE, HOOP_METERS, LASHING_METERS } from './crate';
import { HEAD_LINE_METERS } from './form';
import { band, cap, slab } from './plain';
import type { House } from './traits';

/**
 * The cloth of the roof runs on over the crate as one filled cover, so that the airlock is shielded
 * too and the house keeps one hide and one ridge. It has six cells. The hoops of the crate and one
 * strap across press the seams between them, and its edge comes down onto the crate all around.
 */

/** The corner of the crate, around which the cover bends. */
const CORNER = 0.34;
const [LEFT, RIGHT, BEND] = [CRATE.left + CORNER, CRATE.right - CORNER, CRATE.top - CORNER];
/** It begins low on the shoulder of the crate that faces the house, just clear of the roof there. */
const TUCKED = 0.8;
const FLAT = RIGHT - LEFT;
const LENGTHS = [TUCKED * CORNER, FLAT, (Math.PI / 2) * CORNER, BEND - HEAD_LINE_METERS] as const;
const TOTAL = LENGTHS[0] + LENGTHS[1] + LENGTHS[2] + LENGTHS[3];
const HALF_WIDTH = 1.8;
/** Where the strap lies that goes across. */
const ACROSS = LENGTHS[0] + FLAT * 0.47;
/** Thickness in a seam, and how much more there is on the crown of a cell. */
const [SEAM, CROWN] = [0.11, 0.21];
/** All around it ends in a flat hem, where both layers are sewn together without filling. */
const HEM = 0.065;
/** Half of what a strap presses flat. */
const PRESSED = 0.045;

const round = (meters: number, reach: number): number =>
  Math.sqrt(1 - (1 - clamp01(meters / reach)) ** 2);

/** The crate under the cover: `d` counts meters from the house over the top and down the far end. */
function crateAt(meters: number, z: number): Spot {
  let d = meters;
  const around = (x: number, angle: number): Spot => {
    const normal = new Vector3(Math.sin(angle), Math.cos(angle), 0);
    return { point: new Vector3(x, BEND, z).addScaledVector(normal, CORNER), normal };
  };
  if (d < LENGTHS[0]) return around(LEFT, d / CORNER - TUCKED);
  d -= LENGTHS[0];
  if (d < FLAT) return { point: new Vector3(LEFT + d, CRATE.top, z), normal: new Vector3(0, 1, 0) };
  d -= FLAT;
  if (d < LENGTHS[2]) return around(RIGHT, d / CORNER);
  return {
    point: new Vector3(CRATE.right, BEND - (d - LENGTHS[2]), z),
    normal: new Vector3(1, 0, 0),
  };
}

/** Thickness of the cover. The spine sinks into the cells in the middle. */
function thickness(d: number, z: number): number {
  // At the far end the filling has sunk away from the hem, so the cover runs out thin there, and
  // light still falls on it.
  const sunk = clamp01((TOTAL - d - HEM) / 0.44) ** 0.62;
  const rim = round(d - HEM, 0.26) * sunk * round(HALF_WIDTH - Math.abs(z) - HEM, 0.22);
  const fromHoop = Math.max(0, Math.abs(Math.abs(z) - HOOP_METERS) - PRESSED);
  const fromStrap = Math.max(0, Math.abs(d - ACROSS) - PRESSED);
  const isUnderSpine = d < LENGTHS[0] + FLAT + 0.1;
  const spine = isUnderSpine ? 0.09 * Math.exp(-((z / 0.24) ** 2)) : 0;
  const full = round(fromHoop, 0.46) * round(fromStrap, 0.5);
  return (SEAM + (CROWN - spine) * full) * rim + 0.014;
}

/** A place on the outside of the cover. */
export function saddleAt(d: number, z: number, lift = 0): Spot {
  const { point, normal } = crateAt(d, z);
  return { point: point.addScaledVector(normal, thickness(d, z) + lift), normal };
}

/** Steps that crowd toward both ends, where the cloth turns. */
const turning = (from: number, to: number, count: number): number[] =>
  Array.from({ length: count + 1 }, (_, i) => {
    const u = i / count;
    return lerp(from, to, u - (Math.sin(u * Math.PI * 2) / (Math.PI * 2)) * 0.72);
  });

function addCover({ parts, traits }: House): void {
  const bend = LENGTHS[0] + FLAT;
  const ds = [
    0,
    ...turning(HEM, ACROSS - PRESSED, 6),
    ...turning(ACROSS + PRESSED, bend - 0.1, 4),
    ...[0.05, 0.17, 0.29, 0.41].map((d) => bend + d),
    ...[0.29, 0.18, 0.1, HEM, 0].map((left) => TOTAL - left),
  ];
  const side = [...turning(HOOP_METERS + PRESSED, HALF_WIDTH - HEM, 6), HALF_WIDTH];
  const half = turning(0, HOOP_METERS - PRESSED, 4).slice(1);
  const zs = [
    ...side.map((z) => -z).reverse(),
    ...half.map((z) => -z).reverse(),
    0,
    ...half,
    ...side,
  ];
  parts.add(
    'roof',
    gridSurface(ds.map((d) => zs.map((z) => saddleAt(d, z).point))),
    (_position, _normal, index) => {
      const [d, z] = [ds[Math.floor(index / zs.length)]!, Math.abs(zs[index % zs.length]!)];
      const isRim = d < 0.01 || d > TOTAL - 0.01 || z > HALF_WIDTH - 0.01;
      const isPressed = Math.abs(z - HOOP_METERS) < 0.05 || Math.abs(d - ACROSS) < 0.05;
      if (isRim) return blend(traits.saddle, PALETTE.rope, 0.55);
      return shade(traits.saddle, isPressed ? 0.84 : 1);
    },
  );
}

function addLashing({ parts, form }: House): void {
  const strap = (path: readonly Spot[]): void => {
    parts.add(
      'canvas',
      band(
        path.map(({ point }) => point),
        path.map(({ normal }) => normal),
        0.07,
      ),
      shade(PALETTE.webbing, 0.78),
    );
  };
  const buckle = (at: Vector3, size: [number, number, number]): void => {
    parts.add('fittings', slab(size, at), shade(PALETTE.steel, 0.7));
  };
  const up = new Vector3(0, 1, 0);
  const lift = 0.014;
  // One strap goes across under the spine and ends in a buckle on each rim of the crate.
  const half = [
    0,
    0.4,
    HOOP_METERS,
    1.2,
    ...[0.22, 0.14, 0.07, 0.02].map((left) => HALF_WIDTH - left),
  ];
  const end = new Vector3(0, CRATE.top + 0.016, CRATE.front - 0.1);
  end.x = crateAt(ACROSS, 0).point.x;
  const toRim = (side: number): Spot[] => [
    ...half.map((z) => saddleAt(ACROSS, side * z, lift)),
    { point: end.clone().setZ(side * end.z), normal: up },
  ];
  strap([...toRim(-1).reverse(), ...toRim(1).slice(1)]);
  const tip = form.spinePoint(form.spineStart);
  const tipD = LENGTHS[0] + tip.x - LEFT;
  for (const side of [1, -1]) {
    buckle(end.clone().setZ(side * end.z), [0.11, 0.03, 0.08]);
    // One lies on each hoop, from the roof to the lashing ring of the crate.
    const ring = new Vector3(CRATE.right + 0.062, LASHING_METERS + 0.06, side * HOOP_METERS);
    const stops = [
      0.02,
      0.08,
      0.2,
      LENGTHS[0],
      ACROSS,
      ...turning(LENGTHS[0] + FLAT - 0.1, TOTAL - 0.24, 5),
      ...[0.14, 0.06, 0.01].map((left) => TOTAL - left),
    ];
    strap([
      ...stops.map((d) => saddleAt(d, side * HOOP_METERS, lift)),
      { point: ring, normal: new Vector3(1, 0, 0) },
    ]);
    parts.add('fittings', slab([0.04, 0.12, 0.1], ring, { hidden: ['left'] }), PALETTE.steel);
    parts.add(
      'fittings',
      cap(ring.clone().setX(ring.x + 0.02), new Vector3(1, 0, 0), 0.02, 0.012),
      PALETTE.fitting,
    );
    // From the end of the spine a bridle runs over the last cell to both of them. That is the last
    // pull of the whole ridge.
    strap([
      {
        point: tip.clone().add(new Vector3(0.02, -0.01, side * 0.1)),
        normal: new Vector3(0.3, 1, 0).normalize(),
      },
      ...Array.from({ length: 7 }, (_, i) => {
        const u = (i + 1) / 7;
        return saddleAt(tipD + 0.3 * u, side * lerp(0.13, HOOP_METERS - 0.02, u), lift);
      }),
    ]);
  }
}

/** The dry stores of a large household ride on the crate, where no sand reaches them. */
function addStores({ parts, traits }: House): void {
  const web = shade(PALETTE.webbing, 0.7);
  const top = CRATE.top + SEAM + CROWN;
  const chest = new Vector3(4.72, top + 0.13, -1.27);
  const size: [number, number, number] = [1.05, 0.36, 0.6];
  parts.add(
    'hard',
    softBox(size, chest.toArray(), 0.05),
    blend(PALETTE.accent, PALETTE.webbing, 0.4),
  );
  for (const dx of [-0.3, 0.3])
    parts.add(
      'hard',
      slab([0.06, size[1] + 0.02, size[2] + 0.02], [chest.x + dx, chest.y, chest.z], {
        hidden: ['bottom'],
      }),
      web,
    );
  const roll = new Vector3(4.55, top + 0.12, 1.25);
  const along = (dx: number): Vector3 => roll.clone().setX(roll.x + dx);
  parts.add('canvas', rod(along(-0.95), along(0.95), 0.19, 12), traits.awning);
  for (const dx of [-0.6, 0.6])
    parts.add('canvas', rod(along(dx - 0.03), along(dx + 0.03), 0.198, 12), web);
}

export function addSaddle(house: House): void {
  stage('saddle', () => addCover(house));
  stage('lashing', () => addLashing(house));
  if (house.traits.hasStoresOnCrate) stage('stores', () => addStores(house));
}
