import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Choice } from '../../src/app/edges/choice.ts';
import { Dial } from '../../src/app/edges/dial.ts';
import { ReadAccount, ReadMoments } from '../../src/app/edges/read-before.ts';
import { boxIn, standIn } from './stand-in.ts';

const LOST = 'The page cannot reach them now.';

describe('the account of an absence', () => {
  it('is told once, and only the word about the page comes after it', () => {
    const account = new ReadAccount();
    expect(account.stillNew(312, null)).toBe('all');
    account.read(312, null);
    expect(account.stillNew(312, null)).toBe('nothing');
    // The network goes, and comes back, and goes again.
    expect(account.stillNew(312, LOST)).toBe('note');
    expect(account.stillNew(312, null)).toBe('nothing');
    account.read(312, LOST);
    expect(account.stillNew(312, null)).toBe('nothing');
    expect(account.stillNew(312, LOST)).toBe('nothing');
  });

  it('is told anew after another absence, and to a first visitor as well', () => {
    const account = new ReadAccount();
    expect(account.stillNew(null, null)).toBe('all');
    account.read(null, null);
    expect(account.stillNew(null, null)).toBe('nothing');
    expect(account.stillNew(480, null)).toBe('all');
  });
});

describe('the moments of a living colony', () => {
  it('lets through what happens while somebody watches', () => {
    const moments = new ReadMoments();
    expect(moments.isOld(300, true)).toBe(true);
    expect(moments.isOld(300, true)).toBe(true);
    expect(moments.isOld(320, true)).toBe(false);
    expect(moments.isOld(320, true)).toBe(false);
    expect(moments.isOld(330, true)).toBe(false);
  });

  it('does not tell it again to whoever comes back from the past', () => {
    const moments = new ReadMoments();
    moments.isOld(300, true);
    moments.isOld(320, true);
    expect(moments.isOld(100, false)).toBe(false);
    expect(moments.isOld(320, true)).toBe(true);
    expect(moments.isOld(340, true)).toBe(false);
  });

  it('knows the first one of a colony in which nothing had happened', () => {
    const moments = new ReadMoments();
    expect(moments.isOld(undefined, true)).toBe(true);
    expect(moments.isOld(0, true)).toBe(false);
  });
});

describe('a line that can only be read', () => {
  beforeAll(() => void vi.stubGlobal('document', standIn()));
  afterAll(() => void vi.unstubAllGlobals());

  const words = { label: 'Gravity', effect: '', idle: () => null, source: () => undefined };

  it('stays what it is, whatever the keyboard does, and can still be reached', () => {
    let isFixed = true;
    let now = 2;
    const change = vi.fn((value: number) => void (now = value));
    const range = { unit: 'g', minimum: 0, maximum: 10, now: () => now, first: () => 2 };
    const dial = new Dial({ ...words, ...range, change }, () => isFixed);
    const { box: input } = boxIn(dial.node);
    const move = (): void => {
      input.value = '900';
      (input as unknown as { dispatch: (name: string) => void }).dispatch('input');
    };
    const before = input.value;
    move();
    expect(change).not.toHaveBeenCalled();
    expect([input.value, input.disabled]).toEqual([before, false]);
    expect(input.getAttribute('aria-readonly')).toBe('true');
    isFixed = false;
    move();
    expect(now).toBeGreaterThan(8);
  });

  it('keeps its tick', () => {
    const change = vi.fn();
    const answer = { ...words, now: () => true, first: () => true, change };
    const choice = new Choice(answer, () => true);
    const { box, click } = boxIn(choice.node);
    click();
    expect(change).not.toHaveBeenCalled();
    expect([box.checked, box.disabled]).toEqual([true, false]);
  });
});
