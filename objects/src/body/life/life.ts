/** One person at home, at one moment. */

import { type Bed, liesDown } from './acts.ts';
import { awayFrom, looksUp, turnedAway } from './apart.ts';
import { cuddling, flying, freezing, talking } from './company.ts';
import {
  BONE_COUNT,
  BONE_NUMBERS,
  type LifePose,
  napeOf,
  restPose,
  type Rig,
  rigOf,
  pulledShoulder,
  shoulderOf,
  skeletonOf,
  type Skeleton,
  trunkOf,
  writeBones,
} from './figure.ts';
import { writeCover } from './cover.ts';
import { byWay, PALM } from './hands.ts';
import { placeLegs, seatedFeet, seatedHips, standingFeet } from './legs.ts';
import { bedFor, type Care, type Laid, lieAt, type Lying, NO_CARE } from './lying.ts';
import {
  add,
  back,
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
  unit,
  type V3,
} from './math.ts';
import { type Act, type Draft, type Moment, PLANTED, type Trunk } from './moment.ts';
import {
  breathing,
  carriage,
  listening,
  nodding,
  rising,
  speech,
  startled,
  standing,
} from './posture.ts';
import {
  chattiness,
  type Company,
  companyIn,
  inRoom,
  laughOf,
  type LifeRoom,
  type Lodger,
  type Present,
  seenBy,
  turnAt,
  type Turn,
  voiceOf,
} from './room.ts';
import { type Seat, SEATED, seatAt, standingPlace } from './seat.ts';
import { book, mug } from './table.ts';
import { type Hop, hopOf, temperOf } from './temper.ts';
import { chance, during, ease, slotAt, wander } from './time.ts';
import { type Bond, bondsIn, handOnShoulder, leanTogether, type Touch, touchAt } from './touch.ts';
import { vigilAt, type Ward, wardOf, watching } from './vigil.ts';
import { nestling, onFloor, playing, toyAt } from './nestle.ts';
import { dropsOf, kneading, repairing, tending, watering } from './work.ts';

const idle: Act = { move: () => undefined, hold: () => undefined };

/** What somebody does follows from what the figure holds. */
function actOf(rig: Rig): Act {
  const { things, doing } = rig.figure;
  switch (things[0]?.name) {
    case 'can':
      return watering;
    case 'seedling':
      return tending;
    case 'dough':
      return kneading;
    case 'radio':
      return repairing;
    case 'mug':
      return mug;
    case 'book':
      return book;
    case 'glider':
      return flying;
    case 'rabbit':
      return cuddling;
    default:
      return doing === 'cold' ? freezing : doing === 'talking' ? talking : idle;
  }
}

/** Somebody in a room, with all that stays the same from moment to moment. */
interface Resident {
  rig: Rig;
  act: Act;
  present: Present;
  hop: Hop;
  seed: number;
  /** Faces of the others, and the visitor, in the space of the figure. */
  faces: readonly V3[];
  visitor: V3;
  steady: LifePose;
  /** Set for whoever lies in bed, with the place of the one who sits beside it, or -1. */
  lying: (Lying & { carer: number }) | null;
}

/** Somebody at a moment, with whoever they touch. */
interface Standing {
  moment: Moment;
  pose: LifePose;
  trunk: Trunk;
  touch: Touch | null;
}

/** Everybody in one room. Build it once and ask it for any moment. */
export class Household {
  readonly company: Company;
  private readonly residents: readonly Resident[];
  private readonly bonds: readonly Bond[];

  constructor(room: LifeRoom, lodgers: readonly Lodger[]) {
    const present = lodgers.map((lodger): Present => {
      const { figure, self } = lodger;
      const temper = temperOf(self, room.world, room.celsius);
      const head = napeOf(figure, trunkOf(figure, figure).chest);
      const face = liesDown(lodger.act)
        ? facePlace(lodger.act.bed, lodger.scale)
        : lodger.act?.kind === 'playing'
          ? scale(ON_FLOOR, figure.sizes.limb)
          : add(head, scale([0, 0.05, 0.06], figure.sizes.head));
      const chatty = SILENT_ACTS.has(lodger.act?.kind) ? 0 : chattiness(figure, temper);
      return { lodger, temper, face: inRoom(lodger, face), chatty };
    });
    this.company = companyIn(room, present);
    this.bonds = bondsIn(present);
    this.residents = present.map((one, who): Resident => {
      const { figure, self } = one.lodger;
      const rig = rigOf(figure);
      const legs = figure.sizes.thigh + figure.sizes.shin;
      return {
        rig,
        act: this.actFor(who, rig),
        present: one,
        hop: hopOf(legs, one.temper, 1 - 0.25 * one.temper.sink),
        seed: seedOf(self.key, room.seed),
        faces: present.map(({ face }) => seenBy(one.lodger, face)),
        visitor: seenBy(one.lodger, room.eye),
        steady: restPose(figure),
        lying: this.lyingOf(who, rig),
      };
    });
  }

