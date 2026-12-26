import { Vector3 } from 'three';
import { setDown } from './making';
import type { Step, Where, Window } from './making-ways';
import { blend, PALETTE, shade } from './palette';
import { type PartBin, rod, softBox, turned } from './shapes';

/**
 * What came from the ship weighs tons, and most worlds have no crane yet. So the ship sends its
 * carrier: a frame with two tanks and four engines, which lets the load down on a long line, lets go
 * of it, and rises again. Both come from so high that the load hardly changes its size where one
 * sees it, although it starts as a point.
 */
const FROM_METERS = 110;

export interface CarrierOptions {
  /** Name of its mesh; begins with "making-". A house with two loads has two. */
  name: string;
  /** Middle of the load, at the height where the slings meet. */
  hook: Vector3;
  /** Where the slings hold the load. */
  holds: readonly Vector3[];
  /** Length of the line between hook and carrier, so that no dust is blown up. */
  lineMeters?: number;
}

/** Draws the carrier over a load, in the space of the object. */
export function addCarrier(parts: PartBin, options: CarrierOptions): void {
  const { name, hook, holds, lineMeters = 7 } = options;
  const at = (x: number, y: number, z: number): Vector3 =>
    new Vector3(hook.x + x, hook.y + lineMeters + y, hook.z + z);
  for (const hold of holds) parts.add(name, rod(hold, hook, 0.022, 3), PALETTE.webbing);
  parts.add(name, softBox([0.16, 0.24, 0.16], hook.toArray(), 0), PALETTE.accent);
  parts.add(name, rod(hook, at(0, 0, 0), 0.025, 4), PALETTE.fitting);
  parts.add(name, rod(at(-0.4, 0, 0), at(0.4, 0, 0), 0.24, 8), PALETTE.steel);
  addFrame(parts, name, at);
  for (const x of [-0.72, 0.72]) {
    const outline = Array.from({ length: 6 }, (_, i): [number, number] => {
      const tilt = (i / 5 - 0.5) * Math.PI;
      return [Math.max(0.001, 0.62 * Math.cos(tilt)), 0.62 * Math.sin(tilt)];
    });
    parts.add(name, turned(outline, at(x, 0.72, 0).toArray(), 10), PALETTE.linen);
    parts.add(name, rod(at(x, 0.66, 0), at(x, 0.78, 0), 0.632, 10), PALETTE.webbing);
  }
  for (const x of [-1, 1]) for (const z of [-1, 1]) addEngine(parts, name, at, x, z);
}

type At = (x: number, y: number, z: number) => Vector3;

const REACH = { x: 1.55, z: 1.15 } as const;

function addFrame(parts: PartBin, name: string, at: At): void {
  const { x, z } = REACH;
  const beam = (from: Vector3, to: Vector3): unknown =>
    parts.add(name, rod(from, to, 0.075, 4), PALETTE.shellDark);
  for (const side of [-1, 1]) {
    beam(at(-x, 0.3, side * z), at(x, 0.3, side * z));
    beam(at(side * x, 0.3, -z), at(side * x, 0.3, z));
    beam(at(side * 0.45, 0.24, -z), at(side * 0.45, 0.24, z));
  }
}

/** The engines lean outward, so that they do not blow on the load. */
function addEngine(parts: PartBin, name: string, at: At, x: number, z: number): void {
  const throat = at(x * REACH.x, 0.35, z * REACH.z);
  const bell = turned(
    [
      [0.14, 0],
      [0.13, -0.12],
      [0.24, -0.34],
      [0.33, -0.66],
      [0.29, -0.64],
      [0.1, -0.16],
    ],
    [0, 0, 0],
    10,
  );
  bell.rotateZ(x * 0.32).rotateX(-z * 0.32);
  bell.translate(throat.x, throat.y, throat.z);
  parts.add(name, bell, blend(shade(PALETTE.steel, 0.6), PALETTE.woodDark, 0.3));
  parts.add(name, softBox([0.34, 0.3, 0.34], throat.toArray(), 0), PALETTE.shell);
}

/** The load and its carrier come down as one, and the carrier leaves at once. */
export function carried(
  load: Where,
  [comes, done]: Window,
  { name, hook }: Pick<CarrierOptions, 'name' | 'hook'>,
): Step[] {
  const from = [hook.x, FROM_METERS, hook.z] as const;
  return [
    setDown(load, [comes, done], { from }),
    setDown({ mesh: name }, [comes, done], { from, goes: done + 0.012 }),
  ];
}
