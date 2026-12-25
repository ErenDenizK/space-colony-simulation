/** What people do while they sit: a mug that warms both hands, and a book. */

import { PAGE_LEAN } from './figure.ts';
import {
  add,
  clamp,
  type Frame,
  mix,
  mix3,
  motion,
  outOf,
  rotate,
  scale,
  sub,
  turnOf,
  type V3,
} from './math.ts';
import { type Act, actSlot, carry, type Moment, partly, reach, turnPoles } from './moment.ts';
import { during, ease, wander } from './time.ts';

/** How low the hands rest: tired, old, or heavy arms look for the lap or for the table. */
const lowness = ({ temper }: Moment): number =>
  clamp(
    0.1 + 1.7 * temper.load + 0.6 * temper.tired * (1 - 0.7 * temper.light) + 0.3 * temper.old,
    0,
    1,
  );

/** Where a mug or a book can be put down. */
function support({ figure, room }: Moment, height: number): V3 {
  const [thing] = figure.things;
  const [hx, hy, hz] = figure.pelvis;
  const { limb, thigh } = figure.sizes;
  if (room.tableMeters !== undefined)
    return [thing!.at[0], room.tableMeters + height, thing!.at[2] + 0.07];
  return [hx + 0.01, hy + 0.075 * limb + height, hz + thigh * 0.52];
}

interface Sip {
  /** 0 with the mug at rest, 1 with it at the lips. */
  near: number;
  blow: number;
  tilt: number;
}

function sipAt(moment: Moment): Sip {
  const { temper, speaksAt } = moment;
  const { slow, fall, load } = temper;
  const slot = actSlot(moment, 9 * slow, 11);
  const up = 1.05 * slow * (1 + 0.5 * load);
  // Arms are lowered against the weight, or let down by it.
  const down = 1.1 * slow * mix(1, fall, 0.6);
  const blows = slot.roll(1) < 0.45 ? 1.5 : 0;
  const drinks = (1.1 + 0.8 * slot.roll(2)) * Math.sqrt(slow);
  const total = 0.4 + up + blows + drinks + down;
  const { into, start } = slot;
  // Nobody speaks into a mug, and the weary often only hold it.
  const talks = [0.3, 0.5, 0.75, 1].some((share) => speaksAt(start + total * share));
  if (talks || slot.roll(3) < 0.18 + 0.5 * temper.rest) return { near: 0, blow: 0, tilt: 0 };
  const hurry = Math.min(1, (slot.seconds - 0.2) / total);
  const t = into / hurry - 0.4;
  return {
    near: reach(t / up, temper.overshoot * 0.25) - ease((t - total + 0.4 + down) / down),
    blow: blows ? during(t, up, up + blows, 0.3, 0.3) : 0,
    tilt: during(t, up + blows, up + blows + drinks, 0.45, 0.4),
  };
}

export const mug: Act = {
  move: (moment, draft) => {
    const { near, tilt, blow } = sipAt(moment);
    const { load, old } = moment.temper;
    // Under a great weight the head comes down to the mug.
    const bow = near * (0.1 + 0.3 * load + 0.12 * old);
    draft.chestTurn[0] += bow;
    draft.headTurn[0] += 0.1 * near + 0.08 * blow - 0.24 * tilt;
    draft.free = 1 - 0.85 * near;
    draft.lids += 0.22 * near * (1 - 0.4 * blow);
    draft.jaw += 0.18 * blow;
  },
  hold: (moment, trunk, pose) => {
    const { figure, temper, time, seed, voice, shake } = moment;
    const [thing] = figure.things;
    const { near, tilt, blow } = sipAt(moment);
    // Arms that weigh little stay where they are, away from the body.
    const home = outOf(trunk.moved, add(thing!.at, [0, 0.055 * temper.light, 0.03 * temper.light]));
    const low = support(moment, 0.05);
    const idle: V3 = [
      0.008 * wander(time * 0.31, seed ^ 21) + 0.03 * voice * wander(time * 1.1, seed ^ 22),
      0.006 * wander(time * 0.23, seed ^ 23) + 0.03 * voice * (0.4 + wander(time * 1.3, seed ^ 24)),
      0.012 * voice * wander(time * 0.9, seed ^ 25),
    ];
    const resting = add(mix3(home, low, lowness(moment)), scale(idle, temper.size + 0.2));
    const angle = 0.1 * near + 0.62 * tilt;
    const turn = turnOf(-angle, 0.12 * wander(time * 0.19, seed ^ 26) * (1 - near), 0);
    // The near edge of the rim meets the lower lip.
    const lip = outOf(trunk.head, scale(figure.mouth, figure.sizes.head));
    const rim = add(rotate(turn, [0, 0.045, -0.04]), [0, 0.004, -0.004]);
    const lips = add(sub(lip, rim), [0, -0.02 * blow, 0.035 * blow]);
    const at = add(mix3(resting, lips, near), shake);
    turnPoles(moment, trunk, pose);
    const moved = motion({ p: thing!.at, q: thing!.turn }, { p: at, q: turn });
    carry(moment, pose, 'L', moved);
    carry(moment, pose, 'R', moved);
    pose.carrier = 'R';
  },
};

