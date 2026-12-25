/**
 * The moment that is told now, in the same place for a whole century: above the strip, on the left
 * edge that everything shares. A new one comes up from the strip, and the last one leaves upward.
 */

import { questionAbout, type Question } from '../../core/colony/questions.ts';
import { DAYS_PER_YEAR } from '../../core/colony/types.ts';
import type { Beat } from '../beats.ts';
import { make } from '../dom.ts';
import type { Visit } from '../visit.ts';

/** What stands in the place of the moment. Two with the same key are the same. */
interface Content {
  readonly key: string;
  readonly when: string;
  readonly what: string;
  readonly why: string;
  readonly more?: { text: string; act: () => void } | undefined;
}

export class Moment {
  readonly node = make('section', { class: 'moment', attributes: { 'aria-live': 'polite' } });
  private readonly visit: Visit;
  /** Opens the story at its end. */
  private readonly readOn: () => void;
  private readonly ask: (question: Question) => void;
  private key = '';
  private words = '';

  constructor(visit: Visit, readOn: () => void, ask: (question: Question) => void) {
    this.visit = visit;
    this.readOn = readOn;
    this.ask = ask;
  }

  /** What the page says as long as nobody lives here. */
  greet(words: string): void {
    this.words = words;
    this.show();
  }

  show(): void {
    const content = this.content();
    if (content.key === this.key) return;
    this.key = content.key;
    for (const old of this.node.querySelectorAll('.told')) {
      old.classList.replace('told', 'gone');
      // Whoever wants less motion gets no event at the end of one.
      setTimeout(() => old.remove(), 450);
    }
    const { when, what, why, more } = content;
    this.node.append(
      make(
        'div',
        { class: 'told' },
        when !== '' && make('p', { class: 'when', text: when }),
        make('p', { class: 'what', text: what }),
        why !== '' && make('p', { class: 'why', text: why }),
        more &&
          make('button', {
            class: 'word',
            text: more.text,
            attributes: { type: 'button' },
            on: { click: more.act },
          }),
      ),
    );
  }

  private content(): Content {
    const { run, followed, other, day, isOver, shared, earlier } = this.visit;
    if (!run) {
      const what = earlier
        ? 'The world has changed. Nobody has lived in this one yet.'
        : this.words;
      return { key: what, when: '', what, why: '' };
    }
    if (isOver && !shared) return this.ending();
    const beats = this.visit.telling.beats;
    const beat = beats.findLast((one) => one.day <= day) ?? beats[0];
    if (!beat) return { key: '', when: '', what: '', why: '' };
    const question = followed || other || shared ? null : this.questionOf(beat);
    const year = `Year ${Math.floor(beat.day / DAYS_PER_YEAR)}`;
    return {
      key: `${beat.day} ${beat.text}`,
      when: beat.future ? `${year}, ${beat.future}` : year,
      what: beat.text,
      why: beat.after,
      more: question
        ? { text: `What if ${question.text}`, act: () => this.ask(question) }
        : undefined,
    };
  }

  private questionOf(beat: Beat): Question | null {
    const { state } = this.visit.run!;
    const event = beat.event === null ? undefined : state.log[beat.event];
    return (event && questionAbout(state, event)) ?? null;
  }

  /** The end belongs to the report. Here it has one sentence, and the way to the others. */
  private ending(): Content {
    const { run, followed, other } = this.visit;
    if (followed) {
      const last = followed.telling.beats.at(-1);
      return {
        key: `life ${followed.life.person}`,
        when: followed.life.name,
        what: last?.text ?? '',
        why: '',
        more: { text: 'Read this life', act: this.readOn },
      };
    }
    if (other)
      return {
        key: `end of both ${other.question.label}`,
        when: 'Both futures are over',
        what: other.telling.beats.at(-1)?.text ?? '',
        why: '',
        more: { text: 'Compare them', act: this.readOn },
      };
    const { report } = run!;
    return {
      key: `end ${report.headline}`,
      when: 'The end of the century',
      what: report.headline,
      why: report.why ?? '',
      more: {
        text: report.outcome === 'alive' ? 'Read what could end it' : 'Read why it ended',
        act: this.readOn,
      },
    };
  }
}
