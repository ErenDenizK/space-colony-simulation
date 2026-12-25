/**
 * Loose rock around a town.
 *
 * Rock lies where it fell or broke, so the land says how likely a block is and how large. No block
 * lies alone: smaller pieces broke off it when it came to rest. At a shore, some stand in the water.
 */

import { RandomStream } from '../core/random.ts';
import { BOULDER_VARIANTS } from './objects/rocks.ts';
import type { GroundProbe, Placement } from './settlement.ts';

/** Nobody has left a block closer to the middle of the town than this, in meters. */
const NEAREST = 40;
const FARTHEST = 680;
/** Places that are tried. How many of them get a block depends on the land. */
const TRIES = 700;
/** Tries along the edge of a sea, and how far below and above its level a stone may lie, in meters. */
const SHORE_TRIES = 2_600;
const SHORE_BAND = [-0.9, 1.1] as const;
const LARGEST = 6;
/** Pieces smaller than this are painted on the ground, see `pebbles` in `shaders/settled.ts`. */
const SMALLEST = 0.09;
/** Beyond this distance from the middle of the town, nobody comes close enough to see crumbs. */
const CRUMBS_WITHIN = 380;
/** Height over distance beyond which loose rock rolls on. */
const STEEPEST = 0.75;
/** On a slope below this, a block lies as it fell. */
const LEVEL = 0.05;

/** How far the ground rises per meter along x and z. */
type Rise = readonly [x: number, z: number];

/** Adds loose rock to a town. `free` says whether nothing else needs a place. */
export function scatterBlocks(
  placements: Placement[],
  probe: GroundProbe,
  free: (x: number, z: number, r: number) => boolean,
  key: string,
): void {
  const random = new RandomStream(key, 'boulders');
  const riseAt = (x: number, z: number, size: number): Rise => {
    const e = Math.max(0.5 * size, 0.4);
    return [
      (probe(x + e, z).y - probe(x - e, z).y) / (2 * e),
      (probe(x, z + e).y - probe(x, z - e).y) / (2 * e),
    ];
  };
  const put = (x: number, z: number, size: number, [riseX, riseZ]: Rise): boolean => {
    const { y, aboveSea = Infinity } = probe(x, z);
    const slope = Math.hypot(riseX, riseZ);
    if (aboveSea < SHORE_BAND[0] || slope > STEEPEST) return false;
    const deep = size * random.between(0.05, 0.15);
    const heading = random.between(0, Math.PI * 2);
    // It lies along the slope. If it stood level, the hill would cover all but its crown.
    const side = heading < Math.PI ? 1 : -1;
    const lies =
      slope < LEVEL
        ? { heading }
        : { heading: Math.atan2(-riseZ * side, riseX * side), roll: side * Math.atan(slope) };
    placements.push({
      kind: 'boulder',
      variant: random.integer(0, BOULDER_VARIANTS - 1),
      structure: null,
      x,
      // Large blocks lie deeper in the ground. In the sea, a stone stands on the floor.
      y: y + Math.max(Math.min(aboveSea, 0), -0.35 * size) - deep,
      z,
      ...lies,
      scale: size,
    });
    return true;
  };
  /** One large piece, a few smaller ones near it, and crumbs at its foot. */
  const group = (atX: number, atZ: number, largest: number, pieces: number): void => {
    let [x, z, size] = [atX, atZ, largest];
    for (let k = 0; k < pieces; k += 1) {
      // On the side where it broke.
      const broke = random.between(0, Math.PI * 2);
      const rise = riseAt(x, z, size);
      if (free(x, z, size + 7) && put(x, z, size, rise) && Math.hypot(x, z) < CRUMBS_WITHIN)
        for (let i = random.integer(2, 5); i > 0; i -= 1) {
          const angle = broke + random.between(-1.1, 1.1);
          const crumb = size * random.logBetween(0.07, 0.26);
          const away = size * random.between(0.5, 1.15);
          if (crumb >= SMALLEST)
            put(x + Math.sin(angle) * away, z + Math.cos(angle) * away, crumb, rise);
        }
      const turn = random.between(0, Math.PI * 2);
      const away = size * random.between(0.9, 2.2);
      x += Math.sin(turn) * away;
      z += Math.cos(turn) * away;
      size *= random.between(0.35, 0.7);
    }
  };

  for (let i = 0; i < TRIES; i += 1) {
    const r = NEAREST + (FARTHEST - NEAREST) * Math.pow(random.uniform(), 0.8);
    const angle = random.between(0, Math.PI * 2);
    const [x, z] = [Math.sin(angle) * r, Math.cos(angle) * r];
    const luck = random.uniform();
    const spread = random.logBetween(0.4, 2.3);
    const { wet, blocks } = probe(x, z);
    const { likely, meters, from } = blocks?.() ?? { likely: 0.08, meters: 0.6, from: 'rock' };
    if (wet || luck > 0.32 + 1.2 * likely) continue;
    // Beyond the town, only large ones are more than a dot.
    const usual = from === 'wall' ? meters : 0.9 * (0.7 + r / 450);
    group(x, z, Math.min(LARGEST, usual * spread), random.integer(1, 4));
  }

  if ((probe(0, 0).aboveSea ?? Infinity) > 500) return;
  // Waves carry the sand from between the stones and leave the stones.
  for (let i = 0; i < SHORE_TRIES; i += 1) {
    const r = NEAREST + (FARTHEST - NEAREST) * random.uniform();
    const angle = random.between(0, Math.PI * 2);
    const [x, z] = [Math.sin(angle) * r, Math.cos(angle) * r];
    const spread = random.logBetween(0.35, 1.9);
    const { aboveSea = Infinity } = probe(x, z);
    if (aboveSea > SHORE_BAND[0] && aboveSea < SHORE_BAND[1])
      group(x, z, spread, random.integer(2, 5));
  }
}
