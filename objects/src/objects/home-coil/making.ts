import { Color, ConeGeometry, Vector3 } from 'three';
import type { Space } from '../../kit/hard-space';
import { grows, type MakingPlan, rises, setDown, type Step, type Window } from '../../kit/making';
import { inLifts, type Lift, liftsOf, passes } from '../../kit/making-lifts';
import type { Part } from '../../kit/making-parts';
import {
  addHoist,
  beam,
  cane,
  cloth,
  fromThread,
  type Holds,
  holdsIn,
  Site,
  type Stay,
} from '../../kit/making-site';
import { blend, PALETTE, shade } from '../../kit/palette';
import type { SurfaceKit } from '../../kit/surfaces';
import { HERE } from './born';
import { type Body, middleAt } from './form';
import { archAt } from './places';
import { mix } from './plan-curve';
import { facePoint, isPresent, liftedHeight, type Opening } from './printed-wall';
import type { ShellPlan, Volume } from './shell';

/** When what happens, as shares of the work. */
export const COIL_TIMES = {
  /** The machine is set up, or a post of cane; then the first line is laid. */
  machine: [0.02, 0.07],
  form: [0.05, 0.1],
  crate: [0.045, 0.095],
  paving: [0.07, 0.115],
  wall: [0.1, 0.55],
  /** The last coils set before anybody takes the machine away. */
  clear: 0.575,
  rooms: [0.61, 0.69],
  frames: [0.64, 0.73],
  panes: [0.73, 0.77],
  berm: [0.78, 0.93],
  drift: [0.86, 0.98],
} as const satisfies Record<string, Window | number>;

const LIFTS = [0.38, 0.34, 0.28] as const;
/** Clay dries for a while between two lifts, and slush freezes for longer. */
const REST = { soil: 0.035, ice: 0.055 } as const;

interface Printed {
  volume: Volume;
  lifts: Lift[];
}

/** Which walls the line lays when. Two that stand together are laid one after the other. */
function planLifts({ form, volumes, main, annex }: ShellPlan): Printed[] {
  const [start, end] = COIL_TIMES.wall;
  const rest = form.isIce ? REST.ice : REST.soil;
  const chimneys = volumes.filter(({ body }) => body.from !== undefined);
  const beside = annex ? 0.15 : chimneys.length * 0.035;
  const mainEnd = end - beside;
  const printed: Printed[] = [
    { volume: main, lifts: liftsOf(main.body.top + 0.12, [start, mainEnd], LIFTS, rest) },
  ];
  if (annex)
    printed.push({
      volume: annex,
      lifts: liftsOf(annex.body.top + 0.12, [mainEnd - 0.06, end], [0.55, 0.45], rest * 0.7),
    });
  chimneys.forEach((volume, i) => {
    const from = mainEnd + 0.01 + 0.035 * i;
    printed.push({ volume, lifts: chimneyLifts(volume.body, [from, from + 0.025]) });
  });
  return printed;
}

const chimneyLifts = ({ from = 0, top }: Body, window: Window): Lift[] => [
  { to: from, window: [window[0], window[0] + 0.001] },
  { to: top + 0.1, window: [window[0] + 0.001, window[1]] },
];

const vector = (point: readonly number[]): Vector3 => new Vector3().fromArray(point);

const lateral = ({ nx, nz }: { nx: number; nz: number }): Vector3 => new Vector3(nx, 0, nz);

/** How the wall of coils and its workshop come to be. */
export function planMaking(plan: ShellPlan, surfaces: SurfaceKit): MakingPlan {
  const { form } = plan;
  const site = new Site({ isMirrored: form.isMirrored, shift: form.shift });
  const printed = planLifts(plan);
  const [{ lifts }] = printed as [Printed];
  if (form.isBorn) for (const one of printed) addPost(site, plan, one);
  else {
    addTower(site, plan, printed[0]!);
    addInflated(site, plan);
    addHoist(
      site,
      plan.doorSpace,
      form.door,
      form.door.floor + form.door.height / 2,
      COIL_TIMES.crate,
    );
  }
  addHeap(site, plan);
  addCovers(site, plan.main, lifts);
  for (const opening of openingsOf(plan)) addCentering(site, plan, opening, printed);
  const { temporary, steps } = site.finish(surfaces);
  return {
    temporary,
    steps: [...steps, ...stepsOf(plan, printed)],
    restFrom: 0.63,
  };
}

