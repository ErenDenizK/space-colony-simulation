/**
 * How people outside carry themselves, by what they came for: where their weight is, where they look,
 * and what their arms do. It comes on top of the steps of `walkers.ts` and never moves anybody.
 *
 * From some steps away nobody has a face that could tell what goes on. Two who hold hands, somebody
 * who bows before a stone, and somebody who talks with a raised hand can be told by their outline.
 */

import type { ArmPose, LegPose, Pose, Triple } from '../../objects/src/body/skeleton.ts';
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
/** Somebody up to this age walks at somebody's hand, in years. */
const LED_UNTIL = 9;
/** Whoever stands so close, in meters, and is out for the same, is company. */
const COMPANY = 3.2;
/** Seconds for which one of a group speaks before another one does. */
const SPEAKS = 5.5;
/** Nobody turns their head farther than this, as an angle. */
const LOOKS_ASIDE = 0.85;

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

/** The hands of a pair, by place in the list. Both hold on to one place between them. */
export function handsOf(
  outside: readonly Outsider[],
  pairs: readonly (readonly [number, number])[],
): Map<number, Handling> {
  const hands = new Map<number, Handling>();
  for (const [one, other] of pairs) {
    const [a, b] = [outside[one]!, outside[other]!];
    // Hands hang low between two grown people, and a child reaches up for one.
    const up = HANDS_MEET * Math.max(a.scale * heightOf(a), b.scale * heightOf(b));
    const at: Triple = [(a.x + b.x) / 2, (a.y + b.y) / 2 + up, (a.z + b.z) / 2];
    for (const [row, me, you] of [
      [one, a, b],
      [other, b, a],
    ] as const) {
      const left = (you.x - me.x) * Math.cos(me.heading) - (you.z - me.z) * Math.sin(me.heading);
      // Whoever turns their back to the other, or comes behind them, lets go.
      if (Math.abs(left) < 0.25) continue;
      const side: Side = left > 0 ? 'L' : 'R';
      hands.set(row, { grips: { L: null, R: null, [side]: at }, stoop: 0, isBeside: true });
    }
  }
  return hands;
}

/** Height of a figure as it was sculpted, compared with a grown one. See `STATURES`. */
const heightOf = ({ variant }: Outsider): number =>
  variant === 1 ? 0.63 : variant === 2 ? 0.79 : 1;

/** What the body of somebody in a list says. `ageYears` and `lot` are those of that person. */
export function bearingOf(
  outside: readonly Outsider[],
  row: number,
  { ageYears, lot, seconds }: { ageYears: number; lot: number; seconds: number },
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
  const near = outside
    .map((one, i) => ({ one, i }))
    .filter(
      ({ one }) =>
        one.kind === 'walker' &&
        one.person >= 0 &&
        stillness(one) > 0.5 &&
        Math.hypot(one.x - own.x, one.z - own.z) < COMPANY &&
        (one.there === there || one.errand === errand),
    );
  const isSociable = there !== null && kind !== undefined && SOCIABLE.has(kind);
  if (near.length > 1 && (isSociable || there === null)) {
    // One after the other speaks, and the others look at whoever does.
    const first = Math.min(...near.map(({ one }) => one.person));
    const turn = Math.floor(seconds / SPEAKS + first * 0.37);
    const speaker = near[(((turn * 7) % near.length) + near.length) % near.length]!;
    const isSpeaking = speaker.i === row;
    const at = isSpeaking ? near[(near.indexOf(speaker) + 1) % near.length]!.one : speaker.one;
    const aside = clamp(
      turnTo(own.heading, Math.atan2(at.x - own.x, at.z - own.z)),
      -LOOKS_ASIDE,
      LOOKS_ASIDE,
    );
    const down = clamp(0.35 * (heightOf(own) * own.scale - heightOf(at) * at.scale), -0.3, 0.3);
    return say(isSpeaking ? 'talks' : 'listens', [aside, down]);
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

/** A pose with what the body says on top of it. */
export function withBearing(pose: Pose, bearing: Bearing): Pose {
  const { still, looks, bent, lot, seconds, manner } = bearing;
  const every = lerp(SHIFTS[0], SHIFTS[1], (lot * 31) % 1);
  // From one leg to the other, with a long rest on each.
  const over = clamp(3.2 * Math.sin((Math.PI * seconds) / every + lot * 40), -1, 1);
  const stands = still * (manner === 'mourns' ? 0.45 : 1);
  const over1 = over * stands;
  const walks = 1 - still;

  const aside = LEANS.aside * over1 + TREADS.aside * walks * pose.pelvis[0];
  const down = LEANS.down * Math.abs(over1) + TREADS.down * walks + 0.03 * bent;
  const stoop = 0.1 * bent + (manner === 'mourns' ? 0.1 * still : 0) + 0.035 * walks;
  /** The side that carries no weight. */
  const free: Side = over > 0 ? 'R' : 'L';
  const sign = free === 'L' ? 1 : -1;
  const eased = Math.abs(over1);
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

  const wanted = armsOf(bearing);
  /** Arms go along with the trunk. */
  const carried = ([x, y, z]: Triple): Triple => [x + aside * 0.6, y - down, z + stoop * 0.25];
  const arm = (side: Side): ArmPose => {
    const hanging = { ...pose.arms[side], wrist: carried(pose.arms[side].wrist) };
    const goal = wanted[side];
    if (!goal) return hanging;
    return mixedArm(hanging, { ...goal, wrist: carried(goal.wrist) }, smoothstep(0.2, 1, still));
  };
  return {
    ...pose,
    pelvis: [pose.pelvis[0] + aside, pose.pelvis[1] - down, pose.pelvis[2]],
    pelvisTurn: turned(
      pose.pelvisTurn,
      0,
      -0.05 * over1,
      LEANS.hips * over1 + 0.35 * walks * pose.pelvisTurn[2],
    ),
    chestTurn: turned(pose.chestTurn, stoop, 0.2 * looks[0] * still, -LEANS.chest * over1),
    headTurn: turned(
      pose.headTurn,
      (looks[1] + (manner === 'mourns' ? 0.1 : 0)) * still - 0.05 * bent,
      looks[0] * still,
      0.06 * over1,
    ),
    arms: { L: arm('L'), R: arm('R') },
    legs: { ...pose.legs, [free]: resting } as Pose['legs'],
  };
}
