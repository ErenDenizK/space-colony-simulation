import { Vector3 } from 'three';
import { PALETTE, shade } from '../../kit/palette';
import { type PartBin, place, rope, softBox } from '../../kit/shapes';
import { smoothTurned, stud } from '../../kit/hard-space';
import { type Spot, stitches } from '../../kit/soft-parts';
import { camBuckle } from '../../kit/soft-strap';
import { addContact } from './deck';
import { DECK_CORNER, DECK_DEPTH, gateX, type Plan, tape } from './form';

const INSET = 0.17;
const RAIL = { y: 1.1, radius: 0.037 };
const POST_RADIUS = 0.029;
const STRAPS = { ys: [0.42, 0.76], width: 0.062, thickness: 0.008, sag: 0.034 } as const;
export const RAIL_Z = DECK_DEPTH / 2 - INSET;

interface Station {
  at: Vector3;
  out: Vector3;
  isPost: boolean;
  /** 0 at a post, 1 in the middle between two. */
  slack: number;
}

/** The way of the railing, from the right side of the gate around the deck to its left side. */
function railPath(plan: Plan): Station[] {
  const x = plan.half - INSET;
  const corner = DECK_CORNER - INSET;
  const [cx, cz] = [x - corner, RAIL_Z - corner];
  const gate = gateX(plan);
  const half = plan.strapPitch / 2;
  const stations: Station[] = [];
  const line = (
    from: [number, number],
    to: [number, number],
    out: [number, number],
    pitch: number,
  ): void => {
    const [a, b] = [new Vector3(from[0], 0, from[1]), new Vector3(to[0], 0, to[1])];
    const bays = Math.max(1, Math.round(a.distanceTo(b) / pitch));
    const steps = 5;
    for (let i = 0; i <= bays * steps; i += 1) {
      const u = (i % steps) / steps;
      stations.push({
        at: a.clone().lerp(b, i / (bays * steps)),
        out: new Vector3(out[0], 0, out[1]),
        isPost: i % steps === 0,
        slack: 4 * u * (1 - u),
      });
    }
  };
  const arc = (sx: number, sz: number, startDegrees: number): void => {
    for (let i = 1; i < 10; i += 1) {
      const angle = ((startDegrees - (i / 10) * 90) * Math.PI) / 180;
      const out = new Vector3(Math.cos(angle), 0, Math.sin(angle));
      const at = new Vector3(sx * cx, 0, sz * cz).addScaledVector(out, corner);
      stations.push({ at, out, isPost: false, slack: 0 });
    }
  };
  line([gate + half, RAIL_Z], [cx, RAIL_Z], [0, 1], plan.strapPitch);
  arc(1, 1, 90);
  line([x, cz], [x, -cz], [1, 0], 2.64);
  arc(1, -1, 0);
  line([cx, -RAIL_Z], [-cx, -RAIL_Z], [0, -1], plan.strapPitch);
  arc(-1, -1, -90);
  line([-x, -cz], [-x, cz], [-1, 0], 2.64);
  arc(-1, 1, -180);
  line([-cx, RAIL_Z], [gate - half, RAIL_Z], [0, 1], plan.strapPitch);
  return stations;
}

