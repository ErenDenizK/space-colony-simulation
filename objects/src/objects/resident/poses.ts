import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { RESIDENTS, type Resident } from '../../../../src/view/objects/people.ts';
import {
  type ArmPose,
  type Body,
  type LegPose,
  type Side,
  type Triple,
  type Trunk,
  trunkFrames,
} from './body';
import type { Outfit } from './clothes';
import { type Grip, holding } from './hands';
import type { Look } from './head';
import type { Thing } from './things';

/** Height of a stool in the house, and of the table next to it. */
export const SEAT_METERS = 0.45;
export const TABLE_METERS = 0.74;

export interface Scene {
  trunk: Trunk;
  arms: Record<Side, ArmPose>;
  legs: Record<Side, LegPose>;
  grips: Record<Side, Grip>;
  look: Look;
  outfit: Outfit;
  things: { thing: Thing; frame: Matrix4 }[];
}

const frameAt = (at: Vector3, turn: Triple = [0, 0, 0], size = 1): Matrix4 =>
  new Matrix4().compose(
    at,
    new Quaternion().setFromEuler(new Euler(...turn, 'YXZ')),
    new Vector3().setScalar(size),
  );

interface Stage {
  body: Body;
  /** Length of an arm next to that of a woman. */
  k: number;
  /** A place in the space of the chest, for arms of ordinary length. */
  near: (x: number, y: number, z: number) => Vector3;
}

const flat = (body: Body, x: number, z: number, yaw: number, knee: Triple): LegPose => ({
  ankle: [x, body.ankle, z],
  pole: knee,
  yaw,
  pitch: 0,
});

/** Weight on one leg, the other a little ahead. */
function standing(body: Body, side: 1 | -1 = -1): Record<Side, LegPose> {
  const h = body.hipHalf;
  const leg = (sign: 1 | -1): LegPose =>
    sign === side
      ? flat(body, sign * h * 0.95 + side * 0.012, -0.02, sign * 0.16, [sign * 0.12, 0, 1])
      : flat(body, sign * h * 1.3, 0.05 * body.limb, sign * 0.34, [sign * 0.3, 0, 1]);
  return { L: leg(1), R: leg(-1) };
}

const upright = (body: Body, side: 1 | -1, lean: number, bent = 0.016): Trunk => ({
  pelvis: [side * 0.02 * body.limb, body.thigh + body.shin + body.ankle - bent, 0],
  pelvisTurn: [0.02, 0, side * 0.055],
  chestTurn: [lean, 0, side * -0.035],
  headTurn: [0, 0, 0],
});

/** From this height of the hips over the knees on, a seat is so high that the feet hang. */
const OUT_OF_REACH = 0.12;

/**
 * A small child on a seat for grown people: far back on it, the shins hanging over the edge, and the
 * feet well above the floor.
 */
function dangling(
  body: Body,
  hip: number,
  lean: number,
): { trunk: Trunk; legs: Record<Side, LegPose> } {
  const leg = (sign: 1 | -1, ahead: number): LegPose => {
    const down = 0.012 + body.shin * Math.cos(ahead);
    const out = body.thigh * 0.985 + body.shin * Math.sin(ahead);
    return {
      ankle: [sign * body.hipHalf * 1.45, hip - down, out - 0.03],
      pole: [sign * 0.1, 1, 0.8],
      yaw: sign * 0.1,
      // Nothing holds the toes up.
      pitch: ahead - 0.3,
    };
  };
  return {
    trunk: {
      pelvis: [0, hip, -0.03],
      pelvisTurn: [-0.06 + lean * 0.4, 0, 0],
      chestTurn: [lean, 0, 0],
      headTurn: [0, 0, 0],
    },
    legs: { L: leg(1, 0.2), R: leg(-1, 0.04) },
  };
}

/** On a stool of canvas, which gives way a little. */
function sitting(body: Body, lean: number): { trunk: Trunk; legs: Record<Side, LegPose> } {
  const hip = SEAT_METERS - 0.02 + 0.078 * body.limb;
  const knee = body.shin + body.ankle;
  if (hip - knee > OUT_OF_REACH) return dangling(body, hip, lean);
  // A child sits forward, so that the toes reach the floor.
  const ahead = Math.sqrt(Math.max(0.05, (body.thigh * 0.985) ** 2 - (hip - knee) ** 2));
  const legs = {
    L: flat(body, body.hipHalf * 1.55, ahead + 0.035, 0.2, [0.12, 1, 0.6]),
    R: flat(body, -body.hipHalf * 1.4, ahead - 0.05, -0.16, [-0.12, 1, 0.6]),
  };
  return {
    trunk: {
      pelvis: [0, hip, -0.02],
      pelvisTurn: [-0.1 + lean * 0.4, 0, 0],
      chestTurn: [lean, 0, 0],
      headTurn: [0, 0, 0],
    },
    legs,
  };
}