  /** What somebody does: what their act says, or else what they hold. */
  private actFor(who: number, rig: Rig): Act {
    const { present } = this.company;
    const { lodger } = present[who]!;
    switch (lodger.act?.kind) {
      case 'beside':
        return this.watchOver(who);
      case 'nestled':
        return nestling(seenBy(lodger, present[lodger.act.against]!.lodger.at));
      case 'playing':
        return playing;
      default:
        return actOf(rig);
    }
  }

  /** What a bed and whoever sits beside it make of somebody, or null for those who are up. */
  private lyingOf(who: number, rig: Rig): Resident['lying'] {
    const { present, room } = this.company;
    const { lodger, temper } = present[who]!;
    const { act, self, scale: size } = lodger;
    if (!liesDown(act)) return null;
    const carer = present.findIndex(
      ({ lodger: { act: other } }) => other?.kind === 'beside' && other.whom === who,
    );
    const aside = carer < 0 ? 0 : seenBy(lodger, present[carer]!.lodger.at)[0];
    return {
      ...{ rig, temper, act, carer, seed: seedOf(self.key, room.seed), morale: self.morale },
      bed: bedFor(act.bed, size),
      watched: aside === 0 ? 0 : aside > 0 ? 1 : -1,
    };
  }

  /** The act of whoever sits beside a bed. It asks for the one in it at every moment. */
  private watchOver(who: number): Act {
    return watching((time) => this.wardFor(who, time));
  }

  private wardFor(who: number, time: number): Ward {
    const { lodger, temper } = this.residents[who]!.present;
    const { act } = lodger;
    const whom = act?.kind === 'beside' ? act.whom : who;
    const { rig, lying, present } = this.residents[whom]!;
    if (!lying)
      return { arm: [0, 0.6, 0.6], along: [1, 0, 0], brow: [0.2, 0.7, 0.6], out: [0, 1, 0] };
    const { arm, brow } = vigilAt(temper, this.residents[who]!.seed, time);
    const { pose } = lieAt(lying, time, { arm, brow });
    const ward = wardOf(rig.figure, skeletonOf(rig, pose), lying.watched < 0 ? 'R' : 'L');
    const here = (place: V3): V3 => seenBy(lodger, inRoom(present.lodger, place));
    const from = here([0, 0, 0]);
    const way = (direction: V3): V3 => unit(sub(here(direction), from));
    return {
      arm: here(ward.arm),
      along: way(ward.along),
      brow: here(ward.brow),
      out: way(ward.out),
    };
  }

  private careFor({ carer }: { carer: number }, time: number): Care {
    if (carer < 0) return NO_CARE;
    const { present, seed } = this.residents[carer]!;
    return vigilAt(present.temper, seed, time);
  }

  /** Somebody in bed at a moment, or null for those who are up. */
  private laid(who: number, time: number): Laid | null {
    const { lying } = this.residents[who]!;
    return lying && lieAt(lying, time, this.careFor(lying, time));
  }

  /**
   * Writes the bones of the blanket over somebody in bed: `COVER_BONES` times three rows of four
   * numbers, for the mesh of `src/objects/cover` at the place and heading of the bed. Returns whether
   * there is a blanket at all.
   */
  cover(who: number, seconds: number, out: Float32Array, offset = 0): boolean {
    const { rig, present } = this.residents[who]!;
    const { act, scale: size } = present.lodger;
    const laid = this.laid(who, seconds);
    if (!laid || !liesDown(act)) return false;
    const { gravity } = this.company.room.world;
    const bones = skeletonOf(rig, laid.pose);
    writeCover(rig.figure, bones, laid, { bed: act.bed, gravity, size }, out, offset);
    return true;
  }

