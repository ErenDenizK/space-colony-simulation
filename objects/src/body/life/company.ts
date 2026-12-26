/** What people do with each other, for fun, or against the cold. */

import { heelTurn, legOf, type LifePose, type Side, SIDES, signOf } from './figure.ts';
import {
  byWay,
  chinInHand,
  clearOfChest,
  heldOut,
  palmOn,
  type Rest,
  restingHand,
} from './hands.ts';
import {
  add,
  clamp,
  type Frame,
  length,
  mix,
  mix3,
  mixFrame,
  outOf,
  rotate,
  scale,
  sub,
  turnOf,
  type V3,
  within,
} from './math.ts';
import {
  about,
  type Act,
  actSlot,
  carry,
  type Draft,
  handNear,
  hanging,
  type Moment,
  type Trunk,
  turnPoles,
} from './moment.ts';
import { arrive, doing, type Hop, hopAt, type HopMoment, hopSeconds } from './temper.ts';
import { chance, during, ease, slotAt, swing, wander, detour } from './time.ts';

export const talking: Act = {
  move: (moment, draft) => {
    const { voice, temper, time, seed } = moment;
    draft.chestTurn[1] += 0.1 * voice * wander(time * 0.55, seed ^ 81) * temper.size;
    draft.chestTurn[0] += 0.03 * voice;
    chinInHand(moment, 'R', draft);
  },
  hold: (moment, trunk, pose) => {
    const { turn, who, temper, time, seed, shake, figure, rest } = moment;
    const k = figure.sizes.upperArm / 0.262;
    const speaks = turn.speaker === who;
    // The hand comes up as the voice begins, and is let go when all is said.
    // The weary begin late, and give up on a gesture before the sentence is over.
    const said = turn.to + 0.2 - turn.start;
    const up = speaks
      ? doing(
          temper,
          time,
          turn.start + 0.12 * temper.sink * said,
          turn.to + 0.2 - 0.34 * temper.sink * said,
          0.7 * temper.slow * temper.lift,
          // Then it is let go, and falls as fast as the planet pulls.
          0.5 * temper.slow * mix(1, temper.fall, 0.85),
        )
      : 0;
    const low = restingHand(moment, trunk, 'L', pose);
    // Strokes: quick to their place, and then a short hold.
    const beat = 0.85 * (0.4 + 0.6 * temper.slow) * Math.sqrt(temper.fall);
    const stroke = slotAt(time, beat, seed ^ 0x71);
    const at = (index: number): V3 => [
      (chance(seed ^ 0x72, index) - 0.4) * 0.15,
      (chance(seed ^ 0x73, index) - 0.42) * 0.15,
      (chance(seed ^ 0x74, index) - 0.5) * 0.13,
    ];
    const [last, next] = [at(stroke.index - 1), at(stroke.index)];
    const stroked = mix3(last, next, arrive(stroke.into / (stroke.seconds * 0.62), temper));
    // Where little pulls, a hand swings on past the end of a stroke before it comes to rest.
    const swings = 0.45 * temper.light * during(stroke.into, 0, stroke.seconds, 0.3, 0.3);
    const on = swings * swing(stroke.into - 0.4 * stroke.seconds, 0.9 * temper.fall, 0.18);
    const way = add(stroked, scale(sub(next, last), on));
    // Against a great weight the hand stays low and close.
    const heavy = clamp(1.2 * temper.load + 0.3 * temper.tired, 0, 1);
    const talkingHand = within(trunk.moved, rest.handL);
    const gesture: Frame = within(
      about(
        talkingHand.p,
        turnOf(-way[1] * 2.6, way[0] * 2.4, way[0] * 1.6 - way[2] * 2),
        scale(
          add(way, [-0.04 * heavy, -0.15 * heavy, -0.1 * heavy]),
          k * (0.35 + 0.65 * temper.size),
        ),
      ),
      talkingHand,
    );
    const lifted = byWay(moment, trunk, 'L', low.hand, gesture, up);
    const arc = 0.05 * k * detour(up);
    const near = clearOfChest(moment, trunk, [lifted], 0.05);
    pose.hands.L = {
      p: add(
        add(add(lifted.p, scale(near, up)), rotate(trunk.chest.q, [arc * 0.5, 0, arc])),
        scale(shake, 0.3 + 0.7 * up),
      ),
      q: lifted.q,
    };
    // An elbow that has much to carry stays at the ribs.
    const elbow = mix3(rotate(trunk.moved.q, figure.arms.L.pole), [0.2, -1, -0.6], heavy);
    pose.poles.L = mix3(low.pole, elbow, up);
    pose.fingers.L = mix(0.28 + low.fingers, 0.3 * way[1] * 6, up);
    const right = restingHand(moment, trunk, 'R', pose);
    pose.hands.R = { p: add(right.hand.p, scale(shake, 0.4)), q: right.hand.q };
    pose.poles.R = right.pole;
    pose.fingers.R = -0.1 + right.fingers;
  },
};

