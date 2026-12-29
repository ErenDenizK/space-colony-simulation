/**
 * Who touches whom. Nobody plans it: people who are near enough find each other from time to time,
 * and they do so more often when times are hard.
 */

import { shoulderOf, type Side, SIDES, signOf, trunkOf } from './figure.ts';
import { add, clamp, length, mix3, rotate, outOf, sub, unit, type V3 } from './math.ts';
import type { Draft, Moment, Trunk } from './moment.ts';
import { type Company, inRoom, type Lodger, type Present, seenBy } from './room.ts';
import { chance, during, ease, slotAt } from './time.ts';
import { palmOn, type Rest } from './hands.ts';

export interface Bond {
  giver: number;
  receiver: number;
  /** Hand that is laid on the other one's shoulder, or null for somebody who leans on them. */
  side: Side | null;
  /** Shoulder of the receiver that is touched. */
  on: Side;
  /** How far apart the two shoulders are, in meters, when both keep still. */
  gap: number;
  /** Set for an arm around a child that sleeps there. It stays. */
  nest?: boolean;
}

export interface Touch {
  bond: Bond;
  /** 0 before and after, 1 while they touch. */
  share: number;
}

/** Hands that can be spared by what somebody does. */
const FREE: Record<Lodger['figure']['doing'], readonly Side[]> = {
  talking: ['R'],
  cup: ['L'],
  book: ['R'],
  watering: [],
  working: [],
  cold: [],
};

const still = { shrug: 0, round: 0 };
const shoulderIn = ({ lodger }: Present, side: Side): V3 =>
  inRoom(
    lodger,
    shoulderOf(lodger.figure, trunkOf(lodger.figure, lodger.figure).chest, side, still),
  );

/** All pairs that could touch from where they are. */
export function bondsIn(present: readonly Present[]): Bond[] {
  const bonds: Bond[] = [];
  present.forEach((one, giver) =>
    present.forEach((other, receiver) => {
      if (giver === receiver) return;
      // Those who watch, sleep, or avoid each other have their own reasons to touch, or none.
      if (one.lodger.act || other.lodger.act) return;
      const { figure, scale, heading } = one.lodger;
      // Both arms around a rabbit leave none for anybody else.
      const hands = figure.build === 'small child' ? [] : FREE[figure.doing];
      const arm =
        (figure.sizes.upperArm + figure.sizes.foreArm + 0.5 * figure.sizes.hand * 0.12) * scale;
      let best: Bond | null = null;
      for (const side of hands)
        for (const on of SIDES) {
          const [from, to] = [shoulderIn(one, side), shoulderIn(other, on)];
          const gap = length(sub(to, from));
          const [x, , z] = sub(seenBy(one.lodger, to), seenBy(one.lodger, from));
          // Not behind the own back, and not across the own chest.
          if (gap > arm * 1.02 || gap < 0.16 || z < -0.14 || x * signOf(side) < -0.12) continue;
          if (!best || gap < best.gap) best = { giver, receiver, side, on, gap };
        }
      if (best) bonds.push(best);
      // Whoever leans on somebody has them at their side and looks about the same way.
      const [x, , z] = seenBy(one.lodger, other.lodger.at);
      const turned = Math.cos(heading - other.lodger.heading);
      const beside = Math.abs(x) > 1.3 * Math.abs(z) && turned > 0.45;
      const own: Side = x > 0 ? 'L' : 'R';
      const gap = Math.abs(x) - figure.sizes.shoulderHalf - other.lodger.figure.sizes.shoulderHalf;
      const smaller = one.face[1] < other.face[1] + 0.06;
      if (beside && smaller && gap < 0.3 && figure.doing !== 'working')
        bonds.push({ giver, receiver, side: null, on: own === 'L' ? 'R' : 'L', gap });
    }),
  );
  return bonds;
}

/** The arm around a child that has fallen asleep against somebody, or null. */
function nestIn(present: readonly Present[]): Touch | null {
  for (const [receiver, { lodger }] of present.entries()) {
    const { act } = lodger;
    if (act?.kind !== 'nestled') continue;
    const { figure, ...one } = present[act.against]!.lodger;
    const near: Side = seenBy({ figure, ...one }, lodger.at)[0] > 0 ? 'L' : 'R';
    // Whoever has that hand full lets the child lean, and that is all.
    if (one.act || !FREE[figure.doing].includes(near)) continue;
    const on: Side = seenBy(lodger, one.at)[0] > 0 ? 'R' : 'L';
    return { bond: { giver: act.against, receiver, side: near, on, gap: 0, nest: true }, share: 1 };
  }
  return null;
}