const stageOf = (body: Body, trunk: Trunk): Stage => {
  const { chest } = trunkFrames(body, trunk);
  const k = body.upperArm / 0.262;
  return { body, k, near: (x, y, z) => new Vector3(x * k, y * k, z * k).applyMatrix4(chest) };
};

/** An arm that hangs down beside the body, with a soft bend. */
const hanging = ({ near }: Stage, side: Side, ahead = 0.05): ArmPose => {
  const s = side === 'L' ? 1 : -1;
  const wrist = near(s * 0.225, -0.125, ahead);
  return {
    wrist: [wrist.x, wrist.y, wrist.z],
    pole: [s * 0.5, 0, -1],
    fingers: [-s * 0.12, -1, 0.2],
    back: [s, 0, 0.25],
  };
};

/** Both hands around a mug in front of the chest. */
function withMug(stage: Stage, at: Vector3): Pick<Scene, 'arms' | 'grips' | 'things'> {
  const { body } = stage;
  const arm = (side: Side): ArmPose => {
    const s = side === 'L' ? 1 : -1;
    return holding(side, at, [0, -0.072, -0.059], body.hand, {
      pole: [s * 0.42, -1, -0.2],
      fingers: [-s * 0.42, 0.12, 0.9],
      back: [s * 0.9, -0.12, 0.42],
    });
  };
  return {
    arms: { L: arm('L'), R: arm('R') },
    grips: { L: 'cup', R: 'cup' },
    things: [{ thing: 'mug', frame: frameAt(at) }],
  };
}

/** A book in both hands, low enough to rest on the lap. */
function withBook(
  stage: Stage,
  at: Vector3,
  tilt: number,
): Pick<Scene, 'arms' | 'grips' | 'things'> {
  const { body } = stage;
  const size = body.young > 0.3 ? 0.92 : 1;
  const frame = frameAt(at, [tilt, 0, 0], size);
  const arm = (side: Side): ArmPose => {
    const s = side === 'L' ? 1 : -1;
    const edge = new Vector3(s * 0.112, 0.03, -0.035).applyMatrix4(frame);
    return holding(side, edge, [0.004, -0.088, -0.034], body.hand, {
      pole: [s * 0.45, -1, -0.25],
      fingers: [-s * 0.5, 0.22, 0.86],
      back: [s * 0.62, -0.78, 0.1],
    });
  };
  return {
    arms: { L: arm('L'), R: arm('R') },
    grips: { L: 'book', R: 'book' },
    things: [{ thing: 'book', frame }],
  };
}

/** Arms wrapped around the body, each hand on the other arm. */
function wrapped({ body, near }: Stage, deep: number): Pick<Scene, 'arms' | 'grips'> {
  const arm = (side: Side): ArmPose => {
    const s = side === 'L' ? 1 : -1;
    const over = side === 'R';
    return holding(
      side,
      near(-s * 0.128, over ? 0.175 : 0.12, deep + (over ? 0.03 : 0)),
      [0, -0.08, -0.02],
      body.hand,
      {
        pole: [s * 1, -0.75, 0.25],
        fingers: [-s * 0.95, over ? 0.25 : 0.12, -0.32],
        back: [-s * 0.3, 0.12, 0.95],
      },
    );
  };
  return { arms: { L: arm('L'), R: arm('R') }, grips: { L: 'fold', R: 'fold' } };
}

const calm: Pick<Look, 'gaze' | 'smile'> = { gaze: [0, 0], smile: 0.35 };
const drawnDown: Pick<Look, 'gaze' | 'smile' | 'worry' | 'open'> = {
  gaze: [0.04, -0.18],
  smile: -0.5,
  worry: 0.8,
  open: 0.35,
};

type Make = (body: Body) => Scene;

