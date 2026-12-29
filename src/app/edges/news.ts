/**
 * The upper right corner: what has just happened. A told moment comes, leads to its place, and once
 * there was time to read it, it goes back into the sign from which the whole story opens. The story
 * grows out of the same glass, and the sign stays under the hand.
 */

import { sayUnsolved } from '../../core/colony/cause-words.ts';
import { DAYS_PER_YEAR } from '../../core/colony/types.ts';
import type { Beat } from '../beats.ts';
import { make } from '../dom.ts';
import type { Pane } from '../frost/pane.ts';
import type { Story } from '../story.ts';
import type { Visit } from '../visit.ts';
import { Layers } from './layers.ts';
import { key, mark } from './parts.ts';
import { BAR, type Room, edge, isNarrow, newsRow } from './room.ts';

export class News {
  readonly pane: Pane;
  private readonly visit: Visit;
  private readonly room: Room;
  /** The note and the story share one piece of glass, so that one grows out of the other. */
  private readonly layers = new Layers('news', BAR, () => this.pane.measure());
  private readonly storyKey: HTMLButtonElement;
  private readonly page: HTMLElement;
  private readonly story: Story;
  private readonly goTo: (beat: Beat) => void;
  /** Whether the story lies open. */
  isStory = false;
  private note: HTMLElement | null = null;
  private shown = '';
  private told: readonly [beat: Beat | undefined, failure: string] = [undefined, ''];
  /** Whether what is told has been read, so that only the sign is left. */
  private isRead = false;
  /** At an end, what can be done next stays there, unless the story lies open. */
  private isEnd = false;

  constructor(room: Room, visit: Visit, story: Story, goTo: (beat: Beat) => void) {
    this.visit = visit;
    this.room = room;
    this.goTo = goTo;
    this.story = story;
    this.page = make(
      'section',
      { class: 'story-page', attributes: { 'aria-label': 'The story' } },
      make('div', { class: 'scroll' }, story.node),
    );
    this.storyKey = key({
      sign: 'story',
      name: 'The whole story',
      data: { open: 'story' },
      act: () => this.toggleStory(),
    });
    this.layers.node.append(make('div', { class: 'bar' }, this.storyKey));
    this.pane = room.page('piece');
    this.pane.node.setAttribute('role', 'group');
    this.pane.node.setAttribute('aria-label', 'News');
    this.pane.fill(this.layers.node);
  }

  settle(): void {
    if (this.pane.isOpen) this.pane.follow(this.place);
  }

  /** Lets time pass. Runs for every picture. */
  advance(seconds: number): void {
    this.layers.advance(seconds, this.pane.node);
  }

  private get place(): { left: number; top: number; x: number; y: number } {
    return { left: innerWidth - edge.right, top: isNarrow() ? newsRow() : edge.top, x: 1, y: 0 };
  }

  private toggleStory(): void {
    this.isRead = true;
    this.isStory = !this.isStory;
    // Whoever came with the keyboard goes on inside, and comes back to the sign.
    const isByKeyboard = this.pane.node.contains(document.activeElement);
    // Inside, somebody may have found out what the note calls unknown.
    this.update(...this.told);
    if (!isByKeyboard) return;
    this.room.afterwards(() => {
      const first = this.page.querySelector<HTMLElement>('.report.open button, .lines button');
      (this.isStory && first ? first : this.storyKey).focus({ preventScroll: true });
    });
  }

  closeStory(): boolean {
    if (!this.isStory) return false;
    this.toggleStory();
    return true;
  }

  /** `beat` is what was told last. `failure` is said instead, where something went wrong. */
  update(beat: Beat | undefined, failure: string): void {
    const { visit, pane } = this;
    this.told = [beat, failure];
    if (!visit.run) {
      this.isStory = false;
      this.shown = '';
      if (pane.isOpen) pane.vanish();
      return;
    }
    const isEnd = visit.isOver && !visit.followed;
    this.isEnd = isEnd;
    const shows =
      failure || `${beat?.day} ${beat?.text} ${beat?.future ?? ''} ${isEnd} ${this.story.verdict}`;
    if (shows !== this.shown) {
      this.shown = shows;
      this.isRead = this.isStory;
      this.note = beat || failure ? this.write(beat, failure, isEnd) : null;
    }
    // It is told for as long as the years wait for whoever reads it. When they stand still, it stays.
    if (beat && visit.playing && !isEnd && !this.isRead) {
      const { telling, day } = visit;
      this.isRead = telling.secondsAt(day) > telling.afterReading(beat.day) + 1;
    }
    this.draw();
    if (!pane.isOpen) pane.stand(this.place);
  }

  private draw(): void {
    const { layers, storyKey, page, note, isStory } = this;
    const isTold = this.isEnd || !this.isRead;
    layers.show(isStory ? page : isTold ? note : null);
    mark(storyKey, 'aria-expanded', String(isStory));
    this.pane.node.classList.toggle('telling', isStory || (isTold && note !== null));
    this.pane.measure();
  }

  /** What is known about why a colony ended, or null where nobody can find out. */
  private get verdict(): string | null {
    const { other, run, shared } = this.visit;
    if (other || shared || !run || run.report.outcome === 'alive') return null;
    return this.story.verdict ?? sayUnsolved(run.report);
  }

  /** What the story answers at the end. */
  private get storyWords(): string {
    const { other, run } = this.visit;
    if (other) return 'What came of it';
    if (run?.report.outcome === 'alive') return 'The story';
    return this.verdict === null || this.story.verdict ? 'Why' : 'Find out';
  }

  private write(beat: Beat | undefined, failure: string, isEnd: boolean): HTMLElement {
    const { visit } = this;
    if (failure || !beat) return make('p', { class: 'moment', text: failure });
    const year = `Year ${Math.floor(beat.day / DAYS_PER_YEAR)}${beat.future ? `, ${beat.future}` : ''}`;
    const told = make('button', {
      class: 'moment',
      attributes: { type: 'button', 'data-tip': 'Go there' },
      on: { click: () => this.goTo(beat) },
    });
    told.append(make('span', { class: 'when', text: year }), ' ', beat.text);
    if (!isEnd) return told;
    const offer = (name: 'other luck' | 'new planet', words: string): HTMLElement | null => {
      const one = visit.offers.find((each) => each.name === name);
      return one ? key({ words, act: () => one.act() }) : null;
    };
    return make(
      'div',
      { class: 'ended' },
      told,
      this.verdict !== null && make('p', { class: 'unsolved', text: this.verdict }),
      make(
        'div',
        { class: 'deeds' },
        key({ words: this.storyWords, name: 'How it came to this', act: () => this.toggleStory() }),
        offer('other luck', 'Other luck'),
        offer('new planet', 'New planet'),
      ),
    );
  }
}
