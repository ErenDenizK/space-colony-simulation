/** What people grab when somebody falls in: a ring on a line that is ready to run, and a boat hook. */
import { Vector3 } from 'three';
import { blend, PALETTE } from '../../kit/palette';
import {
  bolt,
  coil,
  crossLashing,
  hanging,
  helix,
  lashing,
  layRope,
  RAFT,
  SEA,
  type SeaPlace,
  seaworn,
  smooth,
  tube,
} from '../../kit/sea';
import {
  gridSurface,
  lerp,
  orientOutward,
  type Paint,
  type PartBin,
  smoothstep,
  softBox,
  turned,
} from '../../kit/shapes';

const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

const LINE = 0.019;
const COIL = { center: v3(-0.4, 0, -0.93), reach: 0.32, turns: 6.5, start: Math.PI };
/** The ring: its middle, the radius around it, and how thick it is along the rail and across. */
const RING = { middle: v3(0.12, 0.65, -0.335), radius: 0.285, wide: 0.066, deep: 0.05 };
/** The pole stands beside the seam of the beam, which lies 0.84 m from the middle of its bay. */
const POLE = { x: 0.62, radius: 0.02, foot: RAFT.beam.top + 0.012, top: 2.55 };
const POLE_Z = RAFT.rail.z - RAFT.rail.radius - POLE.radius;

/** A place on the ring: an angle from its top, meters out from its middle line, and meters toward the deck. */
const onRing = (angle: number, out: number, back = 0): Vector3 =>
  RING.middle
    .clone()
    .add(v3(Math.sin(angle) * (RING.radius + out), Math.cos(angle) * (RING.radius + out), -back));

/** A piece of the ring, between two angles, thicker by a factor. */
function hose(from: number, to: number, steps: number, factor: (t: number) => number) {
  const sides = 12;
  const rows = Array.from({ length: steps + 1 }, (_, i) => {
    const thick = factor(i / steps);
    return Array.from({ length: sides }, (_, k) => {
      const turn = (k / sides) * Math.PI * 2;
      return onRing(
        lerp(from, to, i / steps),
        Math.cos(turn) * RING.wide * thick,
        Math.sin(turn) * RING.deep * thick,
      );
    });
  });
  return gridSurface(rows, { closed: true });
}

/** Cloth sewn over dry bladders of weed. Four sleeves hold the line that a hand finds in the water. */
function addRing(parts: PartBin): void {
  const paint = PALETTE.clay;
  const bleached = blend(PALETTE.clay, PALETTE.canvas, 0.4);
  // The star has bleached what faces it.
  const faded: Paint = ({ y }, { y: up }) =>
    blend(paint, bleached, smoothstep(0.55, 1, y) * (0.4 + 0.6 * smoothstep(-0.3, 0.8, up)));
  for (let i = 0; i < 4; i += 1) {
    const middle = (i + 0.5) * (Math.PI / 2);
    const next = middle + Math.PI / 2;
    // The sleeves are what one sees of the ring there. Cloth below them would only show through.
    parts.add('cloth', orientOutward(hose(middle + 0.15, next - 0.15, 10, () => 1)), faded);
    const cuff = hose(middle - 0.18, middle + 0.18, 6, (t) => (t < 0.01 || t > 0.99 ? 0.9 : 1.1));
    parts.add('cloth', orientOutward(cuff), PALETTE.linen);
    const line = Array.from({ length: 13 }, (_, k) => {
      const t = k / 12;
      const slack = 0.045 * Math.sin(Math.PI * t);
      const point = onRing(middle + (t * Math.PI) / 2, RING.wide * 1.1 + 0.006 + slack);
      return point.add(v3(0, -slack * 0.7, 0));
    });
    parts.add('rope', tube(line, 0.0085, 6), SEA.rope);
  }
}

/** Two hooks over the rail. The ring lifts off with one hand. */
function addHooks(parts: PartBin): void {
  const { rail } = RAFT;
  const thick = 0.0095;
  const over = rail.top + rail.radius + thick;
  const near = rail.z - rail.radius - thick;
  for (const dx of [-0.085, 0.085]) {
    const x = RING.middle.x + dx;
    const inner = RING.radius - RING.wide;
    const low = RING.middle.y + Math.sqrt(inner ** 2 - dx ** 2) - thick;
    const line = smooth(
      [
        v3(x, rail.top - 0.03, rail.z + rail.radius + thick),
        v3(x, rail.top + 0.01, rail.z + rail.radius + thick * 0.8),
        v3(x, over, rail.z),
        v3(x, rail.top + 0.005, near),
        v3(x, low + 0.05, near),
        v3(x, low, near - 0.035),
        v3(x, low, RING.middle.z - 0.03),
        v3(x, low + 0.035, RING.middle.z - RING.deep - 0.018),
      ],
      4,
    );
    parts.add('cast', tube(line, thick, 7), SEA.magnesium);
  }
}

