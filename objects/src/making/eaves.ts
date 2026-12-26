import { drawnOut } from '../kit/making';
import type { Part } from '../kit/making-parts';
import { big } from './halls';
import { lifted, type Site, tilted } from './site';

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
/** The beam on the posts of the porch. The ridge pole has to wait for the rafters. */
const isPlate = (part: Part): boolean =>
  size(part, 'z') < 0.35 && part.middle.y > 2 && part.middle.z > 2.2;
/** One layer of thatch over the whole roof. */
const isLayer = (part: Part): boolean =>
  size(part, 'x') > 9 && size(part, 'z') > 5 && size(part, 'y') > 2;
const isAlong = (part: Part): boolean => size(part, 'x') > 2.4 && size(part, 'z') < 1.3;

/**
 * The cabins come first, because nothing that heavy fits under a roof. Then people raise the posts,
 * hang the beams on them, and lay the rafters. The tiles go from the eaves up to the ridge, and the
 * walls between the posts come last, in the dry.
 */
export function homeEaves(site: Site): void {
  const parts = site.partsOf('hard');
  const cabins = parts.filter(isCabin).sort((a, b) => a.middle.x - b.middle.x);
  const ends = parts.filter(isRafter).map(({ middle }) => Math.abs(middle.x));
  const edge = Math.max(0, ...ends) - 0.15;
  const isVerge = (part: Part): boolean => Math.abs(part.middle.x) > edge;
  // Who was born here builds without cabins, and starts with the floor and the posts.
  const begin = cabins.length > 0 ? 0.24 : 0.09;
  site
    .others(begin)
    .stack('poles', { at: [-3.4, 7], along: 'x', length: 5.5 }, [0.005, 0.04], 0.36)
    .stack('boards', { at: [2.4, 7], along: 'x', length: 3 }, [0.02, 0.05], 0.5);
  cabins.forEach(({ low, high }, i) =>
    site.crate(
      {
        x: [low.x - 0.12, high.x + 0.12],
        y: [low.y - 0.25, high.y + 0.15],
        z: [low.z - 0.12, high.z + 0.12],
      },
      [0.04 + (i * 0.2) / cabins.length, 0.11 + (i * 0.2) / cabins.length],
    ),
  );
  site.add(
    tilted(
      big('hard', 2.2, (part) => isPost(part) && part.low.y < 0.7 && part.middle.z > 0),
      [begin, 0.33],
      { toward: [0, 1], inTurn: [1, 0, 0], overlap: 0.5 },
    ),
    tilted(
      big('hard', 2.2, (part) => isPost(part) && part.low.y < 0.7 && part.middle.z <= 0),
      [begin, 0.33],
      { toward: [0, -1], inTurn: [1, 0, 0], overlap: 0.5 },
    ),
    lifted(
      big('hard', 9, (part) => isAlong(part) && isPlate(part)),
      [0.33, 0.4],
      { maybe: true },
    ),
    // A rafter is bamboo: it is pushed over the ridge from the front, and bends as it goes.
    drawnOut(
      big('hard', 6.5, (part) => isRafter(part) && !isVerge(part)),
      [0.4, 0.52],
      { along: [0, 0, -1], inTurn: [1, 0, 0], overlap: 0.5, maybe: true },
    ),
    drawnOut(
      big('hard', 2.4, (part) => isAlong(part) && part.low.y > 1.2 && part.areaSquareMeters > 1.8),
      [0.52, 0.76],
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
