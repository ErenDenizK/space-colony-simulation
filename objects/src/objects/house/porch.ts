import { Vector3 } from 'three';
import { bottle } from '../../kit/hard-parts';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, type PartBin, rod, rope, softBox } from '../../kit/shapes';
import { boxLoop, contactShade } from '../../kit/soft-parts';
import { addShovel, CRATE, DECK_METERS, hoodOf } from './crate';
import { slab } from './plain';
import { addStool } from './room';
import type { House } from './traits';

/**
 * What people do with their porch. Every house arrived in the same crate; here a neighbor sees from
 * across the way whose house it is.
 */

const MIDDLE_X = (CRATE.left + CRATE.right) / 2;
const HALF_WIDTH = (CRATE.right - CRATE.left) / 2;

/** A roll of cloth on the edge of the hood, and a cheek of cloth that keeps the wind off the door. */
function addPorchCloth({ parts, traits }: House): void {
  const { edge, along, below, length } = hoodOf(traits);
  const cloth = traits.awning;
  if (traits.hasRoll) {
    const radius = 0.075;
    const middle = edge.clone().addScaledVector(along, length + radius - 0.02);
    const at = (dx: number): Vector3 => middle.clone().setX(MIDDLE_X + dx);
    const half = HALF_WIDTH - 0.14;
    parts.add('canvas', rod(at(-half), at(half), radius, 9), cloth);
    // The core on which it turns, and the bands that hold it.
    parts.add('fittings', rod(at(-half - 0.05), at(half + 0.05), 0.022, 5), PALETTE.steel);
    for (const dx of [-half + 0.22, 0, half - 0.22])
      parts.add(
        'canvas',
        rod(at(dx - 0.025), at(dx + 0.025), radius + 0.007, 9),
        shade(PALETTE.webbing, 0.85),
      );
  }
  if (traits.cheek === 'none') return;
  const side = traits.cheek === 'left' ? -1 : 1;
  const x = MIDDLE_X + side * (HALF_WIDTH - 0.015);
  const [rows, columns] = [5, 5];
  // Below it is shorter than above, so that its free edge runs down like the edge of a jib.
  const pointAt = (u: number, v: number): Vector3 => {
    const top = edge
      .clone()
      .addScaledVector(along, 0.03 + u * (length - 0.12))
      .addScaledVector(below, 0.08);
    const foot = new Vector3(0, DECK_METERS + 0.05, edge.z + 0.03 + u * (length - 0.12) * 0.62);
    const belly = 0.09 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v);
    const hollow = 0.07 * u ** 3 * Math.sin(Math.PI * v);
    const point = top.lerp(foot, v);
    return point.setZ(point.z - hollow).setX(x + side * belly);
  };
  parts.add(
    'canvas',
    gridSurface(
      Array.from({ length: rows + 1 }, (_, r) =>
        Array.from({ length: columns + 1 }, (_, c) => pointAt(c / columns, r / rows)),
      ),
    ),
    (position) =>
      blend(cloth, PALETTE.canvasSoil, 0.35 * Math.max(0, 1 - (position.y - DECK_METERS) / 0.5)),
  );
  const hem = [
    ...Array.from({ length: 5 }, (_, i) => pointAt(i / 4, 0)),
    ...Array.from({ length: 8 }, (_, i) => pointAt(1, (i + 1) / 8)),
    ...Array.from({ length: 4 }, (_, i) => pointAt(1 - (i + 1) / 4, 1)),
  ];
  parts.add('canvas', rope(hem, 0.013, 4), PALETTE.rope);
}

/** Two boots for outside, set down side by side on a mat, one a little askew. */
function addBoots(parts: PartBin, at: Vector3, turn: number): void {
  parts.add(
    'hard',
    slab([0.46, 0.016, 0.42], [at.x, at.y + 0.008, at.z], { hidden: ['bottom'] }),
    PALETTE.rubber,
  );
  const leather = shade(PALETTE.shellInside, 0.86);
  for (const side of [-1, 1]) {
    const angle = turn + side * 0.16;
    const toWorld = (x: number, y: number, z: number): Vector3 =>
      new Vector3(
        at.x + side * 0.1 + x * Math.cos(angle) + z * Math.sin(angle),
        at.y + 0.016 + y,
        at.z - x * Math.sin(angle) + z * Math.cos(angle),
      );
    const box = (size: [number, number, number], y: number, z: number, radius: number) =>
      softBox(size, toWorld(0, y, z).toArray(), radius, [0, angle, 0]);
    parts.add('hard', box([0.135, 0.045, 0.32], 0.022, 0.03, 0.015), PALETTE.rubber);
    parts.add('hard', box([0.12, 0.11, 0.29], 0.09, 0.03, 0.05), leather);
    parts.add(
      'hard',
      rope([toWorld(0, 0.1, -0.045), toWorld(0, 0.24, -0.05), toWorld(0, 0.36, -0.04)], 0.066, 7),
      leather,
    );
    parts.add(
      'hard',
      rod(toWorld(0, 0.335, -0.042), toWorld(0, 0.375, -0.04), 0.074, 7),
      PALETTE.steel,
    );
    // One looks down into the shaft.
    parts.add(
      'hard',
      rod(toWorld(0, 0.36, -0.04), toWorld(0, 0.378, -0.04), 0.06, 7),
      PALETTE.rubber,
    );
  }
}

