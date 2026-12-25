import { BufferGeometry, Vector3 } from 'three';
import { grabRail, pressureDoor } from '../../kit/hard-parts';
import { Bench, type Space } from '../../kit/hard-space';
import { blend, PALETTE, shade as tone, wornEdges } from '../../kit/palette';
import { lerp, loftLoops, profileRing, roundedRectangle } from '../../kit/shapes';
import { addSuitBrush } from './brush';
import { CRATE, DOOR, FLAP_LENGTH, WALL } from './form';
import { addLatch, LATCH, latchBars, releaseOf } from './latch';
import { addInnerFace, addPort, PORT_RING } from './leaf';
import type { Bar, Panel, Shadows } from './recess-light';
import { wallShade } from './shade';
import { CHAMBER } from './suit';
import { lidOf, strutBars } from './shell';
import type { Airlock } from './traits';

/** Wide open, the leaf lies past a right angle, clear of the way and of the strut. */
const WIDE_OPEN = 1.78;
/** Groups of everything in the recess, whose shadows are computed; see `lightRecess`. */
export const DOOR_GROUPS = {
  hard: 'door',
  fittings: 'doorMetal',
  grip: 'door',
  lining: 'porch',
} as const;
const FRAME_RIGHT = DOOR.x + DOOR.width / 2 + 0.13;
/** Status light and rail stand on one line; the brush hangs halfway to the wall of the recess. */
const RAIL_X = FRAME_RIGHT + 0.14;
const BRUSH_X = (RAIL_X + CRATE.width / 2 - WALL) / 2 + 0.01;

/** Middle of the leaf and the plane of the wall: the origin of the door in the kit. */
const frameSpace =
  ({ form }: Airlock): Space =>
  (x, y, z) =>
    new Vector3(DOOR.x + x, form.doorMiddle + y, DOOR.z + z);

export function addDoor(airlock: Airlock): void {
  const { parts, form, traits } = airlock;
  const at = frameSpace(airlock);
  const portAt = form.eye - form.doorMiddle;
  const groups = DOOR_GROUPS;
  pressureDoor(parts, {
    at,
    groups,
    width: DOOR.width,
    height: DOOR.height,
    detail: 1.35,
    portAt,
    open: traits.open * WIDE_OPEN,
    // The chamber and the air outside are even as soon as the leaf moves.
    reading: lerp(0.68, 0, releaseOf(traits.open)),
    omit: ['latch', 'port', 'innerFace'],
  });
  const frame = new Bench(parts, { at, groups });
  const carried = onLeaf(airlock);
  const leaf = new Bench(parts, {
    at: (x, y, z) => carried(DOOR.x + x, form.doorMiddle + y, DOOR.z + z),
    groups,
  });
  // Behind the shut door, the reveal of the port takes the warm light of the chamber.
  const isShut = traits.open <= 0;
  const port = isShut
    ? new Bench(parts, { at: leaf.space, groups: { ...groups, lining: CHAMBER } })
    : leaf;
  addPort(port, portAt, !isShut);
  addLatch({ frame, leaf, open: traits.open, wear: traits.wear });
  if (traits.open > 0) addInnerFace(parts, leaf, portAt);
  const railTop = form.floor + 1.42;
  grabRail(parts, {
    at: { position: [RAIL_X, railTop - 0.36, DOOR.z] },
    length: 0.72,
    detail: 1.7,
    groups,
  });
  addSuitBrush(parts, new Vector3(BRUSH_X, railTop, DOOR.z), traits.sway * 0.035);
  if (traits.open <= 0) addBacking(airlock);
  addShades(airlock, railTop);
  addChips(airlock);
  addStatusLight(airlock, new Vector3(RAIL_X, form.eye + 0.13, DOOR.z));
}

