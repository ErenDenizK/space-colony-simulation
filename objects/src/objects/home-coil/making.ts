import { Color, type Mesh, Vector3 } from 'three';
import type { Space } from '../../kit/hard-space';
import { grows, type MakingPlan, rises, setDown, type Step, type Window } from '../../kit/making';
import { inLifts, type Lift, liftsOf, passes } from '../../kit/making-lifts';
import {
  addHoist,
  beam,
  cloth,
  fromThread,
  type Holds,
  holdsIn,
  Site,
  type Stay,
} from '../../kit/making-site';
import { addBarrow, addHeap, addLadder } from '../../kit/making-yard';
import { blend, PALETTE, shade } from '../../kit/palette';
import type { SurfaceKit } from '../../kit/surfaces';
import { HERE } from './born';
import { type Body, middleAt } from './form';
import { addCrane, addPost, towerAt } from './making-machines';
import { type Printed, winds } from './making-wound';
import { archAt } from './places';
import { clamp01, mix } from './plan-curve';
import { facePoint, isPresent, liftedHeight, type Opening } from './printed-wall';
import type { ShellPlan, Volume } from './shell';

/** When what happens, as shares of the work. */
export const COIL_TIMES = {
  /** The machine is set up, or a post of cane; then the first line is laid. */
  machine: [0.015, 0.06],
  form: [0.05, 0.1],
  crate: [0.045, 0.095],
  wall: [0.09, 0.56],
  /** The last coils set before anybody takes the machine away. */
  clear: 0.575,
  /** The roof dries under a cloth, while others work in the rooms. */
  shade: [0.6, 0.64],
  rooms: [0.61, 0.68],
  frames: [0.63, 0.73],
  panes: [0.73, 0.77],
  /** The hem of the cloth is lifted first, and its middle last. */
  bare: [0.75, 0.8],
  /** Flue, skylight, and what else goes through the roof. */
  roof: [0.83, 0.88],
  berm: [0.8, 0.92],
  /** Nobody paves a yard before the last heavy thing has crossed it. */
  paving: [0.87, 0.955],
  drift: [0.9, 0.985],
} as const satisfies Record<string, Window | number>;

const LIFTS = [0.38, 0.34, 0.28] as const;
/** Clay dries for a while between two lifts, and slush freezes for longer. */
const REST = { soil: 0.035, ice: 0.055 } as const;

/** Which walls the line lays when. Two that stand together are laid one after the other. */
function planLifts({ form, volumes, main, annex }: ShellPlan): Printed[] {
  const [start, end] = COIL_TIMES.wall;
  const rest = form.isIce ? REST.ice : REST.soil;
  const chimneys = volumes.filter(({ body }) => body.from !== undefined);
  const beside = annex ? 0.15 : chimneys.length * 0.035;
  const mainEnd = end - beside;
  const printed: Printed[] = [
    {
      volume: main,
      lifts: liftsOf(main.body.top + 0.12, [start, mainEnd], LIFTS, rest),
      rounds: 2,
    },
  ];
  if (annex)
    printed.push({
      volume: annex,
      lifts: liftsOf(annex.body.top + 0.12, [mainEnd - 0.06, end], [0.55, 0.45], rest * 0.7),
      rounds: 2,
    });
  chimneys.forEach((volume, i) => {
    const from = mainEnd + 0.01 + 0.035 * i;
    printed.push({ volume, lifts: chimneyLifts(volume.body, [from, from + 0.025]), rounds: 1 });
  });
  return printed;
}

const chimneyLifts = ({ from = 0, top }: Body, window: Window): Lift[] => [
  { to: from, window: [window[0], window[0] + 0.001] },
  { to: top + 0.1, window: [window[0] + 0.001, window[1]] },
];

const vector = (point: readonly number[]): Vector3 => new Vector3().fromArray(point);

