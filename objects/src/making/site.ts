import {
  BoxGeometry,
  type Material,
  Matrix4,
  Mesh,
  type Object3D,
  Quaternion,
  Vector3,
} from 'three';
import { byHand, grows, laid, raised, rises, setDown } from '../kit/making';
import { beam, cane } from '../kit/making-site';
import {
  type Box,
  type Common,
  type MakingPlan,
  SINK_METERS,
  setFront,
  type Step,
  type Triple,
  type Where,
  type Window,
} from '../kit/making-ways';
import { type Body, findParts, type Part } from '../kit/making-parts';
import { blend, PALETTE, shade } from '../kit/palette';
import { PartBin, place, rod, rope, stage } from '../kit/shapes';
import { addLightCarrier } from './carrier';

/** Bamboo grows in the greenhouse of every colony, so poles and boards are made of it. */
const BAMBOO = blend(PALETTE.wood, PALETTE.linen, 0.45);
const BOARD = blend(PALETTE.wood, PALETTE.linen, 0.2);

const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
export type Range = readonly [number, number];
/** Which way something lay on the ground, as [x, z]. */
export type Toward = readonly [number, number];

/** Light, glass, and soil have their own time, whatever they are close to. */
const NOT_LOAD = /^(glow|lamp|glass|shine|pilot|beacon|ground|contact|leaf-glass|making-)/;

const isWithin = (value: number, side?: Range): boolean =>
  !side || (value >= side[0] && value <= side[1]);

/** Whether all of a part is inside a box. A side that is left out is open. */
export const isIn = ({ low, high }: Pick<Part, 'low' | 'high'>, box: Box): boolean =>
  (['x', 'y', 'z'] as const).every(
    (axis) => isWithin(low[axis], box[axis]) && isWithin(high[axis], box[axis]),
  );

/** All that is inside one of these boxes and came in it, but no lamp, no glass, and no soil. */
export const loadIn = (...boxes: readonly Box[]): Where => ({
  test: (part) => !NOT_LOAD.test(part.mesh.name) && boxes.some((box) => isIn(part, box)),
});

/** From so high the ship's carrier comes: it is in the picture early, and still small up there. */
const FROM_METERS = 46;

/** The one mesh of all that stands only for a while, so that a site costs the page one more call. */
const SITE_MESH = 'making-site';

/**
 * The same step, but its pieces leave one after another between the two times, the highest `rank`
 * first. A stack then shrinks as it is used.
 */
export const usedUp = (step: Step, [from, to]: Range, rank: (body: Body) => number): Step => ({
  ...step,
  fields: (bodies, rest) => {
    const order = [...bodies].sort((a, b) => rank(b) - rank(a));
    return step.fields(bodies, rest).map((field, i) => {
      const share = order.indexOf(bodies[i]!) / Math.max(1, bodies.length - 1);
      return (x, y, z, out) => {
        field(x, y, z, out);
        out.goes = Math.max(out.done, from + (to - from) * share);
        if (out.goes + out.done - out.comes > 1)
          throw new Error(`"${step.says}" would not be gone when the work is done`);
      };
    });
  },
});

/**
 * Turned up about a line on the ground. Until then it lies pressed flat just below the ground, so
 * it comes out of the place where it lay with its full width, and nothing shows before. It lies a
 * third longer than it is, because a corner takes the short cut across its arc.
 */
export function tilted(where: Where, window: Window, options: Common & Lying): Step {
  return byHand(
    where,
    window,
    (body, own) => {
      const start = lyingPlace(body, options);
      const at = new Vector3();
      return (x, y, z, out) => {
        [out.comes, out.done] = own;
        start(at.set(x, y, z));
        [out.x, out.y, out.z] = [at.x - x, at.y - y, at.z - z];
      };
    },
    options,
  );
}

const LONGER = 1.35;

