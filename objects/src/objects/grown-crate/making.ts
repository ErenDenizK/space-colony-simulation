import { Vector3 } from 'three';
import { byHand, grows, type MakingPlan, rises, type Step } from '../../kit/making';
import type { Body } from '../../kit/making-parts';
import { type Field, setFront, SINK_METERS, type Way } from '../../kit/making-ways';
import { lerp } from '../../kit/shapes';
import { type Site, WORLD } from './site';

/** Shade on the ground comes after what it belongs to. */
const SOLID = /^(?!contact$)/;
const UPWARD = [0, 1, 0] as const;
/** The line on which the house meets the ground at the back. */
const HOUSE_BACK = -2.05;

/**
 * All of this comes to a house in which somebody lives. So nothing may pass through its rooms on the
 * way: soil goes along the outside or over the roof, and never up through the floor.
 */
export function grownMaking(site: Site, world: number): MakingPlan {
  if (world === WORLD.thinSoil || world === WORLD.thinIce)
    return { steps: site.stage === 2 ? hill(site, world) : firstBank(site) };
  if (world === WORLD.windy) return { steps: site.stage === 2 ? roof() : fly() };
  return { steps: afloat() };
}

const patches = (): Step =>
  grows({ stage: 'patches', mesh: SOLID }, [0.88, 0.96], { inTurn: true, maybe: true });

/** Walls first. Then the soil is heaped between them, from the tall end to the court. */
function hill(site: Site, world: number): Step[] {
  const isIce = world === WORLD.thinIce;
  // Rammed soil grows in its form as a whole. Blocks are set one by one.
  const masonry = (stage: string, window: readonly [number, number]): Step =>
    isIce
      ? grows({ stage, mesh: SOLID }, window, { inTurn: UPWARD, overlap: 0.9 })
      : rises({ stage, mesh: SOLID }, window);
  return [
    masonry('gable', [0.02, 0.34]),
    grows({ stage: 'wall', mesh: SOLID }, [0.08, 0.3], { inTurn: UPWARD, overlap: 0.9 }),
    grows({ stage: 'sleeve', mesh: SOLID }, [0.28, 0.34]),
    byHand({ stage: 'hill' }, [0.32, 0.66], heapedAlong(site.endX - 1.6)),
    grows({ stage: 'rim', mesh: SOLID }, [0.42, 0.72], { inTurn: [1, 0.4, 0], overlap: 0.9 }),
    grows({ stage: 'terraces', mesh: SOLID }, [0.56, 0.76], { inTurn: [1, 0.4, 0], overlap: 0.9 }),
    masonry('porch', [0.5, 0.72]),
    ...plinth(),
    grows({ stage: 'pipes', mesh: SOLID }, [0.7, 0.8], { inTurn: UPWARD, overlap: 0.6 }),
    grows({ stage: 'stones', mesh: SOLID }, [0.78, 0.9], { inTurn: true, maybe: true }),
    patches(),
  ];
}

const plinth = (): Step[] => [
  rises({ stage: 'plinth', mesh: 'ground' }, [0.68, 0.8]),
  grows({ stage: 'plinth', mesh: SOLID }, [0.64, 0.84], { inTurn: UPWARD, overlap: 0.9 }),
];

/** What was at hand, stacked, and soil behind it: up the back wall first and then onto the roof. */
function firstBank(site: Site): Step[] {
  return [
    grows({ stage: 'sleeve', mesh: SOLID }, [0.02, 0.08]),
    byHand({ stage: 'bank' }, [0.16, 0.6], heapedOutside(site)),
    grows({ stage: 'poles' }, [0.5, 0.62], { inTurn: [1, 0, 0], overlap: 0.7, maybe: true }),
    byHand({ stage: 'roof soil' }, [0.6, 0.78], climbing, { inTurn: true, overlap: 0.3 }),
    grows({ stage: 'roof sacks', mesh: SOLID }, [0.76, 0.9], {
      inTurn: UPWARD,
      overlap: 0.8,
      maybe: true,
    }),
    // Those that lie on the roof wait for the soil that they hold.
    grows({ stage: 'wall', mesh: SOLID, middle: { y: [3, 9] } }, [0.78, 0.9], {
      inTurn: true,
      overlap: 0.8,
      maybe: true,
    }),
    grows({ stage: 'wall', mesh: SOLID }, [0.04, 0.56], { inTurn: UPWARD, overlap: 0.9 }),
    patches(),
  ];
}

