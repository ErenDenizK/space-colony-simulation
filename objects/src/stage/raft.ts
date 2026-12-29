/**
 * The part of a raft that a thing at sea stands on, for judging that thing. It has the sizes and the
 * tones of the page, and nothing else that lies on a deck there.
 */
import { Color, Group, Mesh, Vector3 } from 'three';
import type { AtSea, ParameterValues } from '../contract';
import { createRandom } from '../kit/random';
import { castBeam, hanging, RAFT, SEA, tube } from '../kit/sea';
import { PartBin, softBox } from '../kit/shapes';
import { shade } from '../kit/palette';
import type { SurfaceKit } from '../kit/surfaces';

/** Length of the edge that is shown, and depth of the deck behind it, in meters. */
const LONG = 17;
const DEEP = 9;
/** Length of one part of the beam, from seam to seam, in meters. */
const SEAM = 4.62;

function addDeck(parts: PartBin, front: number): void {
  const random = createRandom(7);
  const plank = { long: 5.2, wide: 1.32 };
  for (let row = 0; row * plank.wide < DEEP; row += 1)
    for (let x = -LONG / 2 - random() * 2; x < LONG / 2; x += plank.long) {
      const [from, to] = [Math.max(x, -LONG / 2), Math.min(x + plank.long, LONG / 2)];
      if (to - from < 0.1) continue;
      const center = [(from + to) / 2, -0.04, front - (row + 0.5) * plank.wide] as const;
      const size = [to - from - 0.012, 0.08, plank.wide - 0.012] as const;
      const tone = shade(new Color(0.24, 0.237, 0.226), 0.95 + 0.1 * random());
      parts.add('raft', softBox([...size], [...center], 0.01), tone);
    }
}

function addEdge(parts: PartBin, isInGate: boolean): void {
  const { beam, rail, post, gate, pipe } = RAFT;
  const pale = new Color(0.5, 0.5, 0.485);
  const middle = (beam.top + beam.bottom) / 2;
  const height = beam.top - beam.bottom;
  const at = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
  parts.add(
    'raft',
    castBeam(at(-LONG / 2, middle, -beam.depth / 2), at(LONG / 2, middle, -beam.depth / 2), {
      width: beam.depth,
      height,
      soften: 0.03,
    }),
    pale,
  );
  // Seams lie at the gate, and beside a bay of the rail.
  const first = isInGate ? 0 : 0.475 + rail.step / 2;
  for (let x = first - 2 * SEAM; x < LONG / 2; x += SEAM)
    parts.add('raft', softBox([0.13, height + 0.04, 0.13], [x, middle - 0.03, -0.04], 0.012), pale);
  const dull = new Color(0.27, 0.275, 0.275);
  const [left, right] = [at(-LONG / 2, pipe.y, pipe.z), at(LONG / 2, pipe.y, pipe.z)];
  parts.add('raft', tube([left, right], pipe.radius, 24), dull);
  for (let x = -LONG / 2 + 1; x < LONG / 2; x += 2.31)
    parts.add('raft', tube([at(x, pipe.y + 0.5, pipe.z), at(x, beam.bottom, pipe.z)], 0.065), dull);

  const start = isInGate ? gate.half : rail.step / 2;
  const posts = Array.from({ length: 4 }, (_, i) => start + i * rail.step);
  const run = [...posts.map((x) => -x).toReversed(), ...posts];
  run.forEach((x, i) => {
    const isGate = isInGate && Math.abs(x) < gate.half + 0.01;
    const top = isGate ? gate.top : rail.top;
    const thick = isGate ? gate.radius : post.radius;
    parts.add('raft', tube([at(x, post.foot, rail.z), at(x, top, rail.z)], thick, 8), pale);
    const next = run[i + 1];
    if (next === undefined || (isGate && x < 0)) return;
    parts.add(
      'raft',
      tube([at(x, rail.top, rail.z), at(next, rail.top, rail.z)], rail.radius, 8),
      pale,
    );
    for (const y of rail.ropes)
      parts.add(
        'raft',
        tube(hanging(at(x, y, rail.z), at(next, y, rail.z), 0.05, 6), 0.011),
        SEA.rope,
      );
  });
}

export function createRaft(surfaces: SurfaceKit, about: AtSea, values: ParameterValues): Group {
  const root = new Group();
  root.name = 'raft';
  if (about.origin === 'water') return root;
  const parts = new PartBin();
  if (about.origin === 'deck') addDeck(parts, DEEP / 2);
  else {
    addDeck(parts, -RAFT.beam.depth);
    addEdge(parts, about.isInGate?.(values) ?? about.origin === 'gap');
  }
  const mesh = parts.mesh('raft', surfaces.createSurface({ vertexColors: true, dust: 0 }));
  mesh.position.y = RAFT.deck;
  root.add(mesh);
  if (about.origin === 'gap') {
    mesh.position.z = -RAFT.gap / 2;
    const other = new Mesh(mesh.geometry, mesh.material);
    other.castShadow = other.receiveShadow = true;
    other.position.set(0, RAFT.deck, RAFT.gap / 2);
    other.rotation.y = Math.PI;
    root.add(other);
  }
  return root;
}