/** Where a corner lies if everything has fallen over in one direction, each part by itself. */
export const felled = (where: Where, window: Window, toward: Toward, options: Common = {}): Step =>
  byHand(
    where,
    window,
    (_body, own) => (_x, y, _z, out) => {
      [out.comes, out.done] = own;
      const far = Math.max(0, y) * LONGER;
      [out.x, out.y, out.z] = [toward[0] * far, -SINK_METERS - y, toward[1] * far];
    },
    options,
  );

/**
 * A guy of the finished design. Its low end is made fast to the ground first, and its high end lies
 * where the head of the mast lies. It then goes up with the mast, so nothing hangs loose.
 */
export const moored = (where: Where, window: Window, options: Common & Lying): Step =>
  byHand(
    where,
    window,
    ({ parts, low, high }, own) => {
      const tied = highEnd(parts);
      const start = tied.clone();
      lyingPlace({ middle: tied, low: tied }, options)(start);
      const away = start.sub(tied);
      return (_x, y, _z, out) => {
        [out.comes, out.done] = own;
        const share = (y - low.y) / Math.max(0.001, high.y - low.y);
        [out.x, out.y, out.z] = [away.x * share, -SINK_METERS - y, away.z * share];
      };
    },
    { inTurn: true, overlap: 1, ...options },
  );

/** The middle of the highest corners of a body. */
function highEnd(parts: readonly Part[]): Vector3 {
  const at = new Vector3();
  const best = new Vector3(0, -Infinity, 0);
  for (const part of parts)
    for (let i = 0; i < part.corners.length; i += 1)
      if (part.cornerAt(i, at).y > best.y) best.copy(at);
  return best;
}

/** How something upright lay on the ground before. */
interface Lying {
  /** The line it turns about. Without one, the middle of its lowest side. */
  foot?: Triple;
  toward: Toward;
  /** Where its foot lay, as [x, z], if it is lifted into its place as it turns. */
  lies?: readonly [number, number];
}

/** Moves a place of something upright to where it lay. */
function lyingPlace(
  { middle, low }: Pick<Body, 'middle' | 'low'>,
  { foot: hinge, toward, lies }: Lying,
): (at: Vector3) => void {
  const foot = hinge ? v(...hinge) : v(middle.x, low.y, middle.z);
  const side = v(toward[0], 0, toward[1]).normalize();
  const turn = new Quaternion().setFromUnitVectors(v(0, 1, 0), side);
  return (at) => {
    at.sub(foot).applyQuaternion(turn);
    at.addScaledVector(side, at.dot(side) * (LONGER - 1)).add(foot);
    if (lies) at.add(v(lies[0] - foot.x, 0, lies[1] - foot.z));
    at.y = -SINK_METERS;
  };
}

/** Pulled up evenly from where it lay spread on the ground: a tent by its mast, a tank by its air. */
export const lifted = (where: Where, window: Window, options: Common = {}): Step =>
  byHand(
    where,
    window,
    (_body, own) => (_x, y, _z, out) => {
      [out.comes, out.done] = own;
      [out.x, out.y, out.z] = [0, -SINK_METERS - y, 0];
    },
    options,
  );

/**
 * A skin that is drawn over its hoops, with its `layers` from outside to inside. It lies as a hem on the ground in the mouth of the hall, and
 * its folds hang from the front that travels along the spine.
 */
export function drawnOver(
  layers: readonly Where[],
  window: Window,
  options: { along: Triple; from: number; to: number },
): Step[] {
  const along = v(...options.along);
  const { from, to } = options;
  return layers.map((where, i) => {
    // The folds of the layers hang one behind the other, or they would flicker in one plane.
    const ahead = (layers.length - 1 - i) * LAYER_METERS;
    return byHand(where, window, (_body, own) => (x, y, z, out) => {
      const way = Math.max(0, x * along.x + y * along.y + z * along.z - from);
      setFront(out, way / (to - from), own);
      const back = ahead - way;
      [out.x, out.y, out.z] = [back * along.x, -SINK_METERS - y, back * along.z];
    });
  });
}

