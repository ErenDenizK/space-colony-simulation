import { type Mesh, Vector3 } from 'three';
import {
  byHand,
  grows,
  laid,
  type MakingPlan,
  setFront,
  type Step,
  type Window,
} from '../../kit/making';
import { addCarrier, carried } from '../../kit/making-carrier';
import { frameRaised, lyingToward, setStart, turnedUp } from '../../kit/making-frame';
import type { Part } from '../../kit/making-parts';
import type { Site } from '../../kit/making-site';
import { addCart, addHeap, addLadder, addPlan, addStack } from '../../kit/making-tools';
import { grown, type Way } from '../../kit/making-ways';
import { blend, PALETTE } from '../../kit/palette';
import { type PartBin, softBox } from '../../kit/shapes';
import {
  CRATE_DEPTH_METERS,
  type Hull,
  NECK_METERS,
  RIDGE_Z,
  type Side,
  SPINE_METERS,
} from './form';

/** What hangs there only while the greenhouse is made. */
export const CARRIER = 'making-carrier';
const FROM_CRATE = [-1, 0, 0] as const;
const CRATE = { z: 0.25, half: 1.3, low: 0.2, top: 3 } as const;
/** Height of the soil in the beds, where every plant begins. */
const SOIL_METERS = 0.42;
/** Leaves this close to each other come out of the soil at one place. */
const PLANT_METERS = 0.28;

/** Solid things. Shade on the ground and soil around a foot come after what they belong to. */
const SOLID = /^(?!contact$|ground$)/;
const SHADE = /^(contact|ground)$/;

const hookOf = (hull: Hull): Vector3 =>
  new Vector3((hull.crateFront + hull.crateBack) / 2, CRATE.top + 2, CRATE.z);

/** The carrier of the ship, and the boards that kept both ends of the crate shut on the way. */
export function addPassing(parts: PartBin, hull: Hull): void {
  const hook = hookOf(hull);
  const holds = [-1, 1].flatMap((end) =>
    [-1, 1].map(
      (side) =>
        new Vector3(hook.x + end * 0.7, CRATE.top - 0.03, CRATE.z + side * (CRATE.half - 0.3)),
    ),
  );
  addCarrier(parts, { name: CARRIER, hook, holds });
  const high = CRATE.top - CRATE.low - 0.1;
  const y = (CRATE.top + CRATE.low) / 2;
  for (const end of [-1, 1]) {
    const x = hook.x + end * (CRATE_DEPTH_METERS / 2 + 0.05);
    const board = softBox([0.07, high, CRATE.half * 2 - 0.12], [x, y, CRATE.z], 0);
    parts.add(CARRIER, board, PALETTE.shell);
    for (const dz of [-0.75, 0.75])
      parts.add(
        CARRIER,
        softBox([0.05, high - 0.1, 0.09], [x + end * 0.05, y, CRATE.z + dz], 0),
        PALETTE.webbing,
      );
  }
}

/** What is carried around it. On a deck nobody digs, so there is no heap. */
export function addTools(site: Site, hull: Hull, hasSoil: boolean): void {
  const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
  const wide = 2.5;
  const middle = (hull.crateBack + hull.end) / 2;
  const door = v(hull.crateFront + 0.7, 0.3, CRATE.z);
  addPlan(
    site,
    [
      v(hull.crateFront + 0.3, 0, RIDGE_Z + wide),
      v(hull.end - 0.45, 0, RIDGE_Z + wide),
      v(hull.end - 0.45, 0, RIDGE_Z - wide),
      v(hull.crateFront + 0.3, 0, RIDGE_Z - wide),
    ],
    { comes: 0, done: 0.026, goes: 0.24 },
  );
  // Inside, below the ridge: from there the neck, the film, and the lamps are hung.
  addLadder(
    site,
    {
      foot: v(hull.end + 1.1, 0.05, RIDGE_Z + 1.0),
      top: v(hull.end + 1.1, SPINE_METERS - 0.12, RIDGE_Z + 0.08),
      away: v(0, 0, 1),
    },
    { comes: 0.36, done: 0.39, goes: 0.56 },
  );
  const cart = v(hull.crateFront - 0.9, 0, RIDGE_Z + wide + 1.3);
  addCart(
    site,
    { at: cart, toward: v(1, 0, 0.3), from: door },
    { comes: 0.55, done: 0.585, goes: 0.925 },
  );
  // Trays of seedlings. One goes in for every few steps of the beds.
  addStack(
    site,
    {
      at: cart.clone().add(v(-0.05, 0.42, 0)),
      size: [0.5, 0.13, 0.36],
      rows: 2,
      layers: 3,
      paint: blend(PALETTE.leaf, PALETTE.woodDark, 0.25),
      from: door,
    },
    { comes: 0.6, done: 0.63, goes: 0.7 },
    0.89,
  );
  if (!hasSoil) return;
  addHeap(
    site,
    {
      at: v(middle + 0.4, 0, RIDGE_Z + wide + 1.5),
      radius: 1.2,
      high: 0.6,
      paint: blend(PALETTE.ballast, PALETTE.canvasSoil, 0.35),
    },
    { comes: 0.47, done: 0.61, goes: 0.7 },
  );
}

