/**
 * One small line for whoever tries a build, with `numbers` in the address: which build it is, what draws it,
 * and how evenly. Whoever reports that something stopped can read it out.
 */

import { make } from './dom.ts';
import type { Visit } from './visit.ts';

/** Seconds between two readings. A line that changes with each picture cannot be read. */
const SECONDS_A_READING = 1;
/** The longest gap is that of so many readings, so that somebody has the time to look down. */
const READINGS_KEPT = 10;

/** The name of the build, or that nobody has given it one. */
export const BUILD = (import.meta.env['VITE_BUILD'] as string | undefined) ?? 'a build of your own';

/** Takes the name of a card out of what the browser puts around it. */
export function cardIn(renderer: string): string {
  const inside = /^ANGLE \((.*)\)$/.exec(renderer)?.[1];
  if (inside === undefined) return renderer;
  return (inside.split(', ')[1] ?? inside).replace(/^ANGLE Metal Renderer: /, '');
}

/** The pace of the pictures since the last reading. */
export class PaceMeter {
  private pictures = 0;
  private longest = 0;
  private began: number | null = null;
  private last = 0;
  private readonly kept: number[] = [];

  /** Notes a picture. Once enough time has passed, it returns what there is to say. */
  note(now: number): { rate: number; longest: number } | null {
    if (this.began === null) {
      this.began = this.last = now;
      return null;
    }
    this.pictures += 1;
    this.longest = Math.max(this.longest, now - this.last);
    this.last = now;
    const seconds = (now - this.began) / 1000;
    if (seconds < SECONDS_A_READING) return null;
    this.kept.push(this.longest);
    if (this.kept.length > READINGS_KEPT) this.kept.shift();
    const reading = { rate: this.pictures / seconds, longest: Math.max(...this.kept) };
    this.pictures = this.longest = 0;
    this.began = now;
    return reading;
  }

  /** Forgets the time in which nobody could see the page. */
  rest(): void {
    this.began = null;
    this.pictures = this.longest = 0;
  }
}

export function showNumbers({ canvas, view }: Visit): void {
  const line = make('p', { attributes: { 'aria-hidden': 'true', id: 'numbers' } });
  Object.assign(line.style, {
    ...{ position: 'fixed', zIndex: '9', left: '50%', top: '0', translate: '-50% 0', margin: '0' },
    ...{ padding: '2px 8px', borderRadius: '0 0 6px 6px', whiteSpace: 'nowrap' },
    ...{ pointerEvents: 'none', color: 'rgb(255 255 255 / 0.8)', background: 'rgb(0 0 0 / 0.5)' },
    font: '11px/1.3 ui-monospace, monospace',
  });
  document.body.append(line);
  const card = canvas.getContext('webgl2');
  const more = card?.getExtension('WEBGL_debug_renderer_info');
  const name = card
    ? cardIn(String(card.getParameter(more ? more.UNMASKED_RENDERER_WEBGL : card.RENDERER)))
    : 'no card';
  let lost = 0;
  canvas.addEventListener('webglcontextlost', () => (lost += 1));
  const meter = new PaceMeter();
  document.addEventListener('visibilitychange', () => meter.rest());
  const tick = (now: number): void => {
    requestAnimationFrame(tick);
    const reading = meter.note(now);
    if (!reading) return;
    const { scale } = view.stage;
    const size = [canvas.width, canvas.height].map((pixels) => Math.round(pixels * scale));
    line.textContent = [
      ...[BUILD, name, size.join(' x ')],
      ...[`${reading.rate.toFixed(0)} a second`, `longest gap ${reading.longest.toFixed(0)} ms`],
      ...(lost > 0 ? [`card lost ${lost} times`] : []),
    ].join(' | ');
  };
  requestAnimationFrame(tick);
}
