/** What both faces lay over the picture: the border between two futures, and the way out. */

import { Chart, type Room } from './chart.ts';
import { make } from './dom.ts';
import { remarksNear } from './edges/reasons.ts';
import { remarks, type Remark } from './far.ts';
import type { Visit } from './visit.ts';

/** Share of the picture that is too narrow for the name of a future. */
const NARROW = 0.1;

export class Over {
  /** The line between two futures. It can be moved, so that either can be seen whole. */
  readonly border: HTMLElement;
  /** What is written over the picture once the eye is on its way out. */
  readonly chart = new Chart();
  /** Whether a pane says already what the picture leaves out. */
  isExplained = false;
  private readonly was = make('span', { text: 'As it was' });
  private readonly now = make('span');
  private readonly visit: Visit;
  private said: Remark[] = [];

  constructor(visit: Visit) {
    this.visit = visit;
    this.border = make(
      'div',
      {
        class: 'border',
        attributes: {
          role: 'slider',
          tabindex: '0',
          'aria-label': 'Border between the two futures',
          'aria-valuemin': '0',
          'aria-valuemax': '100',
        },
        on: {
          pointerdown: (event) => this.border.setPointerCapture(event.pointerId),
          pointermove: (event) => {
            if (!this.border.hasPointerCapture(event.pointerId)) return;
            const { left } = visit.view.covered;
            visit.moveBorder((event.clientX / innerWidth - left) / (1 - left));
          },
          keydown: (event) => {
            const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
            if (step !== 0) visit.moveBorder(visit.border + step * 0.05);
          },
        },
      },
      this.was,
      this.now,
    );
    this.border.hidden = true;
  }

  /** Shows the border while two futures are told, with the name of the second one. */
  showActions(): void {
    const { other } = this.visit;
    if (this.border.hidden !== (other === null)) this.border.hidden = other === null;
    if (!other) return;
    const names = this.visit.futures;
    [this.was, this.now].forEach((node, i) => {
      if (node.textContent !== names[i]) node.textContent = names[i]!;
    });
  }

  /** Puts everything where the picture has just put what it belongs to. */
  draw(room: Room, borderBottom: string): void {
    const { visit, border, chart } = this;
    const { view, facts, run, day } = visit;
    if (visit.other) {
      border.style.left = `${view.split * 100}%`;
      border.style.bottom = borderBottom;
      border.setAttribute('aria-valuenow', String(Math.round(visit.border * 100)));
      // A name has no room once its future is only a narrow strip.
      border.classList.toggle('at-left', visit.border < NARROW);
      border.classList.toggle('at-right', visit.border > 1 - NARROW);
    }
    const seen = view.chart(innerWidth / innerHeight);
    // A planet that slides out of the picture takes its own words along.
    if (seen && view.slide === 0) {
      const all = remarks(facts, run?.state ?? null, day, view.homeAu);
      this.said = view.isCloser ? remarksNear(all, this.isExplained) : all;
    }
    chart.node.style.opacity = String(Math.max(0, 1 - Math.abs(view.slide) * 3));
    chart.show(seen, this.said, innerWidth, innerHeight, room);
  }
}