/** Everything around the door that is large enough to throw a shadow into the recess. */
export function recessShadows(airlock: Airlock): Shadows {
  const { form, traits } = airlock;
  const frame = frameSpace(airlock);
  const carried = onLeaf(airlock);
  const leaf: Space = (x, y, z) => carried(DOOR.x + x, form.doorMiddle + y, DOOR.z + z);
  const [right, up] = [new Vector3(1, 0, 0), new Vector3(0, 1, 0)];
  const railTop = form.floor + 1.42;
  const portAt = form.eye - form.doorMiddle;
  const isShut = traits.open <= 0;
  const { edge, along, below } = lidOf(form.top);
  const at = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, DOOR.z + z);
  const opening = { width: CRATE.width - WALL * 2, height: CRATE.height - WALL * 2 };
  const beyond = 4;
  const panels: Panel[] = [
    // The mouth of the crate: light comes only through it.
    {
      middle: new Vector3(0, form.middle, CRATE.front - 0.01),
      right,
      up,
      width: opening.width + beyond * 2,
      height: opening.height + beyond * 2,
      radius: CRATE.radius - WALL + beyond,
      rim: beyond,
    },
    // The canopy.
    {
      middle: edge
        .clone()
        .addScaledVector(along, FLAP_LENGTH / 2)
        .addScaledVector(below, -0.04),
      right,
      up: along,
      width: CRATE.width - 0.08,
      height: FLAP_LENGTH,
      radius: 0.2,
    },
    // The pressure wall, with the way through it when the door is open.
    {
      middle: new Vector3(DOOR.x, form.doorMiddle, DOOR.z - 0.07),
      right,
      up,
      ...(isShut
        ? { width: 3, height: 3, radius: 0.1 }
        : { width: DOOR.width + 3, height: DOOR.height + 3, radius: 1.77, rim: 1.5 }),
    },
    // The frame of the door stands out of the wall.
    {
      middle: frame(0, 0, 0.058),
      right,
      up,
      width: DOOR.width + 0.26,
      height: DOOR.height + 0.26,
      radius: 0.4,
      rim: 0.12,
    },
    {
      middle: leaf(0, portAt, 0.042),
      right: leaf(1, portAt, 0.042).sub(leaf(0, portAt, 0.042)),
      up,
      width: PORT_RING.outer * 2,
      height: PORT_RING.outer * 2,
      radius: PORT_RING.outer,
      rim: PORT_RING.outer - 0.145,
    },
    {
      middle: at(RAIL_X, form.eye + 0.13, 0.034),
      right,
      up,
      width: 0.115,
      height: 0.205,
      radius: 0.034,
    },
    {
      middle: frame(DOOR.width / 2 + 0.0725, portAt, 0.09),
      right,
      up,
      width: 0.078,
      height: 0.078,
      radius: 0.039,
    },
    {
      middle: at(BRUSH_X, railTop - 0.475, 0.075),
      right,
      up,
      width: 0.09,
      height: 0.235,
      radius: 0.03,
    },
  ];
  if (!isShut)
    panels.push({
      middle: leaf(0, 0, -0.045),
      right: leaf(1, 0, 0).sub(leaf(0, 0, 0)),
      up,
      width: DOOR.width - 0.03,
      height: DOOR.height - 0.03,
      radius: 0.26,
    });
  const bars: Bar[] = [
    ...strutBars(form),
    { from: at(RAIL_X, railTop - 0.02, 0.08), to: at(RAIL_X, railTop - 0.7, 0.08), radius: 0.02 },
    { from: at(RAIL_X, railTop, 0), to: at(RAIL_X, railTop - 0.02, 0.07), radius: 0.02 },
    { from: at(RAIL_X, railTop - 0.72, 0), to: at(RAIL_X, railTop - 0.7, 0.07), radius: 0.02 },
    {
      from: at(BRUSH_X, railTop - 0.11, 0.055),
      to: at(BRUSH_X, railTop - 0.33, 0.055),
      radius: 0.017,
      toRadius: 0.03,
    },
    ...latchBars(frame, leaf, traits.open),
  ];
  for (const y of [-LATCH.reach, LATCH.reach])
    bars.push({
      from: frame(-DOOR.width / 2 - 0.012, y - 0.095, 0.087),
      to: frame(-DOOR.width / 2 - 0.012, y + 0.095, 0.087),
      radius: 0.022,
    });
  return { bars, panels };
}

