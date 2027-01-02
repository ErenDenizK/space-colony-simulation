/**
 * Words that take each other's place in one piece of glass. The old ones fade at once. The new ones
 * come up as soon as the glass is as wide as they are, however fast it moves. At an edge that still
 * moves they dissolve, so no word is ever cut. Whatever is called back while it fades goes on from
 * there.
 */

import { smoothstep } from '../../core/math.ts';
import { make } from '../dom.ts';
import { Spring, type Feel } from '../frost/spring.ts';

const COMING: Feel = { seconds: 0.26, damping: 1 };
const GOING: Feel = { seconds: 0.12, damping: 1 };
/** Share of its way that the new one waits, so that nobody has to read words on words. */
const LATE = 0.25;
/** Pixels that the glass may lack in width before its words are touched, and over which they come. */
const MARGIN = 6;
const WIDE = 40;

interface Layer {
  /** From 0 where nothing of it is seen to 1. */
  readonly way: Spring;
  width: number;
  height: number;
}

export class Layers {
  readonly node: HTMLElement;
  private readonly all = new Map<HTMLElement, Layer>();
  /** Size of the glass while it holds nothing, in pixels, or 0 where it goes as large as it was. */
  private readonly empty: number;
  private readonly emptyWidth: number;
  private readonly onSize: () => void;
  private readonly watch = new ResizeObserver(() => {
    this.fit();
    this.onSize();
  });
  private shown: HTMLElement | null = null;

  constructor(className: string, empty: number, onSize: () => void, emptyWidth = empty) {
    this.node = make('div', { class: `layers ${className}` });
    this.empty = empty;
    this.emptyWidth = emptyWidth;
    this.onSize = onSize;
    this.fit();
  }

  /** Shows something in place of what is there, or nothing. */
  show(content: HTMLElement | null): void {
    const { shown, all, watch, node } = this;
    if (content === shown) return;
    if (shown) {
      watch.unobserve(shown);
      shown.inert = true;
      all.get(shown)?.way.aim(0, GOING);
    }
    this.shown = content;
    if (content) {
      let layer = all.get(content);
      if (!layer) {
        layer = { way: new Spring(0), width: 0, height: 0 };
        all.set(content, layer);
        content.style.opacity = '0';
        node.append(content);
      }
      content.inert = false;
      layer.way.aim(1, COMING);
      watch.observe(content, { box: 'border-box' });
    }
    this.fit();
  }

  /** Takes the size of what it shows. */
  private fit(): void {
    const { shown, all, empty, emptyWidth, node } = this;
    if (!shown && empty === 0) return;
    const layer = shown && all.get(shown);
    if (layer) {
      layer.width = shown.offsetWidth;
      layer.height = shown.offsetHeight;
    }
    node.style.width = `${Math.max(emptyWidth, layer?.width ?? 0)}px`;
    node.style.height = `${Math.max(empty, layer?.height ?? 0)}px`;
  }

  /** Lets time pass. `glass` is the piece that holds it, as large as it is at this moment. */
  advance(seconds: number, glass: HTMLElement): void {
    const { all, shown } = this;
    const width = Number.parseFloat(glass.style.width);
    const height = Number.parseFloat(glass.style.height);
    for (const [content, { way, ...size }] of all) {
      const isShown = content === shown;
      way.advance(seconds, 0.01);
      if (!isShown && way.rests) {
        content.remove();
        all.delete(content);
        continue;
      }
      const wide = Math.max(0, size.width - width);
      const room = isShown ? 1 - smoothstep(MARGIN, WIDE, wide) : 1;
      write(content, 'opacity', (smoothstep(isShown ? LATE : 0, 1, way.value) * room).toFixed(3));
      write(content, '--lacks-width', `${Math.round(wide)}px`);
      write(content, '--lacks-height', `${Math.round(Math.max(0, size.height - height))}px`);
    }
  }
}

/** Writes a style only where it differs, so that nothing is written at rest. */
function write({ style }: HTMLElement, name: string, value: string): void {
  if (style.getPropertyValue(name) !== value) style.setProperty(name, value);
}
