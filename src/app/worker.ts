/** Runs colonies and builds planets away from the main thread, so that the picture keeps moving. */

import { runColony } from '../core/colony/engine.ts';
import { writeReport, type Report } from '../core/colony/report.ts';
import type { ColonyState, Experiment } from '../core/colony/types.ts';
import type { Planet } from '../core/planet/parameters.ts';
import { buildWorld, type WorldData } from '../view/world.ts';

export type Request =
  | { id: number; kind: 'world'; planet: Planet; segments: number }
  | { id: number; kind: 'run'; experiment: Experiment };

export type Response =
  | { id: number; kind: 'world'; world: WorldData }
  | { id: number; kind: 'run'; state: ColonyState; report: Report }
  | { id: number; kind: 'error'; message: string };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<Request>) => void) | null;
  postMessage(message: Response, transfer?: Transferable[]): void;
};

scope.onmessage = ({ data }) => {
  try {
    if (data.kind === 'world') {
      const world = buildWorld(data.planet, data.segments);
      const { positions, normals, ground, sea, indices } = world.mesh;
      scope.postMessage({ id: data.id, kind: 'world', world }, [
        positions.buffer,
        normals.buffer,
        ground.buffer,
        sea.buffer,
        indices.buffer,
        ...(world.clouds ? [world.clouds.data.buffer] : []),
      ]);
    } else {
      const context = runColony(data.experiment);
      scope.postMessage({
        id: data.id,
        kind: 'run',
        state: context.state,
        report: writeReport(context),
      });
    }
  } catch (error) {
    scope.postMessage({
      id: data.id,
      kind: 'error',
      message: error instanceof Error ? error.message : String(error),
    });
  }
};
