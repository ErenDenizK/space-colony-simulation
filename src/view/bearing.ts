/**
 * How people outside carry themselves, by what they came for: where their weight is, where they look,
 * and what their arms do. It comes on top of the steps of `walkers.ts` and never moves anybody.
 *
 * From some steps away nobody has a face that could tell what goes on. Two who hold hands, somebody
 * who bows before a stone, and somebody who talks with a raised hand can be told by their outline.
 */

import {
  moved,
  SIZE,
  turnMatrix,
  type ArmPose,
  type LegPose,
  type Pose,
  type Triple,
} from '../../objects/src/body/skeleton.ts';
import { DAYS_PER_YEAR, type Person } from '../core/colony/types.ts';
import { clamp, lerp, smoothstep } from '../core/math.ts';
import type { ErrandKind } from './errands.ts';
import type { Handling, Side } from './holding.ts';
import type { Outsider } from './traffic.ts';

/** What somebody does with their arms and their head, as long as they hold nothing. */
export type Manner = 'walks' | 'waits' | 'mourns' | 'talks' | 'listens' | 'works';

/** What somebody's body says at one moment. */
export interface Bearing {
  manner: Manner;
  /** From 0 for somebody who walks to 1 for somebody who stands. */
  still: number;
  /** How far to the left they look, as an angle, and how far down. */
  looks: readonly [aside: number, down: number];
  /** Share of an old back, from 0 to 1. */
  bent: number;
  /** Any number that always belongs to this person, from 0 to 1, for what is their own. */
  lot: number;
  seconds: number;
}

/** Two stand or walk as a pair if they are not farther apart than this, in meters. */
const HAND_IN_HAND = 1.25;
/** Height at which the hands of two grown people meet who walk side by side, in meters. */
export const HANDS_MEET = 0.79;
/** How far to the side somebody has to be so that one takes their hand, and keeps it, in meters. */
const BESIDE = { takes: 0.3, keeps: 0.2 };
/** Somebody up to this age walks at somebody's hand, in years. */
const LED_UNTIL = 9;
/** Whoever stands so close, in meters, and is out for the same, is company. */
const COMPANY = 3.2;
/** Seconds for which one of a group speaks before another one does. */
const SPEAKS = 5.5;
/** Nobody turns their head farther than this, as an angle. */
const LOOKS_ASIDE = 0.85;

/** Nobody looks at somebody farther behind them than this, as angles between which the look fades. */
const BEHIND = [1.8, 2.5] as const;

/** Errands at whose place people are with each other. */
const SOCIABLE: ReadonlySet<ErrandKind> = new Set<ErrandKind>([
  'together',
  'visit',
  'square',
  'newborn',
  'play',
]);

const turnTo = (from: number, to: number): number => {
  const turn = (to - from) % (2 * Math.PI);
  return turn > Math.PI ? turn - 2 * Math.PI : turn < -Math.PI ? turn + 2 * Math.PI : turn;
};

/** How much somebody stands, by their motion. */
export const stillness = ({ motion }: Pick<Outsider, 'motion'>): number => motion?.from?.kept ?? 0;

/**
 * Who walks or stands hand in hand with whom, as pairs of places in the list: partners, and small
 * children with somebody of their family. Nobody has more than two hands, and nobody gives one to
 * two people.
 */
export function pairsAmong(
  outside: readonly Outsider[],
  people: readonly Person[],
  day: number,
): [number, number][] {
  const pairs: { one: number; other: number; away: number }[] = [];
  const isSmall = (id: number): boolean => day - people[id]!.bornDay < LED_UNTIL * DAYS_PER_YEAR;
  outside.forEach((a, one) => {
    if (a.kind !== 'walker' || a.person < 0 || a.errand === null) return;
    for (let other = one + 1; other < outside.length; other += 1) {
      const b = outside[other]!;
      if (b.kind !== 'walker' || b.person < 0 || b.errand !== a.errand) continue;
      const away = Math.hypot(a.x - b.x, a.z - b.z);
      if (away > HAND_IN_HAND) continue;
      const { partners, parents, children } = people[a.person]!;
      const arePartners = partners.some(
        ({ id, from, until }) => id === b.person && from <= day && (until === null || until > day),
      );
      const isFamily = children.includes(b.person) || (parents ?? []).includes(b.person);
      if (arePartners || (isFamily && isSmall(a.person) !== isSmall(b.person)))
        pairs.push({ one, other, away });
    }
  });
  const taken = new Set<number>();
  return pairs
    .sort((a, b) => a.away - b.away)
    .flatMap(({ one, other }): [number, number][] => {
      if (taken.has(one) || taken.has(other)) return [];
      taken.add(one).add(other);
      return [[one, other]];
    });
}

