import { Vector3 } from 'three';
import type { BuildContext } from '../../contract';
import type { Leaf } from '../../kit/hall/door';
import type { PartBin } from '../../kit/shapes';
import { addCommon } from './common';
import { MovedBin } from './cloak';
import { addHold, addRingBeams } from './hold';
import { addPod } from './legs';
import { addMast, mastSpace } from './mast';
import { boxLoop, soilLip } from '../../kit/soft-parts';
import { BELLY_ANGLE, HOLD, MAST, RING_METERS } from './plan';
import type { Pane } from './berths';
import { addUmbrella, type Rib } from './umbrella';
import type { Veils } from './veils';

export interface Hull {
  leaf: Leaf;
  panes: Pane[];
  common: Vector3[];
  lock: Vector3;
  porch: Vector3;
  door: Vector3;
  rampEnd: number;
}

/** Ribs from one angle to another, at even steps. */
const fan = (from: number, to: number, bays: number, tip: (share: number) => [reach: number, y: number]): Rib[] =>
  Array.from({ length: bays + 1 }, (_, i) => {
    const share = i / bays;
    const [reach, y] = tip(share);
    return { angle: from + (to - from) * share, reach, y };
  });

/** The ship for 80 without its cabins and without what lies in its hold. */
export function addHull(parts: PartBin, veils: Veils, { footing, random }: BuildContext, wear: number): Hull {
  const origin = new Vector3(MAST.x, RING_METERS, MAST.z);
  const moved = new MovedBin(parts, origin);
  // Curtains and lamps are kept apart from the other parts, so they are built where they belong.
  const room = addCommon(moved, veils, { wear, random });
  veils.move('pendants', origin);
  const hold = addHold(parts, footing, wear, random);
  addRingBeams(parts, room.shape, origin);
  for (const x of [-1, 1] as const) for (const z of [-1, 1] as const) addPod(parts, footing, [x, z], wear);
  const middle = room.shape.middle(0).add(origin);
  const base = { middle: middle.setY(RING_METERS - 0.12), radius: room.shape.radius(0) + 0.24, wear, random };
  const raised = addUmbrella(parts, {
    ...base,
    // Lower in front of the large window, so that one sees it from the ground too.
    ribs: fan(-0.64, 0.92, 4, (u) => [8.7 + 1.3 * u, 6.5 + 0.35 * u]),
    brace: ({ x }) => new Vector3(Math.max(-4, Math.min(4.2, x)), HOLD.top - 0.12, HOLD.depth / 2 + 0.03),
  });
  addUmbrella(parts, { ...base, ribs: fan(1.17, 2.1, 3, () => [7.0, 2.35]) });
  addUmbrella(parts, { ...base, ribs: fan(2.62, 3.84, 4, () => [7.0, 2.35]), cut: wear > 0.5 ? [2] : [] });
  soilLip(parts, footing, boxLoop(new Vector3(MAST.x, 0, MAST.z), 0.9, 1, 0.1, BELLY_ANGLE), {
    heightMeters: 0.13,
    reachMeters: 0.35,
    overlapMeters: 0.08,
    detail: 0.4,
    seed: 9,
  });
  addMast(parts, {
    at: mastSpace(MAST.x, MAST.z),
    foot: 0,
    brackets: { heights: [1.7, 3.8, 5.8], reach: 0.4 },
    top: MAST.top,
    stays: [raised[2]!, raised[4]!],
    sideStays: [raised[0]!],
  });
  return {
    ...hold,
    common: room.lamps.map((lamp) => lamp.add(origin)),
    panes: room.ports.map((port) => ({
      room: 0,
      center: port.space(0, 0, -0.18).add(origin),
      heading: port.angle,
      width: port.width,
      height: port.height,
    })),
  };
}