interface Play {
  /** Hops in a row, and the seconds since the first one began. */
  hops: number;
  since: number;
  /** Value of `since` at which the next stretch begins. */
  left: number;
  hop: Hop;
  /** 1 while the glider flies or the rabbit dances. */
  fly: number;
  hug: number;
  /** 1 while the thing is held out to somebody. */
  show: number;
  toss: Toss;
}

function playAt(moment: Moment, salt: number): Play {
  const { temper, turn, who, time, hop } = moment;
  const whole = hopSeconds(hop);
  const slot = actSlot(moment, (4.6 + 1.6 * whole) * Math.sqrt(temper.slow), salt);
  const { into, seconds, roll } = slot;
  const kind = roll(1);
  const weary = temper.rest + 0.5 * temper.chill;
  const quiet = kind < weary * 0.8;
  const hops = quiet ? 0 : kind > 0.52 ? 1 + Math.floor(roll(2) * 3) : 0;
  let fits = Math.min(hops, Math.floor((seconds - 0.7) / whole));
  // Nobody hops away from under a hand, or while the house shakes.
  for (let at = 0; fits > 0 && at < fits * whole + 1.2; at += 0.6)
    if (moment.touchedAt(slot.start + at) || moment.startledAt(slot.start + at)) fits = 0;
  const busy = fits > 0 ? 0.35 + fits * whole : 0;
  // Children who were born to a small weight have found out how long they may wait for a thing.
  const { light, native, sink, gravity } = temper;
  const speed = THROW.speed * (1 - 0.25 * Math.min(1, temper.load));
  const once = tossSeconds(speed, gravity);
  const wish = quiet ? 0 : (0.45 + 0.5 * light * native) * (1 - sink);
  const room = Math.floor((seconds - busy - 1.8) / once);
  const throws = roll(4) < wish ? clamp(room, 0, 1 + Math.floor(roll(5) * 3)) : 0;
  const thrown = into - busy - 0.9;
  const toss = thrown > 0 && thrown < throws * once ? tossAt(thrown % once, speed, gravity) : HELD;
  const show =
    turn.speaker === who
      ? during(time, turn.start, turn.to + 0.2, 0.75 * temper.slow, 0.7 * temper.slow)
      : 0;
  return {
    hops: fits,
    since: into - 0.35,
    left: seconds - 0.35,
    hop,
    fly: quiet || seconds - busy < 1.6 ? 0 : during(into, busy, seconds, 0.8, 0.8),
    hug: quiet ? during(into, 0.2, seconds, 1 * temper.slow, 1 * temper.slow) : 0,
    show,
    toss,
  };
}

interface Toss {
  /** Heights of the thing and of the hands, next to where they are when it is held. */
  thing: number;
  hands: number;
  /** Opening of the hands, and 1 while nothing is in them. */
  open: number;
  away: number;
}
const HELD: Toss = { thing: 0, hands: 0, open: 0, away: 0 };

/** Speed that a small child gives a thing, how far the hands give way at the catch, and two rests. */
const THROW = { speed: 1.15, push: 0.07, give: 0.05, dip: 0.35, rest: 0.45 };
const tossSeconds = (speed: number, gravity: number): number =>
  THROW.dip + THROW.rest + (2 * (THROW.push + THROW.give + speed ** 2 / gravity)) / speed;

/**
 * A thing that is thrown up and caught. The hands give it the same speed on every world, and the
 * planet says when it comes back.
 */