  get size(): number {
    return this.residents.length;
  }

  /** The pose of one person at a moment. */
  pose(who: number, seconds: number): LifePose {
    return this.laid(who, seconds)?.pose ?? this.compose(who, seconds).pose;
  }

  /**
   * Writes the bones of one person: `BONE_COUNT` times three rows of four numbers, each the motion
   * since the pose that its mesh is made in, in the space of the figure.
   */
  bones(who: number, seconds: number, out: Float32Array, offset = 0): Skeleton {
    return writeBones(this.residents[who]!.rig, this.pose(who, seconds), out, offset);
  }

  /** The bones of everybody, one after the other. */
  at(seconds: number, out = new Float32Array(this.size * BONE_COUNT * BONE_NUMBERS)): Float32Array {
    this.residents.forEach((_, who) =>
      this.bones(who, seconds, out, who * BONE_COUNT * BONE_NUMBERS),
    );
    return out;
  }

  /** Who touches whom at a moment, if anybody does. */
  touching(seconds: number): Touch | null {
    return touchAt(this.company, this.bonds, seconds);
  }

  /** 0 while somebody sits, 1 while they stand beside their seat. */
  upright(who: number, seconds: number): number {
    return this.residents[who]!.rig.figure.seated ? this.seat(who, seconds).up : 1;
  }

  /** Where the wind comes from, high up on the wall. */
  private towardWind(who: number): Sight {
    const { world } = this.company.room;
    const { lodger } = this.residents[who]!.present;
    const [x, z] = [-3 * Math.sin(world.windHeading), -3 * Math.cos(world.windHeading)];
    const wall = sightOf(seenBy(lodger, [x, 2.5, z]));
    // Those who have it behind them look up at the roof.
    return wall.work ? sightOf([0.6, 2.7, 1.6]) : wall;
  }

  /** Whoever a child gets closer to in a storm: the nearest one who is not a child. */
  private shelter(who: number): V3 | null {
    const { present, faces } = this.residents[who]!;
    if (!present.lodger.figure.build.includes('child')) return null;
    let nearest: V3 | null = null;
    faces.forEach((face, other) => {
      if (this.residents[other]!.rig.figure.build.includes('child')) return;
      if (!nearest || Math.hypot(face[0], face[2]) < Math.hypot(nearest[0], nearest[2]))
        nearest = face;
    });
    return nearest;
  }

  /** Side to which somebody turns away from the one they do not speak to, or 0. */
  private aloofOf(who: number): -1 | 0 | 1 {
    const { present, faces, visitor } = this.residents[who]!;
    const { act } = present.lodger;
    return act?.kind === 'apart' ? awayFrom(faces[act.from]!, visitor) : 0;
  }

  /**
   * Eyes of somebody who avoids another one: at the cup, past them, or at the table edge, and quickly
   * at their face while they look elsewhere.
   */
  private aloofSight(who: number, from: number, index: number, part: 0 | 1, time: number): Sight {
    const { seed, visitor } = this.residents[who]!;
    const { room } = this.company;
    const up = looksUp(room.seed ^ Math.min(who, from), index, part);
    if (up >= 0 && (up === 0) === who < from)
      return { ...sightOf(this.faceOf(who, from, time)), shy: true };
    const roll = chance(seed ^ 0x721, index * 2 + part);
    if (roll < 0.42) return AT_WORK;
    const side = this.aloofOf(who);
    // Out past the visitor, or down at nothing on the floor of the room.
    return roll < 0.78
      ? sightOf([visitor[0] + 1.8 * side, visitor[1] - 0.3, visitor[2]])
      : sightOf([1.5 * side, 0.3, 1.1]);
  }

  private isTouched(who: number, time: number): boolean {
    const bond = this.touching(time)?.bond;
    return bond?.giver === who || bond?.receiver === who;
  }

  private seat(who: number, time: number): Seat {
    const { rig, present, seed } = this.residents[who]!;
    // Whoever watches, sleeps, or keeps their silence stays where they are, and so does an arm around
    // a child.
    if (present.lodger.act || touchAt(this.company, [], time)?.bond.giver === who) return SEATED;
    const touchedAt = (at: number): boolean => this.isTouched(who, at);
    const { tableMeters, restless = 1 } = this.company.room;
    const hasTable = tableMeters !== undefined;
    const { temper } = present;
    return seatAt({ figure: rig.figure, temper, seed, time, hasTable, restless, touchedAt });
  }