const LAYER_METERS = 0.09;

/**
 * The building site around an object: what stands there only for a while, and the steps. Its colors
 * and materials are those of the object, so that the page needs no more of them.
 */
export class Site {
  private readonly steps: Step[] = [];
  private readonly parts = new PartBin();
  private count = 0;
  private restFrom = 0;

  constructor(private readonly root: Object3D) {}

  plan(): MakingPlan {
    const temporary = this.count > 0 ? [this.parts.mesh(SITE_MESH, this.paint())] : [];
    return { steps: this.steps, temporary, restFrom: this.restFrom };
  }

  /** All that no step names waits until then. */
  others(restFrom: number): this {
    this.restFrom = restFrom;
    return this;
  }

  /**
   * The jobs of the last days, one place after another: bags, steps, a pallet, a bench. Without a
   * word they would all come at once, long before the lamps, and then nothing would happen.
   */
  lastly([from, to]: Window, ...places: readonly Box[]): this {
    const each = Math.max(0.03, ((to - from) / places.length) * 1.5);
    const step = (to - from - each) / Math.max(1, places.length - 1);
    return this.add(
      ...places.map((place3, i) =>
        rises(loadIn(place3), [from + i * step, from + i * step + each], { maybe: true }),
      ),
    );
  }

  /** The parts of the finished object that have these names. */
  partsOf(name: string): Part[] {
    this.root.updateWorldMatrix(true, true);
    const toObject = new Matrix4().copy(this.root.matrixWorld).invert();
    const found: Part[] = [];
    this.root.traverse((child) => {
      if (child instanceof Mesh && child.name === name)
        found.push(...findParts(child as Mesh, toObject).parts);
    });
    return found;
  }

  add(...steps: Step[]): this {
    this.steps.push(...steps);
    return this;
  }

  /** Draws something that goes again. `how` gets what its steps have to name. */
  passing(
    label: string,
    draw: (parts: PartBin, name: string) => void,
    how: (where: Where) => Step[],
  ): this {
    this.count += 1;
    const name = `${label}-${this.count}`;
    stage(name, () => draw(this.parts, SITE_MESH));
    return this.add(...how({ mesh: SITE_MESH, stage: name }));
  }

  private paint(): Material {
    let found: Material | undefined;
    this.root.traverse((child) => {
      if (!(child instanceof Mesh) || Array.isArray(child.material)) return;
      if (child.name === 'hard' || (!found && child.geometry.hasAttribute('color')))
        found = child.material as Material;
    });
    if (!found) throw new Error('This object has no painted part to take the paint from');
    return found;
  }

  /**
   * A crate comes down on the line of the ship's carrier, with all that is in it. `more` are other
   * places that belong to the load, such as the feet below it: it has to stand on something.
   */
  crate(crateBox: Required<Box>, window: Window, more: readonly Box[] = []): this {
    const { x: wide, y: tall, z: deep } = crateBox;
    const [x, z] = [middleOf(wide), middleOf(deep)];
    const top = tall[1] - 0.1;
    const hook = v(x, top + 1.5, z);
    const holds = [-1, 1].flatMap((i) =>
      [-1, 1].map((k) =>
        v(x + i * (wide[1] - wide[0]) * 0.36, top, z + k * (deep[1] - deep[0]) * 0.36),
      ),
    );
    const from = [x, FROM_METERS, z] as const;
    return this.passing(
      'carrier',
      (parts, name) => addLightCarrier(parts, { name, hook, holds, lineMeters: 6 }),
      (carrier) => [
        setDown(loadIn(crateBox, ...more), window, { from }),
        setDown(carrier, window, { from, goes: window[1] + 0.012 }),
      ],
    );
  }

