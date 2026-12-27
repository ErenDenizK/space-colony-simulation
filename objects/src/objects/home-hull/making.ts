import { type Mesh, Vector3 } from 'three';
import { byHand, grows, laid, type MakingPlan, setFront, type Step } from '../../kit/making';
import { addCarrier, carried } from '../../kit/making-carrier';
import { setStart, turnedUp } from '../../kit/making-frame';
import { grown, type Way } from '../../kit/making-ways';
import { cane, type Site } from '../../kit/making-site';
import { addLadder, addPlan } from '../../kit/making-tools';
import { PALETTE } from '../../kit/palette';
import type { PartBin } from '../../kit/shapes';
import { v3 } from './furnish';
import { DECK, type LandedForm, LOCK, NOSE, PORCH, TANK } from './landed-form';
import { slingsOf } from './landed-hull';

const HULL_CARRIER = 'making-carrier-hull';
const NOSE_CARRIER = 'making-carrier-nose';
/** The hull rests on two trestles until its own legs carry it. */
const TRESTLES = 'making-trestles';

/** Solid things. Shade on the deck comes after what it belongs to. */
const SOLID = /^(?!contact$|ground$)/;

const isHung = (form: LandedForm): boolean => form.weight < 2;

/** What stands or hangs there only while the home is made. */
export const passingOf = (form: LandedForm): string[] => [
  HULL_CARRIER,
  NOSE_CARRIER,
  ...(isHung(form) ? [TRESTLES] : []),
];

/** Places in the space of the object, from the space in which tank or porch are drawn. */
const inTank = (form: LandedForm, at: Vector3): Vector3 =>
  at.applyMatrix4(form.tank()).add(form.shift);
const inPorch = (form: LandedForm, at: Vector3): Vector3 => form.porch(at).add(form.shift);

const hullHook = (form: LandedForm): Vector3 =>
  inTank(form, v3((form.left + TANK.right) / 2, TANK.y + TANK.radius + 1.7, 0));

/** The nose hangs from its tip. The bay door that stands there in the other plan is lower. */
const noseHook = (form: LandedForm): Vector3 =>
  form.isLong
    ? inPorch(form, v3(NOSE.x, form.noseEnd + 1.4, NOSE.z))
    : inPorch(form, v3(4.4, 4.9, 0.7));

export function addPassing(parts: PartBin, form: LandedForm): void {
  const ends = [form.left + 0.4, TANK.right - 0.4];
  addCarrier(parts, {
    name: HULL_CARRIER,
    hook: hullHook(form),
    holds: ends.flatMap((x) =>
      [-1, 1].map((side) =>
        inTank(
          form,
          v3(x, TANK.y + TANK.radius * Math.sin(1.05), side * TANK.radius * Math.cos(1.05)),
        ),
      ),
    ),
  });
  const y = form.noseEnd - 0.75;
  const reach = form.isLong ? form.noseRadius(y) - 0.05 : 0;
  addCarrier(parts, {
    name: NOSE_CARRIER,
    hook: noseHook(form),
    holds: form.isLong
      ? [0.6, 1.6, 2.6].map((turn) =>
          inPorch(form, v3(NOSE.x + Math.cos(turn) * reach, y, NOSE.z - Math.sin(turn) * reach)),
        )
      : [-1.1, 2.4].map((z) => inPorch(form, v3(4.4, 3.2, z))),
  });
  if (isHung(form)) addTrestles(parts, form);
}

/** The plan on the deck, and ladders to the crest and to the reserve. */
export function addTools(site: Site, form: LandedForm): void {
  const plan = [v3(form.left - 0.5, 0, 2.7), v3(form.left - 0.5, 0, -2.7)];
  const far = [v3(TANK.right + 0.5, 0, -2.7), v3(TANK.right + 0.5, 0, 2.7)];
  const onDeck = (at: Vector3): Vector3 => inTank(form, at).setY(0);
  addPlan(site, [...plan, ...far].map(onDeck), { comes: 0, done: 0.03, goes: 0.17 });
  // Beside the window, where the quilts are laced and later the reserve is filled.
  const [x, reach, angle] = [form.left + 0.75, TANK.radius + 0.2, 0.75];
  const top = v3(x, TANK.y + reach * Math.sin(angle), reach * Math.cos(angle));
  const foot = v3(x, 0, top.z + 1.1);
  const away = onDeck(foot.clone().setZ(foot.z + 1)).sub(onDeck(foot.clone()));
  const stay = { comes: 0.4, done: 0.43, goes: 0.8 };
  addLadder(site, { foot: onDeck(foot), top: inTank(form, top), away }, stay);
}

