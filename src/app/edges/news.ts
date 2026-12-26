/**
 * The upper right corner: what has just happened. A told moment comes, leads to its place, and once
 * there was time to read it, it goes back into the sign from which the whole story opens.
 */

import { DAYS_PER_YEAR } from '../../core/colony/types.ts';
import type { Beat } from '../beats.ts';
import { make } from '../dom.ts';
import type { Pane } from '../frost/pane.ts';
import type { Visit } from '../visit.ts';
import { Drawer } from './drawer.ts';
import { Flyout } from './flyout.ts';
import { key } from './parts.ts';
import { EDGE, NEWS_ROW, isNarrow, underTop, type Room } from './room.ts';

export class News {
  readonly pane: Pane;
  private readonly visit: Visit;
  private readonly drawer: Drawer;
  private readonly storyKey: HTMLButtonElement;
  private readonly story: Flyout;
  private readonly page: HTMLElement;
  private readonly goTo: (beat: Beat) => void;
  private shown = '';
  /** Whether what is told has been read, so that only the sign is left. */
  private isRead = false;
  /** At an end, what can be done next stays there, unless the story lies open. */
  private isEnd = false;

  constructor(room: Room, visit: Visit, story: HTMLElement, goTo: (beat: Beat) => void) {
    this.visit = visit;
    this.goTo = goTo;
    this.page = make(
      'section',
      { class: 'sheet story-page' },
      make('div', { class: 'scroll' }, story),
    );
    this.storyKey = key({
      sign: 'story',
      name: 'The whole story',
      data: { open: 'story' },
      act: () => this.toggleStory(),
    });
    this.drawer = new Drawer(room, 'news', 'left', make('div', { class: 'bar' }, this.storyKey));
    this.pane = room.pane('piece');
    this.pane.node.setAttribute('role', 'group');
    this.pane.node.setAttribute('aria-label', 'News');
    this.pane.fill(this.drawer.node);
    this.story = new Flyout(room, 'story-pane', () => ({
      left: innerWidth - EDGE,
      top: underTop(),
      x: 1,
      y: 0,
    }));
    this.story.onClose = () => this.draw();
  }

  settle(): void {
    if (this.pane.isOpen) this.pane.follow(this.place);
    this.story.settle();
  }

  private get place(): { left: number; top: number; x: number; y: number } {
    return { left: innerWidth - EDGE, top: isNarrow() ? NEWS_ROW : EDGE, x: 1, y: 0 };
  }

  private toggleStory(): void {
    this.isRead = true;
    this.story.toggle(this.storyKey, this.page);
    this.draw();
  }

  closeStory(): boolean {
    if (!this.story.isOpen) return false;
    this.story.close();
    return true;
  }

  /** `beat` is what was told last. `failure` is said instead, where something went wrong. */
  update(beat: Beat | undefined, failure: string): void {
    const { visit, pane } = this;
    if (!visit.run) {
      this.story.close();
      this.shown = '';
      if (pane.isOpen) pane.vanish();
      return;
    }
    const isEnd = visit.isOver && !visit.followed;
    this.isEnd = isEnd;
    const shows = failure || `${beat?.day} ${beat?.text} ${beat?.future ?? ''} ${isEnd}`;
    if (shows !== this.shown) {
      this.shown = shows;
      this.isRead = this.story.isOpen;
      if (beat || failure) this.drawer.hold(this.write(beat, failure, isEnd));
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
    const { drawer } = this;
    const isRead = this.isEnd ? this.story.isOpen : this.isRead;
    const isTold = this.shown !== '' && !isRead;
    if (isTold !== drawer.isOpen) {
      if (isTold) drawer.reopen();
      else drawer.hold(null);
    }
    drawer.fit();
    this.pane.node.classList.toggle('telling', drawer.isOpen);
    this.pane.measure();
  }

  /** What the story answers at the end. */
  private get storyWords(): string {
    const { other, run } = this.visit;
    if (other) return 'What came of it';
    return run?.report.outcome === 'alive' ? 'The story' : 'Why';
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
      {},
      told,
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
