/** The folder of checkpoints: only added to, and only by the code that visitors have watched. */

import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { changedPast } from '../../src/core/colony/past.ts';
import { millisOfDay, resume, SharedLife } from '../../src/core/shared.ts';
import { REHEARSAL } from '../../tools/fingerprint.ts';
import {
  advance,
  begin,
  checkFresh,
  handOver,
  readIndex,
  readNewest,
} from '../../tools/shared-store.ts';

const folders: string[] = [];
let folder = '';
/** A real moment on a day of the rehearsal. */
const at = (day: number): number => millisOfDay(REHEARSAL.begins, day);
const newest = () => readNewest(folder, readIndex(folder)!)!;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'shared-'));
  folders.push(folder);
  begin(folder, REHEARSAL, 'first');
});
afterAll(() => {
  for (const one of folders) rmSync(one, { recursive: true });
});

describe('the stored shared colony', () => {
  it('begins only once', () => {
    expect(() => begin(folder, REHEARSAL, 'first')).toThrow('already holds');
    expect(() => advance(join(folder, 'elsewhere'), at(10), 'first')).toThrow('holds no colony');
  });

  it('is stored up to the last step that is over', () => {
    expect(advance(folder, at(0) - 1, 'first').file).toBeNull();
    expect(advance(folder, at(217.3), 'first').day).toBe(210);
    expect(JSON.stringify(newest().state)).toBe(
      JSON.stringify(new SharedLife(REHEARSAL).on(210).state),
    );
    expect(advance(folder, at(220) - 1, 'first').day).toBe(210);
    expect(advance(folder, at(220), 'first').day).toBe(220);
    expect(readdirSync(folder).sort()).toEqual([
      '210-first.json.gz',
      '220-first.json.gz',
      'index.json',
    ]);
  });

  it('is stored on the day of the landing, because people have been seen then', () => {
    advance(folder, at(4), 'first');
    expect(newest().state.people).toHaveLength(REHEARSAL.crew);
    handOver(folder, REHEARSAL, at(4), 'second');
    expect(newest().eras).toEqual([{ from: 0, rules: newest().eras[0]!.rules, commit: 'second' }]);
  });

  it('takes nothing back when a clock runs behind', () => {
    advance(folder, at(500), 'first');
    const files = readdirSync(folder);
    const index = readFileSync(join(folder, 'index.json'), 'utf8');
    for (const day of [499, 10, 0, -4_000]) expect(advance(folder, at(day), 'first').day).toBe(500);
    expect(readdirSync(folder)).toEqual(files);
    expect(readFileSync(join(folder, 'index.json'), 'utf8')).toBe(index);
  });

  it('goes on only by the code that visitors watch', () => {
    advance(folder, at(300), 'first');
    expect(() => advance(folder, at(400), 'second')).toThrow('Visitors watch commit first');
    handOver(folder, REHEARSAL, at(304), 'second');
    expect(() => advance(folder, at(400), 'first')).toThrow('Visitors watch commit second');
    const before = newest();
    expect(advance(folder, at(400), 'second').day).toBe(400);
    expect(changedPast(before.state, newest().state)).toBeNull();
    expect(newest().eras.map((era) => [era.from, era.commit])).toEqual([
      [0, 'first'],
      [300, 'second'],
    ]);
  });

  it('is handed over only where the old code has stopped a moment ago', () => {
    // Before the landing, there is nobody whose past could change.
    expect(handOver(folder, REHEARSAL, at(-1), 'second').commit).toBe('second');
    // After it, the code that visitors watch has to store them first.
    expect(() => handOver(folder, REHEARSAL, at(1), 'third')).toThrow('Let the old code advance');
    advance(folder, at(300), 'second');
    expect(() => handOver(folder, REHEARSAL, at(310), 'third')).toThrow('Let the old code advance');
    expect(handOver(folder, REHEARSAL, at(310) - 1, 'third').day).toBe(300);
    expect(handOver(folder, REHEARSAL, at(999), 'third').day).toBe(300);
  });

  it('may be published only well before the next step', () => {
    advance(folder, at(300), 'first');
    const next = at(310);
    const minute = 60_000;
    expect(() => checkFresh(folder, next - 31 * minute, 30)).not.toThrow();
    expect(() => checkFresh(folder, next - 30 * minute, 30)).toThrow('too close');
    expect(() => checkFresh(folder, next + 1, 0)).toThrow('too close');
  });

  it('refuses another plan with the same date', () => {
    advance(folder, at(300), 'first');
    const more = { ...REHEARSAL, crew: 81 };
    expect(() => handOver(folder, more, at(300), 'second')).toThrow('"crew" has changed');
  });

  it('never writes a checkpoint twice, and notices one that was touched', () => {
    advance(folder, at(300), 'first');
    const path = join(folder, '300-first.json.gz');
    const index = join(folder, 'index.json');
    const good = readFileSync(path);
    const stood = readFileSync(index, 'utf8');
    handOver(folder, REHEARSAL, at(300), 'second');
    // An index from another day than its file.
    writeFileSync(index, stood.replace('"day": 300', '"day": 290'));
    expect(() => advance(folder, at(320), 'first')).toThrow('not the checkpoint');
    // A file with the name of the next one, but not from this colony.
    writeFileSync(join(folder, '310-first.json.gz'), good);
    writeFileSync(index, stood);
    expect(() => advance(folder, at(310), 'first')).toThrow('never written twice');
    expect(readIndex(folder)!.day).toBe(300);
  });

  it('stays as it is when everybody is gone', () => {
    const short = { ...REHEARSAL, world: 'venus', crew: 12, cargoTonnes: 120 };
    const other = join(folder, 'short');
    begin(other, short, 'first');
    const end = advance(other, at(80_000), 'first');
    const { state } = readNewest(other, end)!;
    expect(state.outcome?.day).toBe(end.day);
    expect(advance(other, at(90_000), 'first')).toEqual(end);
    const later = handOver(other, short, at(90_000), 'second');
    expect(later.day).toBe(end.day);
    expect(resume(readNewest(other, later)!, 100_000).state).toEqual(state);
    expect(() => checkFresh(other, at(100_000), 30)).not.toThrow();
  });
});
