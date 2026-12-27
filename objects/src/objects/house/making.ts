import { type Mesh, Vector3 } from 'three';
import {
  byHand,
  drawnOut,
  grows,
  laid,
  type MakingPlan,
  rises,
  setFront,
  type Step,
  type Window,
} from '../../kit/making';
import { addCarrier, carried } from '../../kit/making-carrier';
import { frameRaised, lyingToward, setStart } from '../../kit/making-frame';
import type { Body, Part } from '../../kit/making-parts';
import type { Site } from '../../kit/making-site';
import { addCart, addHeap, addLadder, addPlan, addProp, addStack } from '../../kit/making-tools';
import { grown, type Way } from '../../kit/making-ways';
import { blend, PALETTE } from '../../kit/palette';
import { clamp01, lerp, type PartBin, softBox } from '../../kit/shapes';
import { CRATE } from './crate';
import {
  BODY_START_METERS,
  EAVE,
  EAVE_METERS,
  FLOOR_METERS,
  HALF_WIDTH_METERS,
  type HouseForm,
} from './form';

const CARRIER = 'making-carrier';
/** What stands or hangs there only while the house is made. */
export const PASSING = [CARRIER, 'making-bearers'];

const MIDDLE_X = (CRATE.left + CRATE.right) / 2;
const HOOK = new Vector3(MIDDLE_X, CRATE.top + 2.1, 0);
const FROM_CRATE = [-1, 0, 0] as const;

/** The carrier of the ship, and the board that kept the mouth of the crate shut on the way. */
export function addPassing(parts: PartBin, form: HouseForm): void {
  addBearers(parts, form);
  const [x, z] = [(CRATE.right - CRATE.left) / 2 - 0.2, CRATE.front - 0.4];
  const holds = [-1, 1].flatMap((side) =>
    [-1, 1].map((end) => new Vector3(MIDDLE_X + side * x, CRATE.top - 0.02, end * z)),
  );
  addCarrier(parts, { name: CARRIER, hook: HOOK, holds });
  const [wide, high] = [CRATE.right - CRATE.left - 0.16, CRATE.top - CRATE.bottom - 0.16];
  const y = (CRATE.top + CRATE.bottom) / 2;
  const front = CRATE.front + 0.05;
  parts.add(CARRIER, softBox([wide, high, 0.07], [MIDDLE_X, y, front], 0), PALETTE.shell);
  for (const dx of [-0.75, 0.75])
    parts.add(
      CARRIER,
      softBox([0.09, high - 0.1, 0.05], [MIDDLE_X + dx, y, front + 0.05], 0),
      PALETTE.webbing,
    );
}

/** The boards lie on these until the skin and its apron hold their edge. */
const BEARERS = 'making-bearers';

function addBearers(parts: PartBin, form: HouseForm): void {
  const [near, far] = [BODY_START_METERS - 0.6, form.shiftAlong(form.fromEnd(1), 0)];
  const top = FLOOR_METERS - 0.05;
  for (let i = 0; i < 4; i += 1)
    parts.add(
      BEARERS,
      softBox([0.16, top, 3.1], [lerp(near, far, i / 3), top / 2, 0], 0),
      PALETTE.fitting,
    );
}

/**
 * What two people carry around the house while they build it. `hasBallast` is false on a deck, where
 * nobody digs.
 */