  /** The face of somebody, in the space of another one, also while they get up. */
  private faceOf(who: number, other: number, time: number): V3 {
    const face = this.residents[who]!.faces[other]!;
    const { figure, act, scale: size } = this.residents[other]!.present.lodger;
    if (!figure.seated || act) return face;
    const higher = standingPlace(figure).hips[1] - figure.pelvis[1];
    return add(face, [0, (higher * size * this.seat(other, time).up) / this.sizeOf(who), 0]);
  }
  private readonly sizeOf = (who: number): number => this.residents[who]!.present.lodger.scale;

  /** Drops that fall from a can at a moment, three numbers each, in the space of the figure. */
  drops(who: number, seconds: number, count = 24, fallMeters = 0.28, out: number[] = []): number[] {
    const { rig } = this.residents[who]!;
    if (rig.figure.things[0]?.name !== 'can') return [];
    const { moment, pose } = this.compose(who, seconds);
    const now = pose.hands.R;
    return dropsOf(moment, { rest: rig.rest.handR, now }, count, fallMeters, out);
  }

  /** Trunk, head, and legs at a moment. Hands are not placed yet. */
  private body(who: number, time: number): Standing {
    const { company, residents } = this;
    const { rig, act, present, hop, seed, steady } = residents[who]!;
    const { temper } = present;
    const { figure } = rig;
    const turn = turnAt(company, time);
    const late = 0.3 * chance(seed, 0x2f1);
    const gust = company.gale.at(time, late);
    const laugh = laughOf(company, turn, who, time) * (1 - gust.share);
    const voice = voiceOf(turn, who, time) * (1 - laugh) * (1 - 0.9 * gust.share);
    const look = this.lookAt(who, time);
    // Shivering comes in bursts: muscles tense up together, tremble, and let go.
    const burst = temper.chill * Math.max(0, wander(time * 0.38, seed ^ 5)) ** 0.6;
    const shiver = 0.3 * temper.chill + 0.7 * burst;
    const jolt = temper.tremor + 0.0028 * shiver;
    const beat = time * (shiver > 0.05 ? 13 : 9);
    const moment: Moment = {
      rig,
      figure,
      rest: rig.rest,
      temper,
      hop,
      room: company.room,
      seed,
      time,
      turn,
      who,
      voice,
      laugh,
      speaksAt: (at) => turnAt(company, at).speaker === who,
      seat: this.seat(who, time),
      touchedAt: (at) => this.isTouched(who, at),
      toward: turn.speaker === who ? this.faceOf(who, turn.listener, time) : [0, 1, 3],
      away: look.headShare,
      gust,
      startledAt: (at) => company.gale.at(at, late).share > 0.12,
      aloof: this.aloofOf(who),
      shake: [
        jolt * wander(beat, seed ^ 1),
        jolt * wander(beat + 0.4, seed ^ 2),
        jolt * wander(beat + 0.7, seed ^ 3),
      ],
    };

    const draft: Draft = {
      pelvis: [0, 0, 0],
      pelvisTurn: [0, 0, 0],
      chestTurn: [0, 0, 0],
      spine: 0,
      headTurn: [0, 0, 0],
      shrug: 0,
      round: 0,
      hop: 0,
      feet: { L: PLANTED, R: PLANTED },
      free: 1,
      lids: 0,
      jaw: 0,
    };
    carriage(moment, draft);
    if (figure.seated) {
      seatedHips(moment, draft);
      rising(moment, draft);
      seatedFeet(moment, draft);
    } else {
      standing(moment, draft);
      standingFeet(moment, draft);
    }
    const breath = breathing(moment, draft);
    listening(moment, draft);
    startled(moment, draft, this.shelter(who), company.gale.tension);
    const nod = nodding(moment, draft) * (1 - gust.share);
    // Hands that work stop at a gust, and catch up afterwards. What flies or falls cannot.
    const acting = act.waits ? { ...moment, time: time - gust.behind } : moment;
    act.move(acting, draft);
    if (moment.aloof !== 0) turnedAway(moment, draft, moment.aloof);
    const touch = touchAt(company, this.bonds, time);
    if (touch) leanTogether(moment, company, touch, draft);
    draft.chestTurn[0] += jolt * 1.6 * wander(beat * 0.8, seed ^ 4);
    draft.headTurn[1] += jolt * 3 * wander(beat * 0.9, seed ^ 6);
    draft.shrug += 0.0035 * burst * figure.sizes.limb * Math.sin(time * Math.PI * 2 * 9.3);
    draft.jaw += 0.5 * burst * burst * (0.5 + 0.5 * Math.sin(time * Math.PI * 2 * 8.1));

    // The head goes first, and the chest follows late. The old turn with the whole trunk instead of
    // the neck, and so does everybody under a great weight.
    const stiff = clamp(temper.old + 0.5 * temper.load, 0, 1);
    const free = clamp(draft.free * (1 - nod), 0, 1);
    const follows = (figure.seated ? 0.4 : 0.46) * (1 + 0.45 * stiff);
    const lean = (share: number): number =>
      clamp(mix(look.from.yaw, look.to.yaw, share), -1.4, 1.4) * free;
    // An arm around a child that sleeps keeps the trunk where it is.
    const held = touch?.bond.nest ? 0.2 : 1;
    draft.chestTurn[1] += lean(look.chestShare) * follows * held;
    draft.pelvisTurn[1] += lean(look.chestShare) * follows * held * (figure.seated ? 0.16 : 0.42);

    // Years, weight, and weariness add up, but a back only bends so far.
    const bow = (value: number, most: number): number => {
      const over = value - 0.6 * most;
      return over <= 0 ? value : 0.6 * most + 0.4 * most * Math.tanh(over / (0.4 * most));
    };
    // A table that holds the forearms holds the trunk as well.
    const isHeld = figure.seated && company.room.tableMeters !== undefined;
    draft.chestTurn[0] =
      bow(figure.chestTurn[0] + draft.chestTurn[0] - moment.seat.lean, isHeld ? 0.36 : 0.68) -
      figure.chestTurn[0] +
      moment.seat.lean;
    draft.spine = bow(draft.spine, isHeld ? 0.42 : 0.62);
    const pose: LifePose = {
      ...steady,
      pelvis: add(figure.pelvis, draft.pelvis),
      pelvisTurn: add(figure.pelvisTurn, draft.pelvisTurn),
      chestTurn: add(figure.chestTurn, draft.chestTurn),
      spine: draft.spine,
      shrug: figure.shrug + draft.shrug,
      round: draft.round,
      breath,
      hands: { ...steady.hands },
      poles: { ...steady.poles },
      fingers: { L: 0, R: 0 },
    };
    placeLegs(rig, draft, pose);
    if (present.lodger.act?.kind === 'playing') onFloor(moment, pose);

    const work: V3 = add(figure.headTurn, [
      draft.headTurn[0] + 0.55 * draft.chestTurn[0] + 0.45 * draft.spine,
      draft.headTurn[1] + 0.6 * draft.chestTurn[1],
      draft.headTurn[2] + 0.5 * draft.chestTurn[2],
    ]);
    const headOf = ({ work: works, yaw, pitch, shy }: Sight): V3 =>
      works
        ? work
        : shy
          ? // The eyes go first, and the head only half the way.
            [mix(work[0], pitch, 0.45), mix(work[1], clamp(yaw, -1.3, 1.3), 0.5), work[2]]
          : [
              pitch * 0.8 + 0.03 + draft.headTurn[0] * 0.75 + 0.18 * draft.spine,
              clamp(yaw * 0.85, -1.2, 1.2) + draft.headTurn[1] * 0.4,
              -0.05 * yaw + draft.headTurn[2] * 0.9 + 0.3 * draft.chestTurn[2],
            ];
    const glance = mix3(headOf(look.from), headOf(look.to), look.headShare01);
    // At a gust everybody looks at the wall that it hits.
    const heard = this.towardWind(who);
    const wary = ease(gust.share * 2.5) * (1 - 0.5 * nod);
    pose.headTurn = mix3(mix3(work, glance, free), headOf(heard), 0.75 * wary);
    const { upper, chest: waist } = trunkOf(figure, pose);
    // A neck turns only so far against the chest, and less with the years.
    const most = 0.92 - 0.42 * stiff;
    const over = pose.headTurn[1] - pose.chestTurn[1];
    pose.headTurn = [
      bow(pose.headTurn[0], 0.92),
      pose.chestTurn[1] + most * Math.tanh(over / most),
      pose.headTurn[2],
    ];

    const head: Frame = { p: napeOf(figure, upper), q: turnOf(...pose.headTurn) };
    const moved = motion(rig.rest.upper, upper);
    this.face(moment, draft, pose, { head, work, look, free, heard, wary });
    pose.jaw = clamp(draft.jaw + speech(moment), 0, 1) * 0.15;
    const shoulders = {
      L: shoulderOf(figure, upper, 'L', pose),
      R: shoulderOf(figure, upper, 'R', pose),
    };
    return { moment: acting, pose, trunk: { chest: upper, head, moved, waist, shoulders }, touch };
  }

