import { type Mesh, Vector3 } from 'three';
import { byHand, grows, type MakingPlan, rises, type Step } from '../../kit/making';
import { type Field, setFront, SINK_METERS, type Way } from '../../kit/making-ways';
import type { Site as Tools } from '../../kit/making-site';
import { addCart, addHeap, addLadder, addProp, addStack } from '../../kit/making-tools';
import { blend, PALETTE } from '../../kit/palette';
import { clamp01 } from '../../kit/shapes';
import { EAVE_METERS } from '../house/form';
import { rimBeamOf } from './buried';
import { TINT } from './make';
import { ridgeOf } from './roofed';
import { houseTop, type Site, WORLD } from './site';

/** Shade on the ground comes after what it belongs to. */
const SOLID = /^(?!contact$)/;
const UPWARD = [0, 1, 0] as const;
const ALONG = [1, 0, 0] as const;
/** The line on which the house meets the ground at the back. */
const HOUSE_BACK = -2.05;
/** Just inside the edge of the roof, where it still has a height. */
const INNER_EAVE = 2;

/**
 * All of this comes to a house in which somebody lives. So nothing may pass through its rooms on the
 * way: soil goes along the outside or over the roof, and never up through the floor.
 */
export function grownMaking(
  site: Site,
  world: number,
  temporary: readonly Mesh[],
  tools: readonly Step[],
): MakingPlan {
  return { temporary, steps: [...tools, ...stepsOf(site, world)] };
}

function stepsOf(site: Site, world: number): Step[] {
  if (world === WORLD.thinSoil || world === WORLD.thinIce)
    return site.stage === 2 ? hill(site, world) : firstBank(site);
  if (world === WORLD.windy) return site.stage === 2 ? roof(site) : fly();
  return afloat();
}

const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** What lies around the house while people build. After eight years they still had little of it. */
export function addTools(tools: Tools, site: Site, world: number): void {
  if (site.stage !== 2 || world === WORLD.floating) return;
  if (world === WORLD.windy) addRoofersTools(tools, site);
  else addDiggersTools(tools, site, world);
}

function addRoofersTools(tools: Tools, { endX, windowX }: Site): void {
  const road = v(endX - 3, 0.3, 5);
  const ladder = v(windowX + 1.75, 0.05, 4.1);
  const poles = {
    at: v(windowX + 0.6, 0, 4.75),
    size: [4.2, 0.1, 0.1],
    rows: 6,
    layers: 3,
    paint: TINT.bambooOld,
  } as const;
  addStack(tools, { ...poles, from: road }, { comes: 0, done: 0.03, goes: 0.05 }, 0.33);
  const tiles = {
    at: v(windowX + 0.4, 0, 4.75),
    size: [0.4, 0.07, 0.3],
    rows: 5,
    layers: 7,
    paint: blend(TINT.tile, PALETTE.canvasSoil, 0.25),
  } as const;
  addStack(tools, { ...tiles, from: ladder }, { comes: 0.37, done: 0.41, goes: 0.45 }, 0.7);
  for (const [x, comes, goes] of [
    [windowX + 1.75, 0.17, 0.7],
    [windowX - 1.75, 0.2, 0.74],
  ] as const)
    addLadder(
      tools,
      { foot: v(x, 0, 3.98), top: v(x, 3.2, 3.2), away: v(0, 0, 1) },
      { comes, done: comes + 0.03, goes },
    );
  addCart(
    tools,
    { at: v(windowX - 1.9, 0, 5.2), toward: v(1, 0, 0.2), from: road },
    { comes: 0.34, done: 0.375, goes: 0.93 },
  );
}

function addDiggersTools(tools: Tools, site: Site, world: number): void {
  const { endX, windowX } = site;
  const isIce = world === WORLD.thinIce;
  const paint = isIce ? TINT.ice : blend(PALETTE.ballast, PALETTE.canvasSoil, 0.35);
  addHeap(
    tools,
    { at: v(endX - 3.1, 0, 1.6), radius: 1.35, high: 0.75, paint },
    { comes: 0, done: 0.09, goes: 0.6 },
  );
  addCart(
    tools,
    { at: v(endX - 1.3, 0, 3.7), toward: v(1, 0, 0.25), from: v(endX - 5, 0.3, 4) },
    { comes: 0, done: 0.03, goes: 0.8 },
  );
  const beam = rimBeamOf(site);
  // Ice has posts of its own under the beam, and they stay.
  const places = isIce ? [] : [beam.left + 0.5, windowX - 1.6, windowX + 1.7, beam.right - 0.3];
  places.forEach((x, i) => {
    const comes = 0.225 + 0.01 * i;
    addProp(
      tools,
      { foot: v(x, 0, beam.z + 0.5), top: v(x, beam.y, beam.z), away: v(0, 0, 1) },
      { comes, done: comes + 0.03, goes: 0.76 + 0.01 * i },
    );
  });
  addLadder(
    tools,
    {
      foot: v(windowX + 2.4, 0, beam.z + 1.15),
      top: v(windowX + 2.4, 3.3, beam.z + 0.2),
      away: v(0, 0, 1),
    },
    { comes: 0.3, done: 0.33, goes: 0.84 },
  );
}