/**
 * The hands of a pair, by place in the list. Both hold on to one place between them, or neither does.
 * `held` remembers who did in the last picture, so that nobody takes and lets go by turns.
 */
export function handsOf(
  outside: readonly Outsider[],
  pairs: readonly (readonly [number, number])[],
  held: Set<string> = new Set(),
): Map<number, Handling> {
  const hands = new Map<number, Handling>();
  const before = new Set(held);
  held.clear();
  for (const [one, other] of pairs) {
    const [a, b] = [outside[one]!, outside[other]!];
    // How far to the left of each of them the other one is.
    const left = (me: Outsider, you: Outsider): number =>
      (you.x - me.x) * Math.cos(me.heading) - (you.z - me.z) * Math.sin(me.heading);
    const key = `${a.figure} ${b.figure}`;
    const [fromA, fromB] = [left(a, b), left(b, a)];
    // Whoever turns their back to the other, or comes behind them, lets go.
    if (Math.min(Math.abs(fromA), Math.abs(fromB)) < BESIDE[before.has(key) ? 'keeps' : 'takes'])
      continue;
    held.add(key);
    // Hands hang low between two grown people, and a child reaches up for one.
    const up = HANDS_MEET * Math.max(a.scale * heightOf(a), b.scale * heightOf(b));
    const at: Triple = [(a.x + b.x) / 2, (a.y + b.y) / 2 + up, (a.z + b.z) / 2];
    for (const [row, aside] of [
      [one, fromA],
      [other, fromB],
    ] as const)
      hands.set(row, {
        grips: { L: null, R: null, [aside > 0 ? 'L' : 'R']: at },
        ...{ stoop: 0, isBeside: true },
      });
  }
  return hands;
}

/** Height of a figure as it was sculpted, compared with a grown one. See `STATURES`. */
const heightOf = ({ variant }: Outsider): number =>
  variant === 1 ? 0.63 : variant === 2 ? 0.79 : 1;

/** Those who stand together for one reason, by place in the list, and which of them speaks. */
export interface Circle {
  readonly rows: readonly number[];
  readonly speaker: number;
}

/**
 * Who stands together with whom. It is found once for all, so that everybody in a circle agrees on who
 * is in it and who speaks.
 */
export function circlesAmong(outside: readonly Outsider[], seconds: number): Map<number, Circle> {
  const standing = outside.flatMap((one, row) =>
    one.kind === 'walker' && one.person >= 0 && stillness(one) > 0.5 ? [{ one, row }] : [],
  );
  const circles = new Map<number, Circle>();
  const left = new Set(standing);
  for (const first of standing) {
    if (!left.delete(first)) continue;
    const group = [first];
    for (const { one } of group)
      for (const next of left) {
        const { x, z, there, errand } = next.one;
        const isNear = Math.hypot(x - one.x, z - one.z) < COMPANY;
        const isSame =
          there !== null ? there === one.there : errand !== null && errand === one.errand;
        if (isNear && isSame) {
          left.delete(next);
          group.push(next);
        }
      }
    if (group.length < 2) continue;
    group.sort((a, b) => a.one.person - b.one.person);
    // One after the other speaks.
    const turn = Math.floor(seconds / SPEAKS + group[0]!.one.person * 0.37);
    const speaker = group[(turn * 7) % group.length]!.row;
    const circle = { rows: group.map(({ row }) => row), speaker };
    for (const { row } of group) circles.set(row, circle);
  }
  return circles;
}

/** How far to the side somebody looks at somebody else. Nobody turns around to those behind them. */
function asideTo(own: Outsider, at: Outsider): number {
  const turn = turnTo(own.heading, Math.atan2(at.x - own.x, at.z - own.z));
  const behind = smoothstep(BEHIND[0], BEHIND[1], Math.abs(turn));
  return clamp(turn, -LOOKS_ASIDE, LOOKS_ASIDE) * (1 - behind);
}

