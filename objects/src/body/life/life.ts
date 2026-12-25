/** One person at home, at one moment. */

import { cuddling, flying, freezing, stanceAt, talking } from './company.ts';
import {
  BONE_COUNT,
  BONE_NUMBERS,
  type LifePose,
  restPose,
  type Rig,
  rigOf,
  type Side,
  SIDES,
  signOf,
  type Skeleton,
  trunkOf,
  napeOf,
  writeBones,
} from './figure.ts';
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
import type { Act, Draft, Moment } from './moment.ts';
import {
  chattiness,
  type Company,
  companyIn,
  inRoom,
  type LifeRoom,
  type Lodger,
  type Present,
  seenBy,
  turnAt,
  type Turn,
  voiceOf,
} from './room.ts';
import { book, mug } from './table.ts';
import { type Hop, hopOf, temperOf } from './temper.ts';
import { chance, during, ease, slotAt, wander } from './time.ts';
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
}

/** Everybody in one room. Build it once and ask it for any moment. */
export class Household {
  readonly company: Company;
  private readonly residents: readonly Resident[];

  constructor(room: LifeRoom, lodgers: readonly Lodger[]) {
    const present = lodgers.map((lodger): Present => {
      const { figure, self } = lodger;
      const temper = temperOf(self, room.world, room.celsius);
      const { chest } = trunkOf(figure, figure);
      const head = napeOf(figure, chest);
      const face = add(head, scale([0, 0.05, 0.06], figure.sizes.head));
      return { lodger, temper, face: inRoom(lodger, face), chatty: chattiness(figure, temper) };
    });
    this.company = companyIn(room, present);
    this.residents = present.map((one): Resident => {
      const { figure, self } = one.lodger;
      const rig = rigOf(figure);
      const legs = figure.sizes.thigh + figure.sizes.shin;
      return {
        rig,
        act: actOf(rig),
        present: one,
        hop: hopOf(legs, one.temper, 1 - 0.25 * one.temper.tired),
        seed: Math.imul(self.key + 1, 0x9e3779b1) ^ Math.imul(room.seed + 3, 0x5bd1e995),
        faces: present.map(({ face }) => seenBy(one.lodger, face)),
        visitor: seenBy(one.lodger, room.eye),
        steady: restPose(figure),
      };
    });
  }

  get size(): number {
    return this.residents.length;
  }

  /** The pose of one person at a moment. */
  pose(who: number, seconds: number): LifePose {
    return this.compose(who, seconds).pose;
  }

  /**
   * Writes the bones of one person: `BONE_COUNT` times three rows of four numbers, each the motion
   * since the sculpted pose, in the space of the figure.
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

  /** Drops that fall from a can at a moment, three numbers each, in the space of the figure. */
  drops(who: number, seconds: number, count = 24, fallMeters = 0.28, out: number[] = []): number[] {
    const { rig } = this.residents[who]!;
    if (rig.figure.things[0]?.name !== 'can') return [];
    const { moment, pose } = this.compose(who, seconds);
    const now = pose.hands.R;
    return dropsOf(moment, { rest: rig.rest.handR, now }, count, fallMeters, out);
  }

  private compose(who: number, time: number): { moment: Moment; pose: LifePose } {
    const { company, residents } = this;
    const { rig, act, present, hop, seed, faces, steady } = residents[who]!;
    const { temper } = present;
    const { figure } = rig;
    const turn = turnAt(company, time);
    const voice = voiceOf(turn, who, time);
    const look = this.lookAt(who, time);
    const shiver = temper.chill * (0.45 + 0.55 * Math.max(0, wander(time * 0.45, seed ^ 5)));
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
      speaksAt: (at) => turnAt(company, at).speaker === who,
      toward: turn.speaker === who ? faces[turn.listener]! : [0, 1, 3],
      away: look.headShare,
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
      headTurn: [0, 0, 0],
      shrug: 0,
      hop: 0,
      feet: { L: [0, 0], R: [0, 0] },
      free: 1,
      lids: 0,
      jaw: 0,
    };
    carriage(moment, draft);
    if (figure.seated) seatedRest(moment, draft);
    else standing(moment, draft);
    const breath = breathing(moment, draft);
    listening(moment, draft);
    const nod = nodding(moment, draft);
    act.move(moment, draft);
    draft.chestTurn[0] += jolt * 1.6 * wander(beat * 0.8, seed ^ 4);
    draft.headTurn[1] += jolt * 3 * wander(beat * 0.9, seed ^ 6);

