import { Vector3 } from 'three';
import { drawnOut, grows, rises } from '../kit/making';
import type { Part } from '../kit/making-parts';
import { blend, PALETTE } from '../kit/palette';
import { rod, rope } from '../kit/shapes';
import { big } from './halls';
import { lifted, type Site, tilted } from './site';

const BAMBOO = blend(PALETTE.wood, PALETTE.linen, 0.45);

const size = ({ low, high }: Part, axis: 'x' | 'y' | 'z'): number => high[axis] - low[axis];

/** The rooms and the lock came from the ship in one piece each. They are the largest boxes in the house. */
const isCabin = (part: Part): boolean =>
  part.areaSquareMeters > 14 &&
  size(part, 'x') > 1.3 &&
  size(part, 'y') > 2.2 &&
  size(part, 'z') > 2 &&
  size(part, 'z') < 5.5;

const isPost = (part: Part): boolean =>
  size(part, 'y') > 2.2 && size(part, 'x') < 0.7 && size(part, 'z') < 0.7;
const isRafter = (part: Part): boolean =>
  size(part, 'z') > 6.5 && size(part, 'x') < 0.6 && size(part, 'y') > 2;
/** The beam on the posts of the porch. */
const isPlate = (part: Part): boolean =>
  size(part, 'z') < 0.35 && part.middle.y > 2 && part.middle.z > 2.2;
/** One layer of thatch over the whole roof. */
const isLayer = (part: Part): boolean =>
  size(part, 'x') > 9 && size(part, 'z') > 5 && size(part, 'y') > 2;
const isAlong = (part: Part): boolean => size(part, 'x') > 2.4 && size(part, 'z') < 1.3;
/** What stands in the ground and ends at the deck. */
const isFooting = ({ low, high, middle }: Part): boolean =>
  low.y < -0.3 && high.y < 0.6 && middle.z < 3.5;
const isDeckBeam = (part: Part): boolean =>
  size(part, 'x') > 9 && size(part, 'z') < 0.4 && part.high.y < 0.7 && part.low.y > 0.2;

/** A round paper lamp under the eaves, and the hook that it hangs on. */
const isLantern = (part: Part): boolean =>
  part.low.y > 1.2 &&
  part.middle.z > 2.1 &&
  (['x', 'y', 'z'] as const).every((axis) => size(part, axis) > 0.04 && size(part, axis) < 0.36);

/** The vent for the smoke, which only homes of clay have: a chimney of clay under a hat of straw. */
const isVent = ({ middle, low, high }: Part): boolean =>
  low.y > 3.8 &&
  high.y > 4.7 &&
  Math.hypot(middle.x + 0.42, middle.z - 0.65) < 0.7 &&
  high.x - low.x < 2.2;

/** Where the ridge goes over a rafter, just below it. */
function crestOf(part: Part): Vector3 {
  const at = new Vector3();
  const best = new Vector3(0, -Infinity, 0);
  for (let i = 0; i < part.corners.length; i += 1)
    if (part.cornerAt(i, at).y > best.y) best.copy(at);
  return best.setY(best.y - 0.2);
}

/** Two pairs of poles beside the house with a rope between them, on which the rafters come to lie. */
function ridgeRope(site: Site, rafters: readonly Part[], goes: number): void {
  // Where two or three rafters lie side by side, the rope goes over the first.
  const crests = rafters
    .map(crestOf)
    .sort((a, b) => a.x - b.x)
    .filter((at, i, all) => i === 0 || at.x - all[i - 1]!.x > 1);
  const [first, last] = [crests[0]!, crests.at(-1)!];
  const ends = [
    [first, -1],
    [last, 1],
  ] as const;
  const tops = ends.map(([at, side]) => at.clone().add(new Vector3(side * 0.8, 0.12, 0)));
  site
    .passing(
      'crutches',
      (parts, name) => {
        for (const top of tops)
          for (const side of [-1.5, 1.5]) {
            const foot = new Vector3(top.x, -0.05, top.z + side);
            parts.add(name, rod(foot, top.clone().setZ(top.z - side * 0.06), 0.07, 6), BAMBOO);
          }
      },
      (where) => [
        tilted({ ...where, test: ({ middle }) => middle.x < 0 }, [0.36, 0.42], {
          foot: [tops[0]!.x, 0, tops[0]!.z],
          toward: [-1, 0],
          goes,
        }),
        tilted({ ...where, test: ({ middle }) => middle.x > 0 }, [0.36, 0.42], {
          foot: [tops[1]!.x, 0, tops[1]!.z],
          toward: [1, 0],
          goes,
        }),
      ],
    )
    .passing(
      'ridge',
      (parts, name) =>
        parts.add(name, rope([tops[0]!, ...crests, tops[1]!], 0.045, 5), PALETTE.linen),
      (where) => [drawnOut(where, [0.41, 0.45], { along: [1, 0, 0], goes: goes - 0.05 })],
    );
}