function water(look: Look, outfit: Outfit, old = false): Make {
  return (body) => {
    const trunk = upright(body, -1, old ? 0.3 : 0.12);
    trunk.headTurn = [old ? 0.3 : 0.26, 0.1, 0.05];
    const stage = stageOf(body, trunk);
    const grip = stage.near(-0.13, old ? 0.15 : 0.13, 0.31);
    const leaf = stage.near(0.15, 0.13, 0.36);
    return {
      trunk,
      legs: standing(body, -1),
      arms: {
        R: holding('R', grip, [0, -0.078, -0.026], body.hand, {
          pole: [-0.85, -0.6, -0.4],
          fingers: [0.95, -0.12, 0.1],
          back: [0.05, 0.75, 0.62],
        }),
        L: holding('L', leaf, [-0.01, -0.13, -0.06], body.hand, {
          pole: [0.8, -0.8, -0.2],
          fingers: [-0.18, 0.18, 0.95],
          back: [0.55, 0.8, 0],
        }),
      },
      grips: { R: 'bar', L: 'pinch' },
      look,
      outfit,
      things: [{ thing: 'can', frame: frameAt(grip, [0.42, 0.06, 0]) }],
    };
  };
}

/** A pot in one hand, and the other hand at its leaves. */
function tend(look: Look, outfit: Outfit): Make {
  return (body) => {
    const trunk = upright(body, 1, 0.1);
    trunk.headTurn = [0.32, 0.06, -0.05];
    const stage = stageOf(body, trunk);
    const pot = stage.near(0.055, 0.13, 0.3);
    const leaf = pot.clone().add(new Vector3(-0.055, 0.135, 0.02));
    return {
      trunk,
      legs: standing(body, 1),
      arms: {
        L: holding('L', pot, [0, -0.07, -0.06], body.hand, {
          pole: [0.75, -1, -0.2],
          fingers: [-0.75, 0.02, 0.62],
          back: [0.5, -0.45, 0.62],
        }),
        R: holding('R', leaf, [-0.022, -0.128, -0.075], body.hand, {
          pole: [-1, -0.45, 0],
          fingers: [0.72, -0.12, 0.6],
          back: [-0.35, 0.85, 0.35],
        }),
      },
      grips: { L: 'cup', R: 'pinch' },
      look,
      outfit,
      things: [{ thing: 'seedling', frame: frameAt(pot) }],
    };
  };
}

function repair(look: Look, outfit: Outfit): Make {
  return (body) => {
    const trunk = upright(body, -1, 0.2);
    trunk.headTurn = [0.42, 0.04, 0.03];
    const radio = new Vector3(0.03, TABLE_METERS, 0.38);
    const grip = radio.clone().add(new Vector3(-0.075, 0.155, -0.04));
    const aim: Triple = [0.62, -0.05, 0];
    return {
      trunk,
      legs: standing(body, -1),
      arms: {
        L: holding(
          'L',
          radio.clone().add(new Vector3(0.1, 0.045, 0)),
          [0, -0.09, -0.02],
          body.hand,
          {
            pole: [0.9, -0.5, -0.4],
            fingers: [-0.2, -0.45, 0.85],
            back: [0.75, 0.6, 0.2],
          },
        ),
        R: holding('R', grip, [0, -0.078, -0.028], body.hand, {
          pole: [-0.95, -0.35, -0.3],
          fingers: [0.35, -0.3, 0.88],
          back: [-0.85, 0.35, 0.4],
        }),
      },
      grips: { L: 'flat', R: 'bar' },
      look,
      outfit,
      things: [
        { thing: 'radio', frame: frameAt(radio, [0, 0.12, 0]) },
        { thing: 'driver', frame: frameAt(grip, [Math.PI / 2 - 0.35, aim[0], 0]) },
      ],
    };
  };
}

function knead(look: Look, outfit: Outfit): Make {
  return (body) => {
    const trunk = upright(body, 1, 0.24);
    trunk.headTurn = [0.36, -0.05, -0.03];
    const board = new Vector3(0, TABLE_METERS, 0.4);
    const arm = (side: Side): ArmPose => {
      const s = side === 'L' ? 1 : -1;
      return holding(
        side,
        board.clone().add(new Vector3(s * 0.056, 0.083, -0.02)),
        [0, -0.055, -0.016],
        body.hand,
        {
          pole: [s, -0.25, -0.5],
          fingers: [-s * 0.3, -0.28, 0.9],
          back: [s * 0.12, 0.95, 0.28],
        },
      );
    };
    return {
      trunk,
      legs: standing(body, 1),
      arms: { L: arm('L'), R: arm('R') },
      grips: { L: 'flat', R: 'flat' },
      look,
      outfit,
      things: [{ thing: 'dough', frame: frameAt(board) }],
    };
  };
}

