import { Vector3 } from 'three';
import type { BuildContext } from '../../contract';
import type { Solid } from '../../kit/hall/trim';
import { crateSolid } from '../../kit/hall/trim';
import { PALETTE } from '../../kit/palette';
import { type PartBin, softBox } from '../../kit/shapes';
import { boxLoop, soilLip } from '../../kit/soft-parts';
import { addBerths, type Pane, paneOf } from './berths';
import { MovedBin, outward, Shape } from './cloak';
import { addCommon, type CommonPlan } from './common';
import { addGate, addHold, addRingBeams, type Entry, GATE, rampBeams } from './hold';
import { addPod, type PodPlan } from './legs';
import { addMast, mastSpace, type Rope } from './mast';
import {
  BELLY,
  BELLY_ANGLE,
  cloakHeight,
  COMMONS,
  HOLD,
  MAST_ANGLE,
  MAST_GAP,
  NARROW_HOLD,
  POD_RADIUS,
  radiusAt,
  SHIPS,
  TENT,
  type TowerPlace,
} from './plan';
import { addUmbrella, type Rib } from './umbrella';
import type { Beam, Spot } from './shapes';
import type { Veils } from './veils';

const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** One thing that lamps light: its groups of parts, its lamps, and its windows. */
export interface Room {
  mesh: string;
  /** Group of what shines there. */
  shines: string;
  lamps: Vector3[];
  panes: Pane[];
  spots: Spot[];
}

/** What a piece of the ship tells about itself, besides its parts. */
export interface Piece {
  rooms: Room[];
  /** What shines on the ship from outside, lamps first. */
  beams: Beam[];
  entry: Entry | null;
  /** What holds the canopies. */
  ropes: Rope[];
}

interface Crew {
  parts: PartBin;
  veils: Veils;
  context: BuildContext;
  wear: number;
}

const lampsFirst = (beams: readonly Beam[]): Beam[] => [
  ...beams.filter(({ isLamp }) => isLamp),
  ...beams.filter(({ isLamp }) => !isLamp),
];

/** Ribs from one angle to another, at even steps. */
const fan = (
  from: number,
  to: number,
  bays: number,
  tip: (share: number) => [reach: number, y: number],
): Rib[] =>
  Array.from({ length: bays + 1 }, (_, i) => {
    const share = i / bays;
    const [reach, y] = tip(share);
    return { angle: from + (to - from) * share, reach, y };
  });

interface Tower {
  origin: Vector3;
  room: Room;
  shape: Shape;
}

/** A ring with its common room and its mast. The cabins are put on it later. */
function addTower(
  { parts, veils, context, wear }: Crew,
  place: TowerPlace,
  common: Omit<CommonPlan, 'cloak' | 'wear' | 'random'>,
): Tower {
  const { footing, random } = context;
  const origin = v(place.x, place.ring, place.z);
  // Curtains and lamps are kept apart from the other parts, so they are moved apart from them too.
  const built = addCommon(new MovedBin(parts, origin), veils, {
    ...common,
    cloak: place.common,
    wear,
    random,
  });
  veils.move(common.veil, origin);
  addRingBeams(parts, built.shape, origin);
  addMastFoot(parts, footing, place);
  return {
    origin,
    shape: built.shape,
    room: {
      mesh: common.room,
      shines: common.veil,
      lamps: built.lamps.map((lamp) => lamp.add(origin)),
      panes: built.ports.map((port) => {
        const pane = paneOf(port);
        return { ...pane, center: pane.center.add(origin) };
      }),
      spots: built.spots.map((spot) => ({ ...spot, at: spot.at.add(origin) })),
    },
  };
}

function addMastFoot(
  parts: PartBin,
  footing: BuildContext['footing'],
  { x, z }: { x: number; z: number },
): void {
  soilLip(parts, footing, boxLoop(v(x, 0, z), 0.9, 1, 0.1, BELLY_ANGLE), {
    heightMeters: 0.13,
    reachMeters: 0.35,
    overlapMeters: 0.08,
    detail: 0.4,
    seed: 9 + x,
  });
}

/** Middle and radius of a cloak at a height above the ground. */
function girth({ x, z }: { x: number; z: number }, height: number, y: number) {
  const radius = radiusAt(height);
  const reach = radius + MAST_GAP;
  return { middle: v(x + BELLY.x * reach, y, z + BELLY.z * reach), radius: radius + 0.24 };
}