/**
 * One lamp, a small door. All of it lit means: this door may be opened. A bar across it, in the
 * color of the rooms, means: stay out, the chamber is in use. Shape and color say the same.
 */
function addStatusLight({ parts, traits }: Airlock, at: Vector3): void {
  const shape = { width: 0.12, height: 0.21, radius: 0.034, cornerSteps: 12 };
  const toSpace = (x: number, y: number, z: number): Vector3 =>
    new Vector3(at.x + x, at.y + y, at.z + z);
  parts.add(
    'door',
    profileRing(
      shape,
      [
        [0, -0.004],
        [0, 0.032],
        [-0.004, 0.039],
        [-0.011, 0.042],
        [-0.017, 0.042],
        [-0.02, 0.039],
        [-0.021, 0.02],
        [-0.03, 0.018],
      ],
      toSpace,
      { capEnd: true, orient: false },
    ),
    wornEdges(PALETTE.fitting),
  );
  const isFree = traits.open < 0.02;
  const lens = isFree
    ? { width: 0.07, height: 0.16, radius: 0.018, cornerSteps: 10 }
    : { width: 0.07, height: 0.034, radius: 0.012, cornerSteps: 10 };
  parts.add(
    'signal',
    profileRing(
      lens,
      [
        [0, 0.016],
        [0, 0.026],
        [-0.003, 0.03],
        [-0.009, 0.032],
      ],
      toSpace,
      { capEnd: true, orient: false },
    ),
    PALETTE.linen,
  );
}

/** A second sheet inside the shut leaf, so that no light of the chamber comes through a seam. */
function addBacking({ parts, form }: Airlock): void {
  const loop = (width: number, height: number, radius: number, y: number): Vector3[] =>
    roundedRectangle(width, height, radius, 10).map(
      (p) => new Vector3(DOOR.x + p.x, y + p.y, DOOR.z - 0.05),
    );
  parts.add(
    'door',
    loftLoops(
      [
        loop(0.33, 0.33, 0.165, form.eye),
        loop(DOOR.width - 0.03, DOOR.height - 0.03, 0.255, form.doorMiddle),
      ],
      { orient: false },
    ),
    PALETTE.rubber,
  );
}

/** Carries a place on the shut leaf to where the leaf stands now. */
function onLeaf({ traits }: Airlock): (x: number, y: number, z: number) => Vector3 {
  const angle = traits.open * WIDE_OPEN;
  const pin = { x: DOOR.x - DOOR.width / 2 - 0.012, z: DOOR.z + 0.087 };
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return (x, y, z) =>
    new Vector3(
      pin.x + (x - pin.x) * cos - (z - pin.z) * sin,
      y,
      pin.z + (x - pin.x) * sin + (z - pin.z) * cos,
    );
}