    // The head goes first, the chest follows late and only a little, and the hips hardly at all.
    const free = clamp(draft.free * (1 - nod), 0, 1);
    const reachOf = (figure.seated ? 0.16 : 0.26) * (1 - 0.4 * Math.min(1, temper.load));
    const lean = (share: number): number =>
      clamp(mix(look.from.yaw, look.to.yaw, share), -1.5, 1.5) * free;
    draft.chestTurn[1] += lean(look.chestShare) * reachOf;
    if (!figure.seated) draft.pelvisTurn[1] += lean(look.chestShare) * reachOf * 0.4;

    const pose: LifePose = {
      ...steady,
      pelvis: add(figure.pelvis, draft.pelvis),
      pelvisTurn: add(figure.pelvisTurn, draft.pelvisTurn),
      chestTurn: add(figure.chestTurn, draft.chestTurn),
      shrug: figure.shrug + draft.shrug,
      breath,
      hands: { ...steady.hands },
      fingers: { L: 0, R: 0 },
    };
    if (!figure.seated) feet(rig, draft, pose);

    const work: V3 = add(figure.headTurn, [
      draft.headTurn[0] + 0.55 * draft.chestTurn[0],
      draft.headTurn[1] + 0.6 * draft.chestTurn[1],
      draft.headTurn[2] + 0.5 * draft.chestTurn[2],
    ]);
    const headOf = ({ work: works, yaw, pitch }: Sight): V3 =>
      works
        ? work
        : [
            pitch * 0.8 + 0.03 + draft.headTurn[0] * 0.6,
            clamp(yaw * 0.82, -1.25, 1.25) + draft.headTurn[1] * 0.4,
            -0.05 * yaw + draft.headTurn[2] * 0.8,
          ];
    const glance = mix3(headOf(look.from), headOf(look.to), look.headShare01);
    pose.headTurn = mix3(work, glance, free);
    const { chest } = trunkOf(figure, pose);
    // A neck turns only so far against the chest.
    const over = pose.headTurn[1] - pose.chestTurn[1];
    pose.headTurn = [
      pose.headTurn[0],
      pose.chestTurn[1] + 1.15 * Math.tanh(over / 1.15),
      pose.headTurn[2],
    ];

    const head: Frame = { p: napeOf(figure, chest), q: turnOf(...pose.headTurn) };
    const moved = motion(rig.rest.chest, chest);
    act.hold(moment, { chest, head, moved }, pose);