export function addTools(site: Site, form: HouseForm, hasBallast: boolean): void {
  const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
  const mast = form.shiftAlong(1, 0);
  const wide = HALF_WIDTH_METERS + 0.75;
  const plan = [
    v(CRATE.right + 0.35, 0, wide),
    v(mast - 0.5, 0, wide),
    v(mast - 0.5, 0, -wide),
    v(CRATE.right + 0.35, 0, -wide),
  ];
  addPlan(site, plan, { comes: 0, done: 0.026, goes: 0.3 });
  addStack(
    site,
    {
      at: v(lerp(BODY_START_METERS, mast, 0.36), 0, HALF_WIDTH_METERS + 1.9),
      size: [2.6, 0.07, 0.24],
      rows: 3,
      layers: 5,
      paint: PALETTE.wood,
      from: v(BODY_START_METERS + 0.1, FLOOR_METERS, 0.5),
    },
    { comes: 0.165, done: 0.195, goes: 0.225 },
    0.31,
  );
  // Somebody stands at the head of the frame to hang the roof into the spine.
  const head = form.spinePoint(0.93);
  addLadder(
    site,
    { foot: v(head.x + 0.1, 0, 1.15), top: v(head.x, head.y - 0.1, 0.12), away: v(0, 0, 1) },
    { comes: 0.27, done: 0.3, goes: 0.44 },
  );
  // Until the walls stand, poles hold the edge of the roof. Each comes when the cloth is there.
  for (const [t, at] of [
    [0.3, 0.335],
    [0.62, 0.365],
    [0.93, 0.395],
  ] as const)
    for (const side of [1, -1]) {
      const top = form.basePoint(t, 0.6, side as 1 | -1);
      const foot = v(top.x + 0.05, 0, top.z + side * 0.62);
      const away = v(1, 0, 0);
      addProp(
        site,
        { foot, top: v(top.x, EAVE_METERS - 0.09, top.z + side * 0.24), away },
        { comes: at, done: at + 0.03, goes: 0.515 + 0.02 * t },
      );
    }
  addWallTools(site, form, hasBallast);
}

/** For straps, bags, and the cover on the roof. */
function addWallTools(site: Site, form: HouseForm, hasBallast: boolean): void {
  const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
  const eave = form.basePoint(form.fromEnd(1.05), 0.62, 1);
  addLadder(
    site,
    {
      foot: v(eave.x, 0, eave.z + 1.65),
      top: v(eave.x, eave.y + 0.55, eave.z + 0.42),
      away: v(0, 0, 1),
    },
    { comes: 0.8, done: 0.825, goes: 0.955 },
  );
  const cart = v(lerp(BODY_START_METERS, form.shiftAlong(1, 0), 0.32), 0, HALF_WIDTH_METERS + 2.15);
  const door = v(MIDDLE_X, FLOOR_METERS, CRATE.front + 0.6);
  addCart(
    site,
    { at: cart, toward: v(-1, 0, 0.35), from: door },
    { comes: 0.585, done: 0.62, goes: 0.93 },
  );
  if (!hasBallast) return;
  addStack(
    site,
    {
      at: cart.clone().add(v(0.1, 0.42, -0.03)),
      size: [0.8, 0.055, 0.36],
      rows: 2,
      layers: 5,
      paint: blend(PALETTE.ballast, PALETTE.linen, 0.35),
      from: door,
    },
    { comes: 0.6, done: 0.63, goes: 0.68 },
    0.88,
  );
  addHeap(
    site,
    {
      at: v(cart.x - 2.4, 0, HALF_WIDTH_METERS + 2.4),
      radius: 1.25,
      high: 0.6,
      paint: blend(PALETTE.ballast, PALETTE.canvasSoil, 0.35),
    },
    { comes: 0.55, done: 0.71, goes: 0.76 },
  );
}

/** When the step comes to the door. */
const STEP: Window = [0.91, 0.95];

/** Solid things. Shade on the ground and soil around a foot come after what they belong to. */
const SOLID = /^(?!contact$|ground$)/;
const SHADE = /^(contact|ground)$/;

/**
 * The shares are hours of hands. The ship sets the crate down in one. Two people draw the spine out
 * and pull the frame up by its own stays. The skin is a day, its straps another, and the longest
 * work is the shovel: the sleeve around the foot is filled an arm's length at a time.
 */
export function houseMaking(
  form: HouseForm,
  temporary: readonly Mesh[],
  tools: readonly Step[],
): MakingPlan {
  return {
    temporary,
    steps: [
      ...tools,
      ...carried({ stage: ['crate', 'saddle'], mesh: SOLID }, [0, 0.045], {
        name: CARRIER,
        hook: HOOK,
      }),
      grows({ stage: 'crate', mesh: SHADE }, [0.04, 0.065], { maybe: true }),
      ...openCrate(),
      ...raiseFrame(form),
      laid({ mesh: BEARERS }, [0.185, 0.23], { along: FROM_CRATE, goes: 0.6 }),
      rises({ stage: 'floor' }, [0.22, 0.315], { along: FROM_CRATE, inTurn: [0, 0, 1] }),
      ...drawSkin(form),
      ...tighten(),
      ...fillBags(),
      ...moveIn(),
    ],
  };
}

