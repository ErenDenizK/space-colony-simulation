/**
 * The planet itself, very small: its own land, seas, and clouds, its air, and the side that is in
 * the light now. It takes the place of an icon.
 */

import type { Planet } from '../../core/planet/parameters.ts';
import type { PlanetFacts } from '../../core/planet/physics.ts';
import { createLook } from '../../view/look.ts';
import type { Vector } from '../../view/terrain.ts';
import { atOnce, type Job, type Work } from '../../view/work.ts';
import { make } from '../dom.ts';
import { likelySide, starOver, type Side } from './globe-eye.ts';
import { GlobePicture } from './globe-picture.ts';

/** More pixels than this for one of the page would cost much and show nothing. */
const MOST_DENSITY = 2;
/** Turn of the star, in pixels at the edge of the globe, below which nobody would see a change. */
const LEAST_TURN = 0.3;

interface Scene {
  planet: Planet;
  facts: PlanetFacts;
  clock: number;
  side: Side;
  /** The planet with its side and the size of the picture, in one line of text. */
  key: string;
  pixels: number;
}

export class Globe {
  readonly node: HTMLCanvasElement;
  private readonly size: number;
  private readonly work: Work;
  /** What the globe was last asked to show, and what its picture shows by now. */
  private asked: Scene | null = null;
  private shown: Scene | null = null;
  private picture: GlobePicture | null = null;
  /** Where the star stood when the picture was lit. */
  private star: Vector | null = null;
  private job: Job<GlobePicture> | null = null;

  /** `size` is its width on the page, in pixels. `work` draws it between the large pictures. */
  constructor(size: number, work: Work) {
    this.size = size;
    this.work = work;
    this.node = make('canvas', { class: 'globe', attributes: { 'aria-hidden': 'true' } });
    this.node.style.width = this.node.style.height = `${size}px`;
  }

  /**
   * Shows a planet at an hour of the day at its settlement, from 0 at midnight to 1. Another hour
   * takes about a millisecond, and the same hour nothing, so this can be called for every picture.
   * Another planet comes a few pictures later, or at once with `now`.
   *
   * `side` is what the large picture has chosen (`ColonyView.sideOf`). It has to look for the place
   * of the settlement, which takes seconds. With it, the globe shows the same coasts and the same
   * clouds. Without it, the settlement lies at the right latitude of the same planet.
   */
  show(
    planet: Planet,
    facts: PlanetFacts,
    clock: number,
    side: Side = likelySide(planet.parameters),
    now = false,
  ): void {
    const pixels = Math.round(this.size * Math.min(MOST_DENSITY, devicePixelRatio));
    const key = JSON.stringify([planet.id, planet.parameters, side, pixels]);
    const scene = { planet, facts, clock, side, key, pixels };
    this.asked = scene;
    if (key === this.shown?.key) {
      this.shown = scene;
      this.light();
    } else if (now) {
      this.job?.stop();
      this.job = null;
      this.take(scene, atOnce(pictureOf(scene)));
    } else if (!this.job) this.draw(scene);
  }

  /**
   * Draws a planet in pieces. Whoever moves one of its values asks for the next long before this
   * one is there. It still comes to its end, so that the globe follows the hand.
   */
  private draw(scene: Scene): void {
    const job = this.work.add({ name: 'globe', rank: 'now', does: pictureOf(scene) });
    this.job = job;
    void job.done.then((picture) => {
      if (!picture || this.job !== job) return;
      this.job = null;
      const asked = this.asked!;
      // Somebody has gone back to what is there.
      if (asked.key === this.shown?.key) return;
      // Meanwhile, only its hour may have changed.
      const isLast = asked.key === scene.key;
      this.take(isLast ? asked : scene, picture);
      if (!isLast) this.draw(asked);
    });
  }

  private take(scene: Scene, picture: GlobePicture): void {
    const { node } = this;
    this.picture = picture;
    this.shown = scene;
    // A canvas that takes on a size makes the page wait until the card is done with the large
    // picture, for up to 0.4 s, even if it takes on the one that it has.
    if (node.width !== picture.pixels) node.width = node.height = picture.pixels;
    this.light(true);
  }

  /** Lights the planet, if the star has turned so far that one can see it. */
  private light(always = false): void {
    const { planet, facts, clock, side } = this.shown!;
    const { data, pixels } = this.picture!;
    const star = facts.star ? starOver(side.site, planet.parameters, facts, clock) : null;
    if (!always && !this.hasTurned(star, pixels)) return;
    this.star = star;
    this.picture!.light(star);
    // Its pixels come from the page. On the graphics card, each of these pictures would wait until the
    // card is done with the large one, which took up to half a second.
    const paper = this.node.getContext('2d', { willReadFrequently: true })!;
    paper.putImageData(new ImageData(data, pixels, pixels), 0, 0);
  }

  private hasTurned(star: Vector | null, pixels: number): boolean {
    if (!star || !this.star) return star !== this.star;
    const [x, y, z] = [0, 1, 2].map((i) => star[i]! - this.star![i]!) as [number, number, number];
    return Math.hypot(x, y, z) * pixels > 2 * LEAST_TURN;
  }
}

function* pictureOf({ planet, facts, side, pixels }: Scene): Generator<void, GlobePicture> {
  const look = createLook(planet, facts);
  return yield* GlobePicture.making(look, planet.parameters, side, pixels);
}
