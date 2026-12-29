/** How a trunk is carried: by its years, its weight, its strength, and by whoever it listens to. */

import { ballOf, heelOf } from './figure.ts';
import { clamp, type V3 } from './math.ts';
import type { Draft, Moment } from './moment.ts';
import { stanceAt } from './legs.ts';
import { standingPlace } from './seat.ts';
import { chance, during, ease, slotAt, wander } from './time.ts';

/**
 * What years, weight, and weariness make of a posture, all day long. They must not look alike. The
 * weary hang in their joints, with the head lowest of all. The old are bent high up in the back, but
 * keep their eyes on the room. The heavy stack bone on bone, for whatever leans has to be held.
 */
export function carriage(moment: Moment, draft: Draft): void {
  const { temper, figure } = moment;
  const { light, old, low, chill, sink } = temper;
  const load = Math.min(1, temper.load);
  const { limb } = figure.sizes;
  // Figures that are sculpted old already lean, and are only rounded.
  const drawnOld = figure.build.startsWith('old') ? 0.5 : 1;
  const well = (1 - sink) * (1 - old) * (1 - load);
  draft.spine += 0.56 * sink + 0.4 * old + 0.1 * chill - 0.06 * well - 0.03 * load;
  draft.chestTurn[0] += 0.13 * sink + 0.06 * old * drawnOld + 0.03 * chill - 0.06 * light * well;
  draft.headTurn[0] += 0.3 * sink - 0.3 * old + 0.05 * load + 0.05 * low + 0.05 * chill;
  draft.round += (0.036 * sink + 0.022 * old + 0.02 * chill) * limb;
  draft.shrug += (0.012 * chill + 0.008 * light - 0.04 * load - 0.014 * sink) * limb;
  const { up } = moment.seat;
  if (figure.seated) {
    // The hips roll back, and the weight comes to rest behind the bones that one should sit on.
    const { lean } = leaningAt(moment);
    const sits = 1 - up;
    draft.pelvisTurn[0] += sits * (0.05 * load - 0.24 * sink - 0.1 * old) + 0.2 * lean;
    draft.pelvisTurn[0] -= up * figure.pelvisTurn[0];
    draft.chestTurn[0] += 0.07 * load * sits + lean * (0.3 + 0.12 * sink);
    draft.spine += 0.12 * lean;
    draft.headTurn[0] -= 0.12 * lean;
  }
  const stands = figure.seated ? up : 1;
  // Heavy hips are drawn back over the heels, so that no knee has to hold anything.
  draft.chestTurn[0] -= figure.chestTurn[0] * 0.3 * load * stands;
  // Under a great weight a bent knee costs the most, so it is locked. Where little pulls, or where
  // age has taken the last inch of its reach, it stays loose.
  draft.pelvis[1] += (0.014 * load - 0.026 * light - 0.018 * old - 0.012 * sink) * limb * stands;
  draft.pelvis[2] += heelOf(figure.sizes)[2] * (0.12 * old + 0.3 * sink + 0.12 * load) * stands;
}

/** Hips and trunk of somebody on the way up from a seat, or down to it. */
export function rising({ figure, seat, time, seed }: Moment, draft: Draft): void {
  const { up, ahead, lean, toes, dip } = seat;
  const { pelvis, sizes } = figure;
  const { hips } = standingPlace(figure);
  draft.pelvis[1] += (hips[1] - pelvis[1]) * up + Math.sin(toes) * ballOf(sizes)[2] * 0.95 - dip;
  draft.pelvis[2] += (hips[2] - pelvis[2]) * ahead;
  draft.pelvis[0] += 0.016 * sizes.limb * up * wander(time / 3.1, seed ^ 0x3f1);
  // The hips tip first and the back follows, and the eyes stay on the way.
  draft.pelvisTurn[0] += 0.55 * lean;
  draft.chestTurn[0] += lean;
  draft.headTurn[0] -= 0.3 * lean;
}

/**
 * Elbows on the thighs: how far somebody who sits has come down to rest on them. The well do it for a
 * while to listen, and the worn out hardly do anything else.
 */