const patches = (): Step =>
  grows({ stage: 'patches', mesh: SOLID }, [0.88, 0.98], { inTurn: true, maybe: true });

/** Walls first. Then the soil is heaped between them, from the tall end to the court. */
function hill(site: Site, world: number): Step[] {
  const isIce = world === WORLD.thinIce;
  // Rammed soil grows in its form as a whole. Blocks are set one by one.
  const masonry = (stage: string, window: readonly [number, number]): Step =>
    isIce
      ? grows({ stage, mesh: SOLID }, window, { inTurn: UPWARD, overlap: 0.9 })
      : rises({ stage, mesh: SOLID }, window);
  return [
    masonry('gable', [0.03, 0.3]),
    grows({ stage: 'wall', mesh: SOLID }, [0.06, 0.27], { inTurn: UPWARD, overlap: 0.9 }),
    grows({ stage: 'sleeve', mesh: SOLID }, [0.26, 0.32]),
    // What holds the soil back comes first: a beam on props, the rim on it, and straps around both.
    grows({ stage: 'beam', mesh: SOLID }, [0.27, 0.36], { inTurn: UPWARD, overlap: 0.8 }),
    grows({ stage: 'rim', mesh: SOLID }, [0.34, 0.54], { inTurn: [1, 1.4, 0], overlap: 0.9 }),
    grows({ stage: 'ties', mesh: SOLID }, [0.38, 0.56], { inTurn: ALONG, overlap: 0.8 }),
    byHand({ stage: 'hill' }, [0.42, 0.74], heapedAlong(site)),
    grows({ stage: 'terraces', mesh: SOLID }, [0.6, 0.78], { inTurn: [1, 0.4, 0], overlap: 0.9 }),
    masonry('porch', [0.58, 0.79]),
    ...plinth(),
    grows({ stage: 'pipes', mesh: SOLID }, [0.72, 0.82], { inTurn: UPWARD, overlap: 0.6 }),
    grows({ stage: 'stones', mesh: SOLID }, [0.84, 0.96], { inTurn: true, maybe: true }),
    patches(),
  ];
}

const plinth = (): Step[] => [
  rises({ stage: 'plinth', mesh: 'ground' }, [0.74, 0.88]),
  grows({ stage: 'plinth', mesh: SOLID }, [0.7, 0.92], { inTurn: UPWARD, overlap: 0.9 }),
];

/** What was at hand, stacked, and soil behind it: up the back wall first and then onto the roof. */
function firstBank(site: Site): Step[] {
  return [
    grows({ stage: 'sleeve', mesh: SOLID }, [0.02, 0.08]),
    byHand({ stage: 'bank' }, [0.16, 0.6], heapedOutside(site)),
    grows({ stage: 'poles' }, [0.5, 0.62], { inTurn: [1, 0, 0], overlap: 0.7, maybe: true }),
    byHand({ stage: 'roof soil' }, [0.6, 0.78], climbing, { inTurn: true, overlap: 0.3 }),
    grows({ stage: 'roof sacks', mesh: SOLID }, [0.76, 0.9], {
      inTurn: UPWARD,
      overlap: 0.8,
      maybe: true,
    }),
    // Those that lie on the roof wait for the soil that they hold.
    grows({ stage: 'wall', mesh: SOLID, middle: { y: [3, 9] } }, [0.78, 0.9], {
      inTurn: true,
      overlap: 0.8,
      maybe: true,
    }),
    grows({ stage: 'wall', mesh: SOLID }, [0.04, 0.56], { inTurn: UPWARD, overlap: 0.9 }),
    patches(),
  ];
}

/**
 * Posts and the ridge pole first. Then each rafter is let down from the ridge to the eave, the mat is
 * unrolled over them, and the tiles go from the eave to the ridge. The kitchen gets that roof first.
 */
