import { Vector3 } from 'three';
import { grabRail, hinge, lampStrip, slattedDeck } from '../../kit/hard-parts';
import { stud } from '../../kit/hard-space';
import { PALETTE, shade, wornEdges } from '../../kit/palette';
import { loftLoops, type PartBin, profileRing, softBox } from '../../kit/shapes';
import { deltaRing, stitches, strap } from '../../kit/soft-parts';
import { camBuckle } from '../../kit/soft-strap';
import { addFender } from './fender';
import { cutBox, DECK_DEPTH, gateX, type Plan, tape } from './form';
import { RAIL_Z } from './rail';
import { turnAround } from './rigging';

const GATE = { width: 2.1, height: 2.3, radius: 0.32, rim: 0.12 };
/** The bridge lies on the lip of the deck, so that the lip is no step in the way. */
const SILL_Y = 0.105;
const EDGE = DECK_DEPTH / 2;
const BRIDGE_STRAP = 0.008;

/** Where the lamp over the gate shines from: the lens in its header. */
export const gateLamp = (plan: Plan): Vector3 =>
  new Vector3(gateX(plan), GATE.height - 0.03, RAIL_Z + 0.24);

/** A frame like that of a door, and the piece that came out of it as the way across to a ship. */
export function addGate(parts: PartBin, plan: Plan): void {
  const x = gateX(plan);
  const { width, height, radius, rim } = GATE;
  const toSpace = (a: number, b: number, c: number): Vector3 =>
    new Vector3(x + a, b + height / 2, RAIL_Z + c);
  parts.add(
    'hard',
    profileRing(
      { width, height, radius, cornerSteps: 12 },
      [
        [rim, -0.1],
        [rim, 0.09],
        [rim - 0.012, 0.102],
        [0.012, 0.102],
        [0, 0.09],
        [0, -0.09],
        [0.012, -0.102],
        [rim - 0.012, -0.102],
      ],
      toSpace,
      { closeProfile: true },
    ),
    wornEdges(PALETTE.shellDark),
  );
  addHeaderLamp(parts, x);
  for (const side of [-1, 1])
    grabRail(parts, {
      at: { position: [x + side * (width / 2 + rim / 2), 1.15, RAIL_Z - 0.1], facing: [0, 0, -1] },
      length: 0.62,
      detail: 0.6,
    });
  // A wedge leads from the boards over the lip.
  const half = width / 2 - 0.012;
  const profile = [
    [EDGE - 0.62, 0.002],
    [EDGE - 0.62, 0.012],
    [EDGE - 0.17, SILL_Y],
    [EDGE + 0.004, SILL_Y],
    [EDGE + 0.004, 0.06],
  ] as const;
  parts.add(
    'hard',
    loftLoops(
      profile.map(([z, y]) => [new Vector3(x - half, y, z), new Vector3(x + half, y, z)]),
      { closed: false },
    ),
    shade(PALETTE.shell, 1.1),
  );
  for (const side of [-1, 1])
    parts.add(
      'hard',
      loftLoops([profile.map(([z, y]) => new Vector3(x + side * half, y, z))], { capEnd: true }),
      PALETTE.shell,
    );
  // Raised bars, for boots in the wet.
  for (let i = 0; i < 5; i += 1) {
    const u = (i + 0.6) / 5.4;
    parts.add(
      'fittings',
      softBox(
        [width - 0.36, 0.014, 0.022],
        [x, 0.015 + (SILL_Y - 0.012) * u, EDGE - 0.62 + 0.45 * u],
        0,
        [-0.205, 0, 0],
      ),
      PALETTE.steel,
    );
  }
  slattedDeck(parts, {
    at: { position: [x, SILL_Y, EDGE + 0.035] },
    width,
    depth: height,
    outerRadius: radius,
    innerRadius: 0.03,
    thickness: 0.09,
    pitch: 0.2,
    wornAt: 0,
  });
  for (const side of [-1, 1]) {
    hinge(parts, {
      at: {
        position: [x + side * 0.68, SILL_Y - 0.002, EDGE + 0.018],
        facing: [0, 1, 0],
        turn: -Math.PI / 2,
      },
      height: 0.34,
      leafReach: 0.24,
      frameReach: 0.13,
      pinRadius: 0.024,
    });
    addBridgeStrap(parts, x, side);
  }
  // Nobody is docked, so a strap closes the way.
  const y = 0.98;
  strap(
    parts,
    Array.from({ length: 13 }, (_, i) => {
      const u = i / 12 - 0.5;
      return {
        point: new Vector3(x + u * width, y - 0.1 * (1 - 4 * u * u), RAIL_Z),
        normal: new Vector3(0, 0, 1),
      };
    }),
    { widthMeters: 0.055, thicknessMeters: 0.008, buckle: 'cam', buckleMeters: 0.45 },
  );
  for (const side of [-1, 1])
    parts.add(
      'hard',
      cutBox([0.03, 0.12, 0.09], [x + side * (width / 2 - 0.012), y, RAIL_Z], 0.0072),
      PALETTE.fitting,
    );
  for (const side of [-1, 1]) addFender(parts, x + side * (width / 2 + 0.66), EDGE, side * 1.7);
}