/** What the body of somebody in a list says. `ageYears` and `lot` are those of that person. */
export function bearingOf(
  outside: readonly Outsider[],
  row: number,
  { ageYears, lot, seconds }: { ageYears: number; lot: number; seconds: number },
  circles: ReadonlyMap<number, Circle> = circlesAmong(outside, seconds),
): Bearing {
  const own = outside[row]!;
  const { errand, there } = own;
  const still = stillness(own);
  const bent = smoothstep(60, 82, ageYears);
  const say = (manner: Manner, looks: Bearing['looks'] = [0, 0]): Bearing => ({
    ...{ manner, still, looks, bent, lot, seconds },
  });
  if (still < 0.02) return say('walks');
  const kind = errand?.kind;
  if (there !== null && (kind === 'new stone' || kind === 'old stone'))
    return say('mourns', [0, 0.5]);
  const circle = circles.get(row);
  const isSociable = there !== null && kind !== undefined && SOCIABLE.has(kind);
  if (circle && (isSociable || there === null)) {
    const { rows, speaker } = circle;
    const isSpeaking = speaker === row;
    const at = outside[isSpeaking ? rows[(rows.indexOf(row) + 1) % rows.length]! : speaker]!;
    const down = clamp(0.35 * (heightOf(own) * own.scale - heightOf(at) * at.scale), -0.3, 0.3);
    return say(isSpeaking ? 'talks' : 'listens', [asideTo(own, at), down]);
  }
  if (there !== null && (kind === 'repair' || kind === 'build' || kind === 'work'))
    return say('works', [0, 0.25]);
  return say('waits', [0.25 * Math.sin(seconds * 0.31 + lot * 20), 0]);
}

const mixed = (a: Triple, b: Triple, t: number): Triple => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];
const mixedArm = (a: ArmPose, b: ArmPose, t: number): ArmPose => ({
  wrist: mixed(a.wrist, b.wrist, t),
  pole: mixed(a.pole, b.pole, t),
  fingers: mixed(a.fingers, b.fingers, t),
  back: mixed(a.back, b.back, t),
});
/** An arm that is described for the left side. */
const armOn = (sign: 1 | -1, { wrist, pole, fingers, back }: ArmPose): ArmPose => {
  const flip = ([x, y, z]: Triple): Triple => [sign * x, y, z];
  return { wrist: flip(wrist), pole: flip(pole), fingers: flip(fingers), back: flip(back) };
};

/** Height of the waist of somebody who stands straight, in meters. */
const WAIST_METERS = 1.02;
/** Places of hands for a body that stands straight, in meters of the grown figure. */
const CLASPED: ArmPose = {
  ...{ wrist: [0.07, 0.9, 0.2], pole: [0.9, -0.35, -0.3] },
  ...{ fingers: [-0.75, -0.6, 0.25], back: [0.15, 0.35, 0.92] },
};
const ON_HIP: ArmPose = {
  ...{ wrist: [0.235, 1.0, 0.03], pole: [0.95, 0.05, -0.35] },
  ...{ fingers: [-0.55, -0.65, 0.5], back: [0.6, 0.45, 0.6] },
};
const ON_STRAP: ArmPose = {
  ...{ wrist: [0.15, 1.2, 0.2], pole: [0.75, -0.7, -0.15] },
  ...{ fingers: [-0.45, 0.85, 0.12], back: [0.25, 0.1, 0.95] },
};
const FOLDED: ArmPose = {
  ...{ wrist: [-0.09, 1.13, 0.265], pole: [0.85, -0.55, 0.05] },
  ...{ fingers: [-1, 0.12, -0.05], back: [0.05, 0.3, 0.95] },
};
const AT_WORK: ArmPose = {
  ...{ wrist: [0.14, 1.12, 0.36], pole: [0.8, -0.6, -0.2] },
  ...{ fingers: [-0.2, 0.1, 0.95], back: [0.5, 0.8, 0] },
};
/** An open hand before the chest. */
const OPEN_HAND: ArmPose = {
  ...{ wrist: [0.27, 1.14, 0.3], pole: [0.55, -0.85, -0.2] },
  ...{ fingers: [0.25, 0.45, 0.85], back: [0.35, -0.85, 0.35] },
};

