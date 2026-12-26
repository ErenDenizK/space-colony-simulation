/**
 * The whole way of somebody, step by step, before the first one is taken: when and where each foot
 * comes down, and where the body has to be at that moment. `walk.ts` draws what lies between.
 */
import {
  type Beat,
  cycleOf,
  aheadOf,
  hipsBehind,
  bodyAt,
  liftInTime,
  pullHeels,
  steerFlat,
  steerUp,
  lowerWhereShort,
  spareAnkles,
  strengthOf,
  LEE,
  MIDDLE,
} from './beats.ts';
import { type Draft, type PlanOptions, draftWalk, evenSteps } from './draft.ts';
import { type Contact, footprint, rolled, type Seen, soleTilt } from './feet.ts';
import { CARRIED, EARTH_GRAVITY, type Gait, type Habits, LEG, legBent } from './gait.ts';
import { leanAgainst } from './gusts.ts';
import { type Bounce } from './push.ts';
import { chance, clamp, glide, lerp, SIZE, type Triple } from './skeleton.ts';

/** How much farther ahead a foot comes down when a gust is to be held out on it, in meters. */
const WIDE = 0.12;
/** How far behind the weight a foot is set down in a step back. Farther off, the leg would be too short. */
const FARTHEST_BEHIND = 0.55;
/** Height of the hips while somebody holds out: low, but no lower than the thighs like. */
const HELD_OUT = 0.83;

/**
 * Wind from ahead asks for a push backward at every step, as a slope does. On a slope of a tenth
 * people tip the trunk by about as much again (Leroux et al. 2002), and so they do here. That is an
 * estimate, in radians for a push of the whole weight, and at most. It comes on top of the lean that
 * balances the wind.
 */
const TIPS_INTO = 1.15;
const TIPS_AT_MOST = 0.12;

/** The ankle of somebody who stands is a little behind the weight. */
const UNDER_ANKLE = 0.045;

interface Steady {
  bounce: Bounce;
  height: number;
  speed: number;
}

export interface Plan {
  seconds: number;
  beats: readonly Beat[];
}

/**
 * How far somebody leans forward, besides the pack, the wind, and what a step does. A trunk that leans
 * is held by the back, and the more weight there is, the more that costs. So whoever has the strength
 * stands up straight under a great weight, and whoever has lost it is bent by it.
 */
function stoopOf(habits: Habits, { speed, flight }: Gait, moving: number): number {
  const { gravity, load, bowed, tired, weary, skill } = habits;
  const chosen =
    0.035 * (1 - skill) +
    0.05 * (speed / Math.sqrt(gravity * LEG)) * moving +
    0.05 * flight * (1 - 0.4 * skill);
  return (
    chosen / Math.max(1, load / CARRIED) + 0.2 * bowed * (1 - 0.3 * tired) + 0.125 * (weary + tired)
  );
}

/**
 * How far the arms swing, in radians. They answer the turn of the legs, so a longer step swings them
 * more. A shoulder lifts an arm against its weight, so the same strength swings it farther where that
 * is small. Old shoulders do not go far, and tired ones let the arms swing as they like.
 */
function swingOf({ gravity, old, tired, bounce }: Habits, { step, flight }: Gait): number {
  const reach = Math.min(1.1, (step / 0.7) ** 0.6);
  const lifted = clamp((EARTH_GRAVITY / gravity) ** 0.25, 0.8, 1.25);
  return (
    0.29 * reach * lifted * (1 + 0.3 * bounce + 0.1 * flight) * (1 - 0.5 * old) * (1 - 0.25 * tired)
  );
}

/** How far the hip over the swinging leg sinks, in radians. */
const dropOf = ({ tired, heavy }: Habits): number => 0.055 + 0.03 * tired - 0.02 * heavy;

/** Height of the hips between two steps that would each have their own. The lower one decides. */
const meetingHeight = (a: number, b: number): number =>
  Math.min((a + b) / 2, Math.min(a, b) + 0.02);

export function planWalk(habits: Habits, options: PlanOptions): Plan {
  const drafts = options.even ? evenSteps(habits, options) : draftWalk(habits, options);
  return solve(habits, options, drafts);
}

