import { Vector3 } from 'three';
import { byHand, grows, laid, type MakingPlan, type Step } from '../../kit/making';
import { turnedUp } from '../../kit/making-frame';
import type { Part } from '../../kit/making-parts';
import { Site } from '../../kit/making-site';
import { addLadder, addPlan, addStack } from '../../kit/making-tools';
import { grown } from '../../kit/making-ways';
import type { SurfaceKit } from '../../kit/surfaces';
import type { BornForm } from './born-form';
import { BAMBOO, v3 } from './furnish';
import type { Husk } from './husk';

/** Solid things. Shade on the deck comes after what it belongs to. */
const SOLID = /^(?!contact$|ground$)/;
const UPWARD = [0, 1, 0] as const;
/** Lamps burn when somebody lives there. The shade of reed is one, and the rest find their own time. */
const LAMPS = /^(shade|glow)$/;

/**
 * A house that is woven where it hangs. The bows are bent on the deck and turned up. Each husk begins
 * as one knot below them, from which its ribs are let down and bound with hoops, as a basket is. The
 * floor goes in before the skin, so that somebody can stand there and lace it. The reed over the
 * tips, the rooms, and the way down follow, and last the mats that calm the wind below the floor.
 */
export function bornMaking(form: BornForm, surfaces: SurfaceKit): MakingPlan {
  const site = new Site({ shift: 0 });
  addTools(site, form);
  const { temporary, steps } = site.finish(surfaces);
  const { main, nest, lock } = form;
  return {
    temporary,
    steps: [
      ...steps,
      grows({ mesh: LAMPS }, [0.955, 0.99], { inTurn: true, overlap: 0.9 }),
      ...support(form),
      ...cage(form, main, 'main', [0.17, 0.36]),
      ...cage(form, nest, 'nest', [0.27, 0.42]),
      ...cage(form, lock, 'lock', [0.33, 0.46]),
      laid({ stage: 'floors' }, [0.42, 0.5], { along: [1, 0, 0], overlap: 0.8 }),
      ...skins(form),
      grows({ stage: 'sleeves' }, [0.58, 0.64], { inTurn: true, overlap: 0.9 }),
      grows({ mesh: ['leaf', 'leafGlass'] }, [0.66, 0.71], { from: doorFoot(form) }),
      grows({ stage: 'door' }, [0.63, 0.68], { inTurn: UPWARD, overlap: 0.9 }),
      grows({ stage: 'leaves' }, [0.61, 0.78], { inTurn: UPWARD, overlap: 0.85 }),
      grows({ stage: 'gutter', mesh: SOLID }, [0.72, 0.78], {
        inTurn: true,
        overlap: 0.8,
        maybe: true,
      }),
      grows({ mesh: 'glass' }, [0.72, 0.78], { inTurn: true, overlap: 0.8 }),
      grows({ stage: 'linings' }, [0.6, 0.68], { inTurn: UPWARD, overlap: 0.9 }),
      grows({ mesh: ['room', 'nest', 'lock'] }, [0.66, 0.92], { inTurn: UPWARD, overlap: 0.9 }),
      grows({ stage: 'way in', mesh: SOLID }, [0.78, 0.92], { inTurn: UPWARD, overlap: 0.9 }),
      grows({ stage: 'flaps' }, [0.87, 0.97], { inTurn: true, overlap: 0.9, maybe: true }),
    ],
  };
}

const placed = (form: BornForm, at: Vector3): Vector3 => at.clone().setX(at.x + form.shift);
const tipOf = (form: BornForm, husk: Husk): Vector3 => placed(form, husk.tip);

const doorFoot = (form: BornForm): readonly [number, number, number] => {
  const { x, near } = form.landing;
  return [x + form.shift, form.floor, near - 0.2];
};

/** What carries the husks, and the cords that hold them against the wind while they are woven. */
function support(form: BornForm): Step[] {
  const across = form.bows.map(({ path }) => {
    const line = path.at(-1)!.clone().sub(path[0]!);
    return new Vector3(-line.z, 0, line.x);
  });
  // The one stalk of a light world lies toward its back.
  if (across.length === 0) across.push(v3(0, 0, -1));
  // The two bows lie to two sides, so that they do not cross while they are turned up.
  const sides = across.map((side, i) => (i === 1 ? side.negate() : side));
  return [
    grows({ stage: 'shoes', mesh: SOLID }, [0.025, 0.055], {
      inTurn: true,
      overlap: 0.8,
      maybe: true,
    }),
    ...sides.map((side, i): Step => {
      const start = 0.05 + 0.035 * i;
      const step = turnedUp({ stage: `bow ${i}` }, [start, start + 0.075], side);
      return { ...step, mayMiss: true };
    }),
    grows({ stage: 'stays' }, [0.12, 0.16], { inTurn: true, overlap: 0.8, maybe: true }),
    ...supports(form),
    grows({ stage: 'hangers' }, [0.145, 0.18], {
      from: placed(form, form.main.tip.clone().add(v3(0, 0.7, 0))).toArray(),
      inTurn: true,
      overlap: 0.9,
      maybe: true,
    }),
    grows({ stage: 'moorings' }, [0.4, 0.48], { inTurn: true, overlap: 0.7, maybe: true }),
  ];
}

