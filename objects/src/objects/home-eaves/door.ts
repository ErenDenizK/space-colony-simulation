import { type BufferGeometry, Vector3 } from 'three';
import type { Motion } from '../../contract';
import { type DoorOptions, pressureDoor } from '../../kit/hard-parts';
import { type Paint, PartBin, smoothstep } from '../../kit/shapes';

/** What hangs on its own hinge: everything in `parts` is built in place, and turns around `pin`. */
export interface Hinged {
  name: string;
  parts: PartBin;
  pin: Vector3;
  /** How far it turns, in radians around y, and between which shares of the motion. */
  turn: number;
  from: number;
  to: number;
}

const DOOR_SECONDS = 2.6;

/** Turns the nodes of all leaves, one after the other. */
export function doorMotion(
  leaves: readonly { turn: number; from: number; to: number; node: { rotation: { y: number } } }[],
): Motion {
  return {
    seconds: DOOR_SECONDS,
    loops: false,
    pose: (seconds) => {
      for (const { node, turn, from, to } of leaves)
        node.rotation.y = turn * smoothstep(from, to, seconds / DOOR_SECONDS);
    },
  };
}

type Piece = [group: string, geometry: BufferGeometry, paint: Paint];

/** Writes down what is added instead of joining it. */
class Recorder extends PartBin {
  readonly pieces: Piece[] = [];

  override add(...piece: Piece): this {
    this.pieces.push(piece);
    return this;
  }
}

/**
 * The door of the ship in two bins: what stays in the wall, and what swings. The kit builds a door at
 * any angle, so the pieces that lie elsewhere at another angle are the leaf.
 */
export function hungPressureDoor(still: PartBin, leaf: PartBin, options: DoorOptions): void {
  const [closed, open] = [0.0001, 0.8].map((angle) => {
    const record = new Recorder();
    pressureDoor(record, { ...options, open: angle });
    return record.pieces;
  });
  for (const [i, [group, geometry, paint]] of closed!.entries()) {
    const [here, there] = [geometry, open![i]![1]].map((g) => g.getAttribute('position'));
    let away = 0;
    for (let k = 0; k < here!.count; k += 1)
      away = Math.max(away, Math.abs(here!.getZ(k) - there!.getZ(k)));
    const isLeaf = away > 0.004;
    // Two materials are enough for what swings.
    if (isLeaf) leaf.add(group === 'glass' ? 'leaf-glass' : 'leaf', geometry, paint);
    else still.add(group, geometry, paint);
  }
}