function roof(site: Site): Step[] {
  const ridge = ridgeOf(site);
  return [
    grows({ stage: 'ridge', mesh: SOLID, test: ({ sizeMeters }) => sizeMeters > 5 }, [0.17, 0.22], {
      from: [ridge.left, ridge.y(ridge.left), 0],
    }),
    grows({ stage: 'ridge', mesh: SOLID }, [0.1, 0.18], { inTurn: UPWARD, overlap: 0.9 }),
    grows({ stage: 'posts', mesh: SOLID }, [0.03, 0.17], { inTurn: UPWARD, overlap: 0.85 }),
    byHand({ stage: 'rafters' }, [0.21, 0.35], letDown(site, 0.12)),
    byHand({ stage: 'mat' }, [0.31, 0.46], letDown(site, 0.3)),
    grows({ stage: 'tiles' }, [0.43, 0.72], { inTurn: UPWARD, overlap: 0.9 }),
    grows({ stage: 'gutter', mesh: SOLID }, [0.7, 0.82], {
      inTurn: [0, -1, 0],
      overlap: 0.8,
      maybe: true,
    }),
    grows({ stage: 'kitchen', mesh: SOLID }, [0.68, 0.9], { inTurn: UPWARD, overlap: 0.9 }),
    grows({ stage: 'screens', mesh: SOLID }, [0.84, 0.95], { inTurn: ALONG, overlap: 0.8 }),
    grows({ stage: 'path', mesh: SOLID }, [0.86, 0.975], { inTurn: true, overlap: 0.7 }),
    patches(),
  ];
}

/** From the ridge to the eave on both sides, and one after the other along the house. */
const letDown =
  (site: Site, share: number): Way =>
  (_body, [comes, done]): Field => {
    const ridge = ridgeOf(site);
    const own = (done - comes) * share;
    return (x, y, _z, out) => {
      const way = clamp01((x - ridge.left) / (ridge.right - ridge.left));
      out.comes = comes + way * (done - comes - own);
      out.done = out.comes + own;
      out.x = 0;
      out.y = ridge.y(x) - y;
      out.z = -_z;
    };
  };

/** First all that carries the cloth, then the cloth in strips, and last the plates that mend it. */
const fly = (): Step[] => [
  grows({ mesh: 'hard', middle: { y: [-1, 2.9] } }, [0.03, 0.36], { inTurn: UPWARD, overlap: 0.9 }),
  grows({ mesh: 'hard', test: ({ sizeMeters }) => sizeMeters > 4 }, [0.32, 0.4], {
    inTurn: true,
    maybe: true,
  }),
  grows({ mesh: 'hard', test: ({ sizeMeters }) => sizeMeters < 0.8 }, [0.26, 0.36], {
    inTurn: UPWARD,
    overlap: 0.8,
    maybe: true,
  }),
  byHand({ stage: 'fly' }, [0.4, 0.68], climbing, { inTurn: true, overlap: 0.4 }),
  patches(),
];

const afloat = (): Step[] => [
  grows({ stage: 'skin', mesh: SOLID }, [0.04, 0.34], { inTurn: [1, 0, 0], overlap: 0.8 }),
  grows({ stage: 'net', mesh: SOLID }, [0.44, 0.86], { inTurn: true, overlap: 0.9 }),
  patches(),
];

/**
 * A heap that grows along the house from its tall end. All that is missing waits as one line at the
 * gable, and then travels as the end of the heap. On its way the line reaches down to the ground
 * beside the house and to the skin above it, so that the heap never shows an open end.
 */
const heapedAlong =
  (site: Site): Way =>
  ({ high }, window): Field => {
    const startX = site.endX - 1.6;
    const reach = high.x - startX;
    return (x, y, z, out) => {
      setFront(out, (x - startX) / reach, window);
      out.x = startX - x;
      out.y = Math.min(0, waitingHeight(site, startX, reach, z) - y);
      out.z = 0;
    };
  };

/**
 * How high a place waits, so that the way to the far end stays just below the skin of the house. A
 * straight way from the top of the gable would pass high above a ridge that sags.
 */
function waitingHeight({ form }: Site, startX: number, reach: number, z: number): number {
  if (z < HOUSE_BACK) return -SINK_METERS;
  // What reaches out over the front wall comes along the eave.
  const over = (share: number): number =>
    houseTop(form, startX + share * reach, Math.min(z, INNER_EAVE)) - 0.1;
  const end = over(1);
  const highest = [0, 0.15, 0.3, 0.45, 0.6, 0.75].map((s) => (over(s) - s * end) / (1 - s));
  return Math.max(EAVE_METERS, Math.min(...highest));
}

/** Rises from the ground, and what will lean over the house starts beside it. */
const heapedOutside =
  ({ endX }: Site): Way =>
  ({ high }, window): Field =>
  (x, y, z, out) => {
    setFront(out, (y + SINK_METERS) / (high.y + SINK_METERS), window);
    const [fromBack, fromEnd] = [z - HOUSE_BACK, x - endX];
    const isInside = fromBack > 0 && fromEnd > 0;
    out.x = isInside && fromEnd < fromBack ? -fromEnd : 0;
    out.y = -Math.max(0, y + SINK_METERS);
    out.z = isInside && fromBack <= fromEnd ? -fromBack : 0;
  };

/** Pulled up over the roof from its edge at the back. */
const climbing: Way = ({ low, high }, window): Field => {
  const reach = Math.max(0.001, high.z - low.z);
  return (_x, y, z, out) => {
    setFront(out, (z - low.z) / reach, window);
    out.x = 0;
    out.y = low.y - y;
    out.z = low.z - z;
  };
};