function tossAt(time: number, speed: number, gravity: number): Toss {
  const { push, give, dip, rest } = THROW;
  if (time <= 0) return HELD;
  let t = time;
  const held = (hands: number): Toss => ({ ...HELD, thing: hands, hands });
  if (t < dip) return held(-push * ease(t / dip));
  t -= dip;
  const lasts = (2 * push) / speed;
  if (t < lasts) return held(-push + push * (t / lasts) ** 2);
  t -= lasts;
  const air = (2 * speed) / gravity;
  if (t < air) {
    const x = t / air;
    // The hands slow down from the throw, wait, and move down with the thing as it comes.
    const hands = speed * air * x * (1 - x) * ((1 - x) ** 2 + x ** 2);
    const thing = speed * t - (gravity * t * t) / 2;
    return { thing, hands, open: Math.sin(Math.PI * x) ** 2, away: 1 };
  }
  t -= air;
  const soft = (2 * give) / speed;
  if (t < soft) return held(-give * (1 - (1 - t / soft) ** 2));
  return held(-give * (1 - ease((t - soft) / rest)));
}

/** Height over the floor of a row of hops. */
function bounce({ hops, since, hop }: Play, gravity: number): HopMoment & { index: number } {
  const whole = hopSeconds(hop);
  const index = Math.floor(since / whole);
  if (since <= 0 || index >= hops) return { ...hopAt(hop, 0, gravity), index: 0 };
  return { ...hopAt(hop, since - index * whole, gravity), index };
}

function hopping(moment: Moment, draft: Draft, play: Play): void {
  const { temper, figure, seed } = moment;
  const { hops, hop } = play;
  const { lift, feet, heel, flown, pushed, bent, landed, index } = bounce(play, temper.gravity);
  draft.hop += lift;
  const crouch = ease(bent);
  draft.chestTurn[0] += 0.26 * crouch;
  // A head is heavy. The push gets to it last, so it nods, and flies up behind the shoulders.
  draft.headTurn[0] += 0.17 * Math.sin(Math.PI * pushed) ** 2 - 0.06 * crouch;
  draft.headTurn[0] -= 0.12 * during(flown, 0, 0.7, 0.3, 0.4);
  draft.pelvis[2] -= 0.026 * crouch;
  const own = seed + index * 97;
  // Nobody comes down where they went up. In the air nothing pushes, so the way is even.
  const spot = (i: number): V3 =>
    i <= 0 || i >= hops
      ? [0, 0, 0]
      : [
          (chance(seed ^ 0xd1, i) - 0.5) * 0.3 * hop.airSeconds,
          0,
          (chance(seed ^ 0xd2, i) - 0.5) * 0.2 * hop.airSeconds,
        ];
  const drift = mix3(spot(index), spot(index + 1), flown);
  draft.pelvis[0] += drift[0];
  draft.pelvis[2] += drift[2];
  // There is only time to draw up the knees where a flight lasts.
  const long = ease((hop.airSeconds - 0.2) / 0.9);
  const legs = figure.sizes.thigh + figure.sizes.shin;
  // The trunk goes slowly over and back while the legs do the opposite.
  const tipped = Math.sin(Math.PI * 2 * ease(flown)) * long * (flown < 1 ? 1 : 0);
  draft.chestTurn[0] += 0.14 * tipped + 0.12 * long * Math.sin(Math.PI * flown);
  draft.pelvisTurn[0] += 0.1 * tipped;
  const first: Side = chance(seed ^ 0xd3, own) < 0.5 ? 'L' : 'R';
  const toes = heelTurn(figure.sizes, heel);
  for (const side of SIDES) {
    const lead = side === first;
    const from = lead ? 0.02 : 0.14;
    const tuck = long * during(flown, from, lead ? 0.86 : 0.97, 0.42, 0.4);
    // One sole meets the floor a moment after the other.
    const late =
      lead || landed >= 0.09 ? 0 : 0.016 * ease(flown * 4 - 3) * (1 - ease(landed / 0.09));
    draft.feet[side] = {
      at: [drift[0], feet + late + tuck * legs * 0.27, drift[2] - tuck * legs * (lead ? 0.2 : 0.3)],
      yaw: 0,
      pitch: -0.35 * tuck,
      heel: toes,
      toe: 0,
      hang: ease(feet / 0.05),
    };
  }
  // Who is new to a small weight comes down with too much force left, and has to catch it.
  const stumble = (1 - temper.ease) * temper.light;
  if (landed >= 0) {
    // It is over when the knees are straight again, for then the next hop may begin.
    const left = 1 - ease(landed / (hop.giveSeconds + hop.riseSeconds));
    draft.chestTurn[0] += 0.3 * stumble * left * swing(landed, 1.1 * temper.fall, 0.35);
  }
}

