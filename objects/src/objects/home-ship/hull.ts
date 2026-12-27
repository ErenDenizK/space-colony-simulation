import { Vector3 } from 'three';
import type { BuildContext } from '../../contract';
import type { Solid } from '../../kit/hall/trim';
import { crateSolid } from '../../kit/hall/trim';
import { blend, PALETTE, shade } from '../../kit/palette';
import { type PartBin, softBox } from '../../kit/shapes';
import { boxLoop, soilLip } from '../../kit/soft-parts';
import { addBerths, type Pane, paneOf } from './berths';
import { MovedBin, outward, Shape } from './cloak';
import { addCommon, type CommonPlan } from './common';
import { addGate, addHold, addRingBeams, type Entry, GATE, rampBeams } from './hold';
import { addPod, type PodPlan } from './legs';
import { addMast, type Rope } from './mast';
import {
  BELLY_ANGLE,
  cloakHeight,
  COMMONS,
  HOLD,
  MAST_ANGLE,
  middleOf,
  NARROW_HOLD,
  PODS_AROUND,
  podsAlong,
  podsAround,
  radiusAt,
  SHIPS,
  TENT,
  type TowerPlace,
} from './plan';
import { addBay, addUmbrella, type Rib } from './umbrella';
import { type Beam, cord, type Spot } from './shapes';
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
  const { turn } = place;
  const origin = v(place.x, place.ring, place.z);
  // Curtains and lamps are kept apart from the other parts, so they are moved apart from them too.
  const moved = new MovedBin(parts, origin, turn);
  const built = addCommon(moved, veils, { ...common, cloak: place.common, wear, random });
  veils.move(common.veil, origin, turn);
  addRingBeams(moved, built.shape);
  addMastFoot(parts, footing, place);
  return {
    origin,
    shape: built.shape,
    room: {
      mesh: common.room,
      shines: common.veil,
      ...inShip(place, { ...built, panes: built.ports.map(paneOf) }),
    },
  };
}

type Contents = Pick<Room, 'lamps' | 'panes' | 'spots'>;

/** Lamps, windows, and places of a tower, from its own space to that of the ship. */
function inShip({ x, z, ring, turn }: TowerPlace, { lamps, panes, spots }: Contents): Contents {
  const up = v(0, 1, 0);
  const moved = (at: Vector3): Vector3 => at.applyAxisAngle(up, turn).add(v(x, ring, z));
  return {
    lamps: lamps.map(moved),
    panes: panes.map((pane) => ({
      ...pane,
      center: moved(pane.center),
      heading: pane.heading + turn,
    })),
    spots: spots.map((spot) => ({ ...spot, at: moved(spot.at), heading: spot.heading + turn })),
  };
}

function addMastFoot(
  parts: PartBin,
  footing: BuildContext['footing'],
  { x, z, turn }: TowerPlace,
): void {
  soilLip(parts, footing, boxLoop(v(x, 0, z), 0.9, 1, 0.1, BELLY_ANGLE + turn), {
    heightMeters: 0.13,
    reachMeters: 0.35,
    overlapMeters: 0.08,
    detail: 0.4,
    seed: 9 + x,
  });
}

/** Middle and radius of a cloak at a height above the ground. */
function girth(place: TowerPlace, height: number, y: number) {
  const [x, z] = middleOf(place, height);
  return { middle: v(x, y, z), radius: radiusAt(height) + 0.24 };
}

/**
 * Places for the braces of a canopy: on the cloth, lower than its hinges, but not where a door or
 * a window is. `height` is that of the place on the cloak.
 */
