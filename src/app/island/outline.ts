/** Where a thing of the world is on the screen, as a box that fits it closely in every picture. */

import { Vector3 } from 'three';
import type { Answering } from '../../view/asking.ts';
import type { Play, Spot } from '../play/play.ts';
import { isSame, thingOf, type Thing } from '../play/things.ts';

/** A part of the window, in pixels. */
export interface Box {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** Something that has no size of its own, such as a place in the sky, gets this much. */
const POINT = 3;

export const boxAround = ({ x, y, height }: Spot, half = height * 0.8): Box => ({
  left: x - half,
  right: x + half,
  top: y,
  bottom: y + height,
});

/** The box of one thing. It looks for the thing once, and then only follows it. */
export class Outline {
  private readonly play: Play;
  private looked = '';
  private piece: Answering | null = null;

  constructor(play: Play) {
    this.play = play;
  }

  /** The box of a thing now, or null while it has no place in the picture. */
  now(thing: Thing | null, spot: Spot | null): Box | null {
    const { play } = this;
    if (!thing || !spot) return null;
    if (thing.kind === 'sky')
      return {
        left: spot.x - POINT,
        right: spot.x + POINT,
        top: spot.y - POINT,
        bottom: spot.y + POINT,
      };
    // People walk on with the days, and houses change with them.
    const key = `${JSON.stringify(thing)} ${play.future} ${play.visit.day}`;
    if (key !== this.looked) {
      this.looked = key;
      this.piece = this.nearest(thing, spot);
    }
    return (this.piece && this.boxOf(this.piece)) ?? boxAround(spot);
  }

  private nearest(thing: Thing, spot: Spot): Answering | null {
    let best: Answering | null = null;
    let least = Infinity;
    for (const one of this.play.visit.view.thingsOf(this.play.future)) {
      const isMeant =
        one.asked.kind === 'sitters'
          ? thing.kind === 'person' && one.asked.people.includes(thing.person)
          : isSame(thingOf(one.asked), thing);
      const box = isMeant && this.boxOf(one);
      if (!box) continue;
      const away = Math.hypot((box.left + box.right) / 2 - spot.x, box.bottom - spot.y);
      if (away >= least) continue;
      least = away;
      best = one;
    }
    return best;
  }

  /** The least box on the screen that holds all eight corners of a thing. */
  private boxOf({ x, y, z, heading, size }: Answering): Box | null {
    const { camera } = this.play.visit.view.stage;
    const [width, height, depth] = size;
    const [cos, sin] = [Math.cos(heading), Math.sin(heading)];
    let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const a of [-width / 2, width / 2])
      for (const b of [-depth / 2, depth / 2])
        for (const up of [0, height]) {
          const at = new Vector3(x + a * cos + b * sin, y + up, z - a * sin + b * cos);
          at.project(camera);
          if (at.z > 1) return null;
          left = Math.min(left, ((at.x + 1) / 2) * innerWidth);
          right = Math.max(right, ((at.x + 1) / 2) * innerWidth);
          top = Math.min(top, ((1 - at.y) / 2) * innerHeight);
          bottom = Math.max(bottom, ((1 - at.y) / 2) * innerHeight);
        }
    return { left, right, top, bottom };
  }
}