  compose(who: number, time: number): Standing {
    const whole = this.body(who, time);
    const { moment, pose, trunk, touch } = whole;
    this.residents[who]!.act.hold(moment, trunk, pose);
    if (touch?.bond.giver === who && touch.bond.side) {
      const { side } = touch.bond;
      const { receiver, on } = touch.bond;
      const theirs = this.compose(receiver, time);
      const { figure, rest: still } = this.residents[receiver]!.rig;
      const joint = pulledShoulder(figure, still, theirs.trunk.chest, on, theirs.pose);
      const rest = handOnShoulder(moment, this.company, touch, trunk, joint, theirs.trunk);
      const way = byWay(moment, trunk, side, pose.hands[side], rest.hand, touch.share);
      // Up and over, so that the hand comes down on the shoulder instead of sliding onto it.
      const arc = 0.13 * Math.sin(Math.PI * touch.share);
      pose.hands[side] = { p: add(way.p, [0, arc, 0]), q: way.q };
      pose.poles[side] = mix3(pose.poles[side], rest.pole, touch.share);
      pose.fingers[side] = mix(pose.fingers[side], rest.fingers, touch.share);
      // A wrist bends only so far. Where it ends the arm gives way, so that the palm still lies flat.
      const palm = scale(PALM, moment.figure.sizes.hand);
      const { p, q } = pose.hands[side];
      const wanted = outOf({ p, q }, palm);
      for (let i = 0; i < 2; i += 1) {
        const real = outOf(skeletonOf(this.residents[who]!.rig, pose)[`hand${side}`], palm);
        const gap = scale(sub(wanted, real), touch.share);
        pose.hands[side] = { p: add(pose.hands[side].p, gap), q };
      }
    }
    return whole;
  }