/** Trestles and a beam where weight is large. Otherwise only the cords that bind the bows at the top. */
function supports(form: BornForm): Step[] {
  if (form.weight !== 2)
    return [
      grows({ stage: 'supports' }, [0.14, 0.175], { inTurn: UPWARD, overlap: 0.85, maybe: true }),
    ];
  const isCord = ({ low, high }: Part): boolean => low.y > 1.5 && high.y - low.y > 0.25;
  const isKnot = ({ low, sizeMeters }: Part): boolean => low.y > 0.25 && sizeMeters < 0.7;
  return [
    byHand(
      { stage: 'supports', test: isCord },
      [0.14, 0.18],
      (body, window) =>
        grown(body, window, { from: body.middle.clone().setY(body.high.y).toArray() }),
      { inTurn: true, overlap: 0.8, maybe: true },
    ),
    grows({ stage: 'supports', test: isKnot }, [0.12, 0.17], {
      inTurn: UPWARD,
      overlap: 0.85,
      maybe: true,
    }),
    grows({ stage: 'supports' }, [0.035, 0.135], { inTurn: UPWARD, overlap: 0.85, maybe: true }),
  ];
}

/** Ribs from the tip, one after another, then the hoops from below, and last knots and frames. */
function cage(
  form: BornForm,
  husk: Husk,
  name: string,
  [comes, done]: readonly [number, number],
): Step[] {
  const tip = tipOf(form, husk);
  const [low, high] = [husk.heightAt(0.03), husk.heightAt(0.985)];
  const isRib = ({ low: from, high: to }: Part): boolean => to.y - from.y > 0.7 * (high - low);
  const isHoop = ({ low: from, high: to, sizeMeters }: Part): boolean =>
    sizeMeters > 0.8 && to.y - from.y < 0.3;
  const woven = comes + (done - comes) * 0.68;
  const stage = `${name} cage`;
  return [
    grows({ stage, test: isRib }, [comes, woven], {
      from: [tip.x, high, tip.z],
      outward: true,
      inTurn: true,
      overlap: 0.75,
    }),
    grows({ stage, test: isHoop }, [woven, done], {
      inTurn: UPWARD,
      overlap: 0.6,
      maybe: true,
    }),
    grows({ stage }, [woven, done], { inTurn: UPWARD, overlap: 0.9, maybe: true }),
  ];
}

/** Each skin hangs folded at the tip, and is let down over the ribs and laced to them. */
function skins(form: BornForm): Step[] {
  const { main, nest, lock } = form;
  return (
    [
      ['skin', main, [0.48, 0.59]],
      ['nestSkin', nest, [0.53, 0.62]],
      ['lockSkin', lock, [0.57, 0.64]],
    ] as const
  ).flatMap(([mesh, husk, window]) => {
    const tip = tipOf(form, husk);
    const options = { from: [tip.x, tip.y, tip.z], outward: true } as const;
    const near = ({ middle }: Part): boolean =>
      [main, nest, lock].every(
        (other) =>
          Math.hypot(middle.x - tip.x, middle.z - tip.z) <=
          tipOf(form, other)
            .setY(0)
            .distanceTo(v3(middle.x, 0, middle.z)) +
            0.001,
      );
    return [
      grows({ mesh }, window, options),
      // Clear fields between the ribs belong to the same skin.
      grows({ mesh: 'film', test: near }, window, { ...options, maybe: true }),
    ];
  });
}

/** The plan on the deck, the withes that wait for their turn, and ladders to the tip and the door. */
function addTools(site: Site, form: BornForm): void {
  const at = (x: number, y: number, z: number): Vector3 => placed(form, v3(x, y, z));
  const { main, nest, lock, landing, floor } = form;
  const ends = [nest.form.center.x, lock.form.center.x].sort((a, b) => a - b) as [number, number];
  const wide = 3.4;
  addPlan(
    site,
    [
      at(ends[0] - 1.8, 0, wide),
      at(ends[0] - 1.8, 0, -wide),
      at(ends[1] + 1.8, 0, -wide),
      at(ends[1] + 1.8, 0, wide),
    ],
    { comes: 0, done: 0.04, goes: 0.17 },
  );
  addStack(
    site,
    {
      at: at(0.7 * Math.sign(lock.form.center.x), 0, 4.2),
      size: [4.2, 0.085, 0.085],
      rows: 6,
      layers: 4,
      paint: BAMBOO,
      from: at(0, 0.05, 2.2),
    },
    { comes: 0.1, done: 0.13, goes: 0.18 },
    0.42,
  );
  const y = floor + form.build.leaves;
  const turn = 0.62 * -Math.sign(lock.form.center.x);
  const head = placed(form, main.at(turn, main.shareAt(y), 0.2));
  const away = v3(Math.sin(turn), 0, Math.cos(turn));
  addLadder(
    site,
    { foot: head.clone().addScaledVector(away, 1.5).setY(0), top: head, away },
    { comes: 0.45, done: 0.48, goes: 0.79 },
  );
  // Until there are steps, one climbs to the door.
  addLadder(
    site,
    {
      foot: at(landing.x, 0, landing.near + 0.75),
      top: at(landing.x, floor + 0.9, landing.near + 0.1),
      away: v3(0, 0, 1),
    },
    { comes: 0.49, done: 0.52, goes: 0.8 },
  );
}
