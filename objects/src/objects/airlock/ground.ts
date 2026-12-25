import { type BufferGeometry, Vector3 } from 'three';
import { PALETTE } from '../../kit/palette';
import { clamp01, gridSurface, lerp, smoothstep } from '../../kit/shapes';
import { boxLoop, contactShade, type GroundAt, soilLip } from '../../kit/soft-parts';
import { addRetainingWalls } from './bags';
import { CRATE, DOOR, FLAP_LENGTH } from './form';
import { film } from './shade';
import { addDoorstep, addRidge } from './traces';
import type { Airlock } from './traits';

const HALF = CRATE.width / 2;
const { front: FRONT, back: BACK } = CRATE;

/** Height of one step of the bank: as high as a shovel lifts without effort. */
const STEP = 0.52;

/** Half the width of what stands in the bank, which gets narrower behind the crate. */
const halfAt = (z: number): number =>
  lerp(lerp(HALF, 0.9, smoothstep(BACK, -2.05, z)), 0.55, smoothstep(-1.7, -3.2, z));

/**
 * The hill that the way leads into. It starts low beside the entrance, climbs along the crate, and
 * closes over the throat. It keeps out the cold and the radiation.
 */
export function bankOf({ form, traits }: Airlock): GroundAt {
  if (!form.isBuried) return () => 0;
  const { seed } = traits;
  return (x, z) => {
    const uneven =
      1 +
      0.025 * Math.sin(x * 1.7 + z * 1.1 + seed) +
      0.012 * Math.sin(z * 3.1 - x * 2.3 + seed * 2) +
      0.006 * Math.sin(x * 7.3 + z * 5.1 + seed * 3);
    const along = clamp01((FRONT - z) / (FRONT - BACK));
    const isRight = smoothstep(-0.9, 0.9, x);
    const wall = lerp(lerp(0.54, 1.46, along), lerp(0.36, 1.32, along ** 1.1), isRight);
    // It rises behind the collar, so that the arch of the way in stays free.
    const rear = smoothstep(-1.5, lerp(-2.2, -3.3, smoothstep(0.3, 1.8, Math.abs(x))), z);
    const top = lerp(wall, 2.2, rear) * (1 - smoothstep(-2.8, -6.8, z));
    // In front of the crate the bags hold it back, so that nothing slides before the door.
    const aside = Math.abs(x) - halfAt(z);
    const open = smoothstep(
      FRONT - 0.04,
      FRONT + 0.06 + 1.1 * Math.min(0.5, Math.max(0, aside)),
      z,
    );
    const distance = Math.max(0, aside - 0.34 * open);
    const share = clamp01(1 - distance / (0.35 + top * 1.7));
    const dome = smoothstep(BACK + 0.3, BACK - 0.5, z);
    const slope = lerp(
      share ** 1.45 * (1 + 0.3 * (1 - share)),
      share * share * (3 - 2 * share),
      dome,
    );
    const held = lerp(1, smoothstep(0.04, 0.46, aside), open);
    const front = 1 - smoothstep(0.1, isRight > 0.5 ? 1.35 : 1.6, z - FRONT);
    // Soil that slid down the panel lies against it as a small uneven heap.
    const spill =
      0.05 *
      Math.exp(-((Math.max(0, aside) / 0.085) ** 2)) *
      (0.75 + 0.3 * Math.sin(z * 5.3 + seed) + 0.14 * Math.sin(z * 13 + seed * 4)) *
      (1 - open) *
      smoothstep(0, 0.2, top);
    // Beside the front frame it has slumped, so that no wall of loose soil stands in the open.
    const slump = 1 - 0.9 * (1 - smoothstep(0.03, 0.34, aside)) * smoothstep(0.42, FRONT - 0.02, z);
    const heap = top * slope * held * front * uneven * slump;
    // Whoever heaped it up stood on it and shoveled in steps, and the steps slumped.
    const wander =
      0.34 * Math.sin(x * 0.9 + z * 0.7 + seed) + 0.1 * Math.sin(z * 1.9 - x * 1.3 + seed * 2);
    const level = heap / STEP + wander;
    const cut = (-Math.sin(level * Math.PI * 2) / (Math.PI * 2)) * STEP * 0.8;
    const patchy = 0.68 + 0.27 * Math.sin(x * 0.9 - z * 1.3 + seed * 1.7);
    const isFree = Math.max(smoothstep(0.14, 0.6, aside), smoothstep(-2.2, -2.8, z));
    return heap + cut * patchy * isFree * smoothstep(0.12, 0.4, heap) + Math.max(0, spill);
  };
}

/** Normals of the soil itself, so that light does not show the grid. */
function smooth(geometry: BufferGeometry, heightAt: GroundAt): BufferGeometry {
  const position = geometry.getAttribute('position');
  const normals = geometry.getAttribute('normal');
  const e = 0.04;
  for (let i = 0; i < position.count; i += 1) {
    const [x, z] = [position.getX(i), position.getZ(i)];
    const share = smoothstep(0.0, 0.08, position.getY(i));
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

/**
 * Where the soil starts: a line just inside the frame of the crate, from the front of the deck on one
 * side around the back to the other. Each place has the direction in which the bank runs out.
 */
function bankLine(): { x: number; z: number; out: [number, number]; reach: number }[] {
  const x = HALF - 0.02;
  const corner = 0.16;
  const back = BACK - 0.03;
  // Close together at the front frame, where the bank ends within a hand.
  const along = [
    ...[2.75, 2.6, 2.45, 2.3, 2.15, 2, 1.85, 1.7, 1.56, 1.43, 1.32, 1.24],
    ...Array.from({ length: 13 }, (_, i) => 1.19 - i * 0.022),
    ...[0.87, 0.78, 0.66, 0.52, 0.38, 0.24, 0.1, -0.04, -0.18, -0.32, -0.46, -0.6, -0.72, -0.82],
  ];
  const side = along.map((z) => ({
    x,
    z,
    out: [1, 0] as [number, number],
    reach: lerp(3.3, 2.1, smoothstep(0.4, 1.6, z)),
  }));
  const turns = 14;
  const bend = Array.from({ length: turns + 1 }, (_, i) => {
    const angle = (i / turns) * (Math.PI / 2);
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    return {
      x: x - corner + c * corner,
      z: back + corner - s * corner,
      out: [c, -s] as [number, number],
      reach: lerp(3.3, 5.7, smoothstep(0, 1, i / turns)),
    };
  });
  const half = [
    ...side,
    ...bend,
    ...[0.8, 0.6, 0.4, 0.2].map((at) => ({
      x: at,
      z: back,
      out: [0, -1] as [number, number],
      reach: 5.7,
    })),
  ];
  const middle = { x: 0, z: back, out: [0, -1] as [number, number], reach: 5.7 };
  const mirrored = half
    .map((place) => ({
      ...place,
      x: -place.x,
      out: [-place.out[0], place.out[1]] as [number, number],
    }))
    .reverse();
  return [...half, middle, ...mirrored];
}

function addHill({ parts }: Airlock, heightAt: GroundAt): void {
  const line = bankLine();
  const rings = 27;
  const rows = Array.from({ length: rings + 1 }, (_, ring) => {
    const u = ring / rings;
    return line.map(({ x, z, out, reach }) => {
      const far = u ** 1.25 * reach;
      const at = new Vector3(x + out[0] * far, 0, z + out[1] * far);
      return at.setY(heightAt(at.x, at.z) * (1 - smoothstep(0.86, 1, u)) - 0.008);
    });
  });
  parts.add('ground', smooth(gridSurface(rows, { flip: true }), heightAt), PALETTE.linen);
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