  /**
   * Eyes, lids, and brows. An eye keeps to what it looks at while the head is still on its way, and
   * turns back in the head as that arrives.
   */
  private face(
    { figure, temper, time, seed, voice }: Moment,
    draft: Draft,
    pose: LifePose,
    { head, work, look, free, heard, wary }: Gaze,
  ): void {
    const [side, up] = figure.gaze;
    const restYaw = Math.atan2(side, 1);
    const restPitch = Math.atan2(up, Math.hypot(side, 1));
    const eyes = outOf(head, scale([0, figure.eye[1], figure.eye[2]], figure.sizes.head));
    const directionOf = ({ work: works, point }: Sight): V3 =>
      works ? rotate(turnOf(...work), unit([side, up, 1])) : unit(sub(point, eyes));
    const seen = mix3(directionOf(look.from), directionOf(look.to), look.eyeShare * free);
    const wanted = unit(mix3(seen, directionOf(heard), wary));
    const [x, y, z] = rotate(back(head.q), wanted);
    // Small jumps, for no eye is ever still.
    const jump = slotAt(time, 0.55, seed ^ 0x91);
    const small = (salt: number): number => (chance(seed ^ salt, jump.index) - 0.5) * 0.05;
    const yaw = clamp(Math.atan2(x, Math.max(0.15, z)) - restYaw + small(0x92), -0.62, 0.62);
    const pitch = clamp(Math.asin(clamp(y, -1, 1)) - restPitch + small(0x93), -0.45, 0.4);
    pose.eyes = { L: [yaw, pitch], R: [yaw, pitch] };

    const slowly = 0.21 * (1 + 0.9 * temper.tired + 0.3 * temper.old);
    const blink = slotAt(time, 3.6 * (1 - 0.3 * temper.tired), seed ^ 0x94);
    const shut = (since: number): number => during(since, 0, slowly, slowly * 0.36, slowly * 0.6);
    const closed = Math.max(shut(blink.into), look.wide ? shut(look.since + 0.02) : 0);
    // A lid goes along with the eye when it looks down.
    const heavy = 0.3 * temper.tired + 0.06 * temper.old + draft.lids;
    const base = clamp(heavy - (0.75 * pitch) / figure.lid, -0.25, 0.94);
    pose.lids = mix(base, 1, closed);
    pose.brows =
      0.0022 * voice * wander(time * 1.4, seed ^ 0x95) +
      0.002 * look.headShare * (1 - temper.tired) -
      0.0012 * temper.tired;
  }