export const flying: Act = {
  move: (moment, draft) => {
    const play = playAt(moment, 19);
    const { fly, show, hug } = play;
    const { time, temper } = moment;
    hopping(moment, draft, play);
    const phase = flight(moment);
    draft.chestTurn[1] += 0.14 * fly * Math.sin(phase) * temper.size + 0.06 * show;
    draft.chestTurn[2] -= 0.05 * fly * Math.sin(phase);
    draft.pelvis[0] += 0.012 * fly * Math.sin(phase);
    // The eyes go with the glider.
    draft.headTurn[0] += -0.2 * fly * (0.6 + 0.4 * Math.sin(2 * phase + 1)) + 0.12 * hug;
    draft.headTurn[1] += 0.3 * fly + 0.24 * fly * Math.sin(phase);
    draft.headTurn[2] += 0.05 * wander(time * 0.6, moment.seed ^ 91);
    draft.free = 1 - 0.75 * fly;
    draft.jaw += 0.12 * fly;
  },
  hold: (moment, trunk, pose) => {
    const { figure, temper, shake } = moment;
    const [thing] = figure.things;
    const play = playAt(moment, 19);
    const { fly, show, hug, hop } = play;
    const { lift, feet, wound, thrown } = bounce(play, temper.gravity);
    const phase = flight(moment);
    const k = figure.sizes.upperArm / 0.262;
    turnPoles(moment, trunk, pose);
    const size = k * (0.45 + 0.55 * temper.size);
    const loop: V3 = [
      // Out beside the face and ahead of it, for a wing is wide.
      (0.15 * Math.sin(phase) + 0.07) * fly,
      (0.055 * Math.sin(2 * phase + 1) - 0.015) * fly,
      (0.05 * Math.cos(phase) + 0.09) * fly,
    ];
    // In the air the arm goes up, and it sinks with the knees.
    const high: V3 = [0, clamp(lift * 0.35, -0.03, 0.05) + 0.05 * ease(feet / 0.12), 0];
    const lower: V3 = [
      -0.1 * hug,
      -0.2 * hug - 0.16 * Math.min(1, temper.load) * (1 - fly),
      0.05 * hug,
    ];
    const from = outOf(trunk.moved, thing!.at);
    const out = scale(heldOut(moment, from, 0.32), show * (1 - fly));
    const drop: V3 = [0, -0.1 * show * (1 - fly), 0];
    const shift = add(add(scale(add(loop, add(high, lower)), size), add(out, drop)), shake);
    const bank = turnOf(
      -0.3 * Math.cos(2 * phase + 1) * fly + 0.2 * hug,
      -0.35 * Math.cos(phase) * fly + 0.3 * show,
      0.4 * Math.cos(phase) * fly - 0.4 * hug - 0.3 * show,
    );
    carry(moment, pose, 'L', within(trunk.moved, about(thing!.at, bank, shift)));
    pose.carrier = 'L';
    // An arm that is held out keeps its elbow down.
    pose.poles.L = mix3(pose.poles.L, [0.35, -1, -0.45], Math.max(show, 0.7 * fly));
    const right = restingHand(moment, trunk, 'R', pose, true);
    // The free arm swings back in the crouch, pulls the body up in the push, and balances the flight.
    const long = ease(hop.airSeconds / 0.5);
    const back = hanging(moment, trunk, 'R', -0.27, 0.05).hand;
    const wide = handNear(
      moment,
      trunk,
      [-0.28, 0.02 + 0.08 * long, 0.18],
      [-0.35, -0.75, 0.5],
      [-0.9, 0.3, 0.3],
    );
    // Whoever is new to a small weight goes higher than they meant to, and rows with the arm.
    const strange = (1 - temper.ease) * temper.light;
    const open = Math.min(
      1,
      (0.45 + 0.3 * long + 0.15 * strange) * thrown + 0.3 * fly * (0.5 + 0.5 * Math.sin(phase)),
    );
    const low = mixFrame(right.hand, back, 0.9 * wound);
    pose.hands.R = mixFrame(low, wide, open);
    pose.poles.R = mix3(right.pole, [-0.6, -0.4, -0.8], open);
  },
};

