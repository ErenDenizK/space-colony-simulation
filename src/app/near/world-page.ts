/**
 * The world and who goes there: what follows from its values, and every value that can be changed,
 * a handful at a time. The answer to a change stands right above the hand that makes it.
 */

import { make } from '../dom.ts';
import type { Visit } from '../visit.ts';
import { fadesAtEdges } from './edge.ts';
import { wordKey, type Page } from './pages.ts';

/** Short names of the groups, for a row of small keys. */
const SHORT: Record<string, string> = {
  'Star and orbit': 'Star',
  'Settlement and supply': 'Supply',
};
const CREW = 'Crew';

export interface WorldParts {
  readonly facts: HTMLElement;
  readonly warnings: HTMLElement;
  /** The values of the planet, in groups that begin with a heading each. */
  readonly planet: HTMLElement;
  readonly crew: HTMLElement;
}

export class WorldPage implements Page {
  readonly node: HTMLElement;
  private readonly visit: Visit;
  private readonly parts: WorldParts;
  private readonly groups = make('div', { class: 'tabs groups', attributes: { role: 'tablist' } });
  private readonly foot = make('div', { class: 'foot' });
  private readonly showWorlds: () => void;
  private group = 'Star';
  /** The controls that the groups were made from. They are replaced with every planet. */
  private sorted: Element | null = null;
  private footOf = '';

  constructor(visit: Visit, parts: WorldParts, showWorlds: () => void) {
    this.visit = visit;
    this.parts = parts;
    this.showWorlds = showWorlds;
    this.groups.addEventListener('click', ({ target }) => {
      const { group } = (target as HTMLElement).dataset;
      if (!group) return;
      this.group = group;
      this.choose();
    });
    const values = make('div', { class: 'values' }, parts.planet, parts.crew);
    fadesAtEdges(values);
    this.node = make(
      'div',
      { class: 'world-page' },
      parts.facts,
      parts.warnings,
      this.groups,
      values,
      this.foot,
    );
  }

  update(): void {
    this.sort();
    this.writeFoot();
  }

  /** Puts each heading and its rows into a group of their own, so that one can be shown alone. */
  private sort(): void {
    const { planet } = this.parts;
    const controls = planet.firstElementChild;
    if (!controls || controls === this.sorted) return;
    this.sorted = controls;
    let group: HTMLElement | null = null;
    for (const child of [...controls.children]) {
      if (child.tagName === 'H3') {
        const words = child.textContent;
        group = make('section', { attributes: { 'data-group': SHORT[words] ?? words } });
        controls.append(group);
        child.remove();
      } else group?.append(child);
    }
    const names = [...controls.querySelectorAll<HTMLElement>('section')].map(
      (section) => section.dataset['group']!,
    );
    this.groups.replaceChildren(
      ...[...names, CREW].map((name) =>
        make('button', {
          class: 'tab',
          text: name,
          attributes: { type: 'button', role: 'tab', 'data-group': name },
        }),
      ),
    );
    this.choose();
  }

  private choose(): void {
    const { planet, crew } = this.parts;
    for (const tab of this.groups.children) {
      const isOn = (tab as HTMLElement).dataset['group'] === this.group;
      tab.classList.toggle('on', isOn);
      tab.setAttribute('aria-selected', String(isOn));
    }
    for (const section of planet.querySelectorAll<HTMLElement>('section'))
      section.hidden = section.dataset['group'] !== this.group;
    planet.hidden = this.group === CREW;
    crew.hidden = this.group !== CREW;
  }

  /** What can be done about the whole world: go there, take the change back, or begin again. */
  private writeFoot(): void {
    const { visit } = this;
    const offers = visit.offers.filter(({ name }) => name === 'undo' || name === 'other luck');
    const canSettle = !visit.run && (visit.isMainReady || visit.running);
    const key = JSON.stringify([
      offers.map(({ name, disabled }) => [name, disabled]),
      canSettle && visit.mainWords,
    ]);
    if (key === this.footOf) return;
    this.footOf = key;
    this.foot.replaceChildren(
      wordKey('Other worlds', this.showWorlds),
      ...offers.map(({ text, act }) => wordKey(text, act)),
      ...(canSettle
        ? [
            Object.assign(
              wordKey(visit.mainWords.replace(' with this change', ''), () => visit.act()),
              { className: 'word-key main' },
            ),
          ]
        : []),
    );
  }
}