function solve(habits: Habits, options: PlanOptions, drafts: readonly Draft[]): Plan {
  const { gravity, key, old, tired, habit, packLean, heavy, wear, sore } = habits;
  const { way, wind, height, even } = options;
  const kept = new Map<string, Steady>();
  /** Height and speed at touchdown that this step would have if it went on forever. */
  const steadyOf = ({ gait, seconds }: Draft): Steady => {
    const name = `${gait.speed} ${gait.step} ${gait.contact} ${seconds}`;
    let found = kept.get(name);
    if (!found) {
      const behind = hipsBehind(stoopOf(habits, gait, 1), 0, 0);
      found = cycleOf(gait, seconds, gravity, behind, SIZE.hipHalf * Math.sin(dropOf(habits)));
      kept.set(name, found);
    }
    return found;
  };
  // Standing takes no strength on a leg that is almost straight.
  const upright = SIZE.ankle + legBent(10 + 8 * old + 5 * tired);
  const steady = drafts.map((draft) => (draft.bounces ? steadyOf(draft) : null));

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
  // Whoever stands in a wind has set the feet for the mean of it, on the side that it blows to.
  const held = Math.tan(leanAgainst(wind.steady)) * MIDDLE;
  const [heldX, heldZ] = [held * wind.toward[0], held * wind.toward[1]];
  const pairOfFeet: Record<'1' | '-1', Contact> = {
    '1': {
      ...footprint(first.gait, 1),
      ...footAt(first.distance - UNDER_ANKLE, 1, stance(first.gait), heldX, heldZ),
    },
    '-1': {
      ...footprint(first.gait, 1),
      ...footAt(first.distance - UNDER_ANKLE, -1, stance(first.gait), heldX, heldZ),
    },
  };
  for (const side of [1, -1] as const) {
    const foot = pairOfFeet[`${side}`];
    foot.start = -10;
    foot.end = Infinity;
    put(side, foot);
  }

  const roll: [number, number] = [0, 0];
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
    const against = -push * (s * wind.toward[0] + c * wind.toward[1]);
    const into = clamp(TIPS_INTO * against, 0, TIPS_AT_MOST);
    const dx = blown * wind.toward[0] - lean * turning * c;
    const dz = blown * wind.toward[1] + lean * turning * s;
    // Whoever leans against the wind has less leg left for a long step.
    let farthest = clamp(0.47 - 0.85 * blown, 0.08, 0.42) + (next?.braces ? WIDE : 0);
    if (draft.lands) {
      // Nor can it reach farther than it is long, when a slower step follows a high one.
      rolled(draft.stands ? 0.4 * gait.strike : gait.strike, roll);
      const height = own?.height ?? upright;
      const up = meetingHeight(height, steady[i - 1]?.height ?? height) - roll[1];
      // A lope lands on a bent leg, which has some length left.
      const behind =
        hipsBehind(packLean + stoopOf(habits, gait, 1), packLean, 0) * (1 - gait.flight);
      const far = Math.sqrt(Math.max(0, gait.reach ** 2 - up * up)) - roll[0] - behind;
      // Wind from behind is leaned against with feet that are far ahead already.
      const ahead = Math.max(0, blown * (s * wind.toward[0] + c * wind.toward[1]));
      farthest = Math.max(-0.1, Math.min(farthest, far + 0.01 - ahead));
    }
    if (draft.lands) {
      const contact = own ? own.bounce.own.contact : seconds;
      const foot = footprint(gait, contact);
      foot.start = clock;
      const goal = draft.stands ? standAt(drafts, i) : 0;
      const moves = next ? next.distance - draft.distance : 0;
      const half = draft.stands ? stance(gait) : gait.halfWidth + draft.widen;
      const ahead = draft.stands
        ? next?.stands
          ? Math.min(goal - UNDER_ANKLE + 0.05, draft.distance + farthest)
          : goal - UNDER_ANKLE - 0.02
        : draft.distance +
          (draft.brace === 1
            ? // A fought step comes down where the body is braced by it afterwards.
              moves > 0
              ? moves + WIDE
              : Math.max(moves - 0.2, blown - FARTHEST_BEHIND)
            : clamp(
                aheadOf(gait, draft.speed, contact) - lean * gain + (next?.braces ? 2 * WIDE : 0),
                -0.12,
                farthest,
              ));
      const [offX, offZ] = draft.stands ? [heldX, heldZ] : [dx, dz];
      Object.assign(foot, footAt(ahead, side, half, offX, offZ, draft.until));
      if (draft.scuffs) foot.lift = 0;
      if (draft.stands) foot.strike *= 0.4;
      // Whoever fights the wind sets the whole sole down, and the toes first in a step back.
      if (draft.brace > 0) foot.strike = (moves < 0 ? -0.35 : -0.12) * draft.brace;
      foot.landing = Math.min(foot.landing, 0.3);
      foot.end = clock + contact;
      // Before a stand the foot stays, unless its push throws the body up once more.
      const hops = (next?.lands ?? false) && gait.flight > 0.5;
      if (!next || !(next.bounces || hops)) foot.end = Infinity;
      const braces = next?.braces ?? false;
      put(side, foot);
      // The foot behind leaves when its share of the push is over.
      const behind = latest[`${(side === 1 ? -1 : 1) as 1 | -1}`]!;
      const own2 = own ? own.bounce.last.contact - own.bounce.lastAge : 0.16 * seconds;
      const flew = behind.end < clock;
      if (!flew && (own2 > 0 || behind.end === Infinity)) {
        if (!(draft.stands && !next?.stands) && !braces) behind.end = clock + Math.max(0.03, own2);
        else behind.end = Infinity;
      } else behind.end = Math.min(behind.end, clock);
    } else if (next?.lands && !draft.bounces) {
      // Lifting off from a stand.
      latest[`${next.side}`]!.end = clock + 0.14 * seconds;
    }
    const moving = clamp(draft.speed / (0.5 * habits.speed), 0, 1);
    const reachArms = clamp(gait.step / 0.7, 0, 1.15) * moving;
    const stepping = draft.lands && !draft.stands ? side : 0;
    // Nobody is sure of a weight that is new to them, nor on worn joints.
    const unsure = even ? 0 : moving * (0.09 * habit + 0.022 * old + 0.02 * tired);
    const tips = unsure * chance(key, 7000 + i) + 0.6 * draft.trips;
    const topples = unsure * (0.8 * chance(key, 7100 + i) - 0.3 * side * draft.leap);
    const vigor = even ? 1 : 1 + (0.16 + 0.12 * old) * chance(key, 7200 + i);
    const sway = clamp((0.66 * gravity * gait.halfWidth * seconds) / (2 * MIDDLE), 0, 0.3);
    const lateral = draft.bounces ? sway * side : 0;
    // Between two feet the body is a little faster than over one. In flight nothing slows it, so
    // whatever it had more would be lost at the landing.
    const quick = 1 + (draft.bounces ? lerp(0.05, 0.012, gait.flight) : 0);
    const over = draft.over * stance(gait);
    const window = own ? Math.min(own.bounce.own.contact, seconds) : seconds;
    // Whoever comes down from too high a leap stiffens the legs, and does not sink far.
    const catches = (drafts[i - 1]?.leap ?? 0) > 0.15 ? Math.min(window, 0.3) : window;
    beats.push({
      start: clock,
      seconds,
      window,
      catches,
      strength: strengthOf(own ? own.bounce : null, catches, gravity),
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
          ? dropOf(habits) * clamp(0.4 + draft.speed / habits.speed, 0, 1)
          : 0,
      // Over the carrying leg the trunk weighs less on the hip. Heavy loads make people waddle, and
      // a sore knee makes them lurch to its side.
      lurch: draft.bounces
        ? (0.13 * heavy * (1 - 0.55 * habits.skill) +
            0.03 * old +
            (side === sore ? 0.32 : -0.04) * wear) *
          clamp(0.4 + draft.speed / habits.speed, 0, 1)
        : 0,
      fall: draft.bounces
        ? (0.034 +
            0.03 * gait.flight * (1 - 0.7 * old) +
            0.015 * heavy +
            0.16 * tired -
            0.02 * old) *
            (1 + 0.9 * draft.leap) *
            clamp(draft.speed / habits.speed, 0, 1) +
          draft.trips
        : 0,
      heading: spot.heading,
      distance: draft.distance,
      speed: draft.speed,
      ground: 0,
      pitch:
        packLean +
        stoopOf(habits, gait, moving) +
        0.75 * Math.atan(gain / gravity) +
        tips +
        into * (1 - draft.rest) +
        0.5 * draft.rest,
      twist:
        stepping * 0.14 * reachArms * (1 - 0.65 * old) * (1 - 0.35 * tired) * (1 - 0.3 * heavy),
      swing: stepping * moving * vigor * swingOf(habits, gait),
      tips,
      topples,
      rest: draft.rest,
      spread: draft.spread,
      lookAside: draft.lookAside,
      lookDown: draft.lookDown,
      loose: draft.loose,
      strap: draft.strap,
      guard: draft.guard,
      brace: draft.brace,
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
    one.pitch = end.pitch;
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
  const standing = { height: upright, speed: 0 };
  beats.forEach((beat, i) => {
    beat.ground = (beat.left.ground + beat.right.ground) / 2;
    const heldOut = { height: HELD_OUT, speed: 0 };
    const now = drafts[i]!.braces ? heldOut : steady[i];
    const last = i > 0 ? (drafts[i - 1]!.braces ? heldOut : steady[i - 1]) : now;
    const [a, b] = [now ?? standing, last ?? standing];
    beat.height = meetingHeight(a.height, b.height);
    beat.climb = (a.speed + b.speed) / 2;
  });

  const wishes = beats.map(({ height: h, climb }) => ({ height: h, climb }));
  steerFlat(beats);
  for (let round = 0; round < 4; round += 1) {
    steerUp(beats, wishes, gravity, options.loops);
    liftInTime(habits, beats);
    if (round === 3 || !lowerWhereShort(habits, beats, wishes)) break;
  }
  pullHeels(habits, beats);
  spareAnkles(habits, beats);
  hangFeet(beats, contacts, gravity);
  return { seconds: clock, beats };
}

/** The center of mass at any time of a plan, over the ground of the whole world. */
export function massAt(
  beats: readonly Beat[],
  index: number,
  gravity: number,
  time: number,
): Triple {
  const beat = beats[index]!;
  const next = beats[index + 1] ?? beat;
  const { x, z, height } = bodyAt(beat, gravity, time - beat.start);
  return [x, height + groundUnder(beat, next, time), z];
}

/** The ground between two marks. It glides, so that a hill has no edges for the body. */
export const groundUnder = (beat: Beat, next: Beat, time: number): number =>
  lerp(beat.ground, next.ground, glide(clamp((time - beat.start) / beat.seconds, 0, 1)));

/** Notes how each foot leaves and arrives, as the body sees it. */
function hangFeet(beats: readonly Beat[], contacts: readonly Contact[], gravity: number): void {
  const roll: [number, number] = [0, 0];
  const soon = 1e-4;
  let cursor = 0;
  const seen = (contact: Contact, time: number, inside: 1 | -1): Seen => {
    while (cursor > 0 && beats[cursor]!.start > time) cursor -= 1;
    while (cursor + 1 < beats.length && beats[cursor + 1]!.start <= time) cursor += 1;
    const at = (when: number): Triple => {
      const body = massAt(beats, cursor, gravity, when);
      rolled(soleTilt(contact, when), roll);
      return [
        contact.x + Math.sin(contact.yaw) * roll[0] - body[0],
        contact.ground + roll[1] - body[1],
        contact.z + Math.cos(contact.yaw) * roll[0] - body[2],
      ];
    };
    const [place, other] = [at(time), at(time + inside * soon)];
    const rate = (i: 0 | 1 | 2): number => (inside * (other[i] - place[i])) / soon;
    return { place, speed: [rate(0), rate(1), rate(2)] };
  };
  for (const contact of contacts) {
    if (!contact.next) continue;
    contact.leaves = seen(contact, contact.end, -1);
    contact.arrives = seen(contact.next, contact.next.start, 1);
  }
}

/** Where a walk that is about to end will stand. */
function standAt(drafts: readonly Draft[], index: number): number {
  for (let i = index; i < drafts.length; i += 1) if (!drafts[i]!.lands) return drafts[i]!.distance;
  return drafts.at(-1)!.distance;
}