const lateral = ({ nx, nz }: { nx: number; nz: number }): Vector3 => new Vector3(nx, 0, nz);

const DARK = PALETTE.shellDark;
const MOLDED = blend(PALETTE.canvasSoil, PALETTE.canvas, 0.3);

/** How the wall of coils and its workshop come to be. `walls` are its meshes, near and far. */
export function planMaking(plan: ShellPlan, surfaces: SurfaceKit, walls: Mesh[]): MakingPlan {
  const { form } = plan;
  const site = new Site({ isMirrored: form.isMirrored, shift: form.shift });
  const printed = planLifts(plan);
  const [first] = printed as [Printed];
  if (form.isBorn) for (const one of printed) addPost(site, plan, one, COIL_TIMES);
  else {
    addCrane(site, plan, first, COIL_TIMES);
    addInflated(site, plan);
    const middle = form.door.floor + form.door.height / 2;
    addHoist(site, plan.doorSpace, form.door, middle, COIL_TIMES.crate);
  }
  addYard(site, plan, first);
  addCovers(site, plan.main, first.lifts);
  if (!plan.volumes.some(({ body }) => body.from !== undefined)) addShade(site, plan);
  for (const opening of openingsOf(plan)) addCentering(site, plan, opening, printed);
  const { temporary, steps } = site.finish(surfaces);
  return {
    temporary,
    steps: [...steps, winds(plan, printed, () => walls), ...stepsOf(plan, printed)],
    restFrom: 0.64,
  };
}

/** The room that the landed wind their line around: a bag from the ship, full of air. */
function addInflated(site: Site, { main, form }: ShellPlan): void {
  const { wall, ring, body } = main;
  const columns = 15;
  const top = body.top - 0.62;
  const floor = form.lift > 0 ? form.lift + 0.12 : 0.02;
  const middle = (y: number): Vector3 => {
    const [x, z] = middleAt(body, y);
    return new Vector3(x, y, z);
  };
  const row = (y: number): Vector3[] =>
    Array.from({ length: columns + 1 }, (_, i) => {
      const s = ((i % columns) / columns) * ring.lengthMeters;
      const here = wall.place!(s, y);
      const inward = lateral(ring.at(s)).multiplyScalar(wall.thickness(s, y) + 0.1);
      const point = new Vector3(here.x, y, here.z).sub(inward);
      // Where the ring closes, its wall is thicker than half of it.
      const c = middle(y);
      return point.sub(c).dot(lateral(ring.at(s))) < 0.1 ? c : point.add(c);
    });
  const rows = [0, 0.2, 0.45, 0.65, 0.82, 0.94, 1].map((t) => row(mix(floor, top, t)));
  // Air makes it round above.
  rows.push(row(top).map((p) => p.lerp(middle(top), 0.45).setY(top + 0.16)));
  rows.push(row(top).map(() => middle(top).setY(top + 0.24)));
  const [comes, done] = COIL_TIMES.form;
  site.add('form', cloth(rows), PALETTE.canvas, { comes, done, goes: COIL_TIMES.clear }, (p) =>
    middle(floor).lerp(p.setY(floor - 0.05), 0),
  );
}

