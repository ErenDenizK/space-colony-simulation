/**
 * Has a room ready before an eye comes to its window.
 *
 * A mesh is asked for once the picture needs it. At a window that is too late: the visitor would
 * see an empty room, and then somebody, their plant, and their curtain within one picture.
 */

import type { ObjectModel } from './objects/model.ts';
import { wantedLevel } from './copies.ts';

/** Meshes that are plainer than this are only seen from far away, in meters. */
const PLAINEST = 0.05;
/** The greatest error that nobody sees from before a window, in meters. */
const FINE = 0.003;
/** For so long the eye waits before a room at most. A network may fail. In seconds. */
const PATIENCE = 6;
/** From here to there on the way down it slows to this share of its pace, until the room is ready. */
export const LINGERS = { from: 0.6, to: 0.8, pace: 0.15 } as const;

export class RoomAhead {
  private models: readonly ObjectModel[] = [];
  private stands = true;
  private waited = 0;
  private house: number | null = null;

  /** Whether everything is there that the window will show, or it has taken too long. */
  get isReady(): boolean {
    return this.stands || this.waited > PATIENCE;
  }

  /** Tells which room it is, by the number of its house, and what stands there: the home first. */
  set(house: number | null, models: readonly ObjectModel[]): void {
    if (house !== this.house) this.waited = 0;
    this.house = house;
    const isSame =
      models.length === this.models.length && models.every((one, i) => one === this.models[i]);
    if (isSame) return;
    this.models = models;
    this.stands = models.length === 0;
  }

  /** Asks for one mesh after another, the plain ones first, so that nobody is ever missing. */
  *ask(): Generator<void, void> {
    const { models } = this;
    // Nobody is drawn before they know how to stand.
    for (const { joints } of models) {
      if (!joints || joints.address !== null) continue;
      joints.request();
      yield;
    }
    const lists = models.map(({ levels }) =>
      levels.slice(wantedLevel(levels, FINE), wantedLevel(levels, PLAINEST) + 1).reverse(),
    );
    const most = Math.max(0, ...lists.map((list) => list.length));
    for (let i = 0; i < most; i += 1)
      for (const list of lists) {
        const level = list[i];
        if (!level || level.mesh) continue;
        level.request();
        yield;
      }
  }

  /**
   * Looks whether it is all there. `isKnown` tells whether the card can draw a model, and `isNear`
   * whether the eye has come so close that it waits.
   */
  look(seconds: number, isKnown: (model: ObjectModel) => boolean, isNear: boolean): void {
    if (this.stands) return;
    if (isNear) this.waited += seconds;
    this.stands = this.models.every(
      (model) =>
        model.levels[wantedLevel(model.levels, FINE)]!.mesh !== null &&
        !(model.joints && model.joints.address === null) &&
        isKnown(model),
    );
  }
}