  /** Pegs and a line around the place, before anything stands there. The first work of all. */
  marks({ x, z }: { x: Range; z: Range }, goes: number): this {
    const corners = [
      [x[0], z[0]],
      [x[1], z[0]],
      [x[1], z[1]],
      [x[0], z[1]],
    ].map(([a, b]) => v(a!, 0, b!));
    return this.passing(
      'pegs',
      (parts, name) => {
        for (const at of corners)
          parts.add(
            name,
            beam(at.clone().setY(-0.05), at.clone().setY(0.62), 0.075),
            PALETTE.accent,
          );
      },
      (where) => [grows(where, [0.002, 0.03], { goes, inTurn: true, overlap: 0.4 })],
    ).passing(
      'cord',
      (parts, name) =>
        corners.forEach((at, i) => {
          const next = corners[(i + 1) % 4]!;
          const aside = next.clone().sub(at).setLength(0.05);
          const [from, to] = [at.clone().add(aside), next.clone().sub(aside)];
          parts.add(name, cane(from.setY(0.5), to.setY(0.5), 0.018, 3), PALETTE.linen);
        }),
      (where) => corners.map((_, i) => this.cordStep(where, corners, i, goes)),
    );
  }

  /** Each line is walked from its peg to the next one. */
  private cordStep(where: Where, corners: readonly Vector3[], i: number, goes: number): Step {
    const [at, next] = [corners[i]!, corners[(i + 1) % 4]!];
    const middle = at.clone().lerp(next, 0.5);
    const near = (part: Part): boolean => part.middle.clone().setY(0).distanceTo(middle) < 0.1;
    const comes = 0.01 + i * 0.008;
    return grows({ ...where, test: near }, [comes, comes + 0.022], {
      from: [at.x, 0.5, at.z],
      goes,
    });
  }

  /**
   * A handcart with tools. It comes out of the door of the crate, stands where people work, and
   * goes back in at the end. `door` is the middle of that door.
   */
  cart(
    [x, z]: readonly [number, number],
    door: Triple,
    window: Window,
    goes: number,
    turn = 0.4,
  ): this {
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const at = (far: number, y: number, aside: number): Vector3 =>
      v(x + far * cos - aside * sin, y, z + far * sin + aside * cos);
    return this.passing(
      'cart',
      (parts, name) => {
        parts.add(name, beam(at(-0.6, 0.55, 0), at(0.6, 0.55, 0), 0.06, 0.74), PALETTE.wood);
        for (const side of [-0.38, 0.38]) {
          parts.add(
            name,
            beam(at(-0.62, 0.7, side), at(0.62, 0.7, side), 0.3, 0.04),
            PALETTE.shell,
          );
          parts.add(name, beam(at(0.55, 0.6, side), at(1.45, 0.82, side), 0.045), PALETTE.wood);
          parts.add(
            name,
            rod(at(-0.1, 0.31, side * 1.22), at(-0.1, 0.31, side * 1.4), 0.31, 10),
            PALETTE.shellDark,
          );
        }
        parts.add(
          name,
          beam(at(-0.62, 0.7, -0.36), at(-0.62, 0.7, 0.36), 0.3, 0.04),
          PALETTE.shell,
        );
        parts.add(name, beam(at(1.45, 0.82, -0.42), at(1.45, 0.82, 0.42), 0.05), PALETTE.accent);
        parts.add(name, beam(at(0.62, 0, 0), at(0.62, 0.55, 0), 0.05), PALETTE.shellDark);
        // Tools: a box, and two long handles that look out over the edge.
        parts.add(
          name,
          box([0.45, 0.3, 0.4], [at(-0.25, 0.74, 0.1).x, 0.74, at(-0.25, 0, 0.1).z]),
          PALETTE.accent,
        );
        for (const aside of [-0.2, -0.1])
          parts.add(
            name,
            cane(at(-0.4, 0.62, aside), at(1.1, 1.05, aside * 2), 0.024, 4),
            PALETTE.wood,
          );
      },
      (where) => [setDown(where, window, { from: door, goes })],
    );
  }

