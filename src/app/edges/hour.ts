/**
 * The hour, as one strip from midnight to midnight that is as bright as the sky is then. A hand pulls
 * through the day, and the land and the small planet follow at once. Where a giant covers the star,
 * the day has a gap, and a key below it leads there as the people see it: through the night, and out
 * of a morning into the dark.
 *
 * Where the star never moves, no hour is better than another. There the strip holds the days in
 * which the neighbors pass over the sky.
 */

import type { PlanetParameters } from '../../core/planet/parameters.ts';
import type { PlanetFacts } from '../../core/planet/physics.ts';
import { clamp, smoothstep } from '../../core/math.ts';
import { eclipseClock, trueDirection } from '../../view/sky.ts';
import { make } from '../dom.ts';
import { hourOf } from '../facts.ts';
import type { Visit } from '../visit.ts';
import { key, mark, say, show } from './parts.ts';

const STEPS = 240;
/** Parts of the day with a light of their own on the strip. Between them, it flows. */
const PARTS = 36;
/** Height of the star, as a sine, from which there is a first light, and at which all of it is there. */
const FIRST_LIGHT = -0.12;
const FULL_LIGHT = 0.45;
/** How bright the strip is at night and at noon, as the share of white in it. */
const NIGHT = 0.07;
const NOON = 0.85;
/** The least width of the gap that an eclipse leaves, as a share of the day, or nobody would see it, and the most. */
const GAP = 0.012;
const WIDEST_GAP = 0.25;

/** The light of a whole day as a picture for the strip, from midnight to midnight. */
export function lightOfDay(parameters: PlanetParameters, facts: PlanetFacts): string {
  const white = (share: number): string => `rgb(255 255 255 / ${share.toFixed(2)})`;
  const stops = Array.from({ length: PARTS + 1 }, (_, i) => {
    const { y } = trueDirection(parameters, facts, i / PARTS);
    return white(NIGHT + (NOON - NIGHT) * smoothstep(FIRST_LIGHT, FULL_LIGHT, y));
  });
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}

export class Hour {
  readonly node: HTMLElement;
  private readonly visit: Visit;
  private readonly name = make('span', { class: 'dial-name' });
  private readonly value = make('b');
  private readonly strip = make(
    'div',
    { class: 'day-strip' },
    make('i', { class: 'gap' }),
    make('i', { class: 'needle' }),
  );
  private readonly input = make('input', {
    attributes: { type: 'range', min: '0', max: String(STEPS), step: '1' },
  });
  private readonly eclipse: HTMLButtonElement;
  private readonly eclipseWords: HTMLElement;
  /** What the light of the strip was worked out for. */
  private lit: PlanetFacts | null = null;
  private isPulled = false;

  constructor(visit: Visit) {
    this.visit = visit;
    this.eclipse = key({
      class: 'line',
      sign: 'eclipse',
      words: 'Eclipse',
      data: { do: 'eclipse' },
      act: () => visit.watchEclipse(),
    });
    this.eclipseWords = this.eclipse.querySelector('span')!;
    const hand = make(
      'div',
      { class: 'dial-hand' },
      this.name,
      make('span', { class: 'dial-value' }, this.value),
      this.strip,
      this.input,
    );
    this.node = make('div', { class: 'hour dial' }, hand, this.eclipse);
    this.listen(hand);
  }

  private listen(hand: HTMLElement): void {
    const { input, strip, node, visit } = this;
    const go = ({ clientX }: PointerEvent): void => {
      const { left, width } = strip.getBoundingClientRect();
      visit.chooseHour(clamp((clientX - left) / width, 0, 1));
      this.write();
    };
    hand.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      hand.setPointerCapture(event.pointerId);
      this.isPulled = true;
      node.classList.add('pulled');
      go(event);
    });
    hand.addEventListener('pointermove', (event) => {
      if (this.isPulled) go(event);
    });
    for (const end of ['pointerup', 'pointercancel'] as const)
      hand.addEventListener(end, () => {
        this.isPulled = false;
        node.classList.remove('pulled');
      });
    input.addEventListener('input', () => {
      visit.chooseHour(Number(input.value) / STEPS);
      this.write();
    });
  }

  /** Shows the hour of the picture, or nothing where there is none to choose. */
  write(): void {
    const { visit, node, name, value, strip, input, eclipse, eclipseWords } = this;
    const { view, clock, hasHours, planet, facts } = visit;
    show(node, hasHours);
    if (!hasHours) return;
    const days = view.skyLength;
    const share = days > 0 ? view.skyDays / days : clock;
    const words = days > 0 ? `Day ${Math.round(view.skyDays)}` : hourOf(clock);
    say(name, days > 0 ? 'The sky on' : 'Hour');
    say(value, words);
    if (facts !== this.lit) {
      this.lit = facts;
      // Where the star stands still, it is as bright on every day.
      strip.style.backgroundImage = days > 0 ? '' : lightOfDay(planet.parameters, facts);
    }
    strip.style.setProperty('--at', share.toFixed(4));
    mark(input, 'aria-label', days > 0 ? 'Days in the sky' : 'Time of day');
    mark(input, 'aria-valuetext', words);
    input.value = String(Math.round(share * STEPS));
    const covered = days > 0 ? null : eclipseClock(planet.parameters, facts);
    strip.classList.toggle('has-gap', covered !== null);
    show(eclipse, covered !== null);
    if (covered === null) return;
    const width = clamp((facts.giant?.eclipseHours ?? 0) / facts.site.dayHours, GAP, WIDEST_GAP);
    strip.style.setProperty('--gap-from', `${((covered - width / 2) * 100).toFixed(2)}%`);
    strip.style.setProperty('--gap', `${(width * 100).toFixed(2)}%`);
    say(eclipseWords, `The giant covers the sun at ${hourOf(covered)}`);
    // Years that pass have an evening of their own, and would take it away.
    eclipse.disabled = visit.eclipseHour === null;
  }
}
