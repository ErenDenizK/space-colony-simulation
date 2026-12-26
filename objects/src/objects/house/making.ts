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
} from '../../kit/making';
import { addCarrier, carried } from '../../kit/making-carrier';
import { frameRaised, lyingToward, setStart } from '../../kit/making-frame';
import type { Body, Part } from '../../kit/making-parts';
import { grown, type Way } from '../../kit/making-ways';
import { PALETTE } from '../../kit/palette';
import { clamp01, lerp, type PartBin, softBox } from '../../kit/shapes';
import { CRATE } from './crate';
import { BODY_START_METERS, EAVE, FLOOR_METERS, type HouseForm } from './form';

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

/** Solid things. Shade on the ground and soil around a foot come after what they belong to. */
const SOLID = /^(?!contact$|ground$)/;
const SHADE = /^(contact|ground)$/;

/**
 * The shares are hours of hands. The ship sets the crate down in one. Two people draw the spine out
 * and pull the frame up by its own stays. The skin is a day, its straps another, and the longest
 * work is the shovel: the sleeve around the foot is filled an arm's length at a time.
 */
export function houseMaking(form: HouseForm, temporary: readonly Mesh[]): MakingPlan {
  return {
    temporary,
    steps: [
      ...carried({ stage: ['crate', 'saddle'], mesh: SOLID }, [0, 0.05], {
        name: CARRIER,
        hook: HOOK,
      }),
      grows({ stage: 'crate', mesh: SHADE }, [0.045, 0.07], { maybe: true }),
      ...openCrate(),
      ...raiseFrame(form),
      laid({ mesh: BEARERS }, [0.215, 0.27], { along: FROM_CRATE, goes: 0.62 }),
      rises({ stage: 'floor' }, [0.25, 0.35], { along: FROM_CRATE, inTurn: [0, 0, 1] }),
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
    // The lower half of the lid goes down first, because people walk in over it.
    grows({ stage: 'lid', mesh: SOLID, middle: { y: [0.2, 0.6] } }, [0.075, 0.105], {
      from: [MIDDLE_X, 0.3, hinge],
      line,
    }),
    grows({ stage: 'lid', mesh: SOLID, middle: { y: [1.9, 4] } }, [0.09, 0.125], {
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
    grows({ stage: 'mast', mesh: SOLID, middle: { y: [-1, 0.3] } }, [0.09, 0.12], {
      inTurn: [0, 0, 1],
      maybe: true,
    }),
    grows({ stage: 'stays', mesh: SOLID, middle: { y: [-1, 0.45] } }, [0.1, 0.135], {
      inTurn: [0, 0, 1],
      maybe: true,
    }),
    ...frameRaised([0.13, 0.245], {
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
 * The skin comes out of the crate as a folded ring as large as the mouth of the crate, and widens
 * as it is pulled along the spine. What is still folded travels at the front.
 */
function drawSkin(form: HouseForm): Step[] {
  const start = new Vector3();
  // Folds are wider than any triangle of the cloth. Then its corners lie on two at most: no area.
  const drawn =
    (folds: number): Way =>
    (_body, window) =>
    (x, y, z, out) => {
      setFront(out, (BODY_START_METERS - x) / (form.lengthMeters + 0.7), window);
      // Folded to a few places around the mouth, so that nothing is seen of it before its time.
      const share = shareUpTo(form, clamp01(form.tAt(x, y)), y, Math.abs(z));
      const fold = Math.round(share * folds) / folds;
      const [mouthZ, mouthY] = form.sectionAt(0, fold);
      // At the ridge the two flanks meet.
      start.set(BODY_START_METERS, mouthY, fold === 1 ? 0 : Math.sign(z) * mouthZ);
      setStart(out, start, x, y, z);
    };
  const apex = form.spinePoint(1);
  return [
    byHand({ stage: ['wall', 'apron', 'rail'], mesh: SOLID }, [0.33, 0.47], drawn(12)),
    byHand({ stage: 'lining', mesh: SOLID }, [0.33, 0.47], drawn(4)),
    byHand({ mesh: 'skylight' }, [0.33, 0.47], drawn(12)),
    // The roof is a cloth of its own over it, and with it come the battens that hold its edge.
    byHand({ stage: ['roof', 'hems'], mesh: SOLID }, [0.43, 0.54], drawn(6)),
    byHand({ stage: 'eave', mesh: SOLID }, [0.43, 0.54], drawn(6), { maybe: true }),
    // The end wall hangs from the top of the frame and is let down.
    grows({ stage: 'end wall', mesh: ['canvas', 'hard', 'room'] }, [0.49, 0.55], {
      from: [form.shiftAlong(1, apex.y) + 0.4, apex.y - 0.5, 0],
      outward: true,
    }),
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
    laid({ stage: 'straps', middle: { y: [-1, 0.25] } }, [0.5, 0.57], { along: FROM_CRATE }),
    byHand(
      { stage: 'straps', mesh: 'canvas', test: ({ sizeMeters }) => sizeMeters > 1 },
      [0.55, 0.68],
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
    drawnOut({ stage: 'ballast', mesh: SOLID, test: long }, [0.6, 0.86], {
      along: FROM_CRATE,
      inTurn: true,
      overlap: 0.4,
      maybe: true,
    }),
    laid({ stage: 'ballast', mesh: SOLID }, [0.6, 0.88], { along: FROM_CRATE, maybe: true }),
  ];
}

/** Out of the crate comes what they brought, piece by piece, and last what stays at the door. */
function moveIn(): Step[] {
  return [
    // The frames of the windows clamp the skin, so they come with the straps. Their panes come late.
    grows({ stage: 'windows', mesh: ['hard', 'room', 'fittings'] }, [0.54, 0.6], {
      inTurn: [0, 0, -1],
      overlap: 0.9,
    }),
    grows({ stage: 'room' }, [0.6, 0.84], { inTurn: [0, 1, 0], overlap: 0.8 }),
    // Behind the house stands what needs shade. A tank waits for its bearers.
    grows({ stage: 'rear', mesh: SOLID }, [0.7, 0.85], {
      inTurn: [0, 1, 0],
      overlap: 0.6,
      maybe: true,
    }),
    grows({ stage: 'supply', mesh: SOLID }, [0.78, 0.86], { inTurn: [0, 1, 0], overlap: 0.7 }),
    grows({ stage: 'dressing', mesh: SOLID }, [0.84, 0.95], { inTurn: true, overlap: 0.7 }),
  ];
}
