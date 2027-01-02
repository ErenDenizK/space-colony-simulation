/**
 * Where a thing is on the screen, as the smallest box around all of it. The mark in the world is
 * drawn around this box, and nothing of the page may lie on it.
 */

import { Vector3 } from 'three';
import type { Answering } from '../../view/asking.ts';
import type { Spot } from '../play/play.ts';
import { isSame, thingOf, type Thing } from '../play/things.ts';
import type { Visit } from '../visit.ts';

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** Whether something can be seen in the window, with so many pixels of it to spare. */
export const isInWindow = ({ left, top, right, bottom }: Box, spare = 0): boolean =>
  right > spare && left < innerWidth - spare && bottom > spare && top < innerHeight - spare;

/** Smallest size of a box, so that what is far away can still be seen in it, in pixels. */
const LEAST = 14;
const UP = new Vector3(0, 1, 0);
/** A building hardly ever fills the box around it from side to side. */
const FILLED = 0.78;

export class Outline {
  private readonly visit: Visit;
  private thing: Thing | null = null;
  private piece: Answering | null = null;
  private day = -1;

  constructor(visit: Visit) {
    this.visit = visit;
  }

  /** The box around a thing that is not chosen, at a point where somebody has found it. */
  near(thing: Thing, future: number, point: { x: number; y: number }): Box | null {
    const piece = this.pieceAt(point, this.visit.view.thingsOf(future), thing);
    return piece && this.around(piece);
  }

  /** The box around the chosen thing in this picture, or null while it is not in it. */
  read(thing: Thing, future: number, spot: Spot): Box | null {
    if (thing.kind === 'structure' || thing.kind === 'remain') {
      const { view, day } = this.visit;
      // The list is made anew whenever somebody walks, but a building only changes with the days.
      if (thing !== this.thing || day !== this.day) {
        this.day = day;
        this.thing = thing;
        this.piece = this.pieceAt(spot, view.thingsOf(future), thing);
      }
      // Of a large one close by, the top can be over the picture while its walls are in it.
      const box = this.piece && this.around(this.piece);
      return box && isInWindow(box) ? box : null;
    }
    if (!spot.isSeen) return null;
    const { x, y } = spot;
    const height = Math.max(LEAST, spot.height);
    const width = thing.kind === 'sky' ? height : Math.max(LEAST, height * 0.6);
    const top = thing.kind === 'sky' ? y - height / 2 : y + spot.height / 2 - height / 2;
    return { left: x - width / 2, right: x + width / 2, top, bottom: top + height };
  }

  /** A thing can stand in several pieces. The one that was touched is where the spot is. */
  private pieceAt(
    spot: { x: number; y: number },
    things: readonly Answering[],
    thing: Thing,
  ): Answering | null {
    let best: Answering | null = null;
    let least = Infinity;
    for (const one of things) {
      if (!isSame(thingOf(one.asked), thing)) continue;
      const [x, y] = this.onScreen(new Vector3(one.x, one.y + one.size[1], one.z));
      const away = Math.hypot(x - spot.x, y - spot.y);
      if (away < least) [least, best] = [away, one];
    }
    return best;
  }

  private onScreen(point: Vector3): [number, number] {
    point.project(this.visit.view.stage.camera);
    return [((point.x + 1) / 2) * innerWidth, ((1 - point.y) / 2) * innerHeight];
  }

  /** The box around all corners, or null for what is behind the eye. */
  private around({ x, y, z, heading, size }: Answering): Box | null {
    const [width, height, depth] = size;
    const { camera } = this.visit.view.stage;
    const ahead = camera.getWorldDirection(new Vector3());
    let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const across of [-0.5, 0.5])
      for (const along of [-0.5, 0.5])
        for (const up of [0, 1]) {
          const corner = new Vector3(across * width, up * height, along * depth);
          corner.applyAxisAngle(UP, heading).add(new Vector3(x, y, z));
          if (corner.clone().sub(camera.position).dot(ahead) <= camera.near) continue;
          const [atX, atY] = this.onScreen(corner);
          left = Math.min(left, atX);
          right = Math.max(right, atX);
          top = Math.min(top, atY);
          bottom = Math.max(bottom, atY);
        }
    if (left === Infinity) return null;
    const empty = ((right - left) * (1 - FILLED)) / 2;
    // From space, a building is smaller than the corners around it.
    const [wide, high] = [right - left - 2 * empty, bottom - top].map(
      (size) => Math.max(0, LEAST - size) / 2,
    ) as [number, number];
    return {
      left: left + empty - wide,
      top: top - high,
      right: right - empty + wide,
      bottom: bottom + high,
    };
  }
}
