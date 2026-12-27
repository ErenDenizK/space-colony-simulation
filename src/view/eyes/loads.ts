/**
 * The shapes of what lies in the stores, each a tonne: sacks on a pallet, a case with a wheel and
 * bars on it, and a round tank. A visitor should know them by their outline, not only by color. That
 * they look like this is a choice of display.
 */

import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  LatheGeometry,
  Path,
  Shape,
  SphereGeometry,
  Vector2,
} from 'three';
import type { Store } from './stores.ts';
import { CRATE } from './yards.ts';

/** What a corner belongs to, for its color: a pallet or foot, the load itself, or a case around it. */
export const PART = { foot: 0, load: 1, box: 2 } as const;
type Part = (typeof PART)[keyof typeof PART];

/** Puts pieces into one shape that needs no index, with the part of each corner. */
function joined(pieces: readonly [BufferGeometry, Part][]): BufferGeometry {
  const loose = pieces.map(([piece, part]) => ({
    piece: piece.index ? piece.toNonIndexed() : piece,
    part,
  }));
  const count = loose.reduce((sum, { piece }) => sum + piece.attributes.position!.count, 0);
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const part = new Float32Array(count);
  let at = 0;
  for (const one of loose) {
    const { position: places, normal: directions } = one.piece.attributes;
    position.set(places!.array as Float32Array, at * 3);
    normal.set(directions!.array as Float32Array, at * 3);
    part.fill(one.part, at, at + places!.count);
    at += places!.count;
  }
  const all = new BufferGeometry();
  all.setAttribute('position', new BufferAttribute(position, 3));
  all.setAttribute('normal', new BufferAttribute(normal, 3));
  all.setAttribute('part', new BufferAttribute(part, 1));
  return all;
}

/** A full sack that lies flat. */
function sack(across: number, up: number, along: number): BufferGeometry {
  const ball = new SphereGeometry(1, 10, 6);
  const { position } = ball.attributes;
  const rounder = (value: number, power: number): number =>
    Math.sign(value) * Math.abs(value) ** power;
  for (let i = 0; i < position!.count; i += 1)
    position!.setXYZ(
      i,
      (rounder(position!.getX(i), 0.55) * across) / 2,
      (rounder(position!.getY(i), 0.8) * up) / 2,
      (rounder(position!.getZ(i), 0.55) * along) / 2,
    );
  ball.computeVertexNormals();
  return ball;
}

function sacks(): BufferGeometry {
  const [across, up, along] = CRATE.food;
  const foot = 0.1;
  const high = (up - foot) / 2;
  const floor = -up / 2;
  return joined([
    [new BoxGeometry(across, foot, along).translate(0, floor + foot / 2, 0), PART.foot],
    ...[-1, 0, 1].map((i): [BufferGeometry, Part] => [
      sack(across / 3.1, high * 1.12, along * 1.02).translate(
        (i * across) / 3,
        floor + foot + high / 2,
        0,
      ),
      PART.load,
    ]),
    ...[-1, 1].map((i): [BufferGeometry, Part] => [
      sack(across * 0.94, high * 1.12, along / 2.15).translate(
        0.03 * i,
        floor + foot + high * 1.45,
        (i * along) / 4.1,
      ),
      PART.load,
    ]),
  ]);
}

/** A toothed wheel that lies flat. */
function wheel(radius: number, thick: number, teeth: number): BufferGeometry {
  const rim = Array.from({ length: teeth * 4 }, (_, i) => {
    const far = i % 4 < 2 ? radius : radius * 0.78;
    const turn = ((i + (i % 2 ? -0.2 : 0.2)) / (teeth * 4)) * 2 * Math.PI;
    return new Vector2(Math.cos(turn) * far, Math.sin(turn) * far);
  });
  const shape = new Shape(rim);
  shape.holes.push(new Path().absarc(0, 0, radius * 0.3, 0, 2 * Math.PI, true));
  return new ExtrudeGeometry(shape, {
    depth: thick,
    bevelEnabled: false,
    curveSegments: 5,
  }).rotateX(-Math.PI / 2);
}

function machineParts(): BufferGeometry {
  const [across, up, along] = CRATE.parts;
  const high = up * 0.72;
  const floor = -up / 2;
  const bar = (x: number, y: number): [BufferGeometry, Part] => [
    new CylinderGeometry(0.12, 0.12, along * 1.04, 7).rotateX(Math.PI / 2).translate(x, y, 0),
    PART.load,
  ];
  const lid = floor + high;
  return joined([
    [new BoxGeometry(across, high, along).translate(0, floor + high / 2, 0), PART.box],
    [wheel(0.56, 0.17, 9).translate(-0.33, lid, 0), PART.load],
    bar(0.43, lid + 0.11),
    bar(0.7, lid + 0.11),
    bar(0.56, lid + 0.29),
  ]);
}

function tank(): BufferGeometry {
  const [across, up] = CRATE.water;
  const r = across / 2;
  const floor = -up / 2;
  const outline = [
    [0.86, 0.09],
    [1, 0.15],
    [1, 0.8],
    [0.93, 0.88],
    [0.6, 0.94],
    [0.2, 0.955],
    [0.2, 1],
    [0, 1],
  ].map(([out, high]) => new Vector2(out! * r, floor + high! * up));
  return joined([
    [new CylinderGeometry(r * 0.94, r * 0.94, 0.12, 12).translate(0, floor + 0.06, 0), PART.foot],
    [new LatheGeometry(outline, 14), PART.load],
  ]);
}

const LOADS: Record<Store, () => BufferGeometry> = {
  food: sacks,
  parts: machineParts,
  water: tank,
};
export const loadOf = (store: Store): BufferGeometry => LOADS[store]();

/** The floor that a load has stood on. In a net it is a board, or nobody could see it from the side. */
export function traceOf(store: Store, isHung = false): BufferGeometry {
  const [across, up, along] = CRATE[store];
  const floor = new BoxGeometry(across, isHung ? 0.16 : 0.001, along).translate(0, -up / 2, 0);
  return joined([[floor, PART.foot]]);
}

/** A rope a meter long that hangs down from where it is fixed. */
export const ropeOf = (): BufferGeometry =>
  joined([[new BoxGeometry(0.1, 1, 0.1).translate(0, -0.5, 0), PART.foot]]);