function flight({ time, seed, temper }: Moment): number {
  return (
    (time * Math.PI * 2) / (2.3 * Math.sqrt(temper.slow)) + 1.6 * wander(time * 0.21, seed ^ 92)
  );
}

export const cuddling: Act = {
  move: (moment, draft) => {
    const play = playAt(moment, 20);
    const { fly, hug, show, toss } = play;
    hopping(moment, draft, play);
    const sway = Math.sin(flight(moment));
    draft.chestTurn[2] += 0.07 * fly * sway;
    draft.pelvis[0] += 0.014 * fly * sway;
    draft.headTurn[2] += 0.09 * fly * sway + 0.22 * hug;
    draft.headTurn[0] += 0.1 * fly + 0.16 * hug - 0.05 * show;
    draft.headTurn[1] += 0.12 * hug;
    // Eyes and head go up with what is in the air.
    draft.headTurn[0] -= 1.6 * Math.max(0, toss.thing) * toss.away;
    draft.lids += 0.55 * hug;
    draft.free = 1 - 0.8 * hug;
  },
  hold: (moment, trunk, pose) => {
    const { figure, temper, shake } = moment;
    const [thing] = figure.things;
    const play = playAt(moment, 20);
    const { fly, hug, show, since, left, hop, hops, toss } = play;
    const { lift, feet } = bounce(play, temper.gravity);
    const phase = flight(moment);
    turnPoles(moment, trunk, pose);
    const at = outOf(trunk.moved, thing!.at);
    const cheek = outOf(trunk.head, scale([0.02, -0.075, 0.12], figure.sizes.head));
    const close = scale(sub(cheek, at), 0.8 * hug);
    const out = scale(heldOut(moment, at, 0.26), show * (1 - hug));
    const dance: V3 = [
      0.035 * fly * Math.sin(phase),
      0.03 * fly * Math.abs(Math.sin(phase * 1.5)) +
        clamp(lift * 0.3, -0.03, 0.05) +
        0.03 * ease(feet / 0.12),
      0.02 * fly,
    ];
    const heavy: V3 = [0, -0.045 * Math.min(1, temper.load) * (1 - hug), 0];
    const turn = turnOf(
      -0.1 * show,
      0.25 * fly * Math.sin(phase * 0.5),
      0.3 * fly * Math.sin(phase) - 0.2 * hug,
    );
    const moved = within(
      trunk.moved,
      about(
        thing!.at,
        turn,
        add(add(rotate(trunk.moved.q, add(dance, heavy)), add(close, out)), shake),
      ),
    );
    const raised = (by: number): Frame => ({ p: add(moved.p, [0, by, 0]), q: moved.q });
    carry(moment, pose, 'L', raised(toss.hands));
    carry(moment, pose, 'R', raised(toss.hands));
    pose.fingers = { L: -0.4 * toss.open, R: -0.4 * toss.open };
    if (toss.away) pose.thing = raised(toss.thing);
    else pose.carrier = 'L';
    // Ears of cloth hang back on the way up, fly at the top, and flop when the feet are down again.
    const whole = hopSeconds(hop);
    let flop = 0;
    for (let i = 1; i <= hops; i += 1)
      flop += swing(
        since - i * whole + hop.riseSeconds + hop.giveSeconds,
        0.42 * temper.fall,
        0.12,
      );
    flop *= 1 - ease((since - left + 0.5) / 0.5);
    const float = Math.min(1, feet / 0.05) * 0.35;
    pose.partTurn = turnOf(
      0.55 * flop - float + 0.12 * fly * Math.sin(phase * 1.5 - 1) - 0.4 * toss.open,
      0,
      0.16 * fly * Math.cos(phase),
    );
  },
};

/** What somebody does against the cold. Nobody does all of it, and nobody the same as the next one. */
type Against = 'wrap' | 'pits' | 'blow' | 'rub' | 'collar' | 'thighs';

interface Shivers {
  /** What the hands do, what they did before, and how far they are on the way. */
  last: Against;
  next: Against;
  share: number;
  /** Strength of the feet that stamp. */
  stamp: number;
  hunch: number;
}

