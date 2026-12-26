/**
 * What is, in one corner: the world, the year, how time passes, how many live there, and the two
 * readings that count most at this moment. It is the only thing that is always there.
 *
 * A touch lets it unfold where it was touched: the past rises out of the line of years, and below
 * it stands why. What has just happened is told in the same place, and folds away again.
 */

import { icon, type IconName } from '../frost/icons.ts';
import { Globe } from '../frost/globe.ts';
import { givesWay } from '../frost/press.ts';
import { make, svg } from '../dom.ts';
import type { Measure, MeasureName } from '../play/measures.ts';
import type { Visit } from '../visit.ts';
import { Fold } from './fold.ts';
import type { Century } from './century.ts';

export interface SayingKey {
  readonly words: string;
  readonly act: () => void;
  /** The chapter of the record that it opens, if it opens one. */
  readonly open?: string;
}

/** Something that the corner says, as long as it holds. */
export interface Saying {
  /** The same thing said in other words keeps its place. */
  readonly id: string;
  readonly icon?: IconName;
  /** Whether it is about something that the visitor holds or has switched on. */
  readonly isLit?: boolean;
  /** Whether a century is being worked out. */
  readonly isRunning?: boolean;
  /** When it was, if not now. */
  readonly when?: string;
  readonly text: string;
  readonly after?: string;
  /** Leads to the place that it tells of. */
  readonly go?: () => void;
  readonly keys?: readonly SayingKey[];
}

/** What a visitor can do here. */
export interface CornerActs {
  readonly showWorld: () => void;
  readonly showRecord: () => void;
  readonly goHome: () => void;
  readonly play: () => void;
  readonly chooseSpeed: (index: number) => void;
  readonly chooseMeasure: (name: MeasureName) => void;
}

const set = (node: Element, words: string): void => {
  if (node.textContent !== words) node.textContent = words;
};

/** A key with a sign, the name that a screen reader says, and its letter on the keyboard. */
export function signKey(
  name: IconName,
  words: string,
  letter: string,
  act: () => void,
): HTMLButtonElement {
  const key = make(
    'button',
    {
      class: 'sign-key',
      attributes: { type: 'button', 'aria-label': words, 'data-tip': words },
      on: { click: act },
    },
    icon(name, 16),
  );
  if (letter) key.dataset['letter'] = letter;
  givesWay(key);
  return key;
}

/** One line that the corner says. */
class SayingLine {
  readonly fold: Fold;
  private readonly node = make('div', { class: 'saying' });
  private shown = '';

  constructor(calm: boolean) {
    this.fold = new Fold(this.node, calm);
  }

  show(saying: Saying): void {
    const { text, when = '', after = '', go, keys = [], isLit = false } = saying;
    const key = JSON.stringify([text, when, after, isLit, keys.map(({ words }) => words)]);
    if (key === this.shown) return;
    this.shown = key;
    const words = [
      when && make('span', { class: 'when', text: when }),
      make('span', { class: 'what', text }),
      after && make('span', { class: 'why', text: after }),
    ].filter((word) => word !== '');
    const spaced = words.flatMap((word, i) => (i > 0 ? [' ', word] : [word]));
    this.node.classList.toggle('lit', isLit);
    this.node.classList.toggle('running', saying.isRunning === true);
    this.node.classList.toggle('short', isLit && keys.length === 1);
    this.node.replaceChildren(
      go
        ? make(
            'button',
            { class: 'told', attributes: { type: 'button' }, on: { click: go } },
            ...spaced,
          )
        : make('p', {}, saying.icon && (icon(saying.icon, 14) as never as HTMLElement), ...spaced),
      ...(keys.length > 0
        ? [
            make(
              'div',
              { class: 'saying-keys' },
              ...keys.map(({ words: name, act, open }) =>
                make('button', {
                  class: 'word-key',
                  text: name,
                  attributes: { type: 'button', ...(open ? { 'data-open': open } : {}) },
                  on: { click: act },
                }),
              ),
            ),
          ]
        : []),
    );
  }
}