/**
 * The shares are hours of hands. The frame stands within a quarter of the time. Then each strap goes
 * over the ridge, the film is pulled out along them, and most of the work is soil: beds are filled,
 * and the plants take their time.
 */
export function greenhouseMaking(
  hull: Hull,
  temporary: readonly Mesh[],
  tools: readonly Step[],
): MakingPlan {
  const out = hull.crateFront + 0.06;
  return {
    temporary,
    steps: [
      ...tools,
      grows({ stage: 'porch', mesh: SOLID, middle: { x: [out, 99], y: [-1, 1] } }, [0.055, 0.08], {
        from: [hull.crateFront, 0.36, CRATE.z],
        line: [0, 0, 1],
      }),
      grows({ stage: 'porch', mesh: SOLID, middle: { x: [out, 99] } }, [0.07, 0.1], {
        from: [hull.crateFront, CRATE.top, CRATE.z],
        line: [0, 0, 1],
      }),
      ...carried({ stage: ['crate', 'porch'], mesh: SOLID }, [0, 0.045], {
        name: CARRIER,
        hook: hookOf(hull),
      }),
      grows({ stage: ['crate', 'porch'], mesh: SHADE }, [0.04, 0.065], { maybe: true }),
      ...raiseFrame(hull),
      ...pullStraps(hull),
      ...drawFilm(hull),
      ...fillBeds(),
      ...plantOut(hull),
    ],
  };
}

function raiseFrame(hull: Hull): Step[] {
  return [
    laid({ stage: 'rails', mesh: SOLID }, [0.08, 0.15], { along: FROM_CRATE, overlap: 0.6 }),
    grows({ stage: 'hoop', mesh: SOLID, middle: { y: [-1, 0.45] } }, [0.12, 0.15], {
      inTurn: [0, 0, 1],
    }),
    grows({ stage: 'stay', mesh: SOLID, middle: { y: [-1, 0.45] } }, [0.12, 0.15]),
    ...frameRaised([0.145, 0.24], {
      lying: lyingToward(new Vector3(hull.end, 0, 0), new Vector3(1, 0, 0)),
      frame: { stage: 'hoop', mesh: SOLID },
      pulls: [
        {
          where: { stage: 'stay', mesh: SOLID },
          ends: ({ low, high }) => [
            new Vector3(low.x, 0.1, RIDGE_Z),
            new Vector3(high.x, high.y, RIDGE_Z),
          ],
        },
      ],
      spine: {
        where: { stage: 'spine', mesh: SOLID },
        ends: () => [
          new Vector3(hull.crateBack, SPINE_METERS, RIDGE_Z),
          new Vector3(hull.end, SPINE_METERS, RIDGE_Z),
        ],
      },
    }),
  ];
}

/**
 * One strap after the other stands up as a rib. It lies on the ground between its two anchors, and is
 * turned up until it meets the spine, so that it holds on both sides from the first moment.
 */
function pullStraps(hull: Hull): Step[] {
  const [from, to] = [0.24, 0.4];
  const straps = hull.straps.slice(0, -1);
  const each = (to - from) / (straps.length + 0.6);
  const toEnd = new Vector3(-1, 0, 0);
  return straps.flatMap((a, i) => {
    const x = hull.crateBack - a;
    const start = from + each * i;
    const near = { x: [x - 0.4, x + 0.4] } as const;
    const anchors = { stage: 'straps', mesh: SOLID, middle: { ...near, y: [-1, 0.5] } } as const;
    return [
      grows(anchors, [start, start + 0.02], { maybe: true }),
      // The collar at the crate stands where a strap would.
      {
        ...turnedUp(
          { stage: 'straps', mesh: SOLID, middle: near },
          [start + 0.01, start + Math.max(0.04, each * 1.6)],
          toEnd,
        ),
        mayMiss: true,
      },
    ];
  });
}

