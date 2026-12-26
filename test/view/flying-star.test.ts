import { describe, expect, it } from 'vitest';
import { FlyingStar } from '../../src/view/flying-star.ts';

/** Lets a star move for some seconds, and returns how blurred the shade was in each picture. */
function watch(
  star: FlyingStar,
  seconds: number,
  { rate, clockAt }: { rate: number; clockAt: (seconds: number) => number },
): number[] {
  return Array.from({ length: seconds * rate }, (_, i) => {
    star.advance(clockAt((i + 1) / rate) % 1, 1 / rate);
    return star.blurred;
  });
}

describe('a star that flies', () => {
  it('leaves the shade alone for whoever watches live, though the light moves in steps', () => {
    // One week in an hour, and a new light with every 720th part of a day.
    const clockAt = (s: number): number => 0.3 + Math.floor((s * 168) / 120) / 720;
    expect(Math.max(...watch(new FlyingStar(), 120, { rate: 12, clockAt }))).toBe(0);
  });

  it('blurs the shade within a second when two days pass in a film, also at midnight', () => {
    const clockAt = (s: number): number => 0.95 + s / 20;
    const seen = watch(new FlyingStar(), 4, { rate: 30, clockAt });
    expect(seen[0]).toBeLessThan(0.1);
    expect(Math.min(...seen.slice(60))).toBeGreaterThan(0.95);
    // Nobody sees it come: no picture is much different from the one before.
    seen.forEach((share, i) => expect(share - (seen[i - 1] ?? 0)).toBeLessThan(0.1));
  });

  it('gives the shade back within some seconds after the film, and says so with each picture', () => {
    const star = new FlyingStar();
    watch(star, 4, { rate: 30, clockAt: (s) => s / 20 });
    let pictures = 0;
    for (; star.blurred > 0 && pictures < 300; pictures += 1) {
      const before = star.blurred;
      expect(star.advance(0.2, 1 / 30)).toBe(star.blurred !== before);
    }
    expect(pictures).toBeGreaterThan(20);
    expect(pictures).toBeLessThan(120);
  });

  it('does not take another hour that somebody chose for a flight', () => {
    const star = new FlyingStar();
    star.advance(0.1, 1 / 60);
    star.advance(0.6, 1 / 60);
    expect(star.blurred).toBe(0);
  });
});
