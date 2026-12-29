import { Vector3 } from 'three';
import { blend, PALETTE } from '../../kit/palette';
import { clamp01, lerp, type PartBin, rod, smoothstep } from '../../kit/shapes';
import { addThicket, Bush, tallCropOf, type TallName } from './bush';
import {
  addMaize,
  addPods,
  addTruss,
  addVine,
  beanLeaf,
  shadedLeaf,
  type Stem,
  tomatoLeaf,
} from './climbers';
import { GREEN, PALE, type Planting } from './greens';

interface Wire {
  z: number;
  y: number;
  /** Where its strings are tied to the bed, as a z coordinate. */
  foot: number;
}

/** Where the tall crops stand: a long bed behind the walkway, under two wires. */
export interface HedgePlace {
  /** The end by the crate and the far end, as x coordinates. */
  from: number;
  to: number;
  /** Top of the bed, and the wires over its front and its back. */
  bed: number;
  wires: readonly [front: Wire, back: Wire];
  bays: number;
}

/** Distance between two strings on a wire. Every second one carries a bushy plant. */
const STRING_PITCH = 0.42;
const FIRST_STRING = 0.12;
/** How high plants stand, as a share of what the wires allow. */
const REACH = { tomato: 0.9, bean: 0.97, maize: 0.62 } as const satisfies Record<TallName, number>;

/** The same for the thicket between the rows, which leaves their tops free. */
const THICKET = { tomato: 0.77, bean: 0.79, maize: 0.46 } as const satisfies Record<
  TallName,
  number
>;
/** Height of plants that are not ready for harvest yet, as a share of that. */
const grownBy = (growth: number): number => lerp(0.16, 1, growth ** 0.6);

/** How close leaves stand on a plant. Those of a bean are broad, so it needs fewer. */
const LEAF_PITCH = { tomato: 0.222, bean: 0.27, maize: 0.3 } as const satisfies Record<
  TallName,
  number
>;

type Climber = 'tomato' | 'bean';
/** Share of the leaves of a bush that hang in the shade of the others. */
const SHADED = 0.32;

const STEM = {
  tomato: { radius: 0.011, color: blend(GREEN.tomato, PALE, 0.2), turns: 4 },
  bean: { radius: 0.0065, color: blend(GREEN.bean, PALE, 0.15), turns: 7 },
} as const;

/**
 * Leaves of one bushy plant lie over each other: old ones in the shade, and outside those that have
 * reached the light. Its back has none, because the other row of plants stands behind it.
 */
function addLeaves(planting: Planting, name: Climber, pitch: number, bush: Bush, stem: Stem): void {
  const { random } = planting;
  const rows = Math.round((bush.length * 0.96) / pitch);
  for (let row = 0; row < rows; row += 1) {
    const u = clamp01(0.06 + (0.94 * (row + 0.5 + (random() - 0.5) * 0.8)) / rows);
    const count = Math.round((0.82 * lerp(1, 0.6, smoothstep(0.75, 1, u))) / pitch);
    for (let i = 0; i < count; i += 1) {
      const turn = lerp(-1.95, 1.95, (i + 0.5 + (random() - 0.5) * 0.8) / count);
      const layer = random();
      const youth = clamp01(smoothstep(0.35, 1, u) + (random() - 0.5) * 0.4);
      const grow = layer < SHADED ? shadedLeaf : name === 'tomato' ? tomatoLeaf : beanLeaf;
      grow(planting, {
        ...bush.at(u, turn),
        name,
        stem,
        out: 0.02 + 0.11 * layer,
        // The rib of a tomato leaf does the rest of the way.
        pull: name === 'tomato' ? 0.45 : 0.15,
        light: smoothstep(-0.25, 0.7, layer),
        size: lerp(1, 0.72, youth) * lerp(0.7, 1.18, random()),
        youth,
      });
    }
  }
}