/** The room that the landed wind their line around: a bag from the ship, full of air. */
function addInflated(site: Site, { main, form }: ShellPlan): void {
  const { wall, ring, body } = main;
  const columns = 18;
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

interface Hop {
  y: number;
  stay: Stay;
}

/** The arm waits at the top of a stretch, and moves up when the wall has reached it. */
function hopsOf(high: number, lifts: readonly Lift[], count: number, ready: number): Hop[] {
  const change = 0.02;
  return Array.from({ length: count }, (_, i) => {
    const at = (n: number): number => passes(lifts, (high * n) / count);
    const comes = i === 0 ? ready : at(i) - change / 2;
    const goes = i === count - 1 ? COIL_TIMES.clear - change : at(i + 1) - change / 2;
    return { y: (high * (i + 1)) / count, stay: { comes, done: comes + change, goes } };
  });
}

const PAINT = PALETTE.shell;
const DARK = PALETTE.shellDark;
const MOLDED = blend(PALETTE.canvasSoil, PALETTE.canvas, 0.3);

/** A truss from the machine to the wall, with the head that lays the line. */
function addArm(site: Site, from: Vector3, to: Vector3, stay: Stay): void {
  const way = to.clone().sub(from);
  const up = new Vector3(0, 0.34, 0);
  const bays = Math.max(2, Math.round(way.length() / 1.1));
  const on = (t: number): Vector3 => from.clone().addScaledVector(way, t);
  const add = (geometry: ReturnType<typeof beam>, paint: Color): void =>
    void site.add('machine', geometry, paint, stay, from);
  add(beam(on(0), on(1.02), 0.07), PAINT);
  add(beam(on(0).add(up), on(1).addScaledVector(up, 0.25), 0.055), PAINT);
  for (let i = 0; i < bays; i += 1) {
    const [low, high] = [on((i + 1) / bays), on((i + 0.02) / bays)];
    add(beam(low, high.addScaledVector(up, 1 - (0.75 * i) / bays), 0.035), DARK);
  }
  const head = on(1);
  add(beam(head.clone().setY(head.y + 0.16), head.clone().setY(head.y - 0.2), 0.2), PALETTE.accent);
  add(beam(head.clone().setY(head.y - 0.16), head.clone().setY(head.y - 0.42), 0.08), DARK);
}

/** Where the machine of the landed stands: on the side where nothing else runs into the yard. */
function towerAt({ main, form }: ShellPlan): number {
  const { halfLength, halfDepth, x } = main.body;
  return form.plan === 2
    ? main.ring.nearest(x + halfLength * 0.55, -halfDepth)
    : main.ring.nearest(x - halfLength * 0.92, -halfDepth * 0.5);
}

/** A tower on a curved rail, with an arm that climbs from stretch to stretch. */
function addTower(site: Site, plan: ShellPlan, { lifts }: Printed): void {
  const { ring, wall, body } = plan.main;
  const at = towerAt(plan);
  const gap = 1.35;
  const on = (s: number, away: number, y: number): Vector3 => {
    const p = ring.at((s + ring.lengthMeters) % ring.lengthMeters);
    return new Vector3(p.x + p.nx * away, y, p.z + p.nz * away);
  };
  const [comes, done] = COIL_TIMES.machine;
  const rail: Stay = { comes: comes - 0.01, done: comes + 0.02, goes: COIL_TIMES.clear + 0.05 };
  const sunk = (p: Vector3): Vector3 => p.setY(-0.15);
  const reach = 2.8;
  for (const away of [gap - 0.36, gap + 0.36])
    for (let i = 0; i < 6; i += 1) {
      const [a, b] = [i, i + 1].map((n) => on(at + mix(-reach, reach, n / 6), away, 0.1));
      site.add('machine', beam(a!, b!, 0.07), PALETTE.steel, rail, sunk);
    }
  for (let i = 0; i < 7; i += 1) {
    const s = at + mix(-reach, reach, (i + 0.5) / 7);
    const tie = beam(on(s, gap - 0.65, 0.03), on(s, gap + 0.65, 0.03), 0.08, 0.2);
    site.add('machine', tie, DARK, rail, sunk);
  }
  const high = body.top + 1.35;
  const mast: Stay = { comes, done, goes: COIL_TIMES.clear };
  const add = (geometry: ReturnType<typeof beam>, paint: Color): void =>
    void site.add('machine', geometry, paint, mast, (p) => p.setY(-0.15));
  const foot = on(at, gap, 0);
  const [out, side] = [lateral(ring.at(at)), lateral(ring.at(at)).cross(new Vector3(0, 1, 0))];
  const corner = (a: number, b: number, y: number): Vector3 =>
    foot
      .clone()
      .addScaledVector(out, a * 0.2)
      .addScaledVector(side, b * 0.2)
      .setY(y);
  add(beam(foot.clone().setY(0.14), foot.clone().setY(0.4), 0.95), PAINT);
  for (const [a, b] of [
    [-1, -1],
    [-1, 1],
    [1, 1],
    [1, -1],
  ] as const)
    add(beam(corner(a, b, 0.3), corner(a, b, high), 0.065), PAINT);
  const rungs = Math.round(high / 0.75);
  for (let i = 0; i < rungs; i += 1) {
    const [low, up] = [i, i + 1].map((n) => mix(0.4, high - 0.05, n / rungs));
    const [a, b] = i % 2 === 0 ? [-1, 1] : [1, -1];
    add(beam(corner(1, a!, low!), corner(1, b!, up!), 0.04), DARK);
    add(beam(corner(a!, 1, low!), corner(b!, 1, up!), 0.04), DARK);
  }
  const count = Math.min(5, Math.max(4, Math.round(body.top / 1.05)));
  const crown = middleAt(body, body.top);
  for (const { y, stay } of hopsOf(body.top, lifts, count, done)) {
    // For the last coils it reaches out to where they come together.
    const inner = y > body.top - 0.1 ? [crown[0], y, crown[1]] : facePoint(wall, at, y, 0.25);
    const from = foot.clone().setY(y + 0.62);
    addArm(site, from, new Vector3(inner[0], y + 0.62, inner[2]), stay);
  }
}

/** The born put a post of cane into the middle, and turn the arm around it by hand. */
function addPost(site: Site, plan: ShellPlan, { volume, lifts }: Printed): void {
  const { body, ring, wall } = volume;
  if (body.from !== undefined) return;
  const isMain = volume === plan.main;
  const [x, z] = middleAt(body, body.top);
  const start = isMain ? COIL_TIMES.machine[0] : lifts[0]!.window[0] - 0.05;
  const mast: Stay = { comes: start, done: start + 0.05, goes: COIL_TIMES.clear };
  const high = body.top + 1.15;
  const add = (from: Vector3, to: Vector3, radius: number, paint: Color): void =>
    void site.add('machine', cane(from, to, radius), paint, mast, (p) => p.setY(-0.15));
  for (const turn of [0, 2.1, 4.2]) {
    const off = new Vector3(Math.sin(turn), 0, Math.cos(turn));
    const at = (y: number, r: number): Vector3 => new Vector3(x, y, z).addScaledVector(off, r);
    add(at(-0.1, 0.09), at(high - turn * 0.12, 0.065), 0.06, HERE.bamboo);
    add(at(-0.1, 1.05), at(1.7, 0.1), 0.045, HERE.bambooDark);
  }
  const count = isMain ? Math.min(6, Math.max(4, Math.round(body.top / 0.95))) : 3;
  hopsOf(body.top, lifts, count, mast.done).forEach(({ y, stay }, i) => {
    // Each time it is moved up, it stops on another side.
    const s = ((0.86 + i * 0.36) % 1) * ring.lengthMeters;
    const point = facePoint(wall, s, Math.min(y, body.top - 0.1), 0.18);
    const from = new Vector3(x, y + 0.55, z);
    const head = new Vector3(point[0], y + 0.55, point[2]);
    const tail = from.clone().lerp(head, -0.24);
    const arm = (a: Vector3, b: Vector3, radius: number, paint: Color): void =>
      void site.add('machine', cane(a, b, radius), paint, stay, from);
    arm(tail, head, 0.055, HERE.bamboo);
    const top = from.clone().setY(y + 1.05);
    arm(top, head.clone().lerp(from, 0.12), 0.018, HERE.rope);
    arm(top, tail, 0.018, HERE.rope);
    // A basket of clay hangs at the head, and a stone at the other end.
    site.add(
      'machine',
      cane(head.clone().setY(y + 0.6), head.clone().setY(y + 0.24), 0.15, 8),
      HERE.clay,
      stay,
      from,
    );
    site.add(
      'machine',
      cane(head.clone().setY(y + 0.24), head.clone().setY(y + 0.08), 0.045),
      HERE.bambooDark,
      stay,
      from,
    );
    site.add(
      'machine',
      beam(tail.clone().setY(y + 0.6), tail.clone().setY(y + 0.2), 0.24),
      PALETTE.steel,
      stay,
      from,
    );
  });
}

/** Where the material lies: what was dug and sieved, or slush in a trough. */
function addHeap(site: Site, plan: ShellPlan): void {
  const { ring } = plan.main;
  const { isBorn, isIce } = plan.form;
  const p = ring.at(isBorn ? ring.nearest(-9, -2.4) : (towerAt(plan) + 3.4) % ring.lengthMeters);
  const at = new Vector3(p.x + p.nx * 2.1, 0, p.z + p.nz * 2.1);
  const heap = new ConeGeometry(1.25, 0.95, 12, 3, true);
  const position = heap.getAttribute('position');
  for (let i = 0; i < position.count; i += 1) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const uneven = 1 + 0.1 * Math.sin(Math.atan2(z, x) * 3 + y * 4);
    // Loose ground has a round top.
    position.setXYZ(i, x * uneven, 0.9 * (1 - Math.exp(-(y + 0.475) * 2)) - 0.04, z * uneven);
  }
  heap.translate(at.x, 0, at.z).computeVertexNormals();
  const paint = isIce ? new Color(0.7, 0.82, 0.88) : MOLDED;
  site.add('heap', heap, paint, { comes: 0.03, done: 0.12, goes: 0.5 }, (q) => q.setY(-0.1));
}

