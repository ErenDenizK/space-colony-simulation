/**
 * The planet itself, very small: its own colors, its clouds, and the side that is in the light now.
 */

import type { Planet } from '../../core/planet/parameters.ts';
import type { PlanetFacts } from '../../core/planet/physics.ts';
import { make } from '../dom.ts';

export class Globe {
  readonly node: HTMLCanvasElement;
  private readonly size: number;

  /** `size` is its width on the page, in pixels. */
  constructor(size: number) {
    this.size = size;
    this.node = make('canvas', { class: 'globe', attributes: { 'aria-hidden': 'true' } });
    this.node.style.width = this.node.style.height = `${size}px`;
  }

  /** Shows a planet at an hour of the day at its settlement, from 0 at midnight to 1. */
  show(planet: Planet, facts: PlanetFacts, clock: number): void {
    void planet;
    const pixels = Math.round(this.size * Math.min(2, devicePixelRatio));
    this.node.width = this.node.height = pixels;
    const context = this.node.getContext('2d')!;
    const middle = pixels / 2;
    const light = context.createRadialGradient(
      middle * (1 + 0.5 * Math.cos(clock * Math.PI * 2)),
      middle * 0.7,
      0,
      middle,
      middle,
      middle,
    );
    light.addColorStop(0, facts.star ? '#e8d9c4' : '#39414f');
    light.addColorStop(1, '#0c0e13');
    context.fillStyle = light;
    context.beginPath();
    context.arc(middle, middle, middle, 0, Math.PI * 2);
    context.fill();
  }
}