/**
 * The feet and the beams of the deck come first, and then the cabins, because nothing that heavy
 * fits under a roof. Then people raise the posts, hang the beams on them, and lay the rafters. The
 * tiles go from the eaves up to the ridge, and the walls between the posts come last, in the dry.
 */
export function homeEaves(site: Site): void {
  const parts = site.partsOf('hard');
  const cabins = parts.filter(isCabin).sort((a, b) => a.middle.x - b.middle.x);
  const rafters = parts.filter(isRafter);
  const edge = Math.max(0, ...rafters.map(({ middle }) => Math.abs(middle.x))) - 0.15;
  const isVerge = (part: Part): boolean => Math.abs(part.middle.x) > edge;
  const hasCabins = cabins.length > 0;
  // Who was born here builds without cabins, and starts with the floor and the posts.
  const begin = hasCabins ? 0.28 : 0.12;
  const inner = rafters.filter((part) => !isVerge(part));
  site
    .others(begin)
    .marks({ x: [-5.9, 5.9], z: [-3.9, 3.3] }, 0.2)
    .add(
      rises(big('hard', 0.3, isFooting), [0.02, 0.1], {
        inTurn: [1, 0, 0],
        overlap: 0.7,
        maybe: true,
      }),
      drawnOut(big('hard', 9, isDeckBeam), [0.08, 0.14], { along: [1, 0, 0], maybe: true }),
    )
    // The washing, the lamps, and the hat of the vent have to wait for people and for a roof.
    .lastly([0.88, 0.945], { x: [-1, 3.4], y: [-1, 1.7], z: [-5.15, -4.9] })
    .add(
      drawnOut(big('hard', 0.1, isVent), [0.8, 0.86], { along: [0, 1, 0], maybe: true }),
      grows(big('hard', 0.1, isLantern), [0.85, 0.93], {
        inTurn: [1, 0, 0],
        overlap: 0.5,
        maybe: true,
      }),
    )
    .lastly(
      [0.82, 0.945],
      { x: [5.86, 9], y: [-0.2, 1.8], z: [-4, 4] },
      { x: [4, 5.3], y: [-0.2, 0.45], z: [3.34, 4.4] },
      { x: [-9, -5.9], y: [-0.2, 1.5], z: [-4, 5] },
    )
    .stack('poles', { at: [-3.4, 7], along: 'x', length: 5.5 }, [0.05, 0.09], [begin, 0.52])
    .stack('boards', { at: [2.4, 7], along: 'x', length: 3 }, [0.07, 0.11], [0.5, 0.78]);
  cabins.forEach(({ low, high }, i) =>
    site.crate(
      {
        x: [low.x - 0.12, high.x + 0.12],
        y: [low.y - 0.25, high.y + 0.15],
        z: [low.z - 0.12, high.z + 0.12],
      },
      [0.1 + (i * 0.17) / cabins.length, 0.17 + (i * 0.17) / cabins.length],
    ),
  );
  if (inner.length > 1) ridgeRope(site, inner, 0.8);
  site.add(
    tilted(
      big('hard', 2.2, (part) => isPost(part) && part.low.y < 0.7 && part.middle.z > 0),
      [begin, 0.37],
      { toward: [0, 1], inTurn: [1, 0, 0], overlap: 0.5 },
    ),
    tilted(
      big('hard', 2.2, (part) => isPost(part) && part.low.y < 0.7 && part.middle.z <= 0),
      [begin, 0.37],
      { toward: [0, -1], inTurn: [1, 0, 0], overlap: 0.5 },
    ),
    lifted(
      big('hard', 9, (part) => isAlong(part) && isPlate(part)),
      [0.36, 0.42],
      { maybe: true },
    ),
    // A rafter is bamboo: it is pushed over the ridge from the front, and bends as it goes.
    drawnOut(
      big('hard', 6.5, (part) => isRafter(part) && !isVerge(part)),
      [0.45, 0.55],
      { along: [0, 0, -1], inTurn: [1, 0, 0], overlap: 0.5, maybe: true },
    ),
    drawnOut(
      big('hard', 2.4, (part) => isAlong(part) && part.low.y > 1.2 && part.areaSquareMeters > 1.8),
      [0.54, 0.77],
      { along: [1, 0, 0], inTurn: [0, 1, 0], overlap: 0.5, maybe: true },
    ),
    drawnOut(big('hard', 9, isLayer), [0.66, 0.86], {
      along: [1, 0, 0],
      inTurn: [0, 1, 0],
      overlap: 0.3,
      maybe: true,
    }),
    drawnOut(
      big('hard', 6.5, (part) => isRafter(part) && isVerge(part)),
      [0.76, 0.82],
      { along: [0, 0, -1], inTurn: [1, 0, 0], maybe: true },
    ),
  );
}