/** The lamp leans out of the header, so that a pilot sees the lens and the bridge is lit. */
function addHeaderLamp(parts: PartBin, x: number): void {
  const y = GATE.height + 0.055;
  const facing: [number, number, number] = [0, -0.8, 0.6];
  parts.add(
    'hard',
    softBox([1.12, 0.17, 0.14], [x, y, RAIL_Z + 0.13], 0.045, [0.35, 0, 0], 2),
    PALETTE.fitting,
  );
  lampStrip(parts, {
    at: { position: [x, y - 0.045, RAIL_Z + 0.19], facing, up: [0, 0.6, 0.8] },
    length: 0.98,
    width: 0.15,
    height: 0.05,
  });
}

/** Two straps from the head of the frame hold the bridge level, each with a buckle at hand height. */
function addBridgeStrap(parts: PartBin, x: number, side: number): void {
  const lug = (at: Vector3, size: [number, number, number], normal: Vector3): void => {
    parts.add('hard', cutBox(size, at.toArray(), 0.0072), PALETTE.fitting);
    for (const d of [-1, 1])
      parts.add(
        'fittings',
        stud(
          at
            .clone()
            .addScaledVector(normal, normal.y > 0.5 ? 0.01 : 0.012)
            .add(normal.y > 0.5 ? new Vector3(0, 0, d * 0.055) : new Vector3(0, d * 0.055, 0)),
          normal,
          0.015,
          0.013,
          6,
        ),
        PALETTE.steel,
      );
  };
  const high = new Vector3(x + side * (GATE.width / 2 + 0.06), GATE.height - 0.36, RAIL_Z + 0.11);
  const low = new Vector3(
    x + side * (GATE.width / 2 - 0.05),
    SILL_Y + 0.004,
    EDGE + GATE.height - 0.42,
  );
  lug(high, [0.085, 0.16, 0.024], new Vector3(0, 0, 1));
  lug(low, [0.085, 0.02, 0.16], new Vector3(0, 1, 0));
  const [from, to] = [
    high.clone().add(new Vector3(0, 0, 0.03)),
    low.clone().add(new Vector3(0, 0.03, 0)),
  ];
  const way = to.clone().sub(from).normalize();
  const across = new Vector3(1, 0, 0).addScaledVector(way, -way.x).normalize();
  const normal = way.clone().cross(across).normalize();
  if (normal.y < 0) normal.negate();
  const ends = (
    [
      [from, way],
      [to, way.clone().negate()],
    ] as const
  ).map(([foot, pull]) => {
    parts.add('fittings', softBox([0.02, 0.05, 0.05], foot.toArray(), 0), PALETTE.steel);
    const ring = deltaRing(parts, {
      foot,
      pull,
      across,
      strapWidth: 0.06,
      heightMeters: 0.085,
      wireRadius: 0.01,
      detail: 0.45,
    });
    return turnAround(ring.center, pull.clone(), normal, ring.wireRadius, 0.24, BRIDGE_STRAP);
  });
  const path = [...[...ends[0]!.path].reverse(), ...ends[1]!.path];
  parts.add('canvas', tape(path, 0.06, BRIDGE_STRAP), PALETTE.webbing);
  for (const { sewn } of ends)
    for (const sideways of [-0.02, 0.02])
      stitches(parts, sewn, { sideways, lengthMeters: 0.012, spacingMeters: 0.022 });
  camBuckle(parts, { point: from.clone().lerp(to, 0.52), normal }, way, { width: 0.062 });
}