/** One stem on its string: a few leaves where one can see between the bushes, and what it bears. */
function addClimber(
  planting: Planting,
  name: Climber,
  line: { foot: Vector3; wire: Vector3; side: 1 | -1 },
  height: number,
  isBushy: boolean,
): Stem {
  const { random, growth } = planting;
  const { foot, wire, side } = line;
  const [bed, high] = [foot.y, wire.y - foot.y];
  const stringAt = (y: number): Vector3 => foot.clone().lerp(wire, (y - bed) / high);
  const outside = new Vector3(0, 0, side);
  const bushTop = bed + height;
  // Beans climb past the top of the hedge, up to the wire.
  const climbs = name === 'bean' && growth > 0.5;
  const top = climbs
    ? lerp(bushTop, wire.y - 0.03, lerp(0.4, 1, random()))
    : bushTop - (isBushy ? 0.04 : 0.25 * random());
  const stem = addVine(
    planting,
    stringAt,
    { low: bed, top },
    {
      ...STEM[name],
      isHidden: isBushy && name === 'bean',
    },
  );
  let hand = random() < 0.5 ? 1 : -1;
  let lastTruss = -Infinity;
  const step = (): number => lerp(0.13, 0.21, random());
  for (let y = bed + 0.25 + 0.15 * random(); y < top + 0.1; y += step()) {
    // The last leaf stands at the growing tip.
    const isTip = y > top - 0.1;
    const share = clamp01((y - bed) / high);
    const isAbove = y > bushTop - 0.1;
    hand = -hand;
    const outward = outside
      .clone()
      .multiplyScalar(lerp(0.5, 1, random()))
      .add(new Vector3(hand * 0.7, 0.1, 0))
      .normalize();
    const point = stem.at(y);
    const bears = growth > 0.55 && !isAbove && (!isBushy || share < 0.45);
    if (bears && name === 'tomato' && share < 0.75 && y - lastTruss > 0.4 && random() < 0.28) {
      addTruss(planting, point, outward);
      lastTruss = y;
      continue;
    }
    if (bears && name === 'bean' && random() < 0.4) addPods(planting, point, outward);
    // The lowest leaves of tomatoes are picked off, so their old stems show.
    if (!isAbove && (isBushy || (name === 'tomato' && share < 0.25))) continue;
    const youth = isTip ? 1 : clamp01(share * 0.7 + (isAbove ? 0.25 : 0));
    (name === 'tomato' ? tomatoLeaf : beanLeaf)(planting, {
      name,
      point,
      stem,
      outward,
      share,
      out: isTip ? 0.05 : lerp(0.08, 0.16, random()),
      light: lerp(0.6, 1, random()),
      size: isAbove ? lerp(0.8, 0.5, clamp01((y - bushTop) / 0.4)) : lerp(0.65, 1.1, random()),
      youth,
    });
    if (isTip) break;
  }
  return stem;
}

/** All that grows on the strings between two wires, and maize where it takes their place. */
function addRow(
  parts: PartBin,
  planting: Planting,
  place: HedgePlace,
  row: 0 | 1,
  roofAt: (z: number) => number,
): void {
  const { from, to, bed, wires, bays } = place;
  const { random, foliage, growth } = planting;
  const wire = wires[row];
  const side = row === 0 ? 1 : -1;
  const [length, high] = [from - to, wire.y - bed];
  const count = Math.floor((length - 0.1) / STRING_PITCH);
  for (let i = 0; i <= count; i += 1) {
    const x = from - FIRST_STRING - i * STRING_PITCH;
    const name = tallCropOf(Math.floor(((from - x) / length) * bays));
    const isBushy = i % 2 === row;
    const [foot, top] = [new Vector3(x, bed, wire.foot), new Vector3(x, wire.y, wire.z)];
    const height = high * grownBy(growth) * REACH[name] * lerp(0.92, 1.04, random());
    const bush = new Bush(foot, foot.clone().lerp(top, height / high), side, high, random);
    if (name === 'maize') {
      const stringAt = (y: number): Vector3 => foot.clone().lerp(top, (y - bed) / high);
      // Beans climb between the stalks of maize, as they have for thousands of years.
      if (isBushy) {
        const stem = addVine(
          planting,
          stringAt,
          { low: bed, top: bed + height },
          {
            ...STEM.bean,
            isHidden: true,
          },
        );
        addLeaves(planting, 'bean', LEAF_PITCH.maize, bush, stem);
      }
      // The roof comes down to the wall, so leaves need more room there.
      const roof = roofAt(foot.z + (row === 0 ? -0.1 : 0.3)) - 0.2;
      addMaize(planting, foot.clone().add(new Vector3(0, 0, -side * 0.08)), roof);
      continue;
    }
    // On a bushy plant one sees the string only between its leaves and the wire.
    if (isBushy)
      foliage.cane(
        [0, 0.5, 1].map((u) => top.clone().lerp(foot, u * clamp01(1.05 - height / high))),
        0.0024,
        () => PALETTE.rope,
        1,
      );
    else parts.add('plants', rod(top, foot, 0.0024, 5), PALETTE.rope);
    const stem = addClimber(planting, name, { foot, wire: top, side }, height, isBushy);
    if (isBushy) addLeaves(planting, name, LEAF_PITCH[name], bush, stem);
  }
}

/**
 * Two rows of tall crops, trained up strings on both sides of one bed. Every second string carries a
 * bushy plant, and between those one looks at stems and fruit and through to the other row.
 */
export function growHedge(
  parts: PartBin,
  planting: Planting,
  place: HedgePlace,
  roofAt: (z: number) => number,
): void {
  const { from, to, bed, wires, bays } = place;
  const [front, back] = wires;
  const high = ((front.y + back.y) / 2 - bed) * grownBy(planting.growth);
  addThicket(
    planting.foliage,
    {
      from: from - FIRST_STRING,
      to: to + 0.3,
      bed,
      middle: (front.foot + back.foot) / 2,
      plantPitch: STRING_PITCH,
    },
    (x) => {
      const name = tallCropOf(Math.floor(clamp01((from - x) / (from - to)) * bays));
      return { name, high: high * THICKET[name] };
    },
    planting.random,
  );
  for (const row of [0, 1] as const) addRow(parts, planting, place, row, roofAt);
}