/** What lies around the work: the ground that is dug and sieved, or slush, a barrow, and a ladder. */
function addYard(site: Site, plan: ShellPlan, { lifts }: Printed): void {
  const { ring, wall } = plan.main;
  const { isBorn, isIce } = plan.form;
  const s = isBorn ? ring.nearest(-9, -2.4) : (towerAt(plan) + 3.4) % ring.lengthMeters;
  const beside = (along: number, away: number): Vector3 => {
    const p = ring.at((s + along + ring.lengthMeters) % ring.lengthMeters);
    return new Vector3(p.x + p.nx * away, 0, p.z + p.nz * away);
  };
  const paint = isIce ? new Color(0.7, 0.82, 0.88) : MOLDED;
  const [comes, done] = [0.012, 0.085];
  const used = [COIL_TIMES.wall[0] + 0.03, COIL_TIMES.wall[1] - 0.02] as const;
  addHeap(site, beside(0, 2.3), { paint, radius: 1.45, high: 1.05, comes, done, used });
  const stay: Stay = { comes: 0.05, done: 0.08, goes: COIL_TIMES.berm[1] };
  const frame = isBorn ? HERE.bambooDark : PALETTE.shell;
  addBarrow(site, beside(2.6, 1.9), 2.2, stay, { load: paint, paint: frame });
  // When the wall is higher than a person, somebody has to go up to smooth it and to lay the cloths.
  const at = ring.nearest(isBorn ? -9 : 1.2, 2.2);
  const from = passes(lifts, 1.5);
  const high = lifts[1]!.to - 0.1;
  const place = (y: number, away: number): Vector3 => {
    const [x, , z] = facePoint(wall, at, y);
    const p = ring.at(at);
    return new Vector3(x + p.nx * away, y, z + p.nz * away);
  };
  const climb: Stay = { comes: from, done: from + 0.025, goes: COIL_TIMES.bare[1] };
  addLadder(site, place(0, 0.95), place(high, 0.06), climb, isBorn ? HERE.bamboo : PALETTE.shell);
}

/** A cloth over the roof, so that the sun does not crack what was laid last. */
function addShade(site: Site, { main: { wall, ring, body }, form }: ShellPlan): void {
  const columns = 20;
  const low = body.top - Math.min(1.5, body.top * 0.33);
  const [x, z] = middleAt(body, body.top);
  const crown = new Vector3(x, body.top + 0.1, z);
  const row = (y: number): Vector3[] =>
    Array.from({ length: columns + 1 }, (_, i) => {
      const s = ((i % columns) / columns) * ring.lengthMeters;
      // Its hem hangs unevenly, held down by a rope.
      const hem = y === low ? 0.12 * Math.sin(i * 2.4) : 0;
      const [px, py, pz] = facePoint(wall, s, y + hem, -0.075);
      return new Vector3(px, py + 0.05, pz);
    });
  const rows = [0, 0.3, 0.6, 0.84, 0.985].map((t) => row(mix(low, body.top, t)));
  rows.push(rows.at(-1)!.map(() => crown));
  const [comes, done] = COIL_TIMES.shade;
  const paint = form.isBorn ? shade(HERE.mat, 0.92) : shade(PALETTE.canvas, 0.93);
  const [first, last] = COIL_TIMES.bare;
  const stay = ({ y }: Vector3): Stay => {
    const share = clamp01((y - low) / (crown.y - low));
    return { comes, done, goes: mix(first, last, share) };
  };
  site.add('cloth', cloth(rows), paint, stay, crown);
}

/** Wet cloth lies on the last coil while it dries, so that it does not crack. */
function addCovers(site: Site, { wall, ring }: Volume, lifts: readonly Lift[]): void {
  const columns = 22;
  lifts.slice(0, -1).forEach(({ to, window }, i) => {
    const until = lifts[i + 1]!.window[0];
    const stay: Stay = { comes: window[1] - 0.012, done: window[1] + 0.008, goes: until - 0.004 };
    const course = wall.levels.findLastIndex((level) => level < to - 0.03);
    const at = (n: number): number => ((n % columns) / columns) * ring.lengthMeters;
    let run: Vector3[][] = [];
    const flush = (): void => {
      if (run.length > 1) {
        const rows = [0, 1, 2].map((r) => run.map((column) => column[r]!));
        const middles = run.map((column) => column[3]!);
        const paint = shade(PALETTE.canvasSoil, 0.8);
        site.add('cloth', cloth(rows), paint, stay, fromThread(middles));
      }
      run = [];
    };
    for (let n = 0; n <= columns; n += 1) {
      const s = at(n);
      if (isPresent(wall, course, s)) run.push(coverAt(wall, s, to));
      else flush();
    }
    flush();
  });
}