function shiversAt(moment: Moment): Shivers {
  const { temper, figure, seed } = moment;
  const slot = actSlot(moment, 6 * Math.sqrt(temper.slow), 23);
  const { into, seconds, roll, before } = slot;
  // Everybody has two ways of their own, and goes back to crossed arms between them.
  const ways: Against[] = figure.seated
    ? ['thighs', 'blow', 'rub', 'collar']
    : ['pits', 'blow', 'rub', 'collar'];
  const first = Math.floor(chance(seed, 0x2e1) * 4);
  const second = (first + 1 + Math.floor(chance(seed, 0x2e2) * 3)) % 4;
  const choice = (kind: number, late: number): Against =>
    kind < 0.3 + 0.35 * late ? 'wrap' : ways[kind < 0.72 ? first : second]!;
  const { rest } = temper;
  const stamps = !figure.seated && roll(2) < 0.55 - 0.6 * rest;
  return {
    last: choice(before(1), rest),
    next: choice(roll(1), rest),
    share: arrive(into / (1.3 * temper.slow * temper.lift), temper),
    stamp: stamps ? during(into, 0.6, seconds, 0.7, 0.7) : 0,
    hunch: stamps ? 0 : during(into, 0.3, seconds, 0.8, 0.8),
  };
}

export const freezing: Act = {
  move: (moment, draft) => {
    const { figure, temper, time } = moment;
    const { last, next, share, stamp, hunch } = shiversAt(moment);
    const doingIt = (what: Against): number =>
      (last === what ? 1 - share : 0) + (next === what ? share : 0);
    const { limb } = figure.sizes;
    draft.spine += 0.16 * hunch + 0.08 * doingIt('blow') + 0.1 * doingIt('thighs');
    draft.round += 0.02 * hunch * limb;
    draft.headTurn[0] += 0.12 * hunch + 0.16 * doingIt('blow') + 0.12 * doingIt('collar');
    draft.shrug += (0.012 * hunch + 0.012 * doingIt('pits') + 0.01 * doingIt('collar')) * limb;
    draft.chestTurn[0] += 0.14 * doingIt('thighs');
    draft.chestTurn[1] += 0.02 * doingIt('rub') * Math.sin(time * rubBeat(moment));
    draft.free = 1 - 0.5 * hunch - 0.4 * doingIt('blow');
    draft.lids += 0.25 * hunch + 0.3 * doingIt('blow');
    // Cheeks and lips round for a breath into the hands.
    draft.jaw += 0.3 * doingIt('blow') * breathInto(moment);
    if (stamp <= 0) return;
    // A foot is lifted by force, and comes down no faster than it falls.
    const beat = 0.34 + 0.2 * temper.fall + 0.12 * (temper.slow - 1);
    const phase = time / beat;
    const foot = phase - Math.floor(phase);
    const side: Side = Math.floor(phase) % 2 === 0 ? 'L' : 'R';
    const rise = Math.sin(Math.PI * ease(foot * 1.08));
    const height = 0.075 * limb * stamp * rise * (1 - 0.35 * temper.load);
    // Whatever else the feet were doing ends as the stamping begins.
    for (const own of SIDES) {
      const { at, yaw, pitch, heel, toe } = draft.feet[own];
      const calm = 1 - stamp;
      const up = own === side ? 1 : 0;
      draft.feet[own] = {
        at: [at[0], Math.hypot(at[1], height * up), at[2]],
        yaw,
        pitch: pitch * calm - 0.16 * stamp * rise * up,
        heel: heel * calm,
        toe: toe * calm,
      };
    }
    const wave = Math.sin(Math.PI * phase);
    // Left up means the weight on the right.
    draft.pelvis[0] -= 0.02 * limb * stamp * wave;
    draft.pelvis[1] -= 0.006 * stamp * rise;
    draft.chestTurn[2] += 0.03 * stamp * wave;
  },
  hold: (moment, trunk, pose) => {
    const { shake } = moment;
    const { last, next, share } = shiversAt(moment);
    turnPoles(moment, trunk, pose);
    const poles = { ...pose.poles };
    for (const side of SIDES) {
      const [from, to] = [last, next].map((what) =>
        againstCold(moment, trunk, pose, side, what, poles[side]),
      ) as [Rest, Rest];
      // From one place to the other the hands go out in front, and not through the coat.
      const arc = last === next ? 0 : 0.09 * detour(share);
      const { p, q } = mixFrame(from.hand, to.hand, share);
      const out = rotate(trunk.chest.q, [signOf(side) * 0.3 * arc, 0, arc]);
      pose.hands[side] = { p: add(add(p, out), scale(shake, 0.5)), q };
      pose.poles[side] = mix3(from.pole, to.pole, share);
      pose.fingers[side] = mix(from.fingers, to.fingers, clamp(share, 0, 1));
    }
  },
};