export function addRailing(parts: PartBin, plan: Plan): void {
  const stations = railPath(plan);
  const posts = stations.filter(({ isPost }) => isPost);
  for (const { at, out } of posts) addPost(parts, at, out);
  const gate = gateX(plan);
  addContact(
    parts,
    plan,
    posts.map(({ at }) => at),
    new Vector3(gate, 0, RAIL_Z),
  );
  const half = plan.strapPitch / 2;
  // The rail bends down into the posts of the gate, so that it has no open end.
  const end = (side: 1 | -1): Vector3[] =>
    Array.from({ length: 7 }, (_, i) => {
      const angle = (i / 6) * (Math.PI / 2);
      return new Vector3(
        gate + side * (half - 0.13 * Math.sin(angle)),
        RAIL.y - 0.13 * (1 - Math.cos(angle)),
        RAIL_Z,
      );
    });
  const rail = stations
    .slice(1, -1)
    .filter(({ isPost, slack }) => isPost || slack === 0)
    .map(({ at }) => at.clone().setY(RAIL.y));
  parts.add(
    'hard',
    rope([...end(1).reverse(), ...rail, ...end(-1)], RAIL.radius, 9),
    PALETTE.shellDark,
  );
  for (const y of STRAPS.ys) {
    const path: Spot[] = stations.map(({ at, out, slack }) => ({
      point: at
        .clone()
        .addScaledVector(out, POST_RADIUS + 0.002)
        .setY(y - STRAPS.sag * slack),
      normal: out,
    }));
    parts.add('canvas', tape(path, STRAPS.width, STRAPS.thickness), PALETTE.webbing);
  }
  // One ratchet tightens the upper strap, half an arm from a post.
  const front = posts.filter((post) => post.out.z > 0.9);
  const post = front[front.length - 3] ?? front[0]!;
  const at = post.at
    .clone()
    .add(new Vector3(-0.42, 0, POST_RADIUS + 0.004))
    .setY(STRAPS.ys[1] - 0.018);
  camBuckle(parts, { point: at, normal: post.out }, new Vector3(1, 0, 0), { width: STRAPS.width });
}

/** A round stanchion in a socket. Each strap takes one turn around it, so that it cannot slip. */
function addPost(parts: PartBin, at: Vector3, out: Vector3): void {
  parts.add(
    'hard',
    rope([at.clone().setY(0.02), at.clone().setY(RAIL.y)], POST_RADIUS, 8),
    PALETTE.shellDark,
  );
  const socket = [
    [0.088, 0],
    [0.086, 0.017],
    [0.046, 0.028],
    [0.042, 0.13],
    [POST_RADIUS, 0.138],
  ] as const;
  parts.add('hard', place(smoothTurned(socket, 9), at, [-Math.PI / 2, 0, 0]), PALETTE.fitting);
  const along = new Vector3(out.z, 0, -out.x);
  // Nobody counts the bolts on the far side.
  for (const side of out.z < -0.5 ? [1] : [-1, 1])
    parts.add(
      'fittings',
      stud(
        at
          .clone()
          .addScaledVector(along, side * 0.066)
          .setY(0.018),
        new Vector3(0, 1, 0),
        0.012,
        0.012,
        6,
      ),
      PALETTE.steel,
    );
  // A saddle joins post and rail.
  parts.add(
    'hard',
    softBox([0.11, 0.05, 0.062], [at.x, RAIL.y - 0.032, at.z], 0, [0, Math.atan2(out.x, out.z), 0]),
    PALETTE.fitting,
  );
  for (const y of STRAPS.ys) {
    const turn: Spot[] = Array.from({ length: 5 }, (_, i) => {
      const angle = Math.PI * (0.08 - (i / 4) * 1.16);
      const normal = along
        .clone()
        .multiplyScalar(Math.cos(angle))
        .addScaledVector(out, Math.sin(angle));
      return {
        point: at
          .clone()
          .addScaledVector(normal, POST_RADIUS + 0.002)
          .setY(y),
        normal,
      };
    });
    // The tail of the turn is sewn onto the strap on both sides of the post.
    const flap = (side: number): Spot[] =>
      [0.028, 0.13].map((reach) => ({
        point: at
          .clone()
          .addScaledVector(along, side * reach)
          .addScaledVector(out, POST_RADIUS + 0.002 + STRAPS.thickness)
          .setY(y - 0.003),
        normal: out.clone(),
      }));
    const paint = shade(PALETTE.webbing, 0.9);
    parts.add(
      'canvas',
      tape([...flap(1).reverse(), ...turn, ...flap(-1)], STRAPS.width - 0.004, 0.007),
      paint,
    );
    if (out.z > 0.5)
      for (const side of [-1, 1])
        for (const sideways of [-0.018, 0.018])
          stitches(parts, flap(side), {
            sideways,
            above: 0.0078,
            lengthMeters: 0.024,
            spacingMeters: 0.045,
          });
  }
}