  /** A ladder that is leaned against something. It is tipped up from the ground, and laid down again. */
  ladder(foot: readonly [number, number], top: Triple, window: Window, goes: number): this {
    const [low, high] = [v(foot[0], 0, foot[1]), v(...top)];
    const out = low.clone().sub(high).setY(0).normalize();
    const side = v(-out.z, 0, out.x).multiplyScalar(0.23);
    const count = Math.round(low.distanceTo(high) / 0.45);
    return this.passing(
      'ladder',
      (parts, name) => {
        for (const sign of [-1, 1]) {
          const aside = side.clone().multiplyScalar(sign);
          parts.add(name, beam(low.clone().add(aside), high.clone().add(aside), 0.07), BAMBOO);
        }
        for (let i = 1; i < count; i += 1) {
          const at = low.clone().lerp(high, i / count);
          parts.add(name, cane(at.clone().sub(side), at.clone().add(side), 0.024, 4), BAMBOO);
        }
      },
      (where) => [tilted(where, window, { foot: [low.x, 0, low.z], toward: [out.x, out.z], goes })],
    );
  }

  /** What turns something upright: a line from a winch that stays to a place on top of it. */
  pull(
    from: Triple,
    to: Triple,
    window: Window,
    options: Lying & { foot: Triple; goes?: number; as?: 'line' | 'prop' },
  ): this {
    const [hold, tied] = [v(...from), v(...to)];
    const line = tied.clone().sub(hold);
    const start = tied.clone();
    lyingPlace({ middle: tied, low: tied }, options)(start);
    const { goes = window[1] + 0.01, as = 'line' } = options;
    return this.passing(
      as,
      (parts, name) => {
        if (as === 'line') parts.add(name, cane(hold, tied, 0.028, 4), PALETTE.linen);
        else parts.add(name, rod(hold, tied, 0.06, 6), BAMBOO);
      },
      (where) => [
        byHand(
          where,
          window,
          (_body, own) => (x, y, z, out) => {
            [out.comes, out.done] = own;
            const share = v(x, y, z).sub(hold).dot(line) / line.lengthSq();
            const at = hold.clone().lerp(start, share);
            // All of it lies in the dust at first, or a line would wait there on bare ground.
            [out.x, out.y, out.z] = [at.x - x, -SINK_METERS - y, at.z - z];
          },
          { goes },
        ),
      ],
    );
  }

  /**
   * Bamboo props with which people push something up from below. They stand on the side to which it
   * lay, and lie down again on the same ground.
   */
  props(
    tops: readonly Triple[],
    window: Window,
    options: Lying & { foot: Triple; goes?: number },
  ): this {
    const side = v(options.toward[0], 0, options.toward[1]).normalize();
    for (const top of tops) {
      // A place from where the prop is as long at the end as at the beginning.
      const far = ((LONGER * LONGER - 1) / (2 * LONGER)) * top[1];
      const base = v(...top).addScaledVector(side, far);
      this.pull([base.x, 0, base.z], top, window, { ...options, as: 'prop' });
    }
    return this;
  }

  /** The winch on its plate, at the end of a line that pulls from `comes` on. */
  winch([x, , z]: Triple, [comes]: Window, goes: number): this {
    const start = Math.max(0, comes - 0.03);
    return this.passing(
      'winch',
      (parts, name) => {
        parts.add(name, box([1, 0.08, 0.8], [x, 0.04, z]), PALETTE.fitting);
        parts.add(name, rod(v(x - 0.4, 0.34, z), v(x + 0.4, 0.34, z), 0.24, 9), PALETTE.steel);
        for (const side of [-0.42, 0.42])
          parts.add(name, box([0.07, 0.62, 0.5], [x + side, 0.31, z]), PALETTE.shellDark);
      },
      (where) => [rises(where, [start, start + 0.03], { goes: goes + 0.02 })],
    );
  }