function openCrate(): Step[] {
  const [hinge, top] = [CRATE.front, CRATE.top];
  const line = [1, 0, 0] as const;
  return [
    // The step in front of the deck is one of the last things. Until then one climbs.
    grows({ stage: 'lid', mesh: 'hard', middle: { y: [0.1, 0.19], z: [hinge + 1.4, 99] } }, STEP, {
      from: [MIDDLE_X, 0.02, hinge + 1.5],
      maybe: true,
    }),
    // The lower half of the lid goes down first, because people walk in over it.
    grows({ stage: 'lid', mesh: SOLID, middle: { y: [0.2, 0.6] } }, [0.06, 0.09], {
      from: [MIDDLE_X, 0.3, hinge],
      line,
    }),
    grows({ stage: 'lid', mesh: SOLID, middle: { y: [1.9, 4] } }, [0.075, 0.11], {
      from: [MIDDLE_X, top, hinge],
      line,
    }),
  ];
}

/** The end frame turns up on its feet. The stays pull it, and it takes the far end of the spine along. */
function raiseFrame(form: HouseForm): Step[] {
  const lying = lyingToward(new Vector3(form.shiftAlong(1, 0), 0, 0), new Vector3(1, 0, 0));
  return [
    // First what the frame stands on, and what it is pulled by.
    grows({ stage: 'mast', mesh: SOLID, middle: { y: [-1, 0.3] } }, [0.07, 0.1], {
      inTurn: [0, 0, 1],
      maybe: true,
    }),
    grows({ stage: 'stays', mesh: SOLID, middle: { y: [-1, 0.45] } }, [0.075, 0.11], {
      inTurn: [0, 0, 1],
      maybe: true,
    }),
    ...frameRaised([0.105, 0.2], {
      lying,
      frame: { stage: 'mast', mesh: SOLID },
      pulls: [1, -1].map((side) => ({
        where: { stage: 'stays', mesh: SOLID, test: ({ middle }: Part) => middle.z * side > 0 },
        ends: ({ low, high }: Body) => [
          new Vector3(low.x, 0.1, side > 0 ? high.z : low.z),
          new Vector3(high.x, high.y, side > 0 ? low.z : high.z),
        ],
      })),
      spine: {
        where: { stage: 'spine', mesh: SOLID },
        ends: () => [form.spinePoint(0), form.spinePoint(1)],
      },
    }),
  ];
}

/**
 * Roof, walls, and lining each come out of the crate as a folded cloth as large as its mouth, and
 * widen as they are pulled along the spine. What is still folded travels at the front.
 *
 * The roof is first, because it hangs from the spine and holds itself. The walls are then hung under
 * its edge, and the lining follows inside, where the walls hide it.
 */
function drawSkin(form: HouseForm): Step[] {
  const start = new Vector3();
  // Folded to one straight line on each side of the mouth, just behind it. So it has no area before
  // its time, and its edge stays one line while it widens. Rows of the cloth share a fold.
  const drawnFrom =
    (lowest: number, highest: number, folds: number): Way =>
    (_body, window) =>
    (x, y, z, out) => {
      setFront(out, (BODY_START_METERS - x) / (form.lengthMeters + 0.7), window);
      const share = shareUpTo(form, clamp01(form.tAt(x, y)), y, Math.abs(z));
      const k = Math.round(clamp01((share - lowest) / (highest - lowest)) * folds) / folds;
      const [from, to] = [form.sectionAt(0, lowest), form.sectionAt(0, highest)];
      const side = Math.sign(z) * lerp(from[0], highest === 1 ? 0 : to[0], k);
      setStart(out, start.set(BODY_START_METERS + 0.1, lerp(from[1], to[1], k), side), x, y, z);
    };
  const [roof, wall, whole] = [drawnFrom(EAVE, 1, 6), drawnFrom(0, EAVE, 7), drawnFrom(0, 1, 5)];
  const apex = form.spinePoint(1);
  const batten = ({ sizeMeters, middle }: Part): boolean => sizeMeters > 0.55 && middle.y > 2.4;
  return [
    byHand({ stage: ['roof', 'hems'], mesh: SOLID }, [0.31, 0.43], roof),
    byHand({ mesh: 'skylight' }, [0.31, 0.43], roof),
    byHand({ stage: ['wall', 'apron', 'rail'], mesh: SOLID }, [0.4, 0.52], wall),
    byHand({ stage: 'straps', mesh: 'hard', test: batten }, [0.4, 0.52], wall, { maybe: true }),
    byHand({ stage: 'lining', mesh: SOLID }, [0.45, 0.56], whole),
    // The end wall hangs from the top of the frame and is let down.
    grows({ stage: 'end wall', mesh: ['canvas', 'hard', 'room'] }, [0.51, 0.575], {
      from: [form.shiftAlong(1, apex.y) + 0.4, apex.y - 0.5, 0],
      outward: true,
    }),
    grows({ stage: 'eave', mesh: SOLID }, [0.7, 0.76], { inTurn: true, maybe: true }),
  ];
}

