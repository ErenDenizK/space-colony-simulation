/**
 * Spray at the outer rafts of a town at sea: where it can fly up. When it does is decided by the
 * waves, in `shaders/rim-spray.ts`.
 */

import { BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry } from 'three';
import { neighbors } from '../core/colony/honeycomb.ts';
import { smoothstep } from '../core/math.ts';
import { RandomStream } from '../core/random.ts';
import type { RaftLife } from './afloat.ts';
import { RAFT_HALF } from './honeycomb.ts';
import { RAFT_CORNER } from './objects/rafts.ts';

/** Most puffs along the whole rim. */
export const RIM_PUFFS = 1500;
/** From the middle of a raft to the water that is thrown up at its side, in meters. */
const OUT = RAFT_HALF + 0.35;
/** Half of a side, in meters. */
const HALF_SIDE = RAFT_CORNER / 2;
/** A crest breaks over so many meters of a side at once, so the puffs there belong together. */
const CLUMP_METERS = 1.6;

/** A side of a raft with open water before it, and how much of the waves meets it, from 0 to 1. */
export interface OpenSide {
  x: number;
  z: number;
  /** The way out, as an angle around y. */
  out: number;
  meets: number;
}

/** All sides that the waves reach. `wind` is the direction toward which it blows. */
export function openSides(
  rafts: readonly Pick<RaftLife, 'cell' | 'x' | 'z'>[],
  front: number,
  wind: number,
): OpenSide[] {
  const taken = new Set(rafts.map(({ cell }) => cell));
  return rafts.flatMap(({ cell, x, z }) =>
    neighbors(cell).flatMap((other, side) => {
      const out = front + (side * Math.PI) / 3;
      const meets = smoothstep(-0.1, 0.85, -Math.cos(out - wind));
      if (taken.has(other) || meets < 0.05) return [];
      return [{ x: x + OUT * Math.sin(out), z: z + OUT * Math.cos(out), out, meets }];
    }),
  );
}

/** The places where puffs begin, for one town. */
export class RimSpray {
  readonly geometry = new InstancedBufferGeometry();
  private readonly place = new InstancedBufferAttribute(new Float32Array(RIM_PUFFS * 4), 4);
  private readonly chance = new InstancedBufferAttribute(new Float32Array(RIM_PUFFS * 4), 4);

  constructor() {
    const corners = new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]);
    this.geometry.setAttribute('corner', new BufferAttribute(corners, 2));
    this.geometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.geometry.setAttribute('place', this.place);
    this.geometry.setAttribute('chance', this.chance);
    this.geometry.instanceCount = 0;
  }

  /** Lays the puffs along the sides that lie open now. Where more waves arrive, there are more. */
  setSides(sides: readonly OpenSide[]): void {
    const whole = sides.reduce((sum, { meets }) => sum + meets, 0);
    let count = 0;
    for (const { x, z, out, meets } of sides) {
      const random = new RandomStream('spray at the rim', Math.round(x) * 1000 + Math.round(z));
      const [s, c] = [Math.sin(out), Math.cos(out)];
      const share = Math.floor((RIM_PUFFS * meets) / whole);
      const clumps = Array.from({ length: 6 }, () => random.between(-HALF_SIDE, HALF_SIDE));
      for (let i = 0; i < share; i += 1) {
        const near = clumps[i % clumps.length]! + CLUMP_METERS * random.normal();
        const along = i % 3 === 0 ? random.between(-HALF_SIDE, HALF_SIDE) : near;
        if (Math.abs(along) > HALF_SIDE) continue;
        this.place.array.set([x + along * c, z - along * s, s, c], count * 4);
        this.chance.array.set(
          [meets, random.uniform(), random.uniform(), random.uniform()],
          count * 4,
        );
        count += 1;
      }
    }
    this.place.needsUpdate = true;
    this.chance.needsUpdate = true;
    this.geometry.instanceCount = count;
  }

  dispose(): void {
    this.geometry.dispose();
  }
}