function drink(look: Look, outfit: Outfit, old = false): Make {
  return (body) => {
    const { trunk, legs } = sitting(body, old ? 0.2 : 0.08);
    trunk.headTurn = [old ? 0.1 : 0.04, 0.14, 0.04];
    const stage = stageOf(body, trunk);
    return {
      trunk,
      legs,
      look,
      outfit,
      ...withMug(stage, stage.near(0.01, old ? 0.12 : 0.16, 0.27)),
    };
  };
}

function read(look: Look, outfit: Outfit, lean: number): Make {
  return (body) => {
    const { trunk, legs } = sitting(body, lean);
    trunk.headTurn = [0.38 + lean * 0.4, 0, 0.02];
    const stage = stageOf(body, trunk);
    return { trunk, legs, look, outfit, ...withBook(stage, stage.near(0, 0.055, 0.3), -0.62) };
  };
}

function talk(look: Look, outfit: Outfit): Make {
  return (body) => {
    const trunk = upright(body, -1, 0.02);
    trunk.headTurn = [0.02, 0.12, 0.06];
    const stage = stageOf(body, trunk);
    const { near } = stage;
    const wrist = near(0.21, 0.115, 0.255);
    return {
      trunk,
      legs: standing(body, -1),
      arms: {
        L: {
          wrist: [wrist.x, wrist.y, wrist.z],
          pole: [0.5, -1, -0.4],
          fingers: [0.24, 0.42, 0.86],
          back: [0.62, -0.72, 0.18],
        },
        R: hanging(stage, 'R'),
      },
      grips: { L: 'open', R: 'rest' },
      look,
      outfit,
      things: [],
    };
  };
}

function freeze(look: Look, outfit: Outfit, side: 1 | -1): Make {
  return (body) => {
    const trunk = { ...upright(body, side, 0.12), shrug: 0.02 * body.limb };
    trunk.headTurn = [0.2, 0.16 * side, 0.05 * side];
    const stage = stageOf(body, trunk);
    return {
      trunk,
      legs: standing(body, side),
      look,
      outfit,
      things: [],
      ...wrapped(stage, body.chest[1] / stage.k + 0.075),
    };
  };
}

const keyOf = ({ build, pose }: Pick<Resident, 'build' | 'pose'>): string => `${build}, ${pose}`;

