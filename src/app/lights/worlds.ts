/** The worlds as lights on one line, in the place where the strip of a century will stand. */

import { PRESETS } from '../../core/planet/presets.ts';
import { make } from '../dom.ts';
import type { Visit } from '../visit.ts';

export class Worlds {
  readonly node: HTMLElement;
  private readonly lights = new Map<string, HTMLButtonElement>();
  private readonly imagined: HTMLButtonElement;

  /** `alive` is what the way to the shared colony says, if there is one. */
  constructor(visit: Visit, alive: string | null) {
    const light = (text: string, act: () => void): HTMLButtonElement =>
      make('button', { text, attributes: { type: 'button' }, on: { click: act } });
    for (const preset of PRESETS)
      this.lights.set(
        preset.id,
        light(preset.name.replace('The s', 'S').replace(/,.*/, ''), () => {
          if (preset.id !== visit.base.id || visit.run) void visit.showPlanet(preset);
        }),
      );
    this.imagined = light('Imagine one', () => visit.imagine());
    this.node = make(
      'nav',
      { class: 'worlds', attributes: { 'aria-label': 'Worlds' } },
      alive !== null && make('a', { text: alive, attributes: { href: '?shared' } }),
      ...this.lights.values(),
      this.imagined,
    );
  }

  /** Lights up one world, and brings it into sight where the line is longer than the screen. */
  show(id: string): void {
    for (const [name, light] of this.lights)
      light.setAttribute('aria-current', String(name === id));
    this.imagined.setAttribute('aria-current', String(!this.lights.has(id)));
    this.imagined.textContent = this.lights.has(id) ? 'Imagine one' : 'Imagine another';
    const current = this.lights.get(id) ?? this.imagined;
    const { offsetLeft, offsetWidth } = current;
    const left = offsetLeft + offsetWidth / 2 - this.node.clientWidth / 2;
    this.node.scrollTo({ left, behavior: 'smooth' });
  }
}