/**
 * Places for the braces of a canopy: on the cloth, lower than its hinges, but not where a door or
 * a window is. `height` is that of the place on the cloak.
 */
function bracesOn(
  place: { x: number; z: number },
  height: number,
  y: number,
  taken: readonly [angle: number, half: number][],
) {
  const { middle, radius } = girth(place, height, y);
  return (_root: Vector3, angle: number): Vector3 | null =>
    taken.some(([at, half]) => Math.abs(Math.sin((angle - at) / 2)) < Math.sin(half / 2))
      ? null
      : middle.clone().addScaledVector(outward(angle), radius - 0.1);
}

/** A tank beside a round cloak that stands on the ground. */
function podBeside(
  middle: Vector3,
  radius: number,
  angle: number,
  out: number,
  top = 3.95,
): PodPlan {
  const at = (reach: number, turn = 0): [number, number] => [
    middle.x + Math.sin(angle + turn) * reach,
    middle.z + Math.cos(angle + turn) * reach,
  ];
  const [x, z] = at(radius + 0.24 + POD_RADIUS);
  const brace = (turn: number): Vector3 => {
    const [bx, bz] = at(radius - 0.1, turn);
    return v(bx, middle.y - 0.3, bz);
  };
  const wide = 1.9 / radius;
  return {
    x,
    z,
    bottom: 1.42,
    top,
    foot: at(radius + out),
    wall: at(radius),
    braces: [brace(-wide), brace(wide)],
  };
}

/** Tanks beside the straight walls of a hold. */
const podsBeside = (
  sides: readonly (1 | -1)[],
  middle: number,
  width: number,
  foot: readonly [x: number, z: number],
  mast?: { x: number; z: number },
): PodPlan[] =>
  sides.flatMap((sx) =>
    ([-1, 1] as const).map((sz) => {
      const wall = middle + (sx * width) / 2;
      const z = sz * 3.75;
      return {
        x: wall + sx * (POD_RADIUS + 0.08),
        z,
        bottom: 1.75,
        top: 6.05,
        foot: [middle + sx * foot[0], sz * foot[1]] as const,
        wall: [wall, z] as const,
        braces: [
          v(wall + sx * 0.05, HOLD.bottom + 0.35, sz * (HOLD.depth / 2 - 0.35)),
          // One of them ends at the mast, which stands where the frame would hold it.
          mast && Math.sign(mast.x) === sx && Math.sign(mast.z) === sz
            ? v(mast.x + sx * 0.3, HOLD.bottom + 0.2, mast.z + sz * 0.36)
            : v(wall + sx * 0.05, HOLD.bottom + 0.35, sz * 1.9),
        ],
      };
    }),
  );

const lockRoom = ({ inside }: Entry): Room => ({
  mesh: 'lock',
  shines: 'doorlamp',
  lamps: [inside],
  panes: [],
  spots: [],
});

/** The ship for 80: the cloak stands on the hold, and people climb through it to their beds. */
function addTall(crew: Crew): Piece {
  const { parts, context, wear } = crew;
  const { footing, random } = context;
  const [place] = SHIPS[80].towers;
  const { origin, shape, room } = addTower(crew, place, {
    room: 'common',
    veil: 'pendants',
    ports: [
      { lobe: 11, angle: 0.16, y: 1.66, width: 3.3, height: 1.36, stand: 0.42, lid: 1.05 },
      { lobe: 5, y: 1.5, width: 0.92, height: 0.92 },
      { lobe: 16, y: 1.5, width: 0.92, height: 0.92, lid: 0.9 },
      { lobe: 18, y: 1.5, width: 0.92, height: 0.92 },
      { lobe: 24, y: 1.62, width: 0.6, height: 0.6 },
    ],
    tables: [0.16, 0.74, -0.42, 1.62, 2.2, -1.1],
  });
  const entry = addHold(parts, HOLD, footing, wear, random)!;
  for (const pod of podsBeside([-1, 1], 0, HOLD.width, [8.5, 7.1], place))
    addPod(parts, footing, pod, wear);
  const base = {
    middle: shape
      .middle(0)
      .add(origin)
      .setY(origin.y - 0.12),
    radius: shape.radius(0) + 0.24,
    wear,
    random,
  };
  const raised = addUmbrella(parts, {
    ...base,
    // Lower in front of the large window, so that one sees it from the ground too.
    ribs: fan(-0.64, 0.92, 4, (u) => [8.7 + 1.3 * u, 6.5 + 0.35 * u]),
    // From the lip of the hold, right below each rib, so that they stay clear of the cloth.
    brace: ({ x, z }, angle) => {
      const lip = HOLD.depth / 2 + 0.03;
      const below = x - (z - lip) * Math.tan(angle);
      // The last one hangs from the jib alone, since nothing of the hold is below it.
      return Math.abs(below) < 4.3 ? v(below, HOLD.top - 0.62, lip) : null;
    },
  });
  addUmbrella(parts, { ...base, ribs: fan(1.17, 2.1, 3, () => [7, 2.35]) });
  addUmbrella(parts, {
    ...base,
    ribs: fan(2.62, 3.55, 3, () => [7, 2.35]),
    // The first bay that people cut up for patches was one that nobody sees from the ramp.
    cut: wear > 0.5 ? [1] : [],
  });
  const ropes = addMast(parts, {
    at: mastSpace(place.x, place.z),
    top: place.top,
    brackets: { heights: [1.7, 3.8, 5.8], reach: 0.4 },
    // None of them hangs in front of the large window.
    stays: [raised[3]!, raised[4]!],
    sideStays: [raised[0]!],
  });
  return {
    rooms: [room, lockRoom(entry)],
    beams: lampsFirst([...entry.beams, ...rampBeams(HOLD)]),
    entry,
    ropes,
  };
}