const SCENES: Record<string, Make> = {
  'woman, watering': water(
    { hair: 'bun', gaze: [0, -0.2], smile: 0.5, open: 0.45 },
    { top: 'shirt', neck: 'shirt', bare: 0.55, bib: true },
  ),
  'woman, working': repair(
    { hair: 'curls', gaze: [0, -0.24], smile: 0.1, open: 0.4 },
    { top: 'sweater', neck: 'crew', bare: 0.45 },
  ),
  'woman, cup': drink(
    { hair: 'bob', ...calm, gaze: [0.05, 0.02] },
    { top: 'sweater', neck: 'roll' },
  ),
  'woman, book': read(
    { hair: 'braid', gaze: [0, -0.22], smile: 0.25, open: 0.4 },
    { top: 'cardigan', neck: 'crew' },
    0.14,
  ),
  'woman, talking': talk(
    { hair: 'bob', ...calm, smile: 0.8 },
    { top: 'tunic', neck: 'crew', bare: 0.2 },
  ),
  'woman, cold': freeze({ hair: 'bob', ...drawnDown }, { top: 'coat', neck: 'scarf' }, -1),
  'man, watering': tend(
    { hair: 'swept', gaze: [0, -0.22], smile: 0.4, open: 0.4 },
    { top: 'vest', neck: 'crew', bare: 0.5 },
  ),
  'man, working': knead(
    { hair: 'cropped', beard: 0.35, gaze: [0, -0.22], smile: 0.3, open: 0.4 },
    { top: 'shirt', neck: 'shirt', bare: 0.6, apron: true },
  ),
  'man, cup': drink(
    { hair: 'swept', beard: 0.1, ...calm, gaze: [0.05, 0] },
    { top: 'vest', neck: 'shirt' },
  ),
  'man, book': read(
    { hair: 'cropped', gaze: [0, -0.22], smile: 0.2, open: 0.4 },
    { top: 'sweater', neck: 'crew' },
    0.16,
  ),
  'man, talking': talk({ hair: 'swept', ...calm, smile: 0.7 }, { top: 'cardigan', neck: 'crew' }),
  'man, cold': freeze({ hair: 'cap', beard: 0.2, ...drawnDown }, { top: 'coat', neck: 'scarf' }, 1),
  'old woman, watering': water(
    { hair: 'knot', gaze: [0, -0.2], smile: 0.5, open: 0.35, glasses: true },
    { top: 'cardigan', neck: 'crew' },
    true,
  ),
  'old woman, cup': drink(
    { hair: 'knot', ...calm, gaze: [0.05, 0], open: 0.35 },
    { top: 'cardigan', neck: 'roll' },
    true,
  ),
  'old man, book': read(
    { hair: 'wreath', beard: 0.15, gaze: [0, -0.22], smile: 0.2, open: 0.3, glasses: true },
    { top: 'vest', neck: 'shirt' },
    0.27,
  ),
  'old man, cold': (body) => {
    const { trunk, legs } = sitting(body, 0.26);
    trunk.headTurn = [0.24, 0.1, 0.03];
    const stage = stageOf(body, trunk);
    return {
      trunk: { ...trunk, shrug: 0.02 },
      legs,
      look: { hair: 'cap', ...drawnDown },
      outfit: { top: 'coat', neck: 'scarf' },
      things: [],
      ...wrapped(stage, body.chest[1] / stage.k + 0.075),
    };
  },
  'child, book': read(
    { hair: 'braid', gaze: [0, -0.22], smile: 0.4, open: 0.5 },
    { top: 'sweater', neck: 'crew' },
    0.16,
  ),
  'child, talking': (body) => {
    const scene = talk(
      { hair: 'tousled', gaze: [0.05, 0.1], smile: 0.9, open: 0.7 },
      { top: 'sweater', neck: 'crew' },
    )(body);
    const stage = stageOf(body, scene.trunk);
    const keel = stage.near(0.3, 0.4, 0.2);
    return {
      ...scene,
      arms: {
        ...scene.arms,
        L: holding('L', keel, [-0.012, -0.12, -0.06], body.hand, {
          pole: [0.9, -0.7, -0.1],
          fingers: [-0.1, 0.62, 0.75],
          back: [0.92, 0.2, -0.1],
        }),
      },
      grips: { L: 'pinch', R: 'rest' },
      things: [{ thing: 'glider', frame: frameAt(keel, [-0.25, 0.7, 0.75]) }],
    };
  },
  'small child, talking': (body) => {
    const trunk = upright(body, -1, 0);
    trunk.headTurn = [-0.12, 0.1, 0.07];
    const stage = stageOf(body, trunk);
    const toy = stage.near(0, 0.17, 0.215);
    const arm = (side: Side): ArmPose => {
      const s = side === 'L' ? 1 : -1;
      return holding(
        side,
        toy.clone().add(new Vector3(s * 0.012, side === 'L' ? -0.012 : -0.05, 0.05)),
        [0, -0.075, -0.016],
        body.hand,
        {
          pole: [s, -0.9, 0],
          fingers: [-s * 0.96, 0.08, 0.2],
          back: [s * 0.2, 0, 1],
        },
      );
    };
    return {
      trunk,
      legs: standing(body, -1),
      arms: { L: arm('L'), R: arm('R') },
      grips: { L: 'fold', R: 'fold' },
      look: { hair: 'curls', gaze: [0, 0.12], smile: 0.8, open: 1 },
      outfit: { top: 'shirt', neck: 'crew', bib: true },
      things: [{ thing: 'rabbit', frame: frameAt(toy, [0, 0.12, 0.08], 0.95) }],
    };
  },
  'small child, book': read(
    { hair: 'bob', gaze: [0, -0.18], smile: 0.6, open: 0.85 },
    { top: 'sweater', neck: 'crew', bib: true },
    0.12,
  ),
  'small child, cold': freeze({ hair: 'cap', ...drawnDown }, { top: 'coat', neck: 'scarf' }, -1),
};

export function sceneOf(version: number, body: Body): Scene {
  const resident = RESIDENTS[version]!;
  const make = SCENES[keyOf(resident)];
  if (!make) throw new Error(`Nobody has drawn "${keyOf(resident)}"`);
  return make(body);
}