/** What both arms do, and how much of it is theirs. Null is an arm that hangs as it likes. */
function armsOf({ manner, lot, seconds }: Bearing): Record<Side, ArmPose | null> {
  const main: Side = lot * 97 - Math.floor(lot * 97) < 0.7 ? 'R' : 'L';
  const other: Side = main === 'R' ? 'L' : 'R';
  const on = (side: Side, pose: ArmPose): ArmPose => armOn(side === 'L' ? 1 : -1, pose);
  const both = (pose: ArmPose): Record<Side, ArmPose> => ({ L: on('L', pose), R: on('R', pose) });
  const shifted = (pose: ArmPose, [x, y, z]: Triple): ArmPose => ({
    ...pose,
    wrist: [pose.wrist[0] + x, pose.wrist[1] + y, pose.wrist[2] + z],
  });
  const one = (pose: ArmPose, rest: ArmPose | null = null): Record<Side, ArmPose | null> =>
    ({ [main]: on(main, pose), [other]: rest && on(other, rest) }) as Record<Side, ArmPose | null>;
  if (manner === 'mourns') return both(CLASPED);
  if (manner === 'works') {
    const beat = Math.sin(seconds * 2.3 + lot * 9);
    return {
      [main]: on(main, shifted(AT_WORK, [0, 0.05 * beat, 0.03 * beat])),
      [other]: on(other, shifted(AT_WORK, [0.02, -0.04, 0])),
    } as Record<Side, ArmPose | null>;
  }
  if (manner === 'talks') {
    // The hand goes with the words: it beats, opens, and comes to rest between two sentences.
    const words = 0.5 + 0.5 * Math.sin(seconds * 1.7 + lot * 11);
    const beat = Math.sin(seconds * 5.1 + lot * 5) * words;
    return one(shifted(OPEN_HAND, [0.05 * words, 0.1 * words + 0.03 * beat, 0.05 * beat]));
  }
  if (manner === 'listens' || manner === 'waits') {
    if (lot < 0.3) return { L: on('L', FOLDED), R: on('R', shifted(FOLDED, [0, -0.045, 0.045])) };
    if (lot < 0.52) return one(ON_HIP);
    if (lot < 0.62) return both(ON_HIP);
    if (lot < 0.82) return one(ON_STRAP);
  }
  return { L: null, R: null };
}

/** How somebody held themselves in the last picture. What they want changes at once, and they do not. */
export interface Habit {
  /** When that was, in seconds. */
  at: number;
  looks: [aside: number, down: number];
  /** How much they stand, and how far they bow as a mourner does, from 0 to 1. */
  still: number;
  bow: number;
  arms: Record<Side, { pose: ArmPose; share: number } | null>;
}
/** That of somebody whom nobody has seen yet. They do what they want from the first picture on. */
export const newHabit = (): Habit => ({
  ...{ at: -Infinity, looks: [0, 0], still: 0, bow: 0, arms: { L: null, R: null } },
});

/**
 * Seconds in which an arm comes up or goes down, in which it follows, in which the head does, and in
 * which somebody bows, or comes to rest.
 */
const EASES = { takes: 0.7, arm: 0.3, head: 0.28, bows: 1.2, stands: 0.8 };
/** Nobody turns their head faster than this, as an angle in a second. */
const HEAD_SPEED = 2.2;

/** Brings somebody nearer to what they want to do now. */
function follow(habit: Habit, bearing: Bearing): void {
  const passed = Math.max(0, bearing.seconds - habit.at);
  habit.at = bearing.seconds;
  const near = (from: number, to: number, seconds: number, most: number): number =>
    from + clamp((to - from) * (1 - Math.exp(-passed / seconds)), -most, most);
  const turn = passed < Infinity ? HEAD_SPEED * passed : Infinity;
  habit.looks = [
    near(habit.looks[0], bearing.looks[0], EASES.head, turn),
    near(habit.looks[1], bearing.looks[1], EASES.head, turn),
  ];
  const rest = passed / EASES.stands;
  habit.still += clamp(bearing.still - habit.still, -rest, rest);
  const step = passed / EASES.bows;
  habit.bow += clamp((bearing.manner === 'mourns' ? 1 : 0) - habit.bow, -step, step);
  const wanted = armsOf(bearing);
  for (const side of ['L', 'R'] as const) {
    const [goal, held] = [wanted[side], habit.arms[side]];
    const raised = passed / EASES.takes;
    if (goal)
      habit.arms[side] = {
        pose: held ? mixedArm(held.pose, goal, 1 - Math.exp(-passed / EASES.arm)) : goal,
        share: Math.min(1, (held?.share ?? 0) + raised),
      };
    else if (held) {
      held.share -= raised;
      if (held.share <= 0) habit.arms[side] = null;
    }
  }
}

