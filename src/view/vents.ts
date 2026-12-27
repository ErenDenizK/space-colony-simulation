/**
 * Where air and smoke leave a building: through its windows and through its door.
 *
 * The soot of a fire stands above these openings on the wall and lies in front of them on the
 * ground, so the ground and the shader have to know the same ones.
 */

import type { ObjectModel } from './objects/model.ts';

/** One opening, or a row of them in one wall. In the space of the object, in meters. */
export interface Vent {
  /** Middle of it, along x and z. */
  x: number;
  z: number;
  top: number;
  /** Half its width. */
  half: number;
  /** Direction that it faces, as an angle around y. */
  heading: number;
}

/** Openings that the shader looks at. */
export const MAX_VENTS = 4;
const DOOR = { half: 0.6, top: 2.3 };

/** The windows of an object, those of one wall taken together. The widest come first. */
export function windowsOf({ windows }: Pick<ObjectModel, 'windows'>): Vent[] {
  const walls = new Map<string, { low: number; high: number; vent: Vent }>();
  for (const { center, heading, width, height } of windows) {
    const [x, y, z] = center;
    const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
    /** How far to the right it lies, and how far out, for somebody who looks out of it. */
    const [right, out] = [cos * x - sin * z, sin * x + cos * z];
    const wall = `${heading.toFixed(1)} ${out.toFixed(0)}`;
    const before = walls.get(wall);
    const low = Math.min(right - width / 2, before?.low ?? Infinity);
    const high = Math.max(right + width / 2, before?.high ?? -Infinity);
    const middle = (low + high) / 2;
    const top = Math.max(y + height / 2, before?.vent.top ?? 0);
    const vent = {
      x: cos * middle + sin * out,
      z: cos * out - sin * middle,
      ...{ top, half: (high - low) / 2, heading },
    };
    walls.set(wall, { low, high, vent });
  }
  return [...walls.values()].map(({ vent }) => vent).sort((a, b) => b.half - a.half);
}

/** Four numbers for each opening, as the shader reads them: x, top, z, and half its width or 0. */
export function ventNumbers(model: ObjectModel): [number, number, number, number][] {
  const list = windowsOf(model)
    .slice(0, MAX_VENTS - 1)
    .map(({ x, top, z, half }): [number, number, number, number] => [x, top, z, half]);
  // The last lamp hangs over the door.
  const [x, , z] = model.door?.at ?? model.lamps.at(-1)?.at ?? [];
  if (x !== undefined && z !== undefined) list.push([x, DOOR.top, z, DOOR.half]);
  while (list.length < MAX_VENTS) list.push([0, 0, 0, 0]);
  return list;
}