interface Leafing {
  /** The hand on its way to the page, and with it. */
  reach: number;
  sweep: number;
  /** Turn of the page, from 0 to 1. */
  page: number;
  /** Width of the page: once it lies on the left, it slides out of sight and back to the right. */
  wide: number;
}

function leafing(moment: Moment): Leafing {
  const { temper, figure } = moment;
  const { slow, fall } = temper;
  const child = figure.build.includes('child');
  const slot = actSlot(moment, (child ? 21 : 15) * (0.5 + 0.5 * slow), 12);
  const t = slot.into - 0.8;
  const go = 0.6 * slow;
  // The hand lifts the page, and then the page falls by itself.
  const lift = 0.45 * slow;
  const drop = 0.5 * fall;
  const back = 0.75 * slow;
  const landed = go + lift + drop + 0.1;
  const gone = ease((t - landed) / 0.3);
  const again = ease((t - landed - 0.45) / 0.35);
  const page = 0.45 * ease((t - go) / lift) + 0.55 * ease((t - go - lift * 0.7) / drop);
  return {
    reach: during(t, 0, go + lift + back, go, back),
    sweep: ease((t - go) / lift) * (1 - ease((t - go - lift) / back)),
    page: page * (1 - ease((t - landed - 0.3) / 0.15)),
    wide: 1 - 0.985 * (gone - again),
  };
}

const PAGE_WAY = Math.PI - 2 * PAGE_LEAN;

export const book: Act = {
  move: (moment, draft) => {
    const { reach: r, sweep } = leafing(moment);
    draft.headTurn[1] += 0.06 * (sweep - r * 0.6);
    draft.chestTurn[0] += 0.02 * r;
  },
  hold: (moment, trunk, pose) => {
    const { figure, time, seed, away, voice, shake } = moment;
    const [thing] = figure.things;
    const home: Frame = { p: thing!.at, q: thing!.turn };
    const low = lowness(moment);
    // A book sinks into the lap when its reader looks up, or can no longer hold it.
    const rests = support(moment, 0.03);
    const sink = clamp(0.75 * low + 0.3 * away, 0, 1);
    const at = mix3(outOf(partly(trunk.moved, 0.6), thing!.at), rests, 0.55 * sink);
    const drift: V3 = [
      0.006 * wander(time * 0.21, seed ^ 31),
      0.005 * wander(time * 0.27, seed ^ 32) + 0.012 * voice * wander(time * 0.9, seed ^ 33),
      0,
    ];
    const flat = 0.18 * sink + 0.03 * wander(time * 0.17, seed ^ 34);
    const now: Frame = {
      p: add(add(at, drift), shake),
      q: turnOf(-0.62 + flat, 0.05 * wander(time * 0.13, seed ^ 35), 0),
    };
    const moved = motion(home, now);
    turnPoles(moment, trunk, pose);
    carry(moment, pose, 'L', moved);
    carry(moment, pose, 'R', moved);
    pose.carrier = 'L';

    const { reach: r, sweep, page, wide } = leafing(moment);
    if (r > 0 || sweep > 0) {
      const size = thing!.size;
      const angle = PAGE_LEAN + PAGE_WAY * 0.46 * sweep;
      const edge: V3 = [-0.105 * Math.cos(angle), 0.105 * Math.sin(angle) + 0.012, 0.045];
      const start: V3 = [-0.105 * Math.cos(PAGE_LEAN), 0.105 * Math.sin(PAGE_LEAN), -0.035];
      const way = scale(sub(edge, start), size * r);
      const hand = pose.hands.R;
      pose.hands.R = { p: add(hand.p, rotate(now.q, way)), q: hand.q };
      pose.fingers.R = -0.25 * r + 0.3 * sweep;
    }
    pose.partTurn = turnOf(0, 0, -PAGE_WAY * page);
    // The page is bent one way on the right and the other way on the left.
    const bent = clamp((0.5 - page) * 4, -1, 1);
    pose.partSize = [wide, Math.abs(bent) < 0.05 ? 0.05 : bent, 1];
  },
};