  /**
   * Shear legs with a line, which lift something from the ground into its place. `apex` is where
   * the line comes from, `load` the middle of its upper side when it is in place, and `lies` where
   * its foot lay before.
   */
  hoist(
    what: Where,
    window: Window,
    options: Lying & {
      foot: Triple;
      apex: Triple;
      load: Triple;
      feet: readonly (readonly [number, number])[];
    },
  ): this {
    const { apex, load, feet, ...lying } = options;
    const [comes, done] = window;
    const start = Math.max(0, comes - 0.04);
    return this.passing(
      'legs',
      (parts, name) => {
        for (const [x, z] of feet)
          parts.add(name, rod(v(x, -0.05, z), v(...apex), 0.06, 6), BAMBOO);
        parts.add(name, box([0.3, 0.24, 0.3], apex), PALETTE.fitting);
      },
      // Pushed together at the feet until the head is up.
      (where) => [lifted(where, [start, comes + 0.001], { goes: done + 0.03 })],
    )
      .pull(apex, load, window, { ...lying, goes: done + 0.005 })
      .add(tilted(what, window, lying));
  }

  /** Bent poles that carry a skin until it carries itself. Each is turned up on its two feet. */
  hoops(
    paths: readonly Vector3[][],
    window: Window,
    options: { toward: Toward; goes: number; radius?: number },
  ): this {
    const { toward, goes, radius = 0.05 } = options;
    return this.passing(
      'hoops',
      (parts, name) => {
        for (const path of paths) parts.add(name, rope(path, radius, 4), BAMBOO);
      },
      (where) => [tilted(where, window, { toward, goes, inTurn: true, overlap: 0.4 })],
    );
  }

  /**
   * A row of double poles with boards on them, along x. It grows with the work beside it, and never
   * reaches through a wall: whoever needs two sides puts up two.
   */
  scaffold(options: { x: Range; z: Range; top: number; window: Window; goes: number }): this {
    const { x, z, top, window, goes } = options;
    const levels = Math.max(1, Math.round(top / 2.1));
    const heights = Array.from({ length: levels }, (_, i) => ((i + 1) * (top - 0.9)) / levels);
    const [from, to] = x;
    return this.passing(
      'scaffold',
      (parts, name) => {
        const pole = (low: Vector3, high: Vector3) =>
          parts.add(name, cane(low, high, 0.055, 3), BAMBOO);
        for (const deep of z) {
          for (const at of [from, middleOf(x), to]) pole(v(at, -0.05, deep), v(at, top, deep));
          for (const y of heights) pole(v(from - 0.3, y, deep), v(to + 0.3, y, deep));
        }
        for (const at of [from, middleOf(x), to])
          for (const y of heights) pole(v(at, y - 0.09, z[0] - 0.2), v(at, y - 0.09, z[1] + 0.2));
        pole(v(from, 0.1, z[1]), v(to, heights.at(-1)!, z[1]));
        for (const y of heights)
          parts.add(
            name,
            box([to - from + 0.4, 0.05, z[1] - z[0] - 0.15], [middleOf(x), y + 0.07, middleOf(z)]),
            BOARD,
          );
      },
      (where) => [rises(where, window, { goes })],
    );
  }

