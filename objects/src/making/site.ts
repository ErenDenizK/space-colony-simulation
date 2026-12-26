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
import { carried } from '../kit/making-carrier';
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
import { PartBin, place, rod, rope } from '../kit/shapes';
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

/** All that is inside a box and came in it, but no lamp, no glass, and no soil. */
export const loadIn = (inside: Box): Where => ({
  inside,
  test: ({ mesh }) => !NOT_LOAD.test(mesh.name),
});

/**
 * Turned up about a line on the ground. Until then it lies pressed flat just below the ground, so
 * it comes out of the place where it lay with its full width, and nothing shows before. It lies a
 * third longer than it is, because a corner takes the short cut across its arc.
 */
export function tilted(
  where: Where,
  window: Window,
  options: Common & { foot?: Triple; toward: Toward },
): Step {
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

/** Moves a place of something upright to where it lay. */
function lyingPlace(
  { middle, low }: Pick<Body, 'middle' | 'low'>,
  { foot: hinge, toward }: { foot?: Triple; toward: Toward },
): (at: Vector3) => void {
  const foot = hinge ? v(...hinge) : v(middle.x, low.y, middle.z);
  const side = v(toward[0], 0, toward[1]).normalize();
  const turn = new Quaternion().setFromUnitVectors(v(0, 1, 0), side);
  return (at) => {
    at.sub(foot).applyQuaternion(turn);
    at.addScaledVector(side, at.dot(side) * (LONGER - 1)).add(foot);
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
  private readonly temporary: Mesh[] = [];
  private count = 0;
  private restFrom = 0;

  constructor(private readonly root: Object3D) {}

  plan(): MakingPlan {
    return { steps: this.steps, temporary: this.temporary, restFrom: this.restFrom };
  }

  /** All that no step names waits until then. */
  others(restFrom: number): this {
    this.restFrom = restFrom;
    return this;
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

  /** Draws something that goes again. `how` gets the name that its steps have to use. */
  passing(
    label: string,
    draw: (parts: PartBin, name: string) => void,
    how: (where: Where) => Step[],
  ): this {
    this.count += 1;
    const name = `making-${label}-${this.count}`;
    const parts = new PartBin();
    draw(parts, name);
    this.temporary.push(parts.mesh(name, this.paint()));
    return this.add(...how({ mesh: name }));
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

  /** A crate comes down on the line of the ship's carrier, with all that is in it. */
  crate(box: Required<Box>, window: Window): this {
    const [x, z] = [middleOf(box.x), middleOf(box.z)];
    const top = box.y[1] - 0.1;
    const [half, deep] = [(box.x[1] - box.x[0]) * 0.36, (box.z[1] - box.z[0]) * 0.36];
    const hook = v(x, top + 1.5, z);
    const holds = [-1, 1].flatMap((i) => [-1, 1].map((k) => v(x + i * half, top, z + k * deep)));
    return this.passing(
      'carrier',
      (parts, name) => addLightCarrier(parts, { name, hook, holds, lineMeters: 6 }),
      ({ mesh }) => carried(loadIn(box), window, { name: mesh as string, hook }),
    );
  }

  /** What turns something upright: a line from a winch that stays to a place on top of it. */
  pull(
    from: Triple,
    to: Triple,
    window: Window,
    options: { foot: Triple; toward: Toward; goes?: number },
  ): this {
    const [hold, tied] = [v(...from), v(...to)];
    const line = tied.clone().sub(hold);
    const start = tied.clone();
    lyingPlace({ middle: tied, low: tied }, options)(start);
    const { goes = window[1] + 0.01 } = options;
    return this.passing(
      'line',
      (parts, name) => {
        parts.add(name, rod(hold, tied, 0.028, 5), PALETTE.linen);
      },
      (where) => [
        byHand(
          where,
          window,
          (_body, own) => (x, y, z, out) => {
            [out.comes, out.done] = own;
            const share = v(x, y, z).sub(hold).dot(line) / line.lengthSq();
            const at = hold.clone().lerp(start, share);
            [out.x, out.y, out.z] = [at.x - x, at.y - y, at.z - z];
          },
          { goes },
        ),
      ],
    ).peg(from, window, goes);
  }

  /** The winch on its plate, at the end of a line. */
  private peg([x, , z]: Triple, [comes]: Window, goes: number): this {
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
   * Shear legs with a line, and what is let down on it. `apex` is where the line comes from, and
   * `load` the middle of its upper side when it is in place.
   */
  hoist(
    what: Where,
    window: Window,
    options: { apex: Triple; load: Triple; feet: readonly (readonly [number, number])[] },
  ): this {
    const { apex, load, feet } = options;
    const [comes, done] = window;
    const start = Math.max(0, comes - 0.04);
    this.passing(
      'legs',
      (parts, name) => {
        for (const [x, z] of feet)
          parts.add(name, rod(v(x, -0.05, z), v(...apex), 0.06, 6), BAMBOO);
        parts.add(name, box([0.3, 0.24, 0.3], apex), PALETTE.fitting);
      },
      (where) => [rises(where, [start, comes + 0.001], { goes: done + 0.015 })],
    );
    return this.line(apex, load, window).add(setDown(what, window, { from: apex }));
  }

  /** The line of a hoist: it is paid out from above, and drawn in when it is free. */
  private line(from: Triple, to: Triple, window: Window): this {
    return this.passing(
      'line',
      (parts, name) => {
        parts.add(name, rod(v(...from), v(...to), 0.024, 5), PALETTE.linen);
        parts.add(name, box([0.12, 0.2, 0.12], [to[0], to[1] + 0.05, to[2]]), PALETTE.accent);
      },
      (where) => [grows(where, window, { from, goes: window[1] + 0.005 })],
    );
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
        for (const path of paths) parts.add(name, rope(path, radius, 5), BAMBOO);
      },
      (where) => [tilted(where, window, { toward, goes, inTurn: true, overlap: 0.4 })],
    );
  }

  /** Poles, boards, and braces around something high. It grows with the wall that it serves. */
  scaffold(options: {
    x: Range;
    z: Range;
    top: number;
    window: Window;
    goes: number;
    open?: 'front';
  }): this {
    const { x, z, top, window, goes, open } = options;
    const levels = Math.max(1, Math.round(top / 2.1));
    const heights = Array.from({ length: levels }, (_, i) => ((i + 1) * (top - 0.9)) / levels);
    const pole = (parts: PartBin, name: string, from: Vector3, to: Vector3, thick = 0.045) =>
      parts.add(name, rod(from, to, thick, 5), BAMBOO);
    return this.passing(
      'scaffold',
      (parts, name) => {
        const uprights = (row: number): number[] => (row === 1 && open ? [0, 1] : [0, 0.5, 1]);
        [z[0], z[1]].forEach((deep, row) => {
          for (const share of uprights(row)) {
            const at = x[0] + share * (x[1] - x[0]);
            pole(parts, name, v(at, -0.05, deep), v(at, top, deep));
          }
          for (const y of heights)
            pole(parts, name, v(x[0] - 0.3, y, deep), v(x[1] + 0.3, y, deep));
          pole(parts, name, v(x[0], 0.1, deep), v(x[1], heights.at(-1)!, deep));
        });
        for (const at of x)
          for (const y of heights)
            pole(parts, name, v(at, y - 0.09, z[0] - 0.3), v(at, y - 0.09, z[1] + 0.3));
        // Boards lie on the back and on one side, where nobody has to look past them.
        for (const y of heights) {
          const boards = box([x[1] - x[0] + 0.4, 0.05, 0.55], [middleOf(x), y + 0.07, z[0] + 0.3]);
          parts.add(name, boards, BOARD);
          const side = box([0.55, 0.05, z[1] - z[0]], [x[0] + 0.3, y + 0.07, middleOf(z)]);
          parts.add(name, side, BOARD);
        }
      },
      (where) => [rises(where, window, { goes })],
    );
  }

  /** What waits on two bearers: poles, or one thick roll of cloth. */
  stack(
    kind: 'poles' | 'roll' | 'boards',
    options: { at: readonly [number, number]; along: 'x' | 'z'; length: number },
    window: Window,
    goes: number,
  ): this {
    const { at, along, length } = options;
    const place3 = (far: number, y: number, aside: number): Vector3 =>
      along === 'x' ? v(at[0] + far, y, at[1] + aside) : v(at[0] + aside, y, at[1] + far);
    const bar = (y: number, aside: number, thick: number) =>
      rod(place3(-length / 2, y, aside), place3(length / 2, y, aside), thick, thick > 0.2 ? 12 : 6);
    return this.passing(
      kind,
      (parts, name) => {
        for (const far of [-0.3, 0.3])
          parts.add(
            name,
            rod(place3(far * length, 0.05, -0.6), place3(far * length, 0.05, 0.6), 0.07, 5),
            PALETTE.woodDark,
          );
        if (kind === 'roll') parts.add(name, bar(0.46, 0, 0.36), PALETTE.canvas);
        else
          for (const [y, row] of [4, 3, 2].entries())
            for (let i = 0; i < row; i += 1)
              parts.add(
                name,
                bar(0.2 + y * 0.15, (i - (row - 1) / 2) * 0.17, 0.075),
                shade(kind === 'poles' ? PALETTE.shellDark : BAMBOO, 0.9 + 0.1 * ((i + y) % 2)),
              );
      },
      (where) => [laid(where, window, { along: along === 'x' ? [1, 0, 0] : [0, 0, 1], goes })],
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
