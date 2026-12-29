import { type Color, Vector3 } from 'three';
import { blend, PALETTE } from '../../kit/palette';
import { gridSurface, type PartBin, softBox } from '../../kit/shapes';
import { addCabin, lampIn, type Slice } from './cabin';
import {
  addBuckles,
  addCloak,
  addLacing,
  addRing,
  type CloakWear,
  type Mend,
  outward,
  Shape,
} from './cloak';
import { addMullions, type CommonPlan, furnish } from './common';
import {
  cabinAt,
  cabinWalls,
  type Cloak,
  CLOAKS,
  type CloakName,
  TENT,
  WINDOW_SIZES,
  windowUp,
  WINDOWS,
} from './plan';
import { addPlate, addPort, type Port, portAt, type PortDress } from './port';
import type { Spot } from './shapes';
import type { Veils } from './veils';

/** A window, in the space of the foot of its piece. */
export interface Pane {
  center: Vector3;
  heading: number;
  width: number;
  height: number;
}

export interface BerthPlan {
  name: CloakName | 'tent';
  /** Whether the cloth ends here in the point with the water tank. */
  isPoint: boolean;
  /** Cushions that later hands have sewn: on the side that the wind blows at, and around windows. */
  mends: readonly Mend[];
  /** For a deck without cabins, which is the room for everybody. */
  common?: Omit<CommonPlan, 'cloak' | 'wear' | 'random'>;
}

/** The pieces that ships are made of, with eight cabins each. */
export const BERTHS: Record<CloakName, BerthPlan> = {
  wide: {
    name: 'wide',
    isPoint: false,
    mends: [
      { lobe: 9, row: 0, cloth: 'linen' },
      { lobe: 10, row: 0, cloth: 'green' },
      { lobe: 13, row: 1, cloth: 'scorched' },
      { lobe: 14, row: 1, cloth: 'scorched' },
      { lobe: 11, row: 2, cloth: 'green' },
      { lobe: 7, row: 3, cloth: 'linen' },
      { lobe: 5, row: 2, cloth: 'green' },
    ],
  },
  narrow: {
    name: 'narrow',
    isPoint: true,
    mends: [
      { lobe: 8, row: 0, cloth: 'green' },
      { lobe: 10, row: 1, cloth: 'scorched' },
      { lobe: 6, row: 1, cloth: 'linen' },
      { lobe: 7, row: 2, cloth: 'scorched' },
      { lobe: 9, row: 3, cloth: 'green' },
      { lobe: 4, row: 4, cloth: 'linen' },
    ],
  },
  slim: {
    name: 'slim',
    isPoint: true,
    mends: [
      { lobe: 5, row: 0, cloth: 'scorched' },
      { lobe: 6, row: 0, cloth: 'green' },
      { lobe: 9, row: 2, cloth: 'green' },
      { lobe: 11, row: 1, cloth: 'scorched' },
      { lobe: 8, row: 3, cloth: 'linen' },
    ],
  },
};

const CURTAINS: readonly Color[] = [
  PALETTE.linen,
  PALETTE.accent,
  blend(PALETTE.clay, PALETTE.accent, 0.4),
  blend(PALETTE.leaf, PALETTE.linen, 0.5),
  PALETTE.lining,
  blend(PALETTE.wool, PALETTE.linen, 0.35),
];

export interface Berths {
  shape: Shape;
  /** One for each cabin: its groups of parts, its lamp, and its windows. */
  rooms: { mesh: string; veil: string; lamp: Vector3; panes: Pane[]; spots: Spot[] }[];
  /** Lamps and windows of a room for everybody. */
  common: { lamps: Vector3[]; panes: Pane[]; spots: Spot[] };
}