export class Corner {
  readonly node: HTMLElement;
  private readonly visit: Visit;
  private readonly century: Century;
  private readonly calm: boolean;
  private readonly globe = new Globe(20);
  private readonly name = make('span', { class: 'name' });
  private readonly world: HTMLButtonElement;
  private readonly home: Fold;
  private readonly year = make('b');
  private readonly playKey: HTMLButtonElement;
  private readonly speeds: HTMLButtonElement[];
  private readonly past: Fold;
  private readonly glance: HTMLElement;
  private readonly readings: HTMLButtonElement[];
  private readonly life: Fold;
  private readonly sayings = make('div', { class: 'sayings', attributes: { role: 'status' } });
  private readonly lines = new Map<string, SayingLine>();
  private leaving: SayingLine[] = [];
  private measures: readonly Measure[] = [];
  private playSign: IconName | null = null;
  private globeOf: unknown = null;
  private globeClock = -1;

  constructor(visit: Visit, century: Century, acts: CornerActs, calm: boolean) {
    this.visit = visit;
    this.century = century;
    this.calm = calm;
    this.world = make(
      'button',
      {
        class: 'world-key',
        attributes: { type: 'button' },
        on: { click: acts.showWorld },
      },
      this.globe.node,
      this.name,
    );
    this.home = new Fold(signKey('home', 'Back to the town', 'H', acts.goHome), calm, 'width');
    this.playKey = make('button', {
      class: 'sign-key play',
      attributes: { type: 'button', 'data-letter': 'Space' },
      on: { click: acts.play },
    });
    givesWay(this.playKey);
    this.speeds = [1, 2, 3].map((number) =>
      make(
        'button',
        {
          class: 'speed',
          attributes: {
            type: 'button',
            'aria-label': `Speed ${number}`,
            'data-tip': `Speed ${number}`,
            'data-letter': String(number),
          },
          on: { click: () => acts.chooseSpeed(number - 1) },
        },
        chevron(),
      ),
    );
    this.past = new Fold(make('div', {}, century.chart as never as HTMLElement), calm);
    this.readings = [0, 1, 2].map((i) =>
      make('button', {
        class: 'reading',
        attributes: { type: 'button' },
        on: { click: () => this.measures[i] && acts.chooseMeasure(this.measures[i].name) },
      }),
    );
    this.glance = make(
      'div',
      { class: 'glance' },
      ...this.readings,
      Object.assign(signKey('story', 'Everything that happened', '', acts.showRecord), {
        className: 'sign-key small',
      }),
    );
    this.glance.lastElementChild!.setAttribute('data-open', 'story');
    this.life = new Fold(
      make('div', { class: 'life' }, this.past.node, century.line, this.glance),
      calm,
      'height',
      true,
    );
    this.node = make(
      'section',
      { class: 'glass corner', attributes: { 'aria-label': 'How it is now' } },
      make(
        'div',
        { class: 'now' },
        this.world,
        this.home.node,
        make(
          'div',
          { class: 'time' },
          make('span', { class: 'year' }, 'Year ', this.year),
          this.playKey,
          make('div', { class: 'speeds' }, ...this.speeds),
        ),
      ),
      this.life.node,
      this.sayings,
    );
    this.life.open(true);
  }

  /** Width that the line of years has, in pixels. */
  get lineWidth(): number {
    return this.life.node.clientWidth - 24;
  }

