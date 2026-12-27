/** The bridge between two rafts and the lamps on their decks: what must hold in every moment. */
import {
  Box3,
  type BufferGeometry,
  Color,
  Mesh,
  MeshStandardMaterial,
  SkinnedMesh,
  Vector3,
} from 'three';
import { describe, expect, it } from 'vitest';
import { GAP as WATER } from '../../src/view/honeycomb';
import type { ColonyObject, ObjectDefinition } from '../src/contract';
import { createRandom } from '../src/kit/random';
import { SurfaceKit } from '../src/kit/surfaces';
import { ANCHORS, BEACON_LIGHTS } from '../src/objects/lantern-mast/beacon';
import { definition as mast } from '../src/objects/lantern-mast/index';
import { PIN, WHEEL } from '../src/objects/raft-link/bridge';
import {
  board,
  boltHead,
  limpTail,
  plate,
  turnedAcross,
  turnedAlong,
  v3,
  windings,
  wrap,
} from '../src/objects/raft-link/forms';
import { definition as link, RIDE_SECONDS } from '../src/objects/raft-link/index';
import { PIN_Z, pipeTop } from '../src/objects/raft-link/joint';
import { FLOOR, GAP, JOINT } from '../src/objects/raft-link/layout';

const WHOLE = [0, 1, 2];
const BROKEN = 3;
const MOMENTS = [0, 0.7, 1.5, 2.2, 3, 3.8, 4.5, 5.3];

async function built(definition: ObjectDefinition, variant: number): Promise<ColonyObject> {
  const world = { worldDust: { value: new Color() }, worldDustiness: { value: 0 } };
  const object = await definition.build(
    {
      surfaces: new SurfaceKit(world, new MeshStandardMaterial()),
      random: createRandom(variant + 1),
      nightness: 0,
      footing: 'deck',
    },
    { variant },
  );
  object.root.updateMatrixWorld(true);
  return object;
}

/** All corners below a node, where they are now. */
function cornersOf({ root }: ColonyObject, name?: string): Vector3[] {
  root.updateMatrixWorld(true);
  const corners: Vector3[] = [];
  const from = name === undefined ? [root] : root.getObjectsByProperty('name', name);
  if (from.length === 0) throw new Error(`Nothing is called ${name}.`);
  for (const node of from)
    node.traverse((part) => {
      if (!(part instanceof Mesh)) return;
      const { position } = (part as Mesh<BufferGeometry>).geometry.attributes;
      for (let i = 0; i < position!.count; i += 1)
        corners.push(part.localToWorld(part.getVertexPosition(i, new Vector3())));
    });
  return corners;
}

/** Whether a place lies inside of the beam or the pipe of a raft, by more than `slack` meters. */
function isInRaft({ y, z }: Vector3, slack: number): boolean {
  const out = Math.abs(z);
  const isInBeam =
    out > GAP.face + slack &&
    out < GAP.inner - slack &&
    y > GAP.under + slack &&
    y < GAP.beam - slack;
  return isInBeam || Math.hypot(out - GAP.pipe.z, y - GAP.pipe.y) < GAP.pipe.radius - slack;
}

function volumeOf(geometry: BufferGeometry): number {
  const position = geometry.attributes.position!;
  const { index } = geometry;
  const corner = (i: number): Vector3 =>
    new Vector3().fromBufferAttribute(position, index ? index.getX(i) : i);
  let volume = 0;
  for (let i = 0; i < (index?.count ?? position.count); i += 3)
    volume += corner(i).dot(corner(i + 1).cross(corner(i + 2))) / 6;
  return volume;
}