/**
 * How far up a flank a place lies, from the ground (0) over the eave to the ridge (1): on the wall by
 * its height, and on the roof by its distance from the ridge.
 */
function shareUpTo(form: HouseForm, t: number, y: number, fromRidge: number): number {
  const isRoof = y > form.sectionAt(t, EAVE)[1];
  let [low, high] = isRoof ? [EAVE, 1] : [0, EAVE];
  for (let step = 0; step < 14; step += 1) {
    const middle = (low + high) / 2;
    const [z, height] = form.sectionAt(t, middle);
    if (isRoof ? z > fromRidge : height < y) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

/** Every strap is thrown over the ridge and pulled down to its stake, one after the other. */
function tighten(): Step[] {
  return [
    laid({ stage: 'straps', middle: { y: [-1, 0.25] } }, [0.54, 0.6], { along: FROM_CRATE }),
    byHand(
      { stage: 'straps', mesh: 'canvas', test: ({ sizeMeters }) => sizeMeters > 1 },
      [0.575, 0.69],
      (body, window) => {
        const { low, high, middle } = body;
        const z = middle.z > 0 ? low.z : high.z;
        return grown(body, window, { from: [middle.x, high.y, z], outward: true });
      },
      { inTurn: FROM_CRATE, overlap: 0.3 },
    ),
  ];
}

/** Without a deck below it, the house is held down by what lies around: soil, or blocks of snow. */
function fillBags(): Step[] {
  const long = ({ sizeMeters }: Part): boolean => sizeMeters > 2.5;
  return [
    drawnOut({ stage: 'ballast', mesh: SOLID, test: long }, [0.66, 0.88], {
      along: FROM_CRATE,
      inTurn: true,
      overlap: 0.4,
      maybe: true,
    }),
    laid({ stage: 'ballast', mesh: SOLID }, [0.66, 0.9], { along: FROM_CRATE, maybe: true }),
  ];
}

/** Out of the crate comes what they brought, piece by piece, and last what stays at the door. */
function moveIn(): Step[] {
  return [
    // The frames of the windows clamp the skin, so they come with the straps. Their panes come late.
    grows({ stage: 'windows', mesh: ['hard', 'room', 'fittings'] }, [0.56, 0.62], {
      inTurn: [0, 0, -1],
      overlap: 0.9,
    }),
    grows({ stage: 'room' }, [0.62, 0.84], { inTurn: [0, 1, 0], overlap: 0.8 }),
    // Behind the house stands what needs shade. A tank waits for its bearers.
    grows({ stage: 'rear', mesh: SOLID }, [0.72, 0.86], {
      inTurn: [0, 1, 0],
      overlap: 0.6,
      maybe: true,
    }),
    grows({ stage: 'supply', mesh: SOLID }, [0.76, 0.86], { inTurn: [0, 1, 0], overlap: 0.7 }),
    // The thick cover over the bed is carried up empty and filled where it lies. It needs the most
    // soil of all, so it is the last heavy work.
    grows({ stage: 'cover', mesh: SOLID }, [0.83, 0.95], { inTurn: true, overlap: 0.6 }),
    grows({ stage: 'dressing', mesh: SOLID }, [0.87, 0.98], { inTurn: true, overlap: 0.7 }),
  ];
}