function coverAt(wall: Volume['wall'], s: number, y: number): Vector3[] {
  // The front of the work is level, though the coils swing over the openings.
  const low = y - (liftedHeight(wall, s, y) - y);
  const thick = wall.thickness(s, low);
  const on = (inward: number, height: number): Vector3 =>
    vector(facePoint(wall, s, low, inward)).setY(height);
  return [on(-0.05, y - 0.26), on(-0.05, y + 0.05), on(thick + 0.04, y + 0.06), on(thick / 2, y)];
}

const openingsOf = ({
  windowOpening,
  doorOpening,
  backOpening,
  second,
  ports,
  form,
}: ShellPlan): Opening[] => [
  windowOpening,
  // The landed wind their line around the crate, which carries the arch by itself.
  ...(form.isBorn ? [doorOpening, backOpening] : []),
  ...(second ? [second.opening] : []),
  ...ports.slice(0, 1).map(({ opening }) => opening),
];

/** A bent sheet that carries the coils over an opening until they have set. */
function addCentering(
  site: Site,
  plan: ShellPlan,
  opening: Opening,
  printed: readonly Printed[],
): void {
  const frame = opening.frame!;
  const volume = plan.volumeOf(opening);
  const { lifts } = printed.find((one) => one.volume === volume)!;
  const { ring } = volume;
  const p = ring.at(opening.center);
  const foot = frame.isDoor ? 0.02 : opening.sill + 0.05;
  const face = vector(
    facePoint(volume.wall, opening.center, Math.min(frame.y, opening.spring - 0.2)),
  );
  const [out, along] = [lateral(p), new Vector3(p.nz, 0, -p.nx)];
  const half = frame.halfWidth - 0.03;
  const on = (x: number, y: number, z: number): Vector3 =>
    face.clone().addScaledVector(along, x).addScaledVector(out, z).setY(y);
  const outline: [number, number][] = [[-half, foot]];
  for (let i = 0; i <= 8; i += 1) {
    const x = -half * Math.cos((i / 8) * Math.PI);
    outline.push([x, archAt(plan, opening, x) - 0.05 - 0.1 * Math.abs(x / half) ** 6]);
  }
  outline.push([half, foot]);
  const rows = [0.1, -0.5].map((z) => outline.map(([x, y]) => on(x, y, z)));
  // A lip stiffens it, and shows how thin it is.
  rows.unshift(outline.map(([x, y]) => on(x * 0.93, foot + (y - foot) * 0.94, 0.1)));
  const comes = Math.max(COIL_TIMES.wall[0], passes(lifts, opening.sill) - 0.005);
  const stay: Stay = { comes, done: comes + 0.03, goes: COIL_TIMES.frames[0] - 0.02 };
  const start = on(0, foot, -0.2);
  site.add('form', cloth(rows), plan.form.isBorn ? HERE.mat : PALETTE.steel, stay, start);
  const prop = beam(on(0, foot, -0.2), on(0, archAt(plan, opening, 0) - 0.05, -0.2), 0.07);
  site.add('form', prop, plan.form.isBorn ? HERE.bambooDark : DARK, stay, start);
}

const OUTER = /^(hard|fittings|shell|leaf)$/;