/** Wet cloth lies on the last coil while it dries, so that it does not crack. */
function addCovers(site: Site, { wall, ring }: Volume, lifts: readonly Lift[]): void {
  const columns = 42;
  lifts.slice(0, -1).forEach(({ to, window }, i) => {
    const until = lifts[i + 1]!.window[0];
    const stay: Stay = { comes: window[1] - 0.012, done: window[1] + 0.008, goes: until - 0.004 };
    const course = wall.levels.findLastIndex((level) => level < to - 0.03);
    const at = (n: number): number => ((n % columns) / columns) * ring.lengthMeters;
    let run: Vector3[][] = [];
    const flush = (): void => {
      if (run.length > 1) {
        const rows = [0, 1, 2, 3].map((r) => run.map((column) => column[r]!));
        const middles = run.map((column) => column[4]!);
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
  return [
    on(-0.05, y - 0.26),
    on(-0.05, y + 0.05),
    on(thick + 0.04, y + 0.06),
    on(thick + 0.05, y - 0.2),
    on(thick / 2, y),
  ];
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
  const comes = Math.max(COIL_TIMES.paving[1] - 0.02, passes(lifts, opening.sill) - 0.005);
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
  // The walls, each with its own lifts. The first in the list is the house itself.
  for (const { volume, lifts } of printed.toReversed()) {
    const isMain = volume === plan.main;
    const { x, z, halfLength, halfDepth, from } = volume.body;
    const middle = root(new Vector3(x, 0, z));
    const isIn = ({ low, high }: Part): boolean =>
      isMain ||
      (low.x > middle.x - halfLength - 0.9 &&
        high.x < middle.x + halfLength + 0.9 &&
        low.z > middle.z - halfDepth - 1.1 &&
        high.z < middle.z + halfDepth + 1.1 &&
        (from === undefined || low.y > from - 0.4));
    some(() => inLifts({ mesh: /^wall(-far)?$/, test: isIn }, lifts));
  }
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
  some(() => rises({ mesh: 'shell', test: ({ high }) => high.y < 0.75 }, [...COIL_TIMES.paving]));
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