  /** What somebody looks at, and how far eyes, head, and chest have come on the way there. */
  private lookAt(who: number, time: number): Look {
    const { company, residents } = this;
    const { temper } = residents[who]!.present;
    const now = turnAt(company, time);
    const glance = this.glance(who, now, time);
    const { from, to, start, seconds } = glance;
    /** A turn of the head ends before the next one begins. */
    const timely = (delay: number, wanted: number): number =>
      ease((time - start - delay) / Math.max(0.05, Math.min(wanted, seconds - delay)));
    const since = time - start;
    const wide = Math.abs(from.yaw - to.yaw) + Math.abs(from.pitch - to.pitch) > 0.35;
    const slow = 0.55 + 0.45 * temper.slow;
    const headShare01 = timely(0.06, 0.55 * slow * (1 + 0.25 * temper.load));
    return {
      from,
      to,
      since,
      wide,
      eyeShare: ease(since / 0.09),
      headShare01,
      chestShare: timely(0.2, 1.05 * slow),
      headShare: mix(from.work ? 0 : 1, to.work ? 0 : 1, headShare01),
    };
  }

  /** The last thing looked at, the next one, and when the eyes left for it. */
  private glance(
    who: number,
    now: Turn,
    time: number,
  ): { from: Sight; to: Sight; start: number; seconds: number } {
    const { company, residents } = this;
    const { seed, present } = residents[who]!;
    const slow = 0.7 + 0.3 * present.temper.slow;
    const late = 0.05;
    const first = (turn: Turn): number =>
      turn.speaker === who
        ? turn.start + late
        : turn.start +
          Math.min(0.32 * turn.seconds, (0.3 + 0.5 * chance(seed ^ 0xa1, turn.index)) * slow);
    const second = (turn: Turn): number =>
      turn.start + turn.seconds * (0.56 + 0.22 * chance(seed ^ 0xa2, turn.index));
    const sight = (turn: Turn, part: 0 | 1): Sight => this.sight(who, turn, part, time);
    const [early, middle] = [first(now), second(now)];
    if (time >= middle) {
      const seconds = now.start + now.seconds + late - middle;
      return { from: sight(now, 0), to: sight(now, 1), start: middle, seconds };
    }
    const last = turnAt(company, now.start - 0.001);
    if (time >= early)
      return { from: sight(last, 1), to: sight(now, 0), start: early, seconds: middle - early };
    const start = second(last);
    return { from: sight(last, 0), to: sight(last, 1), start, seconds: now.start + late - start };
  }

  /** Eyes beside a sickbed: on the face in the pillow, on the own hands, or on nothing. */
  private watchfulSight(who: number, whom: number, index: number): Sight {
    const { seed, faces, present } = this.residents[who]!;
    const roll = chance(seed ^ 0x621, index);
    if (roll < 0.68 - 0.2 * present.temper.tired) return sightOf(faces[whom]!);
    // Down between the feet.
    return sightOf([(chance(seed ^ 0x622, index) - 0.5) * 0.5, 0.05, 0.75]);
  }