/** One or two small crates of the family, with a band around each and a latch. */
function addCrates(parts: PartBin, at: Vector3, seed: number): void {
  const colors = [PALETTE.shell, PALETTE.ballast, PALETTE.shellInside, PALETTE.shellDark];
  const first = Math.floor(seed) % colors.length;
  let y = at.y;
  for (let i = 0; i < (Math.floor(seed * 3) % 3 === 0 ? 1 : 2); i += 1) {
    const [width, height, depth] = i === 0 ? [0.46, 0.34, 0.62] : [0.38, 0.24, 0.42];
    const turn = i === 0 ? 0.05 : 0.32 * Math.sin(seed * 5);
    const rotation: [number, number, number] = [0, turn, 0];
    const middle = y + height / 2;
    parts.add(
      'hard',
      softBox([width, height, depth], [at.x, middle, at.z], 0.045, rotation),
      colors[(first + i) % colors.length]!,
    );
    for (const along of [-0.28, 0.28]) {
      const shift = along * depth;
      parts.add(
        'hard',
        slab(
          [width + 0.014, height + 0.01, 0.045],
          [at.x + Math.sin(turn) * shift, middle, at.z + Math.cos(turn) * shift],
          { rotation, hidden: ['bottom'] },
        ),
        PALETTE.webbing,
      );
    }
    parts.add(
      'hard',
      softBox(
        [0.09, 0.05, 0.02],
        [
          at.x + Math.sin(turn) * (depth / 2 + 0.006),
          middle + height * 0.18,
          at.z + Math.cos(turn) * (depth / 2 + 0.006),
        ],
        0.0085,
        rotation,
      ),
      PALETTE.accent,
    );
    y += height - 0.002;
  }
}

/** Places beside the way to the door: on the deck to its left and right, then on the ground. */
function addOutside({ parts, footing, traits, ground }: House): void {
  const first = traits.outsideFirst;
  const [left, right] = [CRATE.left + 0.46, CRATE.right - 0.46];
  const floor = { x: CRATE.left - 0.62, z: 3.12 };
  const places = [
    new Vector3(first === 1 ? right : left, DECK_METERS, 2.82),
    new Vector3(first === 1 ? left : right, DECK_METERS, 2.74),
    new Vector3(floor.x, ground.heightAt(floor.x, floor.z) - 0.012, floor.z),
  ];
  let next = 0;
  for (const thing of traits.outside) {
    if (thing === 'shovel') {
      if (footing === 'deck') continue;
      // It leans against the rim of the crate, on the side that the cheek of cloth leaves free.
      const side = traits.cheek === 'left' ? 1 : -1;
      // The blade for snow is wider.
      const inset = footing === 'ice' ? 0.32 : 0.24;
      const foot = new Vector3(MIDDLE_X + side * (HALF_WIDTH - inset), DECK_METERS, 2.3);
      addShovel(parts, footing === 'ice', foot, [-0.2, Math.PI / 2, side * 0.05]);
      continue;
    }
    const at = places[next]!;
    next += 1;
    const turn = lerp(-0.5, 0.5, (traits.seed * (next + 1.3)) % 1);
    const isOnDeck = at.y === DECK_METERS;
    if (thing === 'boots') addBoots(parts, at, turn);
    else if (thing === 'crates') addCrates(parts, at, traits.seed);
    else if (thing === 'stool') addStool(parts, at, Math.PI / 2 + turn, 'hard', 0.6);
    else
      bottle(parts, {
        at: { position: at },
        groups: { fittings: 'fittings' },
        height: 0.82,
        radius: 0.13,
        straps: [],
        paint: traits.awning,
        detail: 0.3,
      });
    const size =
      thing === 'crates' ? [0.46, 0.62] : thing === 'bottle' ? [0.22, 0.22] : [0.4, 0.36];
    contactShade(parts, boxLoop(at.clone().setY(0), size[0]!, size[1]!, 0.05), {
      reachMeters: 0.13,
      strength: 0.55,
      detail: 0.4,
      steps: 4,
      groundAt: isOnDeck ? () => DECK_METERS : ground.heightAt,
    });
  }
}

export function addPorch(house: House): void {
  addPorchCloth(house);
  addOutside(house);
}
