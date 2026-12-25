import { type Vector3 } from 'three';
import type { HomeDescription } from '../../homes/description';
import { byWeight, type Form } from './form';
import type { Hole } from './shapes';
import { at } from './things';

type Stand = HomeDescription['stands'][number];

/** Places that the lamps, the people, and the furniture share. */
export interface RoomPlan {
  table: { x: number; z: number; high: number };
  /** The brightest one. */
  lamp: Vector3;
  /** All lamps in the living room, the brightest first. */
  lamps: Vector3[];
  /** The lamp of the second cabin. */
  bunk?: Vector3;
  stands: Stand[];
}

type Placing = (x: number, z: number, heading: number, more?: Partial<Stand>) => Stand;

/** Four homes, four ways to live: around bread, around a trade, around a loom, around a fire. */
export function planRoom(form: Form): RoomPlan {
  const { isBorn, isOther } = form.wishes;
  const stand: Placing = (x, z, heading, more = {}) => ({
    at: [x, form.floor, z],
    heading,
    seated: false,
    ...more,
  });
  if (isBorn) return isOther ? planStove(form, stand) : planBow(form, stand);
  return isOther ? planWorkshop(form, stand) : planKitchen(form, stand);
}

function planKitchen(form: Form, stand: Placing): RoomPlan {
  const { window, floor, room } = form;
  const w = window.x;
  const table = { x: w - 0.2, z: -0.42, high: 0.74 };
  const lamp = at(table.x + 0.12, floor + 1.92, table.z);
  return {
    table,
    lamp,
    lamps: [
      lamp,
      at(w - 2.35, floor + berthLampOf(form), room.back + 0.13),
      at(w + 0.9, floor + 1.32, -1.62),
      at(room.right - 0.36, floor + 1.92, -0.5),
      at(w - 0.95, floor + 2.1, 0.45),
    ],
    stands: [
      stand(w - 0.42, 0.62, -0.5, { task: 'plant' }),
      stand(w - 1.02, -0.32, 0.75, { seated: true }),
      stand(w + 0.92, -0.32, -0.35, { seated: true }),
      stand(w + 0.32, 0.5, 0.15, { low: true }),
      stand(w - 0.25, -1.16, 0.05, { task: 'table' }),
      stand(w + 0.74, -1.12, -0.1),
    ],
  };
}

function planWorkshop(form: Form, stand: Placing): RoomPlan {
  const { window, floor, room, second } = form;
  const w = window.x;
  const table = { x: w + 0.35, z: -0.5, high: 0.74 };
  const lamp = at(table.x, floor + 1.98, table.z + 0.05);
  return {
    table,
    lamp,
    lamps: [
      lamp,
      at(table.x - 0.45, lamp.y, lamp.z),
      at(table.x + 0.45, lamp.y, lamp.z),
      at(w + 1.75, floor + 1.32, room.back + 0.36),
      at(w - 0.85, floor + 1.75, room.back + 0.22),
    ],
    bunk: at(second!.to - 0.85, floor + 1.72, -0.35),
    stands: [
      stand(w + 0.74, 0.5, 0.6, { task: 'plant' }),
      stand(w - 0.85, -0.42, 0.85, { seated: true }),
      stand(w + 1.4, -0.42, -0.75, { seated: true }),
      stand(w - 0.25, 0.42, -0.1, { low: true }),
      stand(w + 0.3, -1.2, -0.05, { task: 'table' }),
      stand(w - 0.5, -1.25, 0),
    ],
  };
}

function planBow(form: Form, stand: Placing): RoomPlan {
  const { window, floor, room, wishes } = form;
  const w = window.x;
  const table = { x: w - 0.25, z: -0.5, high: 0.74 };
  const hang = byWeight(wishes, 2.05, 1.95, 1.9);
  const lamp = at(table.x + 0.1, floor + hang, table.z);
  const bed = nicheOf(form).y0 - floor;
  return {
    table,
    lamp,
    lamps: [
      lamp,
      at(table.x + 0.42, floor + hang + 0.22, table.z - 0.12),
      at(table.x - 0.24, floor + hang + 0.3, table.z + 0.1),
      at(w - 1.9, floor + bed + 0.86, room.back - 0.55),
      at(w + 3.05, floor + byWeight(wishes, 2.0, 1.72, 1.52), -0.45),
    ],
    stands: [
      stand(plantOf(form) + 0.62, 0.3, -0.6, { task: 'plant' }),
      stand(w - 1.2, -0.42, 0.85, { seated: true }),
      stand(w + 0.78, -0.4, -0.4, { seated: true }),
      stand(w + 0.42, 0.34, 0.15, { low: true }),
      stand(w - 0.3, -1.22, 0.05, { task: 'table' }),
      stand(w + 0.42, -1.18, -0.05),
      // The bench at the wall shows only through a wide window.
      ...(window.width > 2.4 ? [stand(w - 2.05, -0.66, 0.9, { seated: true })] : []),
    ],
  };
}

function planStove(form: Form, stand: Placing): RoomPlan {
  const { window, floor, room, wishes } = form;
  const w = window.x;
  // Behind a narrow window everybody moves toward the middle.
  const shift = Math.max(0, 1.18 - window.width / 2);
  const table = { x: w - 0.35 + shift, z: -0.35, high: 0.74 };
  const lamp = at(table.x + 0.05, floor + byWeight(wishes, 2.02, 1.94, 1.9), table.z);
  return {
    table,
    lamp,
    lamps: [
      lamp,
      // The fire, and one behind each niche.
      at(w + STOVE, floor + 0.62, room.back + 1.05),
      at(w - 0.92, floor + 1.62, room.back + 0.2),
      at(w - 0.1, floor + 1.62, room.back + 0.2),
      at(Math.min(room.right - 0.3, w + 1.95), floor + 1.75, -0.45),
    ],
    stands: [
      stand(w + 0.42, 0.24, 0.55, { task: 'plant' }),
      stand(w + (wishes.weight === 2 ? 0.14 : 0.42), room.back + 0.34, -0.1, { seated: true }),
      stand(w - 1.08 + shift, -0.25, 0.8, { seated: true }),
      stand(w + 0.08 + shift / 2, 0.36, -0.1, { low: true }),
      stand(w - 0.12, -1.1, 0, { task: 'table' }),
      stand(w - 0.72, -1.12, 0.3),
    ],
  };
}

/** How far to the right of the window the stove stands, and its hood on the roof with it. */
export const STOVE = 1.12;

/** Height of the light at the berth: below the bunk where one hops up to it. */
export const berthLampOf = ({ wishes }: Form): number => byWeight(wishes, 1.24, 1.72, 1.3);

/** Place of the large plant beside the window of the born. */
export const plantOf = ({ window }: Form): number =>
  window.x - window.width / 2 + (window.width > 2.4 ? 0.08 : -0.3);

/**
 * The opening of the bed. On a light world it lies as high as one hops; on a heavy one nobody climbs.
 * It ends below the arches, which come down behind its wall.
 */
export function nicheOf({ window, floor, room, roof, thick, frame, wishes }: Form): Hole {
  const [x0, x1] = [window.x - 2.28, window.x - 0.62];
  const ceiling = roof.heightAt((x0 + x1) / 2, room.back - 0.96, -thick - 0.05) - frame - 0.1;
  const high = byWeight(wishes, 1.2, 1.22, 1.12);
  const y0 = Math.max(
    floor + 0.28,
    Math.min(floor + byWeight(wishes, 1.5, 0.42, 0.28), ceiling - high),
  );
  return { x0, x1, y0, y1: Math.min(y0 + high, ceiling) };
}