/** Where a hand is while it does one thing against the cold. */
function againstCold(
  moment: Moment,
  trunk: Trunk,
  pose: LifePose,
  side: Side,
  what: Against,
  pole: V3,
): Rest {
  const { figure, rest, time, temper } = moment;
  const k = figure.sizes.upperArm / 0.262;
  const s = signOf(side);
  const other = side === 'L' ? 'R' : 'L';
  const wave = Math.sin(time * rubBeat(moment));
  const crossed = (at: V3, fingers: number): Rest => ({
    hand: within(trunk.moved, {
      p: add(rest[`hand${side}`].p, scale(at, k)),
      q: rest[`hand${side}`].q,
    }),
    pole,
    fingers,
  });
  switch (what) {
    case 'wrap': {
      // Each hand grips the other sleeve, and runs up and down on it.
      const arm = sub(rest[`arm${other}`].p, rest[`fore${other}`].p);
      const run = Math.max(0, wander(time * 0.4, moment.seed ^ 0x2e4));
      return crossed(scale(arm, (0.045 * run * wave * s) / length(arm)), 0.55);
    }
    case 'pits':
      // Deep under the upper arms, where it is warmest.
      return crossed([-s * 0.035, 0.045, -0.045], 0.35);
    case 'collar':
      // One hand holds the scarf closed, and the other arm stays around the body.
      if (side === 'L') return crossed([0, 0, 0], 0.55);
      return {
        hand: handNear(moment, trunk, [-0.065, 0.235, 0.165], [0.5, 0.75, -0.1], [-0.35, 0.1, 1]),
        pole: [-0.5, -1, 0],
        fingers: 0.8,
      };
    case 'thighs': {
      // Between the knees of somebody who sits.
      const { hip, knee } = legOf(figure, pose, side);
      const place = add(mix3(hip, knee, 0.74), [0, 0.035, 0]);
      return {
        hand: palmOn(
          figure.sizes.hand,
          [s * (0.018 + 0.004 * wave), place[1], place[2]],
          [0, -0.45, 0.9],
          [s, 0.1, 0],
        ),
        pole: [s, -0.35, -0.5],
        fingers: 0.1,
      };
    }
    case 'blow': {
      // Two hands around the breath.
      const lips = outOf(trunk.head, scale(figure.mouth, figure.sizes.head));
      const near = 0.055 - 0.012 * breathInto(moment);
      const at = add(lips, rotate(trunk.head.q, [s * 0.034, -0.03, near]));
      return {
        hand: palmOn(figure.sizes.hand, at, [-s * 0.22, 1, -0.1], [s * 0.85, 0.1, 0.55]),
        pole: [s * 0.55, -1, 0.05],
        fingers: 0.45,
      };
    }
    case 'rub': {
      // Palm on palm, one up while the other one goes down.
      const slide = 0.03 * wave * s * (1 - 0.4 * temper.rest);
      return {
        hand: handNear(
          moment,
          trunk,
          [s * 0.028, 0.115 + 0.7 * slide, 0.25 + 0.7 * slide],
          [-s * 0.1, 0.72, 0.7],
          [s, 0.05, 0],
        ),
        pole: [s * 0.8, -0.8, -0.3],
        fingers: 0.05,
      };
    }
  }
}

/** Breaths into the hands: out for a while, and then a short one in. */
function breathInto({ time, temper }: Moment): number {
  const phase = time / (1.7 * Math.sqrt(temper.slow));
  const share = phase - Math.floor(phase);
  return ease(share / 0.2) * (1 - ease((share - 0.62) / 0.2));
}

const rubBeat = ({ temper }: Moment): number => (Math.PI * 2 * 1.9) / Math.sqrt(temper.slow);