    this.face(moment, draft, pose, { head, work, look, free });
    pose.jaw = clamp(draft.jaw + speech(moment), 0, 1) * 0.15;
    return { moment, pose };
  }

  /**
   * Eyes, lids, and brows. An eye keeps to what it looks at while the head is still on its way, and
   * turns back in the head as that arrives.
   */
  private face(
    { figure, temper, time, seed, voice }: Moment,
    draft: Draft,
    pose: LifePose,
    { head, work, look, free }: { head: Frame; work: V3; look: Look; free: number },
  ): void {
    const [side, up] = figure.gaze;
    const restYaw = Math.atan2(side, 1);
    const restPitch = Math.atan2(up, Math.hypot(side, 1));
    const eyes = outOf(head, scale([0, figure.eye[1], figure.eye[2]], figure.sizes.head));
    const directionOf = ({ work: works, point }: Sight): V3 =>
      works ? rotate(turnOf(...work), unit([side, up, 1])) : unit(sub(point, eyes));
    const wanted = unit(mix3(directionOf(look.from), directionOf(look.to), look.eyeShare * free));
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
    const sight = (turn: Turn, part: 0 | 1): Sight => this.sight(who, turn, part);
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

  private sight(who: number, turn: Turn, part: 0 | 1): Sight {
    const { company, residents } = this;
    const { seed, faces, visitor, rig, present } = residents[who]!;
    const { temper } = present;
    const { doing } = rig.figure;
    const index = turn.index * 2 + part;
    const roll = (salt: number): number => chance(seed ^ salt, index);
    // Now and then one of them feels watched, and looks out at us.
    const chosen = Math.floor(chance(company.room.seed ^ 0xb1, turn.index) * residents.length);
    if (part === 1 && chosen === who && chance(company.room.seed ^ 0xb2, turn.index) < 0.2)
      return sightOf(visitor);
    const busy = doing === 'book' ? 0.4 : doing === 'talking' || doing === 'cup' ? 0 : 0.28;
    if (turn.speaker >= 0) {
      if (turn.speaker === who) {
        // Whoever speaks looks away to think, and back to be answered.
        const meets = part === 1 ? 0.8 : 0.5;
        if (roll(0xb3) < meets - busy * 0.5) return sightOf(faces[turn.listener]!);
      } else {
        const asked = turn.listener === who ? 0.95 : 0.75;
        const heed = asked * (1 - 0.45 * temper.tired) * (1 - busy) * (part === 1 ? 0.85 : 1);
        if (roll(0xb4) < heed) return sightOf(faces[turn.speaker]!);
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

interface Sight {
  /** True for the sculpted gaze, which goes along with the hands. */
  work: boolean;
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

/** What years, weight, and weariness make of a posture, all day long. */
function carriage({ temper, figure }: Moment, draft: Draft): void {
  const { load, light, tired, old, low, chill, ease: used } = temper;
  // A light world lets even the weary sit up.
  const sunk =
    0.17 * tired * (1 - 0.6 * light) -
    0.09 * light +
    0.45 * Math.min(1, load) +
    0.04 * old +
    0.05 * low +
    0.05 * chill;
  draft.chestTurn[0] += sunk;
  // The head pokes forward to look ahead from a bent back, and hangs only in the weary.
  draft.headTurn[0] += -0.45 * sunk + 0.13 * tired + 0.05 * low + 0.05 * chill;
  draft.shrug +=
    (0.012 * chill + 0.01 * light - 0.03 * Math.min(1, load) - 0.006 * tired) * figure.sizes.limb;
  // Those who are new to a great weight stand with bent knees; those who grew up with it do not.
  if (!figure.seated) draft.pelvis[1] -= (0.012 * load * (1 - 0.6 * used) + 0.006 * tired) * 2;
}

/** Canvas gives way to the weight, and a tired back lets go. */
function seatedRest({ temper, time, seed }: Moment, draft: Draft): void {
  const { load, tired, slow } = temper;
  const deep = Math.min(1, load) * 0.012 + clamp(temper.gravity / 9.81 - 1, -0.6, 1) * 0.004;
  draft.pelvis[1] -= deep;
  draft.pelvisTurn[0] -= 0.1 * tired + 0.09 * Math.min(1, load);
  draft.chestTurn[0] += 0.05 * tired;
  // From time to time somebody sits differently.
  const slot = slotAt(time, 14 * slow, seed ^ 0x65);
  const at = (salt: number): number =>
    mix(
      chance(seed ^ salt, slot.index - 1) - 0.5,
      chance(seed ^ salt, slot.index) - 0.5,
      ease(slot.into / (1.5 * slow)),
    );
  draft.pelvisTurn[2] += 0.05 * at(0x66);
  draft.chestTurn[2] += 0.07 * at(0x67);
  draft.chestTurn[0] += 0.09 * at(0x68);
  draft.chestTurn[1] += 0.12 * at(0x69);
}

/**
 * Whoever stands is a pole that never quite stops falling. The taller it is and the lighter the
 * world, the slower it falls, and the slower it has to be caught.
 */
function standing(moment: Moment, draft: Draft): void {
  const { temper, figure, time, seed } = moment;
  const { limb, hipHalf, thigh, shin } = figure.sizes;
  const tall = 2 * (thigh + shin);
  const beat = 2.6 * Math.sqrt(tall / 1.6) * temper.fall;
  const unsure = 0.006 * (1 + 0.9 * temper.old + 0.8 * temper.tired + 0.7 * (1 - temper.ease));
  const swayX = unsure * wander(time / beat, seed ^ 0x64);
  const swayZ = unsure * 1.3 * wander(time / beat + 0.5, seed ^ 0x6a);
  draft.pelvis[0] += swayX;
  draft.pelvis[2] += swayZ;
  draft.chestTurn[0] += swayZ * 1.6;
  draft.chestTurn[2] -= swayX * 1.8;

  const { side } = stanceAt(moment);
  // From the sculpted leg over to the other one.
  const over = (side - 1) / 2;
  const lean = figure.pelvis[0];
  draft.pelvis[0] += over * lean * 2 + over * Math.sign(lean) * hipHalf * 0.22;
  draft.pelvisTurn[2] += over * figure.pelvisTurn[2] * 2;
  draft.chestTurn[2] += over * figure.chestTurn[2] * 2;
  draft.pelvis[1] -= 0.004 * limb * (1 - side * side);
}

/** Air goes in with the shoulders, and out by itself. */
function breathing({ temper, figure, time, seed, voice }: Moment, draft: Draft): number {
  const { load, tired, chill } = temper;
  const rate = (figure.sizes.shoulderHalf < 0.12 ? 21 : 14.5) * (1 + 0.3 * load + 0.2 * chill);
  const phase = (time * rate) / 60 + 0.45 * wander(time / 6.3, seed ^ 0x71) + chance(seed, 7);
  const share = phase - Math.floor(phase);
  const air = share < 0.4 ? ease(share / 0.4) : 1 - ease((share - 0.4) / 0.52);
  const sigh = slotAt(time, 34 - 14 * tired, seed ^ 0x72);
  const deep = (0.6 + 1.6 * tired) * during(sigh.into, 0, 4.2, 1.7, 1.6);
  const breath = (0.03 + 0.012 * load) * air * (1 - 0.5 * voice) + 0.026 * deep;
  draft.shrug += 0.13 * breath * figure.sizes.limb;
  draft.chestTurn[0] -= 0.45 * breath;
  draft.headTurn[0] += 0.12 * breath;
  return breath;
}

/** Beats of the head while speaking, and nods of whoever is listening. */
function listening(moment: Moment, draft: Draft): void {
  const { turn, who, voice, time, seed, temper } = moment;
  const lively = (1 - 0.5 * temper.tired) * (1 - 0.3 * temper.load);
  if (turn.speaker === who) {
    draft.headTurn[0] += 0.075 * voice * lively * wander(time * 2.1, seed ^ 0x81);
    draft.headTurn[1] += 0.07 * voice * lively * wander(time * 1.15, seed ^ 0x82);
    draft.headTurn[2] += 0.05 * voice * lively * wander(time * 0.85, seed ^ 0x83);
    return;
  }
  if (turn.speaker < 0) return;
  const heard = chance(seed ^ 0x84, turn.index);
  if (heard > (turn.listener === who ? 0.85 : 0.4)) return;
  // One nod in the middle, or two at the end.
  const at = turn.from + (turn.to - turn.from) * (heard < 0.4 ? 0.85 : 0.45);
  const quick = 0.42 * Math.sqrt(temper.slow);
  const nod = (from: number): number =>
    during(time, from, from + quick, quick * 0.45, quick * 0.55);
  const twice =
    heard < 0.4 && at + quick * 2 < turn.start + turn.seconds ? 0.6 * nod(at + quick) : 0;
  const fits = at + quick < turn.start + turn.seconds ? 1 : 0;
  draft.headTurn[0] += 0.13 * lively * fits * (nod(at) + twice);
}

/** The head of the exhausted sinks, and starts up again. Returns how far they are gone. */
function nodding({ temper, time, seed }: Moment, draft: Draft): number {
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
  draft.headTurn[0] += sleepy * (0.5 * gone - 0.09 * start);
  draft.headTurn[2] += sleepy * 0.12 * gone * (chance(seed ^ 0x88, slot.index) < 0.5 ? 1 : -1);
  draft.chestTurn[0] += sleepy * (0.06 * gone - 0.03 * start);
  draft.lids += sleepy * (0.9 * gone - 0.35 * start);
  return sleepy * gone;
}

/** Syllables: about five a second, never alike. */
function speech({ voice, time, seed, temper }: Moment): number {
  if (voice <= 0) return 0;
  const pace = 9.5 / Math.sqrt(temper.slow);
  const open = 0.5 + 0.5 * wander(time * pace, seed ^ 0x89);
  const word = 0.55 + 0.45 * wander(time * 1.7, seed ^ 0x8a);
  return voice * word * (0.15 + 0.85 * open);
}

/** Keeps the soles on the floor, and lowers the hips as far as the legs need. */
function feet({ figure }: Rig, draft: Draft, pose: LifePose): void {
  const { sizes, legs } = figure;
  const ankle = (side: Side): V3 => add(legs[side].ankle, [0, draft.feet[side][0], 0]);
  pose.ankles = { L: ankle('L'), R: ankle('R') };
  const toes = (side: Side): readonly [number, number] => [
    legs[side].yaw,
    legs[side].pitch + draft.feet[side][1],
  ];
  pose.feet = { L: toes('L'), R: toes('R') };
  const tilt = turnOf(...pose.pelvisTurn);
  const reach = (sizes.thigh + sizes.shin) * 0.9988;
  const [x, , z] = pose.pelvis;
  let y = pose.pelvis[1];
  for (const side of SIDES) {
    const hip = rotate(tilt, [signOf(side) * sizes.hipHalf, 0, 0]);
    const [ax, , az] = pose.ankles[side];
    // In a hop, hips and feet leave the ground together.
    const ay = pose.ankles[side][1] - Math.max(0, draft.hop);
    const [dx, dz] = [x + hip[0] - ax, z + hip[2] - az];
    y = Math.min(y, ay - hip[1] + Math.sqrt(Math.max(0, reach * reach - dx * dx - dz * dz)));
  }
  pose.pelvis = [x, y + draft.hop, z];
}
