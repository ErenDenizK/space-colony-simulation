import { type Color, Vector3 } from 'three';
import { blend, PALETTE } from '../../kit/palette';
import { gridSurface, type PartBin, softBox } from '../../kit/shapes';
import { addCabin, lampIn, type Slice } from './cabin';
import { addCloak, addLacing, addRing, type CloakWear, outward, Shape } from './cloak';
import { CLOAKS, type CloakName, type Deck } from './plan';
import { addPort, type Port, portAt, type PortDress, type PortPlan } from './port';
import type { Veils } from './veils';

/** What the lamps of a piece light, in the space of its foot. */
export interface Lit {
  room: number;
  lamp: Vector3;
}

export interface Pane {
  room: number;
  center: Vector3;
  heading: number;
  width: number;
  height: number;
}

const TALL = { width: 0.56, height: 0.88 };
const SMALL = { width: 0.5, height: 0.52 };

/**
 * Windows of each deck: the cushion, with `s` for a small one, and how much higher or lower it is
 * than its neighbors. Bunks and pipes are where they are, so the rows are never quite straight.
 */
const WINDOWS: Record<CloakName, readonly (readonly (readonly [number, number, 's'?])[])[]> = {
  wide: [
    [[3, 0], [5, 0], [8, 0.1, 's'], [10, 0], [13, 0], [14, 0], [17, 0.12, 's'], [19, 0], [22, 0], [24, 0.1, 's']],
    [[2, 0], [6, 0], [7, 0], [9, 0.14, 's'], [12, 0], [15, 0.05], [18, 0], [21, 0.1, 's'], [25, 0]],
  ],
  narrow: [
    [[2, 0], [4, 0.12, 's'], [6, 0], [9, 0], [11, 0], [14, 0.1, 's'], [16, 0]],
    [[3, 0], [7, 0], [8, 0.1, 's'], [10, 0], [13, 0], [17, 0]],
    [[4, 0], [6, 0.08, 's'], [9, 0], [12, 0], [15, 0]],
  ],
};

const CURTAINS: readonly Color[] = [
  PALETTE.linen,
  PALETTE.accent,
  blend(PALETTE.clay, PALETTE.accent, 0.4),
  blend(PALETTE.leaf, PALETTE.linen, 0.5),
  PALETTE.lining,
  blend(PALETTE.wool, PALETTE.linen, 0.35),
];

/** Where the walls between the cabins of a deck stand, as cushions counted from the mast. */
function wallsOf(lobes: number, deck: Deck, index: number): number[] {
  const step = lobes / deck.cabins;
  return Array.from({ length: deck.cabins + 1 }, (_, i) => Math.round(i * step + (index % 2)));
}

export interface Berths {
  lamps: Lit[];
  panes: Pane[];
}

/** Two or three decks of cabins in one piece of the cloak. */
export function addBerths(
  parts: PartBin,
  veils: Veils,
  name: CloakName,
  { wear, random }: CloakWear,
): Berths {
  const { from, to, lobes, decks } = CLOAKS[name];
  const shape = new Shape(from, to, lobes);
  const lamps: Lit[] = [];
  const ports: { port: Port; dress: PortDress; room: number }[] = [];
  let room = 0;
  decks.forEach((deck, d) => {
    const walls = wallsOf(lobes, deck, d);
    const first = room;
    for (let i = 0; i < deck.cabins; i += 1) {
      const slice: Slice = {
        shape,
        from: walls[i]! / lobes,
        to: walls[i + 1]! / lobes,
        floor: deck.floor,
        height: deck.height,
        room: `cabin${room}`,
        veil: `veil${room}`,
      };
      addCabin(parts, veils, slice, random);
      lamps.push({ room, lamp: lampIn(slice) });
      room += 1;
    }
    for (const [lobe, up, small] of WINDOWS[name][d]!) {
      const plan: PortPlan = { lobe, y: deck.floor + 1.42 + up, ...(small ? SMALL : TALL) };
      // The last cabin goes on past the mast.
      const counted = lobe < walls[0]! ? lobe + lobes : lobe;
      const cabin = first + walls.findLastIndex((wall) => wall <= counted);
      const draw = random();
      ports.push({
        port: portAt(shape, plan),
        room: cabin,
        dress: {
          room: `cabin${cabin}`,
          veil: `veil${cabin}`,
          paint: wear > 0.5 && draw > 0.8 ? PALETTE.shell : PALETTE.shellDark,
          ...(random() < 0.34 && { lid: 0.7 + random() * 0.35 }),
          ...(draw < 0.72 && {
            curtain: {
              share: draw < 0.2 ? 1 : 0.28 + draw * 0.5,
              color: CURTAINS[(cabin * 5 + lobe) % CURTAINS.length]!,
              from: lobe % 2 ? 1 : -1,
            },
          }),
        },
      });
    }
  });
  addCloak(parts, {
    shape,
    belts: decks.map(({ floor }) => floor).slice(1).concat(name === 'narrow' ? [7.95] : []),
    solids: ports.map(({ port }) => port.solid),
    ports: new Set(ports.map(({ port }) => port.lobe)),
    wear,
    random,
  });
  for (const { port, dress } of ports) addPort(parts, veils, port, dress);
  addRing(parts, shape, 0.1, { height: 0.26, clamps: lobes });
  addLacing(parts, shape);
  if (name === 'narrow') addPoint(parts, shape);
  else closeTop(parts, shape);
  return {
    lamps,
    panes: ports.map(({ port, room: number }) => ({
      room: number,
      center: port.space(0, 0, -0.18),
      heading: port.angle,
      width: port.width,
      height: port.height,
    })),
  };
}

/** Whatever stands on this piece hides its upper end, but a lamp must not shine out of it. */
function closeTop(parts: PartBin, shape: Shape): void {
  const y = shape.height - 0.02;
  parts.add('hard', disc(shape, y, shape.radius(y) - 0.05), PALETTE.shellDark);
}

function disc(shape: Shape, y: number, radius: number, sides = 40): ReturnType<typeof gridSurface> {
  const ring = (reach: number): Vector3[] =>
    Array.from({ length: sides }, (_, i) =>
      shape.middle(y).addScaledVector(outward((i / sides) * Math.PI * 2), reach),
    );
  return gridSurface([ring(radius), ring(radius * 0.4), ring(0.001)], { closed: true });
}

/** The point of the cloak: a hard cap with the valve of the water tank, held to the mast. */
function addPoint(parts: PartBin, shape: Shape): void {
  const y = shape.height;
  const r = shape.radius(y);
  addRing(parts, shape, y - 0.05, { height: 0.3, out: 0.12, clamps: 8 });
  const ring = (reach: number, up: number): Vector3[] =>
    Array.from({ length: 24 }, (_, i) =>
      shape
        .middle(y)
        .addScaledVector(outward((i / 24) * Math.PI * 2), reach)
        .setY(y + up),
    );
  parts.add(
    'hard',
    gridSurface([ring(r, 0.06), ring(r * 0.94, 0.16), ring(r * 0.6, 0.26), ring(0.001, 0.3)], {
      closed: true,
    }),
    PALETTE.shell,
  );
  const top = shape.middle(y);
  parts.add('hard', softBox([0.3, 0.24, 0.3], [top.x, y + 0.36, top.z], 0.05), PALETTE.accent);
}
