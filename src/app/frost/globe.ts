/**
 * The planet itself, very small: its own land, seas, and clouds, its air, and the side that is in
 * the light now. It takes the place of an icon.
 */

import type { Planet } from '../../core/planet/parameters.ts';
import type { PlanetFacts } from '../../core/planet/physics.ts';
import { createLook } from '../../view/look.ts';
import type { Vector } from '../../view/terrain.ts';
import { make } from '../dom.ts';
import { likelySide, starOver, type Side } from './globe-eye.ts';
import { GlobePicture } from './globe-picture.ts';

/** More pixels than this for one of the page would cost much and show nothing. */
const MOST_DENSITY = 2;
/**
 * A new planet is drawn coarsely at once and finely a moment later, in milliseconds. So no step holds
 * up the page, and a globe follows whoever moves a value of the planet.
 */
const SHARP_AFTER = 50;
/** Turn of the star, in pixels at the edge of the globe, below which nobody would see a change. */
const LEAST_TURN = 0.3;

/** What the globe was last asked to show. */
interface Scene {
  planet: Planet;
  facts: PlanetFacts;
  clock: number;
  side: Side;
}

export class Globe {
  readonly node: HTMLCanvasElement;
  private readonly size: number;
  private scene: Scene | null = null;
  private picture: GlobePicture | null = null;
  /** The planet in the picture, in one line of text, and where the star stood when it was lit. */
  private shown = '';
  private star: Vector | null = null;
  private sharpening = 0;

  /** `size` is its width on the page, in pixels. */
  constructor(size: number) {
    this.size = size;
    this.node = make('canvas', { class: 'globe', attributes: { 'aria-hidden': 'true' } });
    this.node.style.width = this.node.style.height = `${size}px`;
  }

  /**
   * Shows a planet at an hour of the day at its settlement, from 0 at midnight to 1. Another hour
   * takes about a millisecond, and the same hour nothing, so this can be called for every picture.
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
  ): void {
    this.scene = { planet, facts, clock, side };
    const density = Math.min(MOST_DENSITY, devicePixelRatio);
    const wanted = JSON.stringify([planet.id, planet.parameters, side, density]);
    if (wanted === this.shown) {
      this.light();
      return;
    }
    this.shown = wanted;
    this.look(1);
    clearTimeout(this.sharpening);
    if (density > 1) this.sharpening = window.setTimeout(() => this.look(density), SHARP_AFTER);
  }

  /** Looks at the planet anew, with so many pixels for each of the page. */
  private look(density: number): void {
    const { planet, facts, side } = this.scene!;
    const pixels = Math.round(this.size * density);
    this.picture = new GlobePicture(createLook(planet, facts), planet.parameters, side, pixels);
    this.node.width = this.node.height = pixels;
    this.light(true);
  }

  /** Lights the planet, if the star has turned so far that one can see it. */
  private light(always = false): void {
    const { planet, facts, clock, side } = this.scene!;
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
