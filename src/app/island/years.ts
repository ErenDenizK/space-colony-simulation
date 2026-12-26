/**
 * The century as one line in the row: what has been lived of it, how many people there were, and a
 * mark for each moment that was told. What lies ahead stays an empty line, because nobody knows it.
 */

import { DAYS_PER_YEAR, type ColonyState } from '../../core/colony/types.ts';
import { make, svg } from '../dom.ts';
import { givesWay } from '../frost/press.ts';
import { SPEEDS } from '../play/play-face.ts';
import { endOf, lastDayOf, populationOn, type TimelineContent } from '../timeline.ts';
import { naming } from './keys.ts';
import { mark, press } from './write.ts';

const HEIGHT = 28;
/** Height of the ground that the people stand on, so that the marks fit under it. */
const GROUND = 22;
/** Room at both ends, so that the first and the last day can be taken hold of. */
const EDGE = 5;
/** Distance to a mark, in pixels, within which the pointer means the mark. */
const NEAR = 5;

interface Turn {
  readonly day: number;
  readonly text: string;
}

export class Years {
  readonly node: HTMLElement;
  private readonly picture = svg('svg', { height: HEIGHT, 'aria-hidden': 'true' });
  private readonly slider: HTMLInputElement;
  private readonly lived = svg('g', { class: 'lived' });
  private readonly known = svg('g', { class: 'known' });
  private readonly livedBox = svg('rect', { x: 0, y: 0, width: 0, height: HEIGHT });
  private readonly knownBox = svg('rect', { x: 0, y: 0, width: 0, height: HEIGHT });
  private readonly hand = svg('path', { class: 'hand', d: `M0 1.5V${GROUND + 3}` });
  private readonly pointed: (words: Turn | null) => void;
  private content: TimelineContent | null = null;
  private turns: readonly Turn[] = [];
  private width = 0;
  private lastDay = 1;
  private seen = 0;
  /** The people that the height of the line stands for. */
  private most = 0;

  constructor(move: (day: number) => void, pointed: (words: Turn | null) => void) {
    this.pointed = pointed;
    this.slider = make('input', {
      attributes: { type: 'range', min: '0', max: '1000', step: '1', 'aria-label': 'Year' },
      on: {
        input: () => {
          const x = EDGE + (Number(this.slider.value) / 1000) * this.length;
          move(this.turnNear(x)?.day ?? this.dayAt(x));
        },
        pointermove: ({ clientX }) => {
          const x = clientX - this.slider.getBoundingClientRect().left + EDGE - 1;
          const turn = this.turnNear(x);
          this.pointed(turn ?? { day: Math.min(this.dayAt(x), this.lastDay), text: '' });
        },
        pointerleave: () => this.pointed(null),
      },
    });
    const clip = (id: string, box: SVGElement): SVGElement => {
      const path = svg('clipPath', { id });
      path.append(box);
      return path;
    };
    this.known.setAttribute('clip-path', 'url(#known-years)');
    this.lived.setAttribute('clip-path', 'url(#lived-years)');
    this.picture.append(
      clip('known-years', this.knownBox),
      clip('lived-years', this.livedBox),
      svg('path', { class: 'ground' }),
      this.known,
      this.lived,
      this.hand,
    );
    this.node = make(
      'div',
      { class: 'years' },
      this.picture as unknown as HTMLElement,
      this.slider,
    );
  }

  private get length(): number {
    return this.width - 2 * EDGE;
  }

  private xOf(day: number): number {
    return EDGE + (Math.min(day, this.lastDay) / this.lastDay) * this.length;
  }

  private dayAt(x: number): number {
    return Math.max(0, Math.min(1, (x - EDGE) / this.length)) * this.lastDay;
  }

  /** Draws the years of a colony into a width in pixels. */
  show(content: TimelineContent, width: number, day: number): void {
    if (content === this.content && width === this.width) return;
    if (content !== this.content) this.seen = Math.max(content.seen ?? 0, day);
    this.content = content;
    this.width = width;
    const { state, years, marks, other, today } = content;
    this.lastDay = Math.max(
      1,
      today ??
        Math.max(years * DAYS_PER_YEAR, lastDayOf(state), other ? lastDayOf(other.state) : 0),
    );
    this.node.style.width = `${width}px`;
    mark(this.picture, 'width', String(width));
    mark(this.picture.querySelector('.ground')!, 'd', `M${EDGE} ${GROUND + 0.5}H${width - EDGE}`);
    this.turns = marks.filter((one) => one.day > 0);
    this.most = 0;
    this.move(day);
  }

  /**
   * Draws the people as high as the most that anybody has seen so far. A line that is drawn for the
   * whole century from the first day on would tell how it ends.
   */
  private draw({ state, other }: TimelineContent, most: number): void {
    const drawn = (): SVGElement[] => [
      svg('path', { class: 'people', d: this.areaOf(state, most) }),
      ...(other
        ? [svg('path', { class: 'other', d: this.lineOf(other.state, most, other.day) })]
        : []),
      ...this.turns.map((turn) =>
        svg('circle', { class: 'turn', cx: this.xOf(turn.day), cy: GROUND + 3.5, r: 1.25 }),
      ),
    ];
    this.known.replaceChildren(...drawn());
    this.lived.replaceChildren(...drawn());
  }