/** The dark lines where frame, port, and fittings meet what they are screwed to. */
function addShades(airlock: Airlock, railTop: number): void {
  const { parts, form } = airlock;
  const wall = DOOR.z + 0.0015;
  const frame = { width: DOOR.width + 0.25, height: DOOR.height + 0.25, radius: 0.395 };
  wallShade(parts, { ...frame, cornerSteps: 10 }, new Vector3(DOOR.x, form.doorMiddle, wall), {
    reachMeters: 0.1,
    strength: 0.5,
  });
  const round = (r: number) => ({ width: r * 2, height: r * 2, radius: r, cornerSteps: 8 });
  for (const y of [railTop, railTop - 0.72])
    wallShade(parts, round(0.044), new Vector3(RAIL_X, y, wall), {
      reachMeters: 0.045,
      strength: 0.45,
    });
  wallShade(
    parts,
    { width: 0.114, height: 0.204, radius: 0.03, cornerSteps: 6 },
    new Vector3(RAIL_X, form.eye + 0.13, wall),
    { reachMeters: 0.05, strength: 0.5 },
  );
  // Behind the brush, which hangs a finger's width off the wall.
  wallShade(
    parts,
    { width: 0.05, height: 0.2, radius: 0.025, cornerSteps: 6 },
    new Vector3(BRUSH_X + 0.012, railTop - 0.47, wall),
    { reachMeters: 0.075, strength: 0.42 },
  );
  const space = onLeaf(airlock);
  const field = DOOR.z - 0.0105;
  wallShade(parts, { ...round(0.205), cornerSteps: 10 }, new Vector3(DOOR.x, form.eye, field), {
    reachMeters: 0.055,
    strength: 0.5,
    space,
  });
  const kick = form.doorMiddle - (DOOR.height - 0.38) / 2 + 0.115;
  wallShade(
    parts,
    { width: DOOR.width - 0.41, height: 0.2, radius: 0.06, cornerSteps: 8 },
    new Vector3(DOOR.x, kick, field),
    { reachMeters: 0.022, strength: 0.5, space },
  );
}

/**
 * Paint goes where rings, tools, and boots knock: beside the lever, along the edge with the latch,
 * and above the kick plate. Below it, the pale primer shows.
 */
function addChips(airlock: Airlock): void {
  const { parts, form, traits } = airlock;
  const space = onLeaf(airlock);
  const noise = (i: number, k: number): number => {
    const value = Math.sin(i * 127.1 + k * 311.7 + traits.seed * 17.3) * 43758.5453;
    return value - Math.floor(value);
  };
  const edge = DOOR.x + DOOR.width / 2;
  const kick = form.doorMiddle - (DOOR.height - 0.38) / 2 + 0.225;
  const count = Math.round(traits.wear * 30);
  const places: { x: number; y: number; size: number }[] = [];
  for (let i = 0; i < count; i += 1) {
    const isEdge = i % 3 !== 2;
    const [a, b] = [noise(i, 1), noise(i, 2)];
    const size = 0.0022 + noise(i, 3) ** 4 * 0.0075;
    const x = isEdge ? edge - 0.03 - a * 0.03 : DOOR.x + lerp(-0.27, 0.27, a);
    // Most of them within a hand of the lever, few far from it.
    const y = isEdge
      ? form.doorMiddle + Math.sign(b - 0.5) * (Math.abs(b - 0.5) * 2) ** 2 * 0.62
      : kick + b * b * 0.07;
    const isFree = places.every((p) => Math.hypot(p.x - x, p.y - y) > (p.size + size) * 1.7);
    if (!isFree) continue;
    places.push({ x, y, size });
    const z = isEdge ? DOOR.z + 0.0206 : DOOR.z - 0.0114;
    const sides = 18;
    const [p1, p2, long] = [noise(i, 5) * 6, noise(i, 6) * 6, 1 + noise(i, 7) * 1.4];
    const ring = Array.from({ length: sides }, (_, k) => {
      const angle = (k / sides) * Math.PI * 2;
      const r = size * (1 + 0.2 * Math.sin(angle * 2 + p1) + 0.14 * Math.sin(angle * 5 + p2));
      return space(x + Math.cos(angle) * r * 0.75, y + Math.sin(angle) * r * long, z);
    });
    const geometry = new BufferGeometry().setFromPoints([space(x, y, z), ...ring]);
    geometry.setIndex(ring.flatMap((_, k) => [0, 1 + k, 1 + ((k + 1) % sides)]));
    geometry.computeVertexNormals();
    parts.add('door', geometry, blend(PALETTE.shellInside, tone(PALETTE.steel, 0.6), noise(i, 20)));
  }
}