describe('shapes of a bridge', () => {
  const along = [v3(0, 0, 0), v3(0, 0, 0.1), v3(0, 0, 0.2)];
  const turns = { from: along[0]!, to: along[2]!, first: v3(1, 0, 0), turns: 3, thick: 0.03 };
  const shapes: Record<string, BufferGeometry> = {
    board: board({ top: v3(0, 0, 0), half: 0.6, wide: 0.3, thick: 0.03, hollow: 0.01, turn: 0.1 }),
    plate: plate(
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
      { x: 0.3, thick: 0.05 },
    ),
    turned: turnedAlong(
      [
        [0.1, 0.4],
        [0.1, -0.4],
      ],
      [0, 1],
    ),
    'turned across': turnedAcross(
      [
        [0.1, -0.2],
        [0.1, 0.2],
      ],
      [0, 1],
      8,
    ),
    'limp tail': limpTail(v3(0, 0, 0), 0.4, v3(0.6, 0, 0.8), 0.3, 0.05),
    windings: windings({ ...turns, half: [0.05, 0.04] }),
    wrap: wrap(along, 0.02),
  };
  it.each(Object.keys(shapes))('are closed and face outward: %s', (name) => {
    expect(volumeOf(shapes[name]!)).toBeGreaterThan(0);
  });

  it('puts the head of a bolt before the face that it holds', () => {
    const head = boltHead(v3(0, 0, 0), v3(0, 0, -1), 0.02);
    head.computeBoundingBox();
    expect(head.boundingBox!.min.z).toBeLessThan(-0.02);
    expect(head.boundingBox!.max.z).toBeCloseTo(0.003, 5);
  });
});

describe('a whole bridge', () => {
  it('fits the gap of the page and the height at which people walk there', () => {
    expect(2 * GAP.face).toBe(WATER);
    // `deckAt` in the page lets them walk 12 cm above the deck.
    expect(Math.abs(FLOOR - (GAP.deck + 0.12))).toBeLessThan(0.02);
  });

  it.each(WHOLE)('neither leaves its plates nor cuts into a raft: %i', async (variant) => {
    const object = await built(link, variant);
    const { ride } = object.motions!;
    for (const moment of MOMENTS) {
      ride!.pose(moment);
      for (const name of ['bridge', 'wheel', 'arm', 'sleeve'])
        expect(cornersOf(object, name).filter((at) => isInRaft(at, 0.004))).toHaveLength(0);
      const wheels = cornersOf(object, 'wheel');
      const lowest = Math.min(...wheels.map(({ y }) => y));
      expect(Math.abs(lowest - GAP.beam - WHEEL.plate)).toBeLessThan(0.004);
      const middle = wheels.reduce((sum, { z }) => sum + z, 0) / wheels.length;
      expect(Math.abs(middle - PIN.z)).toBeLessThan(0.03);
    }
  });

  it.each([...WHOLE, BROKEN])('ends its ride as it began: %i', async (variant) => {
    const object = await built(link, variant);
    const { ride } = object.motions!;
    ride!.pose(0);
    const first = cornersOf(object);
    ride!.pose(RIDE_SECONDS);
    const last = cornersOf(object);
    expect(Math.max(...first.map((at, i) => at.distanceTo(last[i]!)))).toBeLessThan(1e-6);
  });

  it.each(WHOLE)('has ropes that stay where they are tied: %i', async (variant) => {
    const object = await built(link, variant);
    const ends = (): Vector3[] => {
      const found: Vector3[] = [];
      object.root.updateMatrixWorld(true);
      object.root.traverse((part) => {
        if (!(part instanceof SkinnedMesh)) return;
        const { position } = part.geometry.attributes;
        for (let i = 0; i < position!.count; i += 1)
          if (Math.abs(position!.getZ(i)) > GAP.face)
            found.push(part.getVertexPosition(i, new Vector3()));
      });
      return found;
    };
    const rest = ends();
    expect(rest.length).toBeGreaterThan(50);
    for (const moment of MOMENTS) {
      object.motions!.ride!.pose(moment);
      expect(Math.max(...ends().map((at, i) => at.distanceTo(rest[i]!)))).toBeLessThan(1e-6);
    }
  });
});