/** A crate through which one walks into a cloak on the ground, and what it takes from the cloth. */
function addWayIn(
  { parts, context }: Crew,
  origin: Vector3,
  x: number,
  lip: number,
): { entry: Entry; solid: Solid } {
  const floor = origin.y + 0.12;
  return {
    entry: addGate(parts, context.footing, v(x, floor, lip)),
    // The cloth ends within its walls, so that the room behind does not show around them from afar.
    solid: crateSolid(
      [x - origin.x, 0.12 + (GATE.above - GATE.below) / 2],
      [GATE.width - 0.3, GATE.above + GATE.below - 0.3],
      0.2,
      [lip - origin.z - GATE.depth, lip - origin.z],
    ),
  };
}

/** The ship for 36: the cloak stands beside its hold on the ground, as houses do with their crate. */
function addBeside(crew: Crew): Piece {
  const { parts, context, wear } = crew;
  const { footing, random } = context;
  const { hold, towers } = SHIPS[36];
  const [place] = towers;
  const origin = v(place.x, place.ring, place.z);
  const foot = girth(place, COMMONS.small.from, place.ring);
  const gate = addWayIn(crew, origin, foot.middle.x + 0.4, foot.middle.z + 5.75);
  const { room } = addTower(crew, place, {
    room: 'common',
    veil: 'pendants',
    ports: [
      { lobe: 10, angle: 0.74, y: 1.5, width: 2.3, height: 1.24, stand: 0.2 },
      { lobe: 6, angle: -0.46, y: 1.5, width: 0.7, height: 0.9 },
      { lobe: 14, angle: 1.86, y: 1.5, width: 0.92, height: 0.92, lid: 0.9 },
    ],
    tables: [0.74, 1.55, 2.4, 3.2],
    solids: [gate.solid],
  });
  addHold(new MovedBin(parts, v(hold.x, 0, 0)), NARROW_HOLD, footing, wear, random);
  // A short passage, so that nobody needs a suit to fetch something from the hold.
  const wall = hold.x + NARROW_HOLD.width / 2;
  const reach = foot.middle.x - 4.55 - wall;
  parts.add('hard', softBox([reach, 2.35, 1.3], [wall + reach / 2, 2.6, 2.3], 0.12), PALETTE.shell);
  parts.add('hard', softBox([0.14, 2.5, 1.46], [wall + 0.12, 2.6, 2.3], 0.06), PALETTE.shellDark);
  for (const pod of [
    ...podsBeside([-1], hold.x, NARROW_HOLD.width, [6.8, 6.6]),
    podBeside(foot.middle, 4.89, 1.36, 4.1),
    podBeside(foot.middle, 4.89, 2.5, 4.1),
  ])
    addPod(parts, footing, pod, wear);
  const base = { ...girth(place, 0, place.ring + 3.0), wear, random };
  const raised = addUmbrella(parts, {
    ...base,
    ribs: fan(-0.5, 1.06, 4, () => [7.3, place.ring + 3.55]),
    brace: bracesOn(place, -0.72, place.ring + 2.38, [
      [0.1, 0.42],
      [0.74, 0.34],
    ]),
  });
  addUmbrella(parts, {
    ...base,
    ribs: fan(2.8, 3.95, 3, () => [6.2, 0.95]),
    cut: wear > 0.5 ? [1] : [],
  });
  const ropes = addMast(parts, {
    at: mastSpace(place.x, place.z),
    top: place.top,
    stays: [raised[2]!, raised[4]!],
    sideStays: [raised[0]!],
  });
  return {
    rooms: [room, lockRoom(gate.entry)],
    beams: lampsFirst([...gate.entry.beams, ...rampBeams(NARROW_HOLD, hold.x)]),
    entry: gate.entry,
    ropes,
  };
}