  private lineOf(state: ColonyState, most: number, from = 0): string {
    const end = endOf(state);
    const at = (day: number, people: number): string =>
      `${this.xOf(day).toFixed(1)} ${(GROUND - (people / most) * (GROUND - 4)).toFixed(1)}`;
    const points = state.history
      .filter(({ day }) => day > from && day <= (end ?? Infinity))
      .map(({ day, population }) => at(day, population));
    if (end !== null) points.push(at(end, 0));
    return `M${[at(from, populationOn(state, from)), ...points].join('L')}`;
  }

  private areaOf(state: ColonyState, most: number): string {
    const last = this.xOf(endOf(state) ?? this.lastDay).toFixed(1);
    return `${this.lineOf(state, most)}L${last} ${GROUND}L${EDGE} ${GROUND}Z`;
  }

  move(day: number): void {
    const { content } = this;
    if (!content) return;
    this.seen = Math.max(this.seen, day);
    const most = Math.max(
      peakOf(content.state, this.seen),
      content.other ? peakOf(content.other.state, this.seen) : 0,
    );
    if (most !== this.most) {
      this.most = most;
      this.draw(content, most);
    }
    const x = this.xOf(day);
    mark(this.livedBox, 'width', x.toFixed(1));
    mark(this.knownBox, 'width', this.xOf(this.seen).toFixed(1));
    mark(this.hand, 'transform', `translate(${x.toFixed(1)} 0)`);
    const share = String(Math.round((day / this.lastDay) * 1000));
    if (this.slider.value !== share) this.slider.value = share;
    mark(this.slider, 'aria-valuetext', `Year ${Math.floor(day / DAYS_PER_YEAR)}`);
  }

  /** The told moment that a place on the line means, if it has been seen already. */
  private turnNear(x: number): Turn | null {
    const near = this.turns
      .filter(({ day }) => day <= this.seen && Math.abs(this.xOf(day) - x) <= NEAR)
      .sort((a, b) => Math.abs(this.xOf(a.day) - x) - Math.abs(this.xOf(b.day) - x));
    return near[0] ?? null;
  }
}

/** The most people who have lived there at once up to a day. */
export const peakOf = (state: ColonyState, until: number): number =>
  state.history.reduce(
    (most, { day, population }) => (day <= until ? Math.max(most, population) : most),
    Math.max(1, populationOn(state, 0)),
  );

/** Play or pause: one key with two signs, of which one turns into the other. */
export class PlayKey {
  readonly node: HTMLButtonElement;

  constructor(act: () => void) {
    const sign = svg('svg', { width: 18, height: 18, viewBox: '0 0 20 20', 'aria-hidden': 'true' });
    sign.append(
      svg('path', {
        class: 'plays',
        d: 'M6.8 4.9v10.2a.6.6 0 0 0 .9.5l8.3-5.1a.6.6 0 0 0 0-1L7.7 4.4a.6.6 0 0 0-.9.5Z',
      }),
      svg('path', { class: 'waits', d: 'M6.9 5v10M13.1 5v10' }),
    );
    this.node = make(
      'button',
      { class: 'key play-key', attributes: { type: 'button' }, on: { click: act } },
      sign as unknown as HTMLElement,
    );
    givesWay(this.node);
  }

  show(isPlaying: boolean): void {
    this.node.classList.toggle('playing', isPlaying);
    const name = isPlaying ? 'Pause' : 'Let the years pass';
    naming(this.node, name, 'Space');
    mark(this.node, 'aria-label', name);
  }
}

/** Three speeds, drawn as one, two, and three steps. */
export class Pace {
  readonly node: HTMLElement;
  private readonly keys: HTMLButtonElement[];

  constructor(choose: (speed: number) => void) {
    this.keys = SPEEDS.map((speed, i) => {
      const steps = svg('svg', {
        width: 20,
        height: 20,
        viewBox: '0 0 20 20',
        'aria-hidden': 'true',
      });
      const left = 10 - (i * 4.6) / 2;
      for (let step = 0; step <= i; step += 1)
        steps.append(svg('path', { d: `M${left + step * 4.6 - 1.7} 6.4l3.4 3.6-3.4 3.6` }));
      const node = make(
        'button',
        { class: 'key speed', attributes: { type: 'button' }, on: { click: () => choose(speed) } },
        steps as unknown as HTMLElement,
      );
      const name = ['The pace of a reader', '3 times faster', '9 times faster'][i]!;
      naming(node, name, String(i + 1));
      mark(node, 'aria-label', name);
      givesWay(node);
      return node;
    });
    this.node = make(
      'div',
      { class: 'pace', attributes: { role: 'group', 'aria-label': 'Speed' } },
      ...this.keys,
    );
  }

  show(speed: number): void {
    this.keys.forEach((node, i) => press(node, SPEEDS[i] === speed));
  }
}