  /** `chosen` is the reading whose past stands over the line. `others` are those of another future. */
  update(
    year: number,
    measures: readonly Measure[],
    others: readonly Measure[],
    chosen: MeasureName | null,
  ): void {
    const { visit } = this;
    const { run, playing, speed, planet, facts, clock } = visit;
    this.node.classList.toggle('empty', !run);
    set(this.name, visit.base.name);
    this.world.setAttribute('aria-label', `${visit.base.name}. About this world`);
    if (this.globeOf !== planet || Math.abs(clock - this.globeClock) > 0.02) {
      this.globeOf = planet;
      this.globeClock = clock;
      this.globe.show(planet, facts, clock);
    }
    this.life.open(run !== null);
    if (!run) return;
    set(this.year, String(year));
    const sign = playing ? 'pause' : 'play';
    if (sign !== this.playSign) {
      this.playSign = sign;
      const words = sign === 'pause' ? 'Pause' : 'Let the years pass';
      this.playKey.setAttribute('aria-label', words);
      this.playKey.dataset['tip'] = words;
      this.playKey.replaceChildren(icon(sign, 16));
    }
    this.speeds.forEach((key, i) => {
      key.classList.toggle('on', 3 ** i <= speed);
      key.setAttribute('aria-pressed', String(3 ** i === speed));
    });
    this.measures = measures;
    this.readings.forEach((key, i) => {
      const measure = measures[i];
      key.hidden = !measure;
      if (!measure) return;
      const isPeople = measure.name === 'people';
      // Beside another future, both values stand in the order in which the futures do.
      const other = others.find(({ name }) => name === measure.name)?.value ?? measure.value;
      const value = other === measure.value ? other : `${measure.value} | ${other}`;
      const before = isPeople ? '' : `${measure.label} `;
      const after = isPeople ? (value === '1' ? 'person' : 'people') : measure.unit.split(' ')[0]!;
      if (key.textContent !== `${before}${value} ${after}`)
        key.replaceChildren(before, make('b', { text: value }), ` ${after}`);
      key.dataset['reading'] = measure.name;
      key.classList.toggle('alarm', measure.alarm >= 0.5);
      key.classList.toggle('chosen', measure.name === chosen);
      key.setAttribute('aria-expanded', String(measure.name === chosen));
    });
    this.past.open(chosen !== null);
  }

  /** Goes away while something else says the same. */
  hide(isAway: boolean): void {
    this.node.classList.toggle('away', isAway);
    this.node.inert = isAway;
    if (isAway) delete this.world.dataset['open'];
    else this.world.dataset['open'] = 'world';
  }

  /** Whether the eye is somewhere else than at the town. */
  showHome(isAway: boolean): void {
    this.home.open(isAway);
  }

  say(sayings: readonly Saying[]): void {
    const wanted = new Set(sayings.map(({ id }) => id));
    for (const [id, line] of this.lines)
      if (!wanted.has(id)) {
        this.lines.delete(id);
        line.fold.open(false);
        this.leaving.push(line);
      }
    for (const saying of sayings) {
      let line = this.lines.get(saying.id);
      if (!line) {
        line = new SayingLine(this.calm);
        this.lines.set(saying.id, line);
      }
      line.show(saying);
      line.fold.open(true);
    }
    // Lines on their way out make room at the end.
    sayings.forEach(({ id }, i) => {
      const { node } = this.lines.get(id)!.fold;
      if (this.sayings.children[i] !== node)
        this.sayings.insertBefore(node, this.sayings.children[i] ?? null);
    });
  }

  advance(seconds: number): boolean {
    const folds = [
      this.home,
      this.past,
      this.life,
      ...[...this.lines.values(), ...this.leaving].map(({ fold }) => fold),
    ];
    const moves = [this.century, ...folds].map((one) => one.advance(seconds)).includes(true);
    if (this.leaving.length > 0)
      this.leaving = this.leaving.filter(({ fold }) => {
        if (fold.isGone) fold.node.remove();
        return !fold.isGone;
      });
    return moves;
  }
}

function chevron(): HTMLElement {
  const sign = svg('svg', { viewBox: '0 0 8 12', width: 8, height: 12, 'aria-hidden': 'true' });
  sign.append(svg('path', { d: 'M2 2.5 6 6 2 9.5' }));
  return sign as never as HTMLElement;
}
