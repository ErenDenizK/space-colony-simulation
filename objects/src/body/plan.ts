/**
 * The whole way of somebody, step by step, before the first one is taken: when and where each foot
 * comes down, and where the body has to be at that moment. `walk.ts` draws what lies between.
 */
import {
  type Beat,
  cycleOf,
  aheadOf,
  hipsOver,
  liftInTime,
  steerFlat,
  steerUp,
  lowerWhereShort,
  spareAnkles,
  LEE,
  MIDDLE,
} from './beats.ts';
import { type Draft, type PlanOptions, draftWalk, evenSteps } from './draft.ts';
import { type Contact, footprint, UNDER_ANKLE } from './feet.ts';
import { type Gait, gaitAt, type Habits, LEG } from './gait.ts';
import { leanAgainst } from './gusts.ts';
import { type Bounce, settle } from './push.ts';
import { chance, clamp, SIZE } from './skeleton.ts';

export interface Plan {
  seconds: number;
  beats: readonly Beat[];
  /** Mean height of the hips while walking. */
  hips: number;
}

export function planWalk(habits: Habits, options: PlanOptions): Plan {
  const drafts = options.even ? evenSteps(habits, options) : draftWalk(habits, options);
  return solve(habits, options, drafts);
}

function solve(habits: Habits, options: PlanOptions, drafts: readonly Draft[]): Plan {
  const { gravity, key, old, tired, habit, lightness, packLean } = habits;
  const { way, wind, height, even } = options;
  const kept = new Map<string, { cycle: Bounce[]; heights: number[]; speeds: number[] }>();
  /** Height and speed at touchdown that this step would have if it went on forever. */
  const steadyOf = (
    index: number,
  ): { bounce: Bounce; height: number; speed: number; after: number; afterSpeed: number } => {
    const draft = drafts[index]!;
    const { gait, pair, seconds } = draft;
    const first = pair === 2 ? drafts[index - 1]! : draft;
    const second = pair === 1 ? drafts[index + 1]! : draft;
    const times = pair === 0 ? [seconds] : [first.seconds, second.seconds];
    const name = `${gait.speed} ${gait.step} ${draft.leap} ${times.join(' ')}`;
    let found = kept.get(name);
    if (!found) {
      const cycle = cycleOf(gait, times, draft.leap, gravity);
      const states = settle(cycle, gravity);
      const heights = states.map((state) => state.height);
      const speeds = states.map((state) => state.speed);
      const lowest = hipsOver(gait, gait.speed, cycle, heights, speeds);
      found = { cycle, heights: heights.map((h) => h + lowest), speeds };
      kept.set(name, found);
    }
    const i = pair === 2 ? 1 : 0;
    const j = (i + 1) % times.length;
    return {
      bounce: found.cycle[i]!,
      height: found.heights[i]!,
      speed: found.speeds[i]!,
      after: found.heights[j]!,
      afterSpeed: found.speeds[j]!,
    };
  };
  const upright = SIZE.ankle + gaitAt(habits, 0.3).reach * 0.997;
  const steady = drafts.map((draft, i) => (draft.bounces ? steadyOf(i) : null));

  // Feet first. Everybody begins on both of them.
  const spots = drafts.map((draft) =>
    way.at(clamp(Math.min(draft.distance, draft.until - 1e-6), 0, way.length)),
  );
  const contacts: Contact[] = [];
  const latest: Record<'1' | '-1', Contact | null> = { '1': null, '-1': null };
  const put = (side: 1 | -1, contact: Contact): Contact => {
    const before = latest[`${side}`];
    if (before) before.next = contact;
    latest[`${side}`] = contact;
    contacts.push(contact);
    return contact;
  };
  const toeOut = 0.09 + 0.1 * old + 0.04 * tired + 0.05 * chance(key, 30);
  const footAt = (
    distance: number,
    side: 1 | -1,
    half: number,
    dx: number,
    dz: number,
    until = way.length,
  ): Pick<Contact, 'x' | 'z' | 'yaw' | 'ground' | 'side'> => {
    // Beyond a stop the line goes on straight, also where the way turns around.
    const on = clamp(distance, 0, Math.min(until, way.length));
    const beyond = distance - on;
    const spot = way.at(Math.max(0, on - 1e-6));
    const [s, c] = [Math.sin(spot.heading), Math.cos(spot.heading)];
    const x = spot.x + s * beyond + c * side * half + dx;
    const z = spot.z + c * beyond - s * side * half + dz;
    return { side, x, z, yaw: spot.heading + side * toeOut, ground: height(x, z) };
  };
  const first = drafts[0]!;
  const stance = (gait: Gait): number => Math.max(0.085, gait.halfWidth + 0.02);
  const pairOfFeet: Record<'1' | '-1', Contact> = {
    '1': {
      ...footprint(first.gait, 1),
      ...footAt(first.distance - UNDER_ANKLE, 1, stance(first.gait), 0, 0),
    },
    '-1': {
      ...footprint(first.gait, 1),
      ...footAt(first.distance - UNDER_ANKLE, -1, stance(first.gait), 0, 0),
    },
  };
  for (const side of [1, -1] as const) {
    const foot = pairOfFeet[`${side}`];
    foot.start = -10;
    foot.end = Infinity;
    put(side, foot);
  }

  let clock = 0;
  const beats: Beat[] = [];
  drafts.forEach((draft, i) => {
    const { gait, side, seconds } = draft;
    const next = drafts[i + 1];
    const spot = spots[i]!;
    const [s, c] = [Math.sin(spot.heading), Math.cos(spot.heading)];
    const own = steady[i];
    // Speed that this step gains or loses. The body leans into it, or the feet run ahead of it.
    const gain = next
      ? clamp((next.speed - draft.speed) / seconds, -0.35 * gravity, 0.35 * gravity)
      : 0;
    const push = even ? wind.steady : wind.answer(clock);
    const blown = Math.tan(leanAgainst(push)) * MIDDLE;
    const turning = draft.speed ** 2 * spot.curve;
    const lean = MIDDLE / gravity;
    const dx = blown * wind.toward[0] - lean * turning * c;
    const dz = blown * wind.toward[1] + lean * turning * s;
    // Whoever leans against the wind has less leg left for a long step.
    const farthest = clamp(0.47 - 0.85 * blown, 0.08, 0.42);
    if (draft.lands) {
      const contact = own ? own.bounce.own.contact : seconds;
      const foot = footprint(gait, contact);
      foot.start = clock;
      const goal = draft.stands ? standAt(drafts, i) : 0;
      const half = draft.stands ? stance(gait) : gait.halfWidth + draft.widen;
      const ahead = draft.stands
        ? goal - UNDER_ANKLE + (next?.stands ? 0.05 : -0.02)
        : draft.distance + clamp(aheadOf(draft.speed, contact) - lean * gain, -0.12, farthest);
      Object.assign(foot, footAt(ahead, side, half, dx, dz, draft.until));
      if (draft.stands) foot.strike *= 0.4;
      foot.landing = Math.min(0.17 * contact, 0.3);
      foot.end = clock + contact;
      if (!next || !next.bounces) foot.end = Infinity;
      put(side, foot);
      // The foot behind leaves when its share of the push is over.
      const behind = latest[`${(side === 1 ? -1 : 1) as 1 | -1}`]!;
      const own2 = own ? own.bounce.last.contact - own.bounce.lastAge : 0.16 * seconds;
      const flew = behind.end < clock;
      if (!flew && (own2 > 0 || behind.end === Infinity)) {
        if (!(draft.stands && !next?.stands)) behind.end = clock + Math.max(0.03, own2);
      } else behind.end = Math.min(behind.end, clock);
    } else if (next?.lands && !draft.bounces) {
      // Lifting off from a stand.
      latest[`${next.side}`]!.end = clock + 0.14 * seconds;
    }
    const pace = draft.speed / Math.sqrt(gravity * LEG);
    const moving = clamp(draft.speed / (0.5 * habits.speed), 0, 1);
    const reachArms = clamp(gait.step / 0.7, 0, 1.25) * moving;
    const wobble = even ? 0 : habit * 0.09 * chance(key, 7000 + i) * moving;
    const sway = clamp((0.66 * gravity * gait.halfWidth * seconds) / (2 * MIDDLE), 0, 0.3);
    const lateral = draft.bounces ? sway * side : 0;
    const quick = 1 + (draft.bounces ? Math.min(0.09, 0.05 + 0.05 * gait.flight) : 0);
    const over = draft.over * stance(gait);
    beats.push({
      start: clock,
      seconds,
      window: own ? Math.min(own.bounce.own.contact, seconds) : seconds,
      bounce: own ? own.bounce : null,
      x: spot.x + c * over,
      z: spot.z - s * over,
      height: 0,
      speedX: s * draft.speed * quick + c * lateral,
      speedZ: c * draft.speed * quick - s * lateral,
      climb: 0,
      leeX: blown * LEE * wind.toward[0],
      leeZ: blown * LEE * wind.toward[1],
      steerX: [0, 0],
      steerZ: [0, 0],
      steerY: [0, 0],
      carrier:
        draft.bounces || (next?.lands ?? false)
          ? draft.lands
            ? side
            : ((next ? -next.side : side) as 1 | -1)
          : 0,
      drop:
        draft.bounces || next?.lands
          ? (0.05 + 0.03 * tired + 0.03 * old * (1 - tired)) *
            clamp(0.4 + draft.speed / habits.speed, 0, 1)
          : 0,
      heading: spot.heading,
      distance: draft.distance,
      speed: draft.speed,
      ground: 0,
      pitch:
        packLean +
        0.03 +
        0.06 * pace +
        0.06 * lightness * moving +
        0.17 * old * (1 - 0.3 * tired) +
        0.13 * tired +
        0.09 * clamp(habits.load - 1.2, 0, 1.8) +
        0.75 * Math.atan(gain / gravity) +
        wobble +
        0.5 * draft.rest,
      twist:
        side *
        (draft.lands && !draft.stands ? 1 : 0) *
        0.15 *
        reachArms *
        (1 - 0.55 * old) *
        (1 - 0.3 * tired),
      swing:
        side *
        (draft.lands && !draft.stands ? 1 : 0) *
        0.44 *
        reachArms *
        (1 - 0.6 * old) *
        (1 - 0.5 * tired) *
        (1 + 0.35 * habits.bounce) *
        (1 - 0.3 * clamp(habits.load - 1.3, 0, 1)),
      rest: draft.rest,
      spread: draft.spread,
      lookAside: draft.lookAside,
      lookDown: draft.lookDown,
      left: latest['1']!,
      right: latest['-1']!,
    });
    clock += seconds;
  });

  if (options.loops) {
    // Whoever is back stands on the same spot, on the same feet, as at the beginning.
    const [one, end] = [beats[0]!, beats.at(-1)!];
    for (const side of [1, -1] as const) {
      const { x, z, ground, yaw } = latest[`${side}`]!;
      const foot = pairOfFeet[`${side}`];
      Object.assign(foot, { x, z, ground, yaw: yaw - end.heading + one.heading });
    }
    [one.x, one.z] = [end.x, end.z];
    [one.leeX, one.leeZ] = [end.leeX, end.leeZ];
  }

  // A foot that is asked to leave must have landed first.
  for (const contact of contacts) {
    if (contact.end === Infinity) continue;
    contact.end = Math.max(contact.end, contact.start + 0.1);
    const { next } = contact;
    if (next) contact.end = Math.min(contact.end, next.start - 0.12);
    contact.rolling = Math.min(contact.rolling, contact.end - contact.start - contact.landing);
  }
  for (const contact of contacts) {
    if (contact.end === Infinity) contact.end = clock + 100;
    if (contact.next) {
      const { next } = contact;
      const distance = Math.hypot(next.x - contact.x, next.z - contact.z);
      next.lift *= clamp(distance / 0.8, 0.25, 1.2);
    }
  }
  beats.forEach((beat, i) => {
    beat.ground = (beat.left.ground + beat.right.ground) / 2;
    const now = steady[i];
    const last = i > 0 ? steady[i - 1] : now;
    const a = now ? [now.height, now.speed] : [upright, 0];
    const b = last ? [last.after, last.afterSpeed] : [upright, 0];
    beat.height = Math.min((a[0]! + b[0]!) / 2, Math.min(a[0]!, b[0]!) + 0.02);
    beat.climb = (a[1]! + b[1]!) / 2;
  });

  const wishes = beats.map(({ height: h, climb }) => ({ height: h, climb }));
  steerFlat(beats);
  for (let round = 0; round < 4; round += 1) {
    steerUp(beats, wishes, gravity, options.loops);
    liftInTime(habits, beats);
    if (round === 3 || !lowerWhereShort(habits, beats, wishes, drafts)) break;
  }
  spareAnkles(habits, beats);
  const walking = steady.filter((one) => one !== null);
  const hips = walking.length
    ? walking.reduce((sum, one) => sum + one.height, 0) / walking.length
    : upright;
  return { seconds: clock, beats, hips };
}

/** Where a walk that is about to end will stand. */
function standAt(drafts: readonly Draft[], index: number): number {
  for (let i = index; i < drafts.length; i += 1) if (!drafts[i]!.lands) return drafts[i]!.distance;
  return drafts.at(-1)!.distance;
}