/** How far the hips go over one leg, how far they sink, and how the body answers, as angles. */
const LEANS = { aside: 0.05, down: 0.02, hips: 0.085, chest: 0.075 };
/** Seconds after which somebody puts their weight on the other leg, for the quickest and the slowest. */
const SHIFTS = [7, 15] as const;
/** How much a loaded body sinks into each step, in meters, and how far it goes over that leg. */
const TREADS = { down: 0.016, aside: 0.55 };

const turned = ([x, y, z]: Triple, dx: number, dy: number, dz: number): Triple => [
  x + dx,
  y + dy,
  z + dz,
];

/** A pose with what the body says on top of it, for somebody who held themselves as `habit` says. */
export function withBearing(pose: Pose, bearing: Bearing, habit: Habit = newHabit()): Pose {
  const { bent, lot, seconds } = bearing;
  follow(habit, bearing);
  const { looks, still, bow } = habit;
  const every = lerp(SHIFTS[0], SHIFTS[1], (lot * 31) % 1);
  // From one leg to the other, with a long rest on each.
  const over = clamp(3.2 * Math.sin((Math.PI * seconds) / every + lot * 40), -1, 1);
  const stands = still * (1 - 0.55 * bow);
  const over1 = over * stands;
  const walks = 1 - still;

  const aside = LEANS.aside * over1 + TREADS.aside * walks * pose.pelvis[0];
  const down = LEANS.down * Math.abs(over1) + TREADS.down * walks + 0.03 * bent;
  const stoop = 0.1 * bent + 0.1 * still * bow + 0.035 * walks;
  /** The side that carries no weight. */
  const free: Side = over > 0 ? 'R' : 'L';
  const sign = free === 'L' ? 1 : -1;
  // Whoever sets off takes their foot along at once.
  const eased = Math.abs(over1) * (still > 0 ? Math.min(1, bearing.still / still) : 0);
  const leg = pose.legs[free];
  const resting: LegPose = {
    ...leg,
    ankle: [
      leg.ankle[0] + sign * 0.035 * eased,
      leg.ankle[1] + 0.02 * eased * (1 - eased) * 4,
      leg.ankle[2] + 0.07 * eased,
    ],
    yaw: leg.yaw + sign * 0.28 * eased,
  };

  const pelvis: Triple = [pose.pelvis[0] + aside, pose.pelvis[1] - down, pose.pelvis[2]];
  const pelvisTurn = turned(
    pose.pelvisTurn,
    0,
    -0.05 * over1,
    LEANS.hips * over1 + 0.35 * walks * pose.pelvisTurn[2],
  );
  const chestTurn = turned(pose.chestTurn, stoop, 0.2 * looks[0] * still, -LEANS.chest * over1);
  // What hands do is thought of for somebody who stands straight, so it goes along with the chest.
  const waist = moved(pelvis, turnMatrix(pelvisTurn), 0, SIZE.waistUp, 0);
  const chest = turnMatrix(chestTurn);
  const withChest = ([x, y, z]: Triple): Triple => moved([0, 0, 0], chest, x, y, z);
  const arm = (side: Side): ArmPose => {
    const { wrist, ...rest } = pose.arms[side];
    const [x, y, z] = wrist;
    const hanging = { ...rest, wrist: [x + aside * 0.6, y - down, z + stoop * 0.25] as const };
    const held = habit.arms[side];
    if (!held) return hanging;
    const goal = held.pose;
    const share = smoothstep(0, 1, held.share) * smoothstep(0.2, 1, still);
    return mixedArm(
      hanging,
      {
        wrist: moved(waist, chest, goal.wrist[0], goal.wrist[1] - WAIST_METERS, goal.wrist[2]),
        pole: withChest(goal.pole),
        fingers: withChest(goal.fingers),
        back: withChest(goal.back),
      },
      share,
    );
  };
  return {
    ...pose,
    pelvis,
    pelvisTurn,
    chestTurn,
    headTurn: turned(
      pose.headTurn,
      (looks[1] + 0.1 * bow) * still - 0.05 * bent,
      looks[0] * still,
      0.06 * over1,
    ),
    arms: { L: arm('L'), R: arm('R') },
    legs: { ...pose.legs, [free]: resting } as Pose['legs'],
  };
}