  private sight(who: number, turn: Turn, part: 0 | 1, time: number): Sight {
    const { company, residents } = this;
    const { seed, visitor, rig, present } = residents[who]!;
    const { act } = present.lodger;
    if (act?.kind === 'apart') return this.aloofSight(who, act.from, turn.index, part, time);
    if (act?.kind === 'beside') return this.watchfulSight(who, act.whom, turn.index * 2 + part);
    if (act?.kind === 'playing' && chance(seed ^ 0x841, turn.index * 2 + part) < 0.8)
      return sightOf(toyAt({ temper: present.temper, seed, time, figure: rig.figure }));
    const face = (other: number): Sight => sightOf(this.faceOf(who, other, time));
    const { temper } = present;
    const { doing } = rig.figure;
    const index = turn.index * 2 + part;
    const roll = (salt: number): number => chance(seed ^ salt, index);
    // Whoever is touched looks up at who it is, and often the other one looks back.
    const touch = touchAt(company, this.bonds, turn.start + turn.seconds * (part ? 0.8 : 0.35));
    if (touch && touch.share > 0.3 && [touch.bond.giver, touch.bond.receiver].includes(who)) {
      const { giver, receiver } = touch.bond;
      if (roll(0xb9) < (touch.bond.nest ? 0.3 : 0.5)) return face(who === giver ? receiver : giver);
    }
    // Now and then one of them feels watched, and looks out at us.
    const chosen = Math.floor(chance(company.room.seed ^ 0xb1, turn.index) * residents.length);
    if (part === 1 && chosen === who && chance(company.room.seed ^ 0xb2, turn.index) < 0.2)
      return sightOf(visitor);
    const busy = doing === 'book' ? 0.4 : doing === 'talking' || doing === 'cup' ? 0 : 0.28;
    if (turn.speaker >= 0) {
      if (turn.speaker === who) {
        // Whoever speaks looks away to think, and back to be answered.
        const meets = part === 1 ? 0.8 : 0.5;
        if (roll(0xb3) < meets - busy * 0.5) return face(turn.listener);
      } else {
        const asked = turn.listener === who ? 0.95 : 0.75;
        const heed = asked * (1 - 0.45 * temper.tired) * (1 - busy) * (part === 1 ? 0.85 : 1);
        if (roll(0xb4) < heed) return face(turn.speaker);
      }
    }
    // Into the mug, or down at what the hands hold.
    const [thing] = rig.figure.things;
    if (doing === 'cup' && thing && roll(0xb8) < 0.3)
      return sightOf(add(thing.at, [0, -0.12, 0.02]));
    const tied = doing === 'talking' ? 0.3 : doing === 'cup' ? 0.25 : doing === 'cold' ? 0.6 : 0.82;
    if (roll(0xb5) < tied + 0.2 * temper.tired) return AT_WORK;
    // Out into the open, somewhere beside the visitor.
    const [x, y, z] = visitor;
    return sightOf([
      x + (roll(0xb6) - 0.5) * 5,
      y + (roll(0xb7) - 0.62) * 1.6 - 0.5 * temper.low,
      z,
    ]);
  }
}

/** Those who are asleep, ill, or keep silent do not begin to talk. */
const SILENT_ACTS: ReadonlySet<string | undefined> = new Set([
  'asleep',
  'ill',
  'nestled',
  'beside',
]);

export const seedOf = (key: number, room: number): number =>
  Math.imul(key + 1, 0x9e3779b1) ^ Math.imul(room + 3, 0x5bd1e995);

/** Face of a child on the floor, for legs of ordinary length. */
const ON_FLOOR: V3 = [0, 0.72, 0.25];

/** Where the face of somebody in a bed is, in their own space. */
const facePlace = (bed: Bed, size: number): V3 =>
  scale([0, bed.topMeters + 0.2, 0.22 - bed.longMeters / 2], 1 / size);

interface Sight {
  /** True for the sculpted gaze, which goes along with the hands. */
  work: boolean;
  /** Set for a look that is not meant to be noticed. */
  shy?: boolean;
  point: V3;
  yaw: number;
  pitch: number;
}
const AT_WORK: Sight = { work: true, point: [0, 0, 1], yaw: 0, pitch: 0 };

function sightOf(point: V3): Sight {
  const yaw = Math.atan2(point[0], point[2]);
  // Nobody turns around for a glance.
  if (Math.abs(yaw) > 1.95) return AT_WORK;
  const pitch = -Math.atan2(point[1] - 1.35, Math.hypot(point[0], point[2]));
  return { work: false, point, yaw, pitch: clamp(pitch, -0.6, 0.7) };
}

interface Gaze {
  head: Frame;
  work: V3;
  look: Look;
  free: number;
  /** The wall that a gust hits, and how much of the gaze it draws. */
  heard: Sight;
  wary: number;
}

interface Look {
  from: Sight;
  to: Sight;
  since: number;
  wide: boolean;
  eyeShare: number;
  /** Way of the head from one thing to the next. */
  headShare01: number;
  chestShare: number;
  /** 0 at the work, 1 turned to something else. */
  headShare: number;
}