/** Neck and film wait as a folded ring at the crate, and are pulled along the spine to the hoop. */
function drawFilm(hull: Hull): Step[] {
  const isFlank = ({ low, high }: Part): boolean => high.x - low.x > 2;
  const neck = ringWay(hull, 0.06, hull.crateBack, NECK_METERS);
  const film = ringWay(hull, NECK_METERS, hull.start, hull.start - hull.end);
  const head = [hull.end, SPINE_METERS - 0.5, RIDGE_Z] as const;
  return [
    byHand({ stage: 'neck', mesh: SOLID }, [0.38, 0.43], neck),
    byHand({ mesh: ['film inner', 'film outer'], test: isFlank }, [0.41, 0.54], film),
    byHand({ stage: 'ridge', mesh: 'canvas' }, [0.41, 0.54], film),
    grows({ mesh: ['film inner', 'film outer'] }, [0.51, 0.57], { from: head, outward: true }),
    grows({ stage: 'end wall', mesh: SOLID }, [0.54, 0.6], { from: head, outward: true }),
    grows({ stage: 'shoulder', mesh: SOLID }, [0.5, 0.58], {
      from: head,
      outward: true,
      maybe: true,
    }),
  ];
}

/** Along x from a ring around the house. It waits there folded to a few places, so it has no area. */
function ringWay(hull: Hull, ringAt: number, fromX: number, reach: number): Way {
  // Wider than any triangle of the film. Then its corners lie on two folds at most.
  const folds = 4;
  const rings = ([1, -1] as const).map((side) =>
    Array.from({ length: folds + 1 }, (_, i) => hull.base(ringAt, i / folds, side).point),
  );
  const onRing = (side: Side, y: number): Vector3 =>
    rings[side === 1 ? 0 : 1]!.reduce((best, point) =>
      Math.abs(point.y - y) < Math.abs(best.y - y) ? point : best,
    );
  return (_body, window) => (x, y, z, out) => {
    setFront(out, (fromX - x) / (reach + 0.05), window);
    const start = onRing(z > RIDGE_Z ? 1 : -1, y).clone();
    setStart(out, start.setX(fromX), x, y, z);
  };
}

function fillBeds(): Step[] {
  return [
    laid({ stage: 'floor' }, [0.52, 0.61], { along: FROM_CRATE, overlap: 0.8 }),
    laid({ stage: 'beds', mesh: 'room', middle: { y: [-1, 0.6] } }, [0.58, 0.73], {
      along: FROM_CRATE,
      overlap: 0.7,
    }),
    laid({ stage: 'ground', mesh: 'canvas' }, [0.66, 0.86], {
      along: FROM_CRATE,
      overlap: 0.3,
      maybe: true,
    }),
    grows({ stage: 'workplace', mesh: SOLID }, [0.9, 0.97], { inTurn: [1, 0, 0] }),
    grows({ stage: 'blanket', mesh: SOLID }, [0.88, 0.96], {
      from: [0, SPINE_METERS - 0.25, RIDGE_Z],
      line: [1, 0, 0],
      maybe: true,
    }),
  ];
}

/**
 * A plant is many leaves that hang together by nothing but their place. So all leaves near each other
 * start at one point in the soil, and the plant grows as one. The first bay was planted first.
 */
function plantOut(hull: Hull): Step[] {
  const [from, to]: Window = [0.7, 0.95];
  const cell = (value: number): number => (Math.floor(value / PLANT_METERS) + 0.5) * PLANT_METERS;
  const plant: Way = (body) => {
    const { x, z } = body.middle;
    const along = Math.min(1, Math.max(0, (hull.crateBack - x) / hull.length));
    const start = from + (to - from) * 0.4 * along;
    const soil = [cell(x), SOIL_METERS, cell(z)] as const;
    return grown(body, [start, start + (to - from) * 0.6], { from: soil });
  };
  return [byHand({ mesh: 'plants' }, [from, to], plant, { inTurn: true, maybe: true })];
}