function bracesOn(
  place: TowerPlace,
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

/** Tanks beside a round cloak that stands on the ground. Their feet are so far out from the cloth. */
function podsBeside(
  place: TowerPlace,
  height: number,
  angles: readonly number[],
  out: number,
  top = 3.95,
): PodPlan[] {
  const [mx, mz] = middleOf(place, height);
  const radius = radiusAt(height);
  return podsAround(place, height, angles).map(([x, z], i) => {
    const at = (reach: number, aside = 0): [number, number] => {
      const angle = angles[i]! + place.turn + aside;
      return [mx + Math.sin(angle) * reach, mz + Math.cos(angle) * reach];
    };
    const brace = (aside: number): Vector3 => {
      const [bx, bz] = at(radius - 0.1, aside);
      return v(bx, place.ring - 0.3, bz);
    };
    const wide = 1.9 / radius;
    return {
      ...{ x, z, bottom: 1.42, top },
      foot: at(radius + out),
      wall: at(radius),
      braces: [brace(-wide), brace(wide)],
    };
  });
}

/** Tanks beside the straight walls of a hold. */
const podsAtHold = (
  sides: readonly (1 | -1)[],
  middle: number,
  width: number,
  foot: readonly [x: number, z: number],
  mast?: { x: number; z: number },
): PodPlan[] =>
  podsAlong(middle, width, sides).map(([x, z]) => {
    const sx = Math.sign(x - middle);
    const sz = Math.sign(z);
    const wall = middle + (sx * width) / 2;
    return {
      ...{ x, z, bottom: 1.75, top: 6.05 },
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
  });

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
      { lobe: 11, angle: 0.16, y: 1.64, width: 4, height: 1.56, stand: 0.26, lid: 1.05 },
      { lobe: 5, y: 1.5, width: 0.92, height: 0.92 },
      { lobe: 16, y: 1.5, width: 0.92, height: 0.92, lid: 0.9 },
      { lobe: 18, y: 1.5, width: 0.92, height: 0.92 },
      { lobe: 24, y: 1.62, width: 0.6, height: 0.6 },
    ],
    tables: [0.16, 0.74, -0.42, 1.62, 2.2, -1.1],
    print: { lobe: 6, y: 1.3, text: '80' },
    mends: [{ lobe: 15, row: 0, cloth: 'linen' }],
  });
  const entry = addHold(parts, HOLD, footing, wear, random)!;
  for (const pod of podsAtHold([-1, 1], 0, HOLD.width, [8.5, 7.1], place))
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
    place,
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
  /** Middle and radius of the cloak, so far above its foot. */
  cloakAt: (up: number) => { middle: Vector3; radius: number },
): { entry: Entry; solid: Solid } {
  const floor = origin.y + 0.12;
  const back = lip - GATE.depth;
  // The crate reaches so far into the room. The cloth leans over it and curves away beside it.
  const deepAt = (aside: number, up: number): number => {
    const { middle, radius } = cloakAt(floor - origin.y + up);
    return Math.sqrt((radius - 0.66) ** 2 - (x + aside - middle.x) ** 2) + middle.z - back;
  };
  addLockWalls(parts, 'common', v(x, floor, back), deepAt);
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

/**
 * The part of that crate that stands in the room, lined like the room itself. Without this, it would
 * be a black box among the tables. `at` is the middle of its back, on the floor.
 */
function addLockWalls(
  parts: PartBin,
  room: string,
  at: Vector3,
  /** How far its walls go forward until they meet the lining of the cloth. */
  deepAt: (aside: number, up: number) => number,
): void {
  const wall = shade(blend(PALETTE.lining, PALETTE.accent, 0.12), 0.93);
  const add = (
    size: [number, number, number],
    [x, y, z]: [number, number, number],
    color = wall,
  ): void => {
    parts.add(room, softBox(size, [at.x + x, at.y + y, at.z + z], 0), color);
  };
  const [half, high] = [GATE.width / 2 + 0.03, GATE.above + 0.02];
  add([half * 2, high, 0.03], [0, high / 2, -0.03]);
  const forward = (size: [number, number, number], x: number, y: number): void => {
    const geometry = softBox(size, [x, y, 0.5], 0);
    const position = geometry.getAttribute('position');
    for (let i = 0; i < position.count; i += 1) {
      const [px, py, share] = [position.getX(i), position.getY(i), position.getZ(i)];
      position.setXYZ(i, at.x + px, at.y + py, at.z - 0.03 + share * deepAt(px, py));
    }
    parts.add(room, geometry, wall);
  };
  forward([half * 2, 0.03, 1], 0, high);
  for (const side of [-1, 1]) forward([0.03, high, 1], side * half, high / 2);
  // The door that people come through, and the hooks beside it.
  add([1, 2.06, 0.05], [0.2, 1.03, -0.05], PALETTE.shellDark);
  add([0.84, 1.96, 0.05], [0.2, 1, -0.07], blend(PALETTE.shell, PALETTE.shellInside, 0.15));
  add([0.05, 0.26, 0.05], [0.53, 1.05, -0.11], PALETTE.accent);
  add([0.7, 0.07, 0.04], [-0.8, 1.7, -0.06], PALETTE.woodDark);
  [PALETTE.wool, PALETTE.ink, PALETTE.leafDark].forEach((cloth, i) =>
    add([0.17, 0.62 + 0.1 * (i % 2), 0.1], [-1.02 + i * 0.22, 1.36, -0.1], cloth),
  );
}

/** The ship for 36: the cloak stands beside its hold on the ground, as houses do with their crate. */
function addBeside(crew: Crew): Piece {
  const { parts, context, wear } = crew;
  const { footing, random } = context;
  const { hold, towers } = SHIPS[36];
  const [place] = towers;
  const origin = v(place.x, place.ring, place.z);
  const cloakAt = (up: number) => girth(place, COMMONS.small.from + up, place.ring + up);
  const foot = cloakAt(0);
  const gate = addWayIn(crew, origin, foot.middle.x + 0.4, foot.middle.z + 5.75, cloakAt);
  const { room } = addTower(crew, place, {
    room: 'common',
    veil: 'pendants',
    ports: [
      { lobe: 10, angle: 0.8, y: 1.56, width: 2.7, height: 1.42, stand: 0.2 },
      { lobe: 6, angle: -0.46, y: 1.5, width: 0.7, height: 0.9 },
      { lobe: 14, angle: 1.86, y: 1.5, width: 0.92, height: 0.92, lid: 0.9 },
    ],
    tables: [0.8, 1.6, 2.4, 3.2],
    solids: [gate.solid],
    print: { lobe: 11, y: 1.35, text: '36' },
    mends: [{ lobe: 12, row: 0, cloth: 'linen' }],
  });
  addHold(new MovedBin(parts, v(hold.x, 0, 0)), NARROW_HOLD, footing, wear, random);
  // A short passage, so that nobody needs a suit to fetch something from the hold.
  const wall = hold.x + NARROW_HOLD.width / 2;
  const reach = foot.middle.x - 4.55 - wall;
  parts.add('hard', softBox([reach, 2.35, 1.3], [wall + reach / 2, 2.6, 2.3], 0.12), PALETTE.shell);
  parts.add('hard', softBox([0.14, 2.5, 1.46], [wall + 0.12, 2.6, 2.3], 0.06), PALETTE.shellDark);
  for (const pod of [
    ...podsAtHold([-1], hold.x, NARROW_HOLD.width, [6.8, 6.6]),
    ...podsBeside(place, COMMONS.small.from, PODS_AROUND[36], 4.1),
  ])
    addPod(parts, footing, pod, wear);
  const base = { ...girth(place, 0, place.ring + 3.0), wear, random };
  const raised = addUmbrella(parts, {
    ...base,
    ribs: fan(-0.5, 1.06, 4, () => [7.3, place.ring + 3.55]),
    brace: bracesOn(place, -0.72, place.ring + 2.38, [
      [0.1, 0.42],
      [0.8, 0.38],
    ]),
  });
  addUmbrella(parts, {
    ...base,
    ribs: fan(2.8, 3.95, 3, () => [6.2, 0.95]),
    cut: wear > 0.5 ? [1] : [],
  });
  const ropes = addMast(parts, {
    place,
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
  const cloakAt = (up: number) => girth(place, TENT.from + up, place.ring + up);
  const foot = cloakAt(0);
  const gate = addWayIn(crew, origin, foot.middle.x + 0.3, foot.middle.z + 4.85, cloakAt);
  const berths = addBerths(
    new MovedBin(parts, origin),
    veils,
    {
      name: 'tent',
      isPoint: true,
      mends: [
        { lobe: 7, row: 0, cloth: 'green' },
        { lobe: 9, row: 1, cloth: 'linen' },
        { lobe: 5, row: 2, cloth: 'scorched' },
        { lobe: 8, row: 3, cloth: 'green' },
      ],
      common: {
        room: 'common',
        veil: 'pendants',
        // Beside the door, as in the next larger ship, so that it has a face in the evening.
        ports: [
          { lobe: 8, angle: 0.79, y: 1.52, width: 2.1, height: 1.3, stand: 0.16 },
          { lobe: 4, angle: -0.68, y: 1.5, width: 0.7, height: 0.9 },
          { lobe: 12, angle: 2.1, y: 1.5, width: 0.9, height: 0.9 },
        ],
        tables: [0.79, -0.68, 2.1],
        solids: [gate.solid],
        print: { lobe: 10, y: 1.3, text: '12' },
      },
    },
    { wear, random },
  );
  const cabins = berths.rooms.map(({ veil }) => veil);
  for (const veil of ['pendants', ...cabins]) veils.move(veil, origin);
  addRingBeams(new MovedBin(parts, origin), berths.shape);
  addMastFoot(parts, footing, place);
  for (const pod of podsBeside(place, TENT.from, PODS_AROUND[12], 4.3, 3.45))
    addPod(parts, footing, pod, wear);
  const height = 5.5;
  const base = { ...girth(place, height, place.ring + height - TENT.from), wear, random };
  const from = MAST_ANGLE + 0.4;
  const raised = addUmbrella(parts, {
    ...base,
    ribs: fan(from, from + Math.PI * 2 - 0.8, 12, () => [7.5, 3.75]),
    brace: bracesOn(place, height - 0.62, place.ring + height - 0.62 - TENT.from, [
      [0.08, 0.5],
      [0.79, 0.42],
      [-0.68, 0.2],
      [2.1, 0.24],
    ]),
    cut: wear > 0.5 ? [9] : [],
  });
  const lit = addUmbrellaLamps(parts, base.middle, base.radius);
  const ropes = addMast(parts, {
    place,
    jibShare: 0.8,
    stays: [raised[4]!, raised[6]!, raised[8]!],
    sideStays: [raised[2]!],
  });
  return {
    rooms: [
      { mesh: 'common', shines: 'pendants', ...inShip(place, berths.common) },
      lockRoom(gate.entry),
      ...berths.rooms.map(({ mesh, veil, lamp, panes, spots }) => ({
        ...{ mesh, shines: veil },
        ...inShip(place, { lamps: [lamp], panes, spots }),
      })),
    ],
    beams: lampsFirst([...gate.entry.beams, ...lit]),
    entry: gate.entry,
    ropes,
  };
}

/**
 * Lamps below the umbrella that go on with the one over the door. The scorched cloth takes their
 * light, and its ring is how one knows this ship by night.
 */
function addUmbrellaLamps(parts: PartBin, middle: Vector3, radius: number): Beam[] {
  const count = 7;
  return Array.from({ length: count }, (_, i): Beam => {
    const angle = MAST_ANGLE + ((i + 1) / (count + 1)) * Math.PI * 2;
    const out = outward(angle);
    const at = middle
      .clone()
      .addScaledVector(out, radius + 0.1)
      .setY(middle.y - 0.52);
    const [x, y, z] = at.toArray();
    parts.add('hard', softBox([0.5, 0.09, 0.16], [x, y, z], 0.012, [0, angle, 0]), PALETTE.fitting);
    parts.add(
      'doorlamp',
      softBox([0.42, 0.03, 0.1], [x, y + 0.06, z], 0, [0, angle, 0]),
      PALETTE.linen,
    );
    return {
      position: at.clone().addScaledVector(out, 0.4),
      target: middle.clone().addScaledVector(out, 6).setY(middle.y),
      ...{ halfAngle: 1.1, intensity: 7, isLamp: false },
    };
  });
}

/** What a ship for 200 has more than one for 80: two lower cloaks beside it, each with its room. */
function addWings(crew: Crew): Piece {
  const { parts, context, wear } = crew;
  const { footing, random } = context;
  const [, second, third] = SHIPS[200].towers;
  const cloakAt = (up: number) => girth(second, COMMONS.large.from + up, second.ring + up);
  const foot = cloakAt(0);
  const at = v(second.x, second.ring, second.z);
  const gate = addWayIn(crew, at, foot.middle.x + 0.2, foot.middle.z + 7.1, cloakAt);
  const rooms = [
    addTower(crew, second, {
      room: 'common',
      veil: 'pendants',
      ports: [
        { lobe: 13, angle: 0.62, y: 1.6, width: 3.4, height: 1.48, stand: 0.24 },
        { lobe: 7, angle: -0.5, y: 1.5, width: 0.92, height: 0.92 },
        { lobe: 21, y: 1.5, width: 0.92, height: 0.92 },
      ],
      tables: [0.62, 1.4, 2.2, -0.75, 3],
      solids: [gate.solid],
      print: { lobe: 16, y: 1.3, text: '200' },
      mends: [
        { lobe: 8, row: 0, cloth: 'green' },
        { lobe: 15, row: 0, cloth: 'linen' },
      ],
    }).room,
    addTower(crew, third, {
      room: 'common-last',
      veil: 'pendants-last',
      ports: [
        { lobe: 9, angle: 0.3, y: 1.54, width: 2.6, height: 1.38, stand: 0.2, lid: 1 },
        { lobe: 5, angle: -0.6, y: 1.5, width: 0.7, height: 0.9 },
        { lobe: 13, angle: 1.62, y: 1.5, width: 0.92, height: 0.92 },
      ],
      tables: [0.3, 1.1, 1.9, 2.7],
      mends: [{ lobe: 11, row: 0, cloth: 'scorched' }],
    }).room,
  ];
  // Passages: high from the room of the tall cloak to the second, and on the ground to the last.
  addPassage(parts, v(6.2, 6.95, 0), v(10, 6.95, 0), 2.2);
  const [second0, last0] = [
    middleOf(second, COMMONS.large.from),
    middleOf(third, COMMONS.small.from),
  ];
  const toLast = v(last0[0] - second0[0], 0, last0[1] - second0[1]);
  const apart = toLast.length();
  toLast.normalize();
  const from = v(second0[0], second.ring + 0.05, second0[1]);
  addPassage(
    parts,
    from.clone().addScaledVector(toLast, radiusAt(COMMONS.large.from) - 0.45),
    from.clone().addScaledVector(toLast, apart - radiusAt(COMMONS.small.from) + 0.45),
    2.4,
  );
  for (const pod of [
    ...podsBeside(second, COMMONS.large.from, PODS_AROUND[200][0], 4.2),
    ...podsBeside(third, COMMONS.small.from, PODS_AROUND[200][1], 4.1),
  ])
    addPod(parts, footing, pod, wear);
  const over = (place: TowerPlace, cloak: keyof typeof COMMONS) => ({
    ...girth(place, COMMONS[cloak].to, place.ring + cloakHeight(COMMONS[cloak]) - 0.1),
    wear,
    random,
  });
  const front = addUmbrella(parts, {
    ...over(second, 'large'),
    ribs: fan(-0.52, 0.84, 4, () => [8.5, second.ring + 3.75]),
    brace: bracesOn(second, COMMONS.large.to - 0.72, second.ring + 2.33, [
      [0.03, 0.34],
      [0.62, 0.4],
    ]),
  });
  const beyond = addUmbrella(parts, {
    ...over(third, 'small'),
    ribs: fan(-0.2 + third.turn, 0.78 + third.turn, 3, () => [7, third.ring + 3.5]),
    brace: bracesOn(third, COMMONS.small.to - 0.72, third.ring + 2.28, [[0.3 + third.turn, 0.42]]),
  });
  const ribOf = (
    { middle, radius }: { middle: Vector3; radius: number },
    angle: number,
    tip: Vector3,
  ): readonly [Vector3, Vector3] => [
    middle.clone().addScaledVector(outward(angle), radius).lerp(tip, 0.4),
    tip.clone(),
  ];
  addBay(
    parts,
    ribOf(over(second, 'large'), 0.84, front[4]!),
    ribOf(over(third, 'small'), -0.2 + third.turn, beyond[0]!),
    { outer: v(0, 1, 0), wear, tint: 0.7, number: 7 },
  );
  addLampString(parts, [front[2]!, front[3]!, front[4]!, beyond[0]!, beyond[1]!, beyond[2]!]);
  const ropes = addMast(parts, {
    place: second,
    stays: [front[2]!, front[4]!],
    sideStays: [front[0]!],
  });
  addMast(parts, { place: third, stays: [], sideStays: [] });
  return {
    rooms: [...rooms, lockRoom(gate.entry)],
    beams: gate.entry.beams,
    entry: gate.entry,
    ropes,
  };
}

/** A string of lamps from tip to tip, for a yard that so many people cross in the evening. */
function addLampString(parts: PartBin, tips: readonly Vector3[]): void {
  const steps = 6;
  const line = tips.slice(1).flatMap((to, i) =>
    Array.from({ length: steps }, (_, k) => {
      const share = (k + (i > 0 ? 1 : 0)) / (i > 0 ? steps : steps - 1);
      return tips[i]!.clone()
        .lerp(to, share)
        .add(v(0, -0.14 - 0.4 * Math.sin(Math.PI * share), 0));
    }),
  );
  parts.add('canvas', cord(line, 0.012), PALETTE.fitting);
  line.forEach((at, i) => {
    if (i % 2 === 0) return;
    parts.add('hard', softBox([0.06, 0.07, 0.06], [at.x, at.y - 0.05, at.z], 0), PALETTE.fitting);
    parts.add(
      'doorlamp',
      softBox([0.1, 0.12, 0.1], [at.x, at.y - 0.14, at.z], 0.03),
      PALETTE.linen,
    );
  });
}

/** A tube of hoops and cloth between two places on its floor. */
function addPassage(parts: PartBin, from: Vector3, to: Vector3, height: number): void {
  const way = to.clone().sub(from);
  const long = way.length();
  const angle = Math.atan2(way.x, way.z);
  const at = (share: number): [number, number, number] =>
    from
      .clone()
      .lerp(to, share)
      .setY(from.y + height / 2)
      .toArray();
  const box = (length: number, more: number, share: number, radius: number, segments = 1) =>
    softBox([1.6 + more, height + more, length], at(share), radius, [0, angle, 0], segments);
  parts.add('canvas', box(long, 0, 0.5, 0.4, 2), PALETTE.canvas);
  const hoops = Math.max(2, Math.round(long / 0.62));
  for (let i = 0; i <= hoops; i += 1)
    parts.add(
      'hard',
      box(0.11, 0.16, (0.1 + ((long - 0.2) * i) / hoops) / long, 0.05),
      PALETTE.shellDark,
    );
}

const HULLS = { 12: addParasol, 36: addBeside, 80: addTall, 200: addWings } as const;
export type HullName = keyof typeof HULLS;

/** The ship without the pieces of its cloak that hold the cabins, and without its load. */
export const addHull = (name: HullName, crew: Crew): Piece => HULLS[name](crew);
