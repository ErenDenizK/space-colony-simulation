import { describe, expect, it } from 'vitest';
import { endedByItself, type Notes } from '../../src/app/leaving.ts';

const notes = (text: string | null): Notes => ({
  getItem: () => text,
  setItem: () => {},
  removeItem: () => {},
});

describe('a visit that broke off', () => {
  it('is known in the tab that loads anew', () => {
    expect(endedByItself(notes('yes'), notes('1000'), 1500)).toBe(true);
  });

  it('is known in another tab once nobody writes the note any more', () => {
    expect(endedByItself(notes(null), notes('1000'), 60_000)).toBe(true);
  });

  it('is not the page that lies open beside this one, nor one that was left', () => {
    expect(endedByItself(notes(null), notes('58000'), 60_000)).toBe(false);
    expect(endedByItself(notes(null), notes(null), 60_000)).toBe(false);
  });
});