/** Two frames of timber below the belly, clear of the slings and of the sacks. */
function addTrestles(parts: PartBin, form: LandedForm): void {
  const [a, b] = slingsOf(form);
  const top = TANK.y - TANK.radius * Math.cos(0.5);
  const add = (from: Vector3, to: Vector3, radius = 0.07): unknown =>
    parts.add(TRESTLES, cane(inTank(form, from), inTank(form, to), radius, 4), PALETTE.woodDark);
  const ground = -form.build.lift;
  for (const x of [a + 0.5, b - 0.5]) {
    for (const side of [-1, 1]) {
      const head = v3(x, top, side * TANK.radius * Math.sin(0.5));
      add(v3(x, ground, side * 1.35), head);
      add(v3(x, ground, side * 0.55), head, 0.055);
    }
    add(v3(x, ground + 0.12, -1.5), v3(x, ground + 0.12, 1.5));
    const keel = v3(x, TANK.y - TANK.radius - 0.08, 0);
    add(keel.clone().setX(x - 0.13), keel.clone().setX(x + 0.13), 0.1);
    add(v3(x, TANK.y - TANK.radius - 0.1, -0.85), v3(x, TANK.y - TANK.radius - 0.1, 0.85));
  }
}

/**
 * The ship itself becomes the home. Its tank is set down first, on trestles, and its own legs are
 * stood up over it and take it into their slings. Then the nose comes as the porch. After that the
 * work is dressing: the quilts of the hull bay by bay, the rooms, and the water that holds it down.
 */
export function hullMaking(
  form: LandedForm,
  temporary: readonly Mesh[],
  tools: readonly Step[],
): MakingPlan {
  return {
    temporary,
    steps: [
      ...tools,
      ...(isHung(form) ? hang(form) : lay(form)),
      ...carried({ stage: 'nose', mesh: SOLID }, [0.21, 0.26], {
        name: NOSE_CARRIER,
        hook: noseHook(form),
      }),
      grows({ stage: 'nose stays', mesh: SOLID }, [0.26, 0.32], { inTurn: true, maybe: true }),
      ...porch(form),
      ...dress(form),
      grows({ stage: 'lantern', mesh: SOLID }, [0.93, 0.96]),
    ],
  };
}

/** Between its own legs, where a deck may tilt. */
function hang(form: LandedForm): Step[] {
  const away = inTank(form, v3(1, 0, 0)).sub(inTank(form, v3(0, 0, 0)));
  return [
    grows({ mesh: TRESTLES }, [0, 0.03], { goes: 0.3, inTurn: true, overlap: 0.9 }),
    ...carried({ stage: 'tank', mesh: SOLID }, [0.03, 0.08], {
      name: HULL_CARRIER,
      hook: hullHook(form),
    }),
    turnedUp({ stage: 'hoist 0', mesh: SOLID }, [0.09, 0.15], away.clone().negate()),
    turnedUp({ stage: 'hoist 1', mesh: SOLID }, [0.11, 0.17], away),
    // The beam is pushed across from the first pair of legs to the second.
    byHand(
      { stage: 'hoist', mesh: SOLID, test: ({ sizeMeters }) => sizeMeters > 3 },
      [0.165, 0.195],
      (body, window) => {
        const half = away.clone().multiplyScalar(body.high.distanceTo(body.low) / 2);
        return grown(body, window, { from: body.middle.clone().sub(half).toArray() });
      },
      { maybe: true },
    ),
    grows({ stage: 'hoist', mesh: SOLID }, [0.18, 0.205], {
      inTurn: true,
      overlap: 0.8,
      maybe: true,
    }),
    // From one end of the beam under the keel to the other.
    byHand(
      { stage: 'slings' },
      [0.18, 0.23],
      ({ low, high, middle }, window) => {
        const isAlong = high.x - low.x < high.z - low.z;
        const hook = isAlong
          ? new Vector3(middle.x, high.y, high.z)
          : new Vector3(high.x, high.y, middle.z);
        return grown({ parts: [], low, high, middle }, window, { from: hook.toArray() });
      },
      { inTurn: true },
    ),
    // Now that it weighs what it will weigh, it is tied down to the deck.
    grows({ stage: 'tethers', mesh: SOLID }, [0.9, 0.975], { inTurn: true, overlap: 0.5 }),
  ];
}

/** On props, where the slings would tear. */
function lay(form: LandedForm): Step[] {
  return [
    grows({ stage: 'props', mesh: SOLID }, [0, 0.04], { inTurn: true, overlap: 0.9 }),
    ...carried({ stage: 'tank', mesh: SOLID }, [0.04, 0.09], {
      name: HULL_CARRIER,
      hook: hullHook(form),
    }),
    grows({ stage: 'straps', mesh: SOLID }, [0.1, 0.2], { inTurn: true, overlap: 0.7 }),
  ];
}