/** The ship for 12: one tent with the whole umbrella raised around it, and its load below that. */
function addParasol(crew: Crew): Piece {
  const { parts, veils, context, wear } = crew;
  const { footing, random } = context;
  const [place] = SHIPS[12].towers;
  const origin = v(place.x, place.ring, place.z);
  const foot = girth(place, TENT.from, place.ring);
  const gate = addWayIn(crew, origin, foot.middle.x + 0.3, foot.middle.z + 4.85);
  const berths = addBerths(
    new MovedBin(parts, origin),
    veils,
    {
      cloak: TENT,
      isPoint: true,
      windows: [
        [],
        [
          [2, 0],
          [5, 0.1, 's'],
          [7, 0],
          [9, 0],
          [11, 0.1, 's'],
          [14, 0],
          [16, 0],
        ],
      ],
      common: {
        room: 'common',
        veil: 'pendants',
        ports: [
          { lobe: 4, angle: -0.68, y: 1.5, width: 1.9, height: 1.16, stand: 0.15 },
          { lobe: 8, angle: 0.72, y: 1.5, width: 0.7, height: 0.9 },
          { lobe: 12, angle: 2.1, y: 1.5, width: 0.9, height: 0.9 },
        ],
        tables: [-0.68, 0.95, 2.1],
        solids: [gate.solid],
      },
    },
    { wear, random },
  );
  const cabins = berths.rooms.map(({ veil }) => veil);
  for (const veil of ['pendants', ...cabins]) veils.move(veil, origin);
  addRingBeams(parts, berths.shape, origin);
  addMastFoot(parts, footing, place);
  for (const angle of [1.24, 2.86, -1.32])
    addPod(parts, footing, podBeside(foot.middle, 3.95, angle, 4.3, 3.45), wear);
  const height = 5.5;
  const base = { ...girth(place, height, place.ring + height - TENT.from), wear, random };
  const from = MAST_ANGLE + 0.4;
  const raised = addUmbrella(parts, {
    ...base,
    ribs: fan(from, from + Math.PI * 2 - 0.8, 12, () => [7.5, 3.75]),
    brace: bracesOn(place, height - 0.62, place.ring + height - 0.62 - TENT.from, [
      [0.08, 0.5],
      [-0.68, 0.36],
      [0.72, 0.2],
      [2.1, 0.24],
    ]),
    cut: wear > 0.5 ? [9] : [],
  });
  const ropes = addMast(parts, {
    at: mastSpace(place.x, place.z),
    top: place.top,
    jibShare: 0.8,
    stays: [raised[4]!, raised[6]!, raised[8]!],
    sideStays: [raised[2]!],
  });
  const roomOf = (
    mesh: string,
    shines: string,
    { lamps, panes, spots }: Pick<Room, 'lamps' | 'panes' | 'spots'>,
  ): Room => ({
    mesh,
    shines,
    lamps: lamps.map((lamp) => lamp.add(origin)),
    panes: panes.map((pane) => ({ ...pane, center: pane.center.add(origin) })),
    spots: spots.map((spot) => ({ ...spot, at: spot.at.add(origin) })),
  });
  return {
    rooms: [
      roomOf('common', 'pendants', berths.common),
      lockRoom(gate.entry),
      ...berths.rooms.map(({ mesh, veil, lamp, panes, spots }) =>
        roomOf(mesh, veil, { lamps: [lamp], panes, spots }),
      ),
    ],
    beams: gate.entry.beams,
    entry: gate.entry,
    ropes,
  };
}