/** What it takes to reach for somebody: the worse the times, the less. */
const needOf = ({ temper }: Present): number =>
  clamp(0.6 * temper.sink + 0.5 * temper.low + 0.4 * temper.chill, 0, 1);

/** Who touches whom at a moment, if anybody does. */
export function touchAt(
  { room, present, gale }: Company,
  bonds: readonly Bond[],
  time: number,
): Touch | null {
  const nest = nestIn(present);
  if (nest) return nest;
  if (bonds.length === 0) return null;
  const slot = slotAt(time, 13, room.seed ^ 0x7c1);
  const bond = bonds[Math.floor(chance(room.seed ^ 0x7c2, slot.index) * bonds.length)]!;
  const [one, other] = [present[bond.giver]!, present[bond.receiver]!];
  // A storm brings people together as much as hard times do.
  const need = Math.max(needOf(one), needOf(other), gale.tension);
  if (chance(room.seed ^ 0x7c3, slot.index) > 0.42 + 0.5 * need) return null;
  const { slow } = one.temper;
  // In hard times nobody lets go early.
  const lasts = slot.seconds * (0.62 + 0.36 * need);
  const share = during(slot.into, 0.4, lasts, 1.35 * slow, 1.15 * slow);
  return share > 0 ? { bond, share } : null;
}

/** Trunks of two who touch: they lean toward each other, and the smaller one lets its head sink. */
export function leanTogether(
  { figure, who }: Moment,
  company: Company,
  { bond, share }: Touch,
  draft: Draft,
): void {
  if (who !== bond.giver && who !== bond.receiver) return;
  // A child that sleeps leans by itself.
  if (bond.nest && who === bond.receiver) return;
  const { lodger } = company.present[who]!;
  const other = company.present[who === bond.giver ? bond.receiver : bond.giver]!.lodger;
  const [x, , z] = seenBy(lodger, other.at);
  const aside = x / (Math.hypot(x, z) || 1);
  const { limb } = figure.sizes;
  let [roll, head] = [0.05, 0.13];
  if (bond.side === null && who === bond.giver) {
    // As far over as it takes for one shoulder to meet the other.
    roll = clamp((bond.gap - 0.02) / 0.42, 0.06, 0.2);
    head = 0.34;
    draft.lids += 0.25 * share;
    draft.free *= 1 - 0.55 * share;
  } else if (who === bond.giver && !bond.nest) {
    draft.chestTurn[1] += 0.14 * Math.atan2(x, Math.max(0.1, z)) * share;
    draft.chestTurn[0] += 0.14 * Math.max(0, z) * share;
  }
  draft.pelvis[0] += (figure.seated ? 0.006 : 0.03) * limb * aside * share;
  draft.chestTurn[2] -= roll * aside * share;
  draft.headTurn[2] -= head * aside * share;
}

/** A hand on the shoulder of somebody, who may move below it. */
export function handOnShoulder(
  { figure }: Moment,
  company: Company,
  { bond }: Touch,
  own: Trunk,
  /** Shoulder of the other one in their own space, and their trunk. */
  joint: V3,
  theirs: Trunk,
): Rest {
  const [one, other] = [
    company.present[bond.giver]!.lodger,
    company.present[bond.receiver]!.lodger,
  ];
  const side = bond.side!;
  const { limb } = other.figure.sizes;
  // Between the neck and the end of the shoulder, on top of the cloth.
  const inward = -0.2 * signOf(bond.on) * other.figure.sizes.shoulderHalf;
  const top = add(joint, rotate(theirs.chest.q, [inward, 0.047 * limb, 0.004]));
  const place = seenBy(one, inRoom(other, top));
  const from = outOf(own.chest, [
    signOf(side) * figure.sizes.shoulderHalf,
    figure.sizes.shoulderUp,
    0,
  ]);
  const [x, y, z] = sub(place, from);
  const reach = Math.hypot(x, y, z) / (figure.sizes.upperArm / 0.262);
  const way = unit([x, 0, z]);
  return {
    hand: palmOn(
      figure.sizes.hand,
      place,
      add(way, [0, -0.28, 0]),
      add([0, 1, 0], [way[0] * 0.3, 0, way[2] * 0.3]),
    ),
    // The closer the shoulder, the higher the elbow, for a wrist only bends so far. Around somebody
    // the arm goes behind their back.
    pole: bond.nest
      ? [signOf(side) * 0.5, -0.3, -1]
      : mix3(
          [signOf(side), -0.15, -0.3],
          [signOf(side) * 0.5, -0.9, -0.35],
          ease((reach - 0.16) / 0.2),
        ),
    fingers: 0.3,
  };
}