/** The line for the ring: coiled so that it runs out without a kink, and made fast at its lower end. */
function addLine(parts: PartBin, place: SeaPlace, random: () => number): void {
  const turns = coil({ ...COIL, radius: LINE, abreast: 3, steps: 20 }, random);
  const knot = onRing(Math.PI * 1.16, RING.wide + LINE * 0.6);
  const top = turns.at(-1)!;
  const ahead = top.clone().sub(turns.at(-3)!).normalize().multiplyScalar(0.16);
  const up = smooth([top, top.clone().add(ahead), ...hanging(top, knot, 0.1, 4).slice(2)], 5);
  layRope(parts, [...turns, ...up.slice(1)], { radius: LINE, strands: true, lay: 0.5 });

  const eye = v3(-0.86, 0.045, -0.62);
  const start = turns[0]!;
  const back = turns[0]!.clone().sub(turns[2]!).normalize().multiplyScalar(0.12);
  const tail = smooth([start, start.clone().add(back), v3(-0.79, LINE, -0.72), eye], 6);
  layRope(parts, tail, { radius: LINE });
  lashing(
    parts,
    { center: tail.at(-3)!, axis: tail.at(-2)!.clone().sub(tail.at(-4)!), radius: LINE, turns: 5 },
    { radius: 0.005, color: SEA.oldRope },
  );
  const metal = seaworn(SEA.magnesium, place);
  parts.add('cast', softBox([0.17, 0.02, 0.085], [eye.x, 0.008, eye.z], 0.009), metal);
  const arch = helix({
    start: v3(eye.x, 0.022, eye.z),
    axis: v3(1, 0, 0.6),
    radius: 0.034,
    turns: 1,
    pitch: 0,
  });
  parts.add('cast', tube(arch, 0.011, 7), metal);
  for (const side of [-1, 1])
    bolt(parts, v3(eye.x + side * 0.06, 0.017, eye.z), v3(0, 1, 0), 0.011);
}

/** Bamboo as long as two people, on end where every hand can find it. */
function addBoatHook(parts: PartBin, place: SeaPlace): void {
  const { x, radius, foot, top } = POLE;
  const at = (y: number, dx = 0): Vector3 => v3(x + dx, y, POLE_Z);
  const nodes = [0.42, 0.8, 1.21, 1.6, 1.98, 2.33];
  const heights = [foot, ...nodes.flatMap((y) => [y - 0.02, y, y + 0.02]), top];
  const girth = (t: number): number => {
    const y = lerp(foot, top, t);
    const swell = nodes.some((node) => Math.abs(node - y) < 0.011) ? 1.18 : 1;
    return radius * swell * lerp(1.04, 0.92, t);
  };
  // `tube` counts its shares by points, so the heights are looked up instead.
  const shares = heights.map((y) => (y - foot) / (top - foot));
  const last = heights.length - 1;
  const bamboo = seaworn(blend(SEA.bamboo, SEA.oldBamboo, 0.25), place, {
    rubbed: ({ y }) => smoothstep(0.5, 0.8, y) * (1 - smoothstep(1.5, 1.9, y)),
  });
  parts.add(
    'wood',
    tube(
      heights.map((y) => at(y)),
      (t) => girth(shares[Math.round(t * last)]!),
      9,
    ),
    bamboo,
  );
  const metal = seaworn(SEA.magnesium, place);
  const cup: [number, number][] = [
    [0.05, -0.004],
    [0.05, 0.014],
    [0.034, 0.024],
    [0.031, 0.07],
    [0.022, 0.07],
    [0.021, 0.02],
  ];
  parts.add('cast', turned(cup, [x, RAFT.beam.top, POLE_Z], 14), metal);
  crossLashing(
    parts,
    {
      center: v3(x, RAFT.rail.top, RAFT.rail.z - RAFT.rail.radius),
      first: v3(0, 1, 0),
      second: v3(1, 0, 0),
      radii: [radius, RAFT.rail.radius],
      toward: v3(0, 0, -1),
    },
    { radius: 0.0065, color: SEA.rope },
  );

  // The head: a point to push with, and a hook to pull with.
  const ferrule: [number, number][] = [
    [0.023, 0],
    [0.026, 0.008],
    [0.024, 0.1],
    [0.017, 0.15],
    [0.011, 0.235],
    [0.004, 0.25],
  ];
  parts.add('cast', turned(ferrule, [x, top - 0.09, POLE_Z], 10), SEA.magnesium);
  const hook = smooth(
    [
      at(top + 0.035),
      at(top + 0.085, -0.045),
      at(top + 0.085, -0.105),
      at(top + 0.02, -0.135),
      at(top - 0.05, -0.115),
    ],
    5,
  );
  parts.add(
    'cast',
    tube(hook, (t) => lerp(0.0135, 0.006, t), 7),
    SEA.magnesium,
  );
  bolt(parts, at(top - 0.045).add(v3(0, 0, -0.024)), v3(0, 0, -1), 0.007);
  lashing(parts, { center: at(top - 0.11), axis: v3(0, 1, 0), radius: radius * 0.93, turns: 5 });
}

export function addLifeline(parts: PartBin, place: SeaPlace, random: () => number): void {
  addRing(parts);
  addHooks(parts);
  addLine(parts, place, random);
  addBoatHook(parts, place);
}