/** What a ship for 200 has more than one for 80: two lower cloaks beside it, each with its room. */
function addWings(crew: Crew): Piece {
  const { parts, context, wear } = crew;
  const { footing, random } = context;
  const [, second, third] = SHIPS[200].towers;
  const middle = girth(second, COMMONS.large.from, second.ring).middle;
  const last = girth(third, COMMONS.small.from, third.ring).middle;
  const gate = addWayIn(crew, v(second.x, second.ring, second.z), middle.x + 0.2, middle.z + 7.1);
  const rooms = [
    addTower(crew, second, {
      room: 'common',
      veil: 'pendants',
      ports: [
        { lobe: 13, angle: 0.62, y: 1.52, width: 2.9, height: 1.3, stand: 0.25 },
        { lobe: 7, angle: -0.5, y: 1.5, width: 0.92, height: 0.92 },
        { lobe: 21, y: 1.5, width: 0.92, height: 0.92 },
      ],
      tables: [0.62, 1.4, 2.2, -0.75, 3],
      solids: [gate.solid],
    }).room,
    addTower(crew, third, {
      room: 'common-last',
      veil: 'pendants-last',
      ports: [
        { lobe: 9, angle: 0.3, y: 1.5, width: 2.3, height: 1.24, stand: 0.2, lid: 1 },
        { lobe: 5, angle: -0.6, y: 1.5, width: 0.7, height: 0.9 },
        { lobe: 13, angle: 1.62, y: 1.5, width: 0.92, height: 0.92 },
      ],
      tables: [0.3, 1.1, 1.9, 2.7],
    }).room,
  ];
  // Passages: high from the room of the tall cloak to the second, and on the ground to the last.
  addPassage(parts, [6.2, 10], [6.95, 9.15], 0);
  addPassage(parts, [middle.x + 5.75, last.x - 4.5], [second.ring + 0.05, second.ring + 2.45], 0.7);
  for (const pod of [
    podBeside(middle, 6.3, 0.96, 4.2),
    podBeside(middle, 6.3, 2.8, 4.2),
    podBeside(last, 4.89, 0.98, 4.1),
    podBeside(last, 4.89, 2.3, 4.1),
  ])
    addPod(parts, footing, pod, wear);
  const over = (place: TowerPlace, cloak: keyof typeof COMMONS) => ({
    ...girth(place, COMMONS[cloak].to, place.ring + cloakHeight(COMMONS[cloak]) - 0.1),
    wear,
    random,
  });
  const front = addUmbrella(parts, {
    ...over(second, 'large'),
    ribs: fan(-0.52, 1.02, 4, () => [8.5, second.ring + 3.75]),
    brace: bracesOn(second, COMMONS.large.to - 0.72, second.ring + 2.33, [
      [0.03, 0.34],
      [0.62, 0.34],
    ]),
  });
  addUmbrella(parts, {
    ...over(third, 'small'),
    ribs: fan(-0.2, 0.78, 3, () => [7, third.ring + 3.5]),
    brace: bracesOn(third, COMMONS.small.to - 0.72, third.ring + 2.28, [[0.3, 0.36]]),
  });
  const ropes = addMast(parts, {
    at: mastSpace(second.x, second.z),
    top: second.top,
    stays: [front[2]!, front[4]!],
    sideStays: [front[0]!],
  });
  addMast(parts, { at: mastSpace(third.x, third.z), top: third.top, stays: [], sideStays: [] });
  return {
    rooms: [...rooms, lockRoom(gate.entry)],
    beams: gate.entry.beams,
    entry: gate.entry,
    ropes,
  };
}

/** A tube along x of hoops and cloth. */
function addPassage(
  parts: PartBin,
  [x0, x1]: readonly [number, number],
  [y0, y1]: readonly [number, number],
  z: number,
): void {
  const long = x1 - x0;
  const size = (x: number, more: number): [number, number, number] => [
    x,
    y1 - y0 + more,
    1.6 + more,
  ];
  const y = (y0 + y1) / 2;
  parts.add(
    'canvas',
    softBox(size(long, 0), [(x0 + x1) / 2, y, z], 0.4, [0, 0, 0], 2),
    PALETTE.canvas,
  );
  const hoops = Math.max(2, Math.round(long / 0.62));
  for (let i = 0; i <= hoops; i += 1)
    parts.add(
      'hard',
      softBox(size(0.11, 0.16), [x0 + 0.1 + ((long - 0.2) * i) / hoops, y, z], 0.05),
      PALETTE.shellDark,
    );
}

const HULLS = { 12: addParasol, 36: addBeside, 80: addTall, 200: addWings } as const;
export type HullName = keyof typeof HULLS;

/** The ship without the pieces of its cloak that hold the cabins, and without its load. */
export const addHull = (name: HullName, crew: Crew): Piece => HULLS[name](crew);