describe('a broken bridge', () => {
  it('lies on the edge of raft A, and clears raft B and the water', async () => {
    const object = await built(link, BROKEN);
    for (const moment of MOMENTS) {
      object.motions!.ride!.pose(moment);
      const bridge = cornersOf(object, 'bridge');
      // It presses into the round edge of the beam, and no more.
      expect(bridge.filter((at) => isInRaft(at, 0.03))).toHaveLength(0);
      expect(Math.min(...bridge.map(({ y }) => y))).toBeGreaterThan(0.2);
      const onEdge = bridge.filter(({ z }) => z < -GAP.face + 0.3 && z > -GAP.face - 0.3);
      expect(Math.min(...onEdge.map(({ y }) => y))).toBeLessThan(GAP.beam + 0.02);
    }
  });

  it('hangs the steel of the torn joint clear of raft B and the water', async () => {
    const object = await built(link, BROKEN);
    // The arms of the whole joint, on the other side, still sit on both of their pins.
    const torn = (): Vector3[] => cornersOf(object, 'arm').filter(({ x }) => x > 0);
    expect(torn().length).toBeGreaterThan(50);
    for (const moment of MOMENTS) {
      object.motions!.ride!.pose(moment);
      const steel = torn();
      expect(steel.filter((at) => isInRaft(at, 0.004))).toHaveLength(0);
      expect(Math.min(...steel.map(({ y }) => y))).toBeGreaterThan(0.1);
      // Its far end has left its place between the cheeks.
      const end = steel.filter(({ z }) => z > PIN_Z - 0.25);
      expect(Math.max(...end.map(({ y }) => y))).toBeLessThan(JOINT.y - 0.3);
    }
  });
});

describe('the bracket of a joint', () => {
  it('stands on the pipe of the raft', () => {
    expect(pipeTop(GAP.pipe.z)).toBeCloseTo(0.9, 5);
    expect(pipeTop(GAP.pipe.z - GAP.pipe.radius)).toBeCloseTo(GAP.pipe.y, 5);
  });
});

describe('a lantern mast', () => {
  it.each([
    [0, 1],
    [1, 2],
  ])('has each light where it glows: %i', async (variant, count) => {
    const object = await built(mast, variant);
    const places = object.lamps!.map(({ position }) => position);
    expect(places).toHaveLength(count);
    const glows = places.map(() => new Box3());
    for (const corner of cornersOf(object, 'flame')) {
      const distances = places.map((at) => at.distanceTo(corner));
      glows[distances.indexOf(Math.min(...distances))]!.expandByPoint(corner);
    }
    places.forEach((at, i) =>
      expect(glows[i]!.getCenter(new Vector3()).distanceTo(at)).toBeLessThan(0.01),
    );
  });

  it('shows two lights above each other, and both clear of the mast', () => {
    const [high, low] = BEACON_LIGHTS;
    expect([low[0], low[2]]).toEqual([high[0], high[2]]);
    // From far away, a smaller distance melts to one light.
    expect(high[1] - low[1]).toBeGreaterThan(0.9);
    // The hood of a lantern is 0.3 m wide on each side, and the mast ends 0.14 m before the axis.
    expect(high[2]).toBeGreaterThan(0.3 + 0.14 + 0.1);
  });

  it('ties the line of the lanterns to a ring on the deck, inside of the beam', () => {
    // Straight ahead, both sides that meet at the corner are equally near.
    const fromEdge = (1.3 - BEACON_LIGHTS[1][2]) * Math.cos(Math.PI / 6);
    expect(fromEdge).toBeGreaterThan(0.42 + 0.05);
  });

  it('keeps the light beside a bridge where the page had it', async () => {
    const { lamps } = await built(mast, 0);
    expect(lamps![0]!.position.toArray()).toEqual([0.36, 2.35, 0]);
  });

  it('ties its stays inside of the rail', () => {
    // The mast stands 1.3 m inside of the corner, where two sides meet at 120 degrees.
    const outward = ({ x, z }: Vector3): number =>
      Math.abs(x) * Math.sin(Math.PI / 6) + z * Math.cos(Math.PI / 6);
    const [side, inset, beam] = [1.3 * Math.cos(Math.PI / 6), 0.22, 0.42];
    for (const anchor of ANCHORS) {
      const fromEdge = side - outward(anchor);
      expect(fromEdge).toBeGreaterThan(inset + 0.05);
      // Those that stand as high as the beam stand on it.
      if (anchor.y > 0.05) expect(fromEdge).toBeLessThan(beam - 0.05);
      else expect(fromEdge).toBeGreaterThan(beam + 0.1);
    }
  });
});