function stepsOf(plan: ShellPlan, printed: readonly Printed[]): Step[] {
  const { form, doorSpace, backSpace, backOpening, doorOpening, windowOpening, glassZ } = plan;
  const steps: Step[] = [];
  const side = form.isMirrored ? -1 : 1;
  const root = (p: Vector3): Vector3 =>
    p
      .clone()
      .setX(p.x * side)
      .setZ(p.z + form.shift);
  const some = (made: () => Step): void => void steps.push({ ...made(), mayMiss: true });
  const [{ lifts }] = printed as [Printed];
  if (form.lift > 0)
    some(() =>
      inLifts(
        {
          mesh: 'hard',
          test: ({ low, high, sizeMeters }) =>
            sizeMeters > 4 && low.y > form.lift - 0.1 && high.y < form.lift + 0.3,
        },
        lifts,
      ),
    );
  some(() =>
    rises({ mesh: 'shell', test: ({ high }) => high.y < 0.75 }, [...COIL_TIMES.paving], {
      inTurn: [0, 0, 1],
      overlap: 0.3,
    }),
  );
  const high = plan.main.body.top - 0.9;
  some(() =>
    grows(
      { mesh: /^(hard|fittings|skylight|glass)$/, test: ({ low }) => low.y > high },
      [...COIL_TIMES.roof],
      { inTurn: [0, 1, 0], overlap: 0.6 },
    ),
  );
  const [first, last] = COIL_TIMES.frames;
  const doorHalf = [form.door.width / 2, form.door.height / 2] as const;
  if (!form.isBorn) {
    const isCrate = holdsIn(root, doorSpace, doorHalf, [-1.1, 1.1]);
    const top = form.door.floor + form.door.height + 0.12;
    some(() =>
      setDown(
        {
          mesh: /^(hard|fittings|porch|leaf|leaf-glass)$/,
          test: (one) => one.high.y < top && isCrate(one, 0.12),
        },
        [...COIL_TIMES.crate],
        { height: 1.3 },
      ),
    );
  }
  const inWindow: Space = (x, y, z) =>
    new Vector3(form.window.x + x, form.window.y + y, glassZ + z);
  const back = backOpening.frame!;
  const windowHalf = [form.window.width / 2, form.window.height / 2] as const;
  const frames: [Opening, Space, Holds][] = [
    [windowOpening, inWindow, holdsIn(root, inWindow, windowHalf, [-0.35, 0.75])],
    [doorOpening, doorSpace, holdsIn(root, doorSpace, doorHalf, [-0.8, 0.8])],
    [
      backOpening,
      backSpace,
      holdsIn(root, backSpace, [back.halfWidth, back.halfHeight], [-0.7, 0.6]),
    ],
    ...[...plan.ports, ...(plan.second ? [plan.second] : [])].map(
      ({ opening, space, width, height }): [Opening, Space, Holds] => [
        opening,
        space,
        holdsIn(root, space, [width / 2, height / 2], [-0.5, 0.5]),
      ],
    ),
  ];
  frames.forEach(([opening, space, holds], i) => {
    const comes = mix(first, last - 0.04, i / frames.length);
    const frame = opening.frame!;
    const face = vector(
      facePoint(plan.volumeOf(opening).wall, opening.center, opening.spring - 0.2, 0.3),
    );
    const sill = root(face.setY(frame.y - frame.halfHeight));
    const along = root(space(1, 0, 0)).sub(root(space(0, 0, 0)));
    some(() =>
      grows(
        { mesh: OUTER, test: (one) => holds(one, 0.25) && one.high.y > 0.3 },
        [comes, comes + 0.04],
        // As wide as it will be from the start: it is tilted up, and not blown up.
        { from: sill.toArray(), line: along.toArray() },
      ),
    );
  });
  // Floor and lining of the rooms, before the frames close them. What stands in them comes later.
  some(() =>
    rises({ mesh: /^(room|hall|nook\d)$/, test: ({ sizeMeters }) => sizeMeters > 2.6 }, [
      ...COIL_TIMES.rooms,
    ]),
  );
  // Loose ground is pushed against the wall last, when it carries.
  some(() => rises({ mesh: 'ground', test: ({ high }) => high.y > 0.75 }, [...COIL_TIMES.berm]));
  some(() => rises({ mesh: 'ground' }, [...COIL_TIMES.drift]));
  some(() => grows({ mesh: /^(leaf-)?glass$/ }, [...COIL_TIMES.panes], { inTurn: true }));
  return steps;
}