/** Two or three decks of cabins in one piece of the cloak. */
export function addBerths(
  parts: PartBin,
  veils: Veils,
  { name, isPoint, mends, common }: BerthPlan,
  { wear, random }: CloakWear,
): Berths {
  const { from, to, lobes, decks }: Cloak = name === 'tent' ? TENT : CLOAKS[name];
  const isWorn = wear > 0.5;
  const shape = new Shape(from, to, lobes);
  const rooms: Berths['rooms'] = [];
  const ports: { port: Port; dress: PortDress; room: number; floor: number }[] = [];
  const plates: Port[] = [];
  const commonPorts = (common?.ports ?? []).map((plan) => portAt(shape, plan));
  const shared: Berths['common'] = { lamps: [], spots: [], panes: commonPorts.map(paneOf) };
  let room = 0;
  decks.forEach((deck, d) => {
    if (deck.cabins === 0) {
      if (!common) throw new Error('A deck without cabins needs a plan');
      const { floor, height } = deck;
      const slice = { shape, from: 0, to: 1, floor, height, room: common.room, veil: common.veil };
      Object.assign(
        shared,
        furnish(
          parts,
          veils,
          slice,
          { ...common, ports: commonPorts, random },
          common.solids ?? [],
        ),
      );
      return;
    }
    const walls = cabinWalls(lobes, deck, d);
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
      addCabin(parts, veils, slice, deck.bunks, random);
      rooms.push({ mesh: slice.room, veil: slice.veil, lamp: lampIn(slice), panes: [], spots: [] });
      room += 1;
    }
    for (const window of WINDOWS[name][d]!) {
      const { lobe, size, curtain = 0, lid, later } = window;
      const y = deck.floor + windowUp(lobes, window) + (random() - 0.5) * 0.1;
      const port = portAt(shape, { lobe, y, ...WINDOW_SIZES[size] });
      if (isWorn && later === 'plate') {
        plates.push(port);
        continue;
      }
      const cabin = first + cabinAt(lobes, deck, d, lobe);
      ports.push({
        port,
        room: cabin,
        floor: deck.floor,
        dress: {
          room: `cabin${cabin}`,
          veil: `veil${cabin}`,
          ...(lid !== undefined && { lid }),
          hasLostLid: isWorn && later === 'lost lid',
          ...(curtain > 0 && {
            curtain: {
              share: curtain,
              color: CURTAINS[(cabin * 5 + lobe) % CURTAINS.length]!,
              from: lobe % 2 ? 1 : -1,
            },
          }),
        },
      });
    }
  });
  const openings = [...ports.map(({ port }) => port), ...plates, ...commonPorts];
  const skin = addCloak(parts, {
    shape,
    belts: decks
      .map(({ floor }) => floor)
      .slice(1)
      .concat(isPoint ? [to - from - 2.95] : []),
    solids: [...openings.map(({ solid }) => solid), ...(common?.solids ?? [])],
    ports: openings,
    ...{ mends, wear, random, isNear: common !== undefined },
    ...(common?.print && { print: common.print }),
  });
  for (const { port, dress } of ports) addPort(parts, veils, port, dress);
  for (const port of plates) addPlate(parts, port);
  commonPorts.forEach((port, i) => {
    const { lid } = common!.ports[i]!;
    addPort(parts, veils, port, {
      room: common!.room,
      veil: common!.veil,
      isLined: true,
      ...(i === 0 && { detail: 1.6 }),
      ...(lid !== undefined && { lid }),
    });
    if (i === 0) addMullions(parts, port);
  });
  addRing(parts, shape, 0.1, { height: 0.26, clamps: lobes });
  if (common) addBuckles(parts, skin, shape, 0.36);
  addLacing(parts, shape);
  if (isPoint) addPoint(parts, shape);
  else closeTop(parts, shape);
  for (const { port, room: number, floor } of ports) {
    const { panes, spots } = rooms[number]!;
    panes.push(paneOf(port));
    // Whoever is awake at night looks out of the window that is farthest from the bunks.
    const at = port.space(0, 0, -0.75).setY(floor);
    const spot = { at, heading: port.angle, seated: false };
    if (spots.length === 0 || port.width > 0.6) spots.splice(0, 1, spot);
  }
  return { shape, rooms, common: shared };
}

export const paneOf = ({ space, angle, width, height }: Port): Pane => ({
  center: space(0, 0, -0.18),
  heading: angle,
  width,
  height,
});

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