export function leaningAt({ temper, time, seed, room, seat }: Moment): { lean: number } {
  // A table is in the way, and forearms rest on that instead.
  if (room.tableMeters !== undefined) return { lean: 0 };
  // It ends before somebody gets up.
  const sits = (1 - ease(seat.feet[0])) * (1 - seat.up);
  const slot = slotAt(time, 26 * (0.6 + 0.4 * temper.slow), seed ^ 0x2a1);
  const { sink, old, light } = temper;
  const wish = 0.08 + 1.25 * sink + 0.12 * old;
  const at = (index: number): number => {
    const roll = chance(seed ^ 0x2a2, index);
    return roll < wish ? clamp(0.5 + 0.9 * sink, 0, 1) : 0;
  };
  // Down comes the trunk by its weight, and up again by its own strength.
  const [last, next] = [at(slot.index - 1), at(slot.index)];
  const lasts = (next > last ? 1.5 * temper.fall ** 0.6 : 1.7) * temper.slow;
  return { lean: (last + (next - last) * ease(slot.into / lasts)) * (1 - 0.3 * light) * sits };
}

/**
 * Whoever stands is a pole that never quite stops falling. The taller it is and the lighter the
 * world, the slower it falls, and the slower it has to be caught.
 */
export function standing(moment: Moment, draft: Draft): void {
  const { temper, figure, time, seed } = moment;
  const { limb, hipHalf, thigh, shin } = figure.sizes;
  const tall = 2 * (thigh + shin);
  const beat = 2.6 * Math.sqrt(tall / 1.6) * temper.fall;
  const strange = temper.reflex * clamp(temper.light + temper.load, 0, 1);
  const unsure = 0.006 * (1 + 1.4 * temper.old + 0.8 * temper.sink + 1.8 * strange);
  const swayX = unsure * wander(time / beat, seed ^ 0x64);
  const swayZ = unsure * 1.3 * wander(time / beat + 0.5, seed ^ 0x6a);
  draft.pelvis[0] += swayX;
  draft.pelvis[2] += swayZ;
  draft.chestTurn[0] += swayZ * 1.6;
  draft.chestTurn[2] -= swayX * 1.8;

  const { side } = stanceAt(moment);
  // From the sculpted leg over to the other one.
  const over = (side - 1) / 2;
  const [lean] = figure.pelvis;
  draft.pelvis[0] += over * lean * 2 + over * Math.sign(lean) * hipHalf * 0.3;
  draft.pelvisTurn[2] += over * figure.pelvisTurn[2] * 2;
  draft.chestTurn[2] += over * figure.chestTurn[2] * 2;
  draft.pelvis[1] -= 0.004 * limb * (1 - side * side);
}

/** Air goes in with the shoulders, and out by itself. */
export function breathing(
  { temper, figure, time, seed, voice, laugh }: Moment,
  draft: Draft,
): number {
  const { load, tired, chill, sink } = temper;
  const rate = (figure.sizes.shoulderHalf < 0.12 ? 21 : 14.5) * (1 + 0.3 * load + 0.2 * chill);
  const phase = (time * rate) / 60 + 0.45 * wander(time / 6.3, seed ^ 0x71) + chance(seed, 7);
  const share = phase - Math.floor(phase);
  const air = share < 0.4 ? ease(share / 0.4) : 1 - ease((share - 0.4) / 0.52);
  const sigh = slotAt(time, 34 - 14 * tired, seed ^ 0x72);
  const deep = (0.6 + 1.6 * sink) * during(sigh.into, 0, 4.2, 1.7, 1.6);
  const breath = (0.03 + 0.012 * load) * air * (1 - 0.5 * voice) + 0.026 * deep;
  // Each breath has to lift the ribs and the arms on them.
  const lift = 0.13 * breath * (1 + 0.6 * load) * figure.sizes.limb;
  // A laugh is air that goes out in short pushes, four or five in a second.
  const shaken = laugh * Math.sin(time * Math.PI * 2 * 4.4);
  draft.shrug += lift + 0.007 * shaken * figure.sizes.limb;
  draft.chestTurn[0] -= 0.45 * breath + 0.05 * laugh - 0.022 * shaken;
  draft.spine -= 0.25 * breath + 0.06 * laugh;
  draft.headTurn[0] += 0.12 * breath - 0.13 * laugh + 0.02 * shaken;
  draft.jaw += 0.75 * laugh;
  draft.lids += 0.3 * laugh;
  return breath;
}