  /**
   * What waits on two bearers until it is used. `goes` says from when to when: poles leave one by
   * one, and a roll on its axle gets thinner as the cloth is drawn off.
   */
  stack(
    kind: 'poles' | 'roll' | 'boards',
    options: { at: readonly [number, number]; along: 'x' | 'z'; length: number; rows?: number },
    window: Window,
    goes: Range,
  ): this {
    const { at, along, length, rows = 3 } = options;
    const place3 = (far: number, y: number, aside: number): Vector3 =>
      along === 'x' ? v(at[0] + far, y, at[1] + aside) : v(at[0] + aside, y, at[1] + far);
    const line = along === 'x' ? ([1, 0, 0] as const) : ([0, 0, 1] as const);
    if (kind === 'roll') return this.roll(place3, line, length, window, goes);
    const bars = Array.from({ length: rows }, (_, y) =>
      Array.from({ length: rows + 1 - y }, (_, i) => ({ y, aside: i - (rows - y) / 2 })),
    ).flat();
    const last = Math.min(0.97, goes[1] + 0.02);
    return this.passing(
      'bearers',
      (parts, name) => {
        for (const far of [-0.3, 0.3])
          parts.add(
            name,
            rod(place3(far * length, 0.05, -0.6), place3(far * length, 0.05, 0.6), 0.07, 5),
            PALETTE.woodDark,
          );
      },
      (where) => [grows(where, [window[0], window[0] + 0.02], { goes: last })],
    ).passing(
      kind,
      (parts, name) => {
        for (const [i, { y, aside }] of bars.entries()) {
          const [from, to] = [-0.5, 0.5].map((end) =>
            place3(end * length, 0.2 + y * 0.15, aside * 0.17),
          ) as [Vector3, Vector3];
          const paint = shade(kind === 'poles' ? PALETTE.shellDark : BAMBOO, 0.9 + 0.1 * (i % 2));
          parts.add(name, rod(from, to, 0.075, 5), paint);
        }
      },
      (where) => [usedUp(laid(where, window, { along: line }), goes, ({ middle }) => middle.y)],
    );
  }

  /** A roll on an axle between two stands, wound of five layers. */
  private roll(
    place3: (far: number, y: number, aside: number) => Vector3,
    line: Triple,
    length: number,
    window: Window,
    goes: Range,
  ): this {
    const [axle, half] = [0.62, length / 2];
    const radii = [0.44, 0.37, 0.3, 0.23, 0.16];
    return this.passing(
      'stands',
      (parts, name) => {
        parts.add(
          name,
          rod(place3(-half - 0.3, axle, 0), place3(half + 0.3, axle, 0), 0.05, 6),
          PALETTE.steel,
        );
        for (const far of [-half - 0.2, half + 0.2])
          for (const aside of [-0.45, 0.45])
            parts.add(
              name,
              beam(place3(far, -0.05, aside), place3(far, axle + 0.05, 0), 0.08),
              BAMBOO,
            );
      },
      (where) => [lifted(where, [window[0], window[0] + 0.025], { goes: goes[1] + 0.025 })],
    ).passing(
      'roll',
      (parts, name) => {
        radii.forEach((radius, i) =>
          parts.add(
            name,
            // The inner layers are a little shorter, or all their ends would flicker in one plane.
            rod(place3(-half + i * 0.02, axle, 0), place3(half - i * 0.02, axle, 0), radius, 9),
            shade(PALETTE.canvas, 1 - 0.03 * (i % 2)),
          ),
        );
      },
      (where) => [
        usedUp(
          grows(where, [Math.max(window[0] + 0.015, window[1] - 0.03), window[1]], {
            from: place3(0, axle, 0).toArray(),
            line,
            inTurn: true,
            overlap: 1,
          }),
          goes,
          ({ low, high }) => high.y - low.y,
        ),
      ],
    );
  }

  /** A pole that stands alone for a while, held by nothing but its foot and a line. */
  pole(
    options: { foot: Triple; top: number; toward: Toward; radius?: number },
    window: Window,
    goes: number,
  ): this {
    const { foot, top, toward, radius = 0.12 } = options;
    return this.passing(
      'pole',
      (parts, name) => {
        parts.add(name, rod(v(...foot), v(foot[0], top, foot[2]), radius, 8), PALETTE.shellDark);
      },
      (where) => [raised(where, window, { foot, toward, goes })],
    );
  }
}

export const box = (size: [number, number, number], at: Triple): BoxGeometry =>
  place(new BoxGeometry(...size), [...at]) as BoxGeometry;

const middleOf = ([low, high]: Range): number => (low + high) / 2;