function porch(form: LandedForm): Step[] {
  const { left, right } = PORCH;
  const across = inPorch(form, v3(right, 0, 0)).sub(inPorch(form, v3(left, 0, 0)));
  const along = across.normalize().toArray();
  // It comes folded, like the bellows behind it, and is pulled open from a line in the floor.
  const folded = {
    from: inPorch(form, v3(LOCK.x, DECK - 0.02, LOCK.doorZ - 0.6)).toArray(),
    line: along,
  } as const;
  return [
    grows({ stage: 'platform', mesh: SOLID, test: ({ low }) => low.y < 0.1 }, [0.28, 0.33], {
      inTurn: along,
    }),
    laid({ stage: 'platform', mesh: SOLID }, [0.31, 0.41], { along, overlap: 0.7 }),
    grows({ mesh: ['leaf', 'leafGlass'] }, [0.4, 0.46], folded),
    grows({ stage: 'lock', mesh: SOLID }, [0.4, 0.46], folded),
    grows({ stage: 'way up', mesh: SOLID }, [0.41, 0.5], { inTurn: [0, 1, 0], overlap: 0.7 }),
    grows({ stage: 'bellows', mesh: SOLID }, [0.45, 0.5], {
      from: inPorch(form, v3(LOCK.x, LOCK.neckY, LOCK.neckZ)).toArray(),
    }),
  ];
}

/** Everything that makes a home of a tank, from the outside in. */
function dress(form: LandedForm): Step[] {
  const above = form.weight === 2 ? 0.2 : 0.35;
  const reserve = inTank(form, v3(0, TANK.y + TANK.radius + above, 0));
  return [
    byHand({ mesh: 'skin' }, [0.42, 0.64], quilted(form)),
    grows({ stage: 'windows', mesh: ['hard', 'fittings', 'room', 'snug'] }, [0.58, 0.68], {
      inTurn: true,
      overlap: 0.8,
    }),
    grows({ stage: 'shutter', mesh: SOLID }, [0.68, 0.73], {
      inTurn: true,
      overlap: 0.8,
      maybe: true,
    }),
    grows({ stage: 'room' }, [0.5, 0.86], { inTurn: [0, 1, 0], overlap: 0.9 }),
    // Its bags are carried up empty and laid along the beam. Then somebody pumps, and they swell.
    grows({ stage: 'reserve', mesh: SOLID }, [0.71, 0.8], {
      from: reserve.toArray(),
      line: alongTank(form).toArray(),
    }),
    grows({ stage: 'nook', mesh: SOLID }, [0.8, 0.9], { inTurn: true, overlap: 0.7 }),
    grows({ stage: 'ballast', mesh: 'hard' }, [0.76, 0.8], {
      inTurn: true,
      overlap: 0.7,
      maybe: true,
    }),
    // The sacks hang there empty, each no more than a line, and fill one after another.
    byHand(
      { stage: 'ballast', mesh: SOLID },
      [0.79, 0.93],
      (body, window) => grown(body, window, { from: body.middle.toArray(), line: [0, 1, 0] }),
      { inTurn: true, overlap: 0.65, maybe: true },
    ),
  ];
}

const alongTank = (form: LandedForm): Vector3 =>
  inTank(form, v3(1, 0, 0)).sub(inTank(form, v3(0, 0, 0)));

/**
 * The quilt lies folded along the crest. From one end to the other it is let down over the ribs on
 * both sides, so that one bay is closed while the next one still shows its ribs.
 */
const quilted =
  (form: LandedForm): Way =>
  ({ low, high }, [comes, done]) => {
    const crest = inTank(form, v3(0, TANK.y + TANK.radius, 0));
    const along = alongTank(form);
    const [a, b] = [low, high].map((p) => p.clone().sub(crest).dot(along)) as [number, number];
    const [near, far] = [Math.min(a, b), Math.max(a, b)];
    const bay = (done - comes) * 0.34;
    const [from, at] = [new Vector3(), new Vector3()];
    return (x, y, z, out) => {
      const way = at.set(x, y, z).sub(crest).dot(along);
      from.copy(crest).addScaledVector(along, way);
      const start = comes + ((way - near) / (far - near)) * (done - comes - bay);
      const reach = from.distanceTo(at.set(x, y, z)) / (2 * TANK.radius);
      setFront(out, reach, [start, start + bay]);
      setStart(out, from, x, y, z);
    };
  };