/** A gust hits the house: shoulders go up, breath and eyes stand still, and children come closer. */
export function startled(moment: Moment, draft: Draft, near: V3 | null, tension: number): void {
  const { gust, figure } = moment;
  const { limb } = figure.sizes;
  const wary = Math.max(gust.share, 0.35 * tension);
  if (wary === 0) return;
  draft.shrug += 0.016 * limb * (0.4 * tension + 0.6 * gust.share);
  draft.spine += 0.05 * tension;
  draft.headTurn[0] -= 0.04 * gust.share;
  draft.lids -= 0.35 * gust.share;
  draft.pelvis[1] -= figure.seated ? 0 : 0.012 * limb * gust.share;
  if (!near) return;
  const [x, , z] = near;
  const away = Math.hypot(x, z) || 1;
  const close = Math.max(0.5 * tension, gust.share);
  draft.pelvis[0] += (0.06 * limb * close * x) / away;
  draft.pelvis[2] += (0.04 * limb * close * z) / away;
  draft.chestTurn[2] -= (0.16 * close * x) / away;
}

/** Beats of the head while speaking, nods of whoever listens, and a trunk that leans to the other. */
export function listening(moment: Moment, draft: Draft): void {
  const { turn, who, voice, time, seed, temper, figure } = moment;
  const lively = (1 - 0.6 * temper.sink) * (1 - 0.3 * Math.min(1, temper.load));
  if (turn.speaker === who) {
    draft.headTurn[0] += 0.075 * voice * lively * wander(time * 2.1, seed ^ 0x81);
    draft.headTurn[1] += 0.07 * voice * lively * wander(time * 1.15, seed ^ 0x82);
    draft.headTurn[2] += 0.05 * voice * lively * wander(time * 0.85, seed ^ 0x83);
    draft.chestTurn[0] += 0.07 * voice * lively;
    return;
  }
  if (turn.speaker < 0) return;
  const heard = chance(seed ^ 0x84, turn.index);
  const end = turn.start + turn.seconds;
  if (turn.listener === who && figure.things[0]?.name !== 'can') {
    // Interest is seen in the back: it comes off the seat and closer.
    const close = during(time, turn.from + 0.4, end, 1.1 * temper.slow, 1);
    draft.chestTurn[0] += 0.13 * close * lively * (heard < 0.6 ? 1 : 0);
    draft.headTurn[2] += 0.12 * close * lively * (chance(seed ^ 0x8b, turn.index) - 0.5) * 2;
  }
  if (heard > (turn.listener === who ? 0.85 : 0.4)) return;
  // One nod in the middle, or two at the end.
  const at = turn.from + (turn.to - turn.from) * (heard < 0.4 ? 0.85 : 0.45);
  const quick = 0.42 * Math.sqrt(temper.slow);
  const nod = (from: number): number =>
    during(time, from, from + quick, quick * 0.45, quick * 0.55);
  const twice = heard < 0.4 && at + quick * 2 < end ? 0.6 * nod(at + quick) : 0;
  const fits = at + quick < end ? 1 : 0;
  draft.headTurn[0] += 0.13 * lively * fits * (nod(at) + twice);
}

/** The head of the exhausted sinks, and starts up again. Returns how far they are gone. */
export function nodding({ temper, time, seed }: Moment, draft: Draft): number {
  const sleepy = clamp((temper.tired - 0.5) * 2.4, 0, 1);
  if (sleepy <= 0) return 0;
  const slot = slotAt(time, 17, seed ^ 0x85);
  if (chance(seed ^ 0x86, slot.index) < 0.25) return 0;
  const down = 3.4;
  const holds = 0.6 + 1.2 * chance(seed ^ 0x87, slot.index);
  const t = slot.into - 1.2;
  // Sinks slowly, is caught in a third of a second, and goes a little too far up.
  const gone = ease(t / down) - ease((t - down - holds) / 0.38);
  const start = during(t, down + holds + 0.1, down + holds + 1.5, 0.3, 1.1);
  draft.headTurn[0] += sleepy * (0.42 * gone - 0.12 * start);
  draft.headTurn[2] += sleepy * 0.12 * gone * (chance(seed ^ 0x88, slot.index) < 0.5 ? 1 : -1);
  draft.spine += sleepy * (0.1 * gone - 0.08 * start);
  draft.lids += sleepy * (0.9 * gone - 0.35 * start);
  return sleepy * gone;
}

/** Syllables: about five a second, never alike. */
export function speech({ voice, time, seed, temper }: Moment): number {
  if (voice <= 0) return 0;
  const pace = 9.5 / Math.sqrt(temper.slow);
  const open = 0.5 + 0.5 * wander(time * pace, seed ^ 0x89);
  const word = 0.55 + 0.45 * wander(time * 1.7, seed ^ 0x8a);
  return voice * word * (0.15 + 0.85 * open);
}