/** Bamboo first, tied from the ground up. Then the tiles, from the eaves to the ridge. */
const roof = (): Step[] => [
  grows({ stage: 'frame', mesh: SOLID }, [0.02, 0.4], { inTurn: UPWARD, overlap: 0.9 }),
  grows({ stage: 'tiles' }, [0.38, 0.72], { inTurn: UPWARD, overlap: 0.9 }),
  patches(),
];

/** First all that carries the cloth, then the cloth in strips, and last the plates that mend it. */
const fly = (): Step[] => [
  grows({ mesh: 'hard', middle: { y: [-1, 2.9] } }, [0.03, 0.36], { inTurn: UPWARD, overlap: 0.9 }),
  grows({ mesh: 'hard', test: ({ sizeMeters }) => sizeMeters > 4 }, [0.32, 0.4], {
    inTurn: true,
    maybe: true,
  }),
  grows({ mesh: 'hard', test: ({ sizeMeters }) => sizeMeters < 0.8 }, [0.26, 0.36], {
    inTurn: UPWARD,
    overlap: 0.8,
    maybe: true,
  }),
  byHand({ stage: 'fly' }, [0.4, 0.68], climbing, { inTurn: true, overlap: 0.4 }),
  patches(),
];

const afloat = (): Step[] => [
  grows({ stage: 'skin', mesh: SOLID }, [0.04, 0.34], { inTurn: [1, 0, 0], overlap: 0.8 }),
  grows({ stage: 'net', mesh: SOLID }, [0.44, 0.86], { inTurn: true, overlap: 0.9 }),
  patches(),
];

/**
 * A heap that grows along the house. All that is missing waits as one line inside the gable, on the
 * outline that the heap has there, and that line then travels along the ridge.
 */
const heapedAlong =
  (startX: number): Way =>
  (body, window): Field => {
    const outline = outlineAt(body);
    const reach = body.high.x - startX;
    return (x, _y, z, out) => {
      setFront(out, (x - startX) / reach, window);
      out.x = startX - x;
      out.y = outline(z) - _y;
      out.z = 0;
    };
  };

/** Height for each `z` on the end of the body that is nearest to the gable. */
function outlineAt(body: Body): (z: number) => number {
  const line: { z: number; y: number }[] = [];
  const place = new Vector3();
  for (const part of body.parts)
    for (let i = 0; i < part.corners.length; i += 1) {
      const { x, y, z } = part.cornerAt(i, place);
      if (x < body.low.x + 0.001 && !line.some((p) => Math.abs(p.z - z) < 1e-5))
        line.push({ z, y });
    }
  line.sort((a, b) => a.z - b.z);
  return (z) => {
    const next = line.findIndex((p) => p.z >= z - 1e-5);
    if (next <= 0) return line[next === 0 ? 0 : line.length - 1]!.y;
    const [a, b] = [line[next - 1]!, line[next]!];
    return lerp(a.y, b.y, (z - a.z) / (b.z - a.z));
  };
}

/** Rises from the ground, and what will lean over the house starts beside it. */
const heapedOutside =
  ({ endX }: Site): Way =>
  ({ high }, window): Field =>
  (x, y, z, out) => {
    setFront(out, (y + SINK_METERS) / (high.y + SINK_METERS), window);
    const [fromBack, fromEnd] = [z - HOUSE_BACK, x - endX];
    const isInside = fromBack > 0 && fromEnd > 0;
    out.x = isInside && fromEnd < fromBack ? -fromEnd : 0;
    out.y = -Math.max(0, y + SINK_METERS);
    out.z = isInside && fromBack <= fromEnd ? -fromBack : 0;
  };

/** Pulled up over the roof from its edge at the back. */
const climbing: Way = ({ low, high }, window): Field => {
  const reach = Math.max(0.001, high.z - low.z);
  return (_x, y, z, out) => {
    setFront(out, (z - low.z) / reach, window);
    out.x = 0;
    out.y = low.y - y;
    out.z = low.z - z;
  };
};
