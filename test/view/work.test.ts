import { describe, expect, it } from 'vitest';
import { atOnce, Work, type Rank } from '../../src/view/work.ts';

/** Work with a clock of its own, on which every piece takes some milliseconds. */
function shop(): {
  work: Work;
  done: string[];
  pieces: (name: string, count: number, takes?: number) => Generator<void, string>;
  add: (name: string, rank: Rank, count: number, takes?: number) => ReturnType<Work['add']>;
  wait: (milliseconds: number) => void;
} {
  let now = 1000;
  const done: string[] = [];
  const work = new Work(() => now);
  function* pieces(name: string, count: number, takes = 1): Generator<void, string> {
    for (let i = 0; i < count; i += 1) {
      now += takes;
      done.push(name);
      yield;
    }
    return name;
  }
  return {
    ...{ work, done, pieces },
    add: (name, rank, count, takes) => work.add({ name, rank, does: pieces(name, count, takes) }),
    wait: (milliseconds) => (now += milliseconds),
  };
}

describe('work between two pictures', () => {
  it('does all pieces at once where nobody sees a picture', () => {
    const { pieces, done } = shop();
    expect(atOnce(pieces('town', 30))).toBe('town');
    expect(done).toHaveLength(30);
  });

  it('keeps to its budget, and hands over what came out in the end', async () => {
    const { work, done, add } = shop();
    const job = add('town', 'now', 20);
    work.spend(16);
    expect(done).toHaveLength(8);
    work.spend(24);
    work.spend(24);
    expect(done).toHaveLength(20);
    expect(await job.done).toBe('town');
    expect(work.has()).toBe(false);
  });

  it('takes a share of a long picture, but not of its own work or of a stop', () => {
    const { work, done, add } = shop();
    add('town', 'now', 1000);
    work.spend(90);
    expect(done).toHaveLength(30);
    work.spend(120);
    expect(done).toHaveLength(60);
    work.spend(5000);
    expect(done).toHaveLength(94);
  });

  it('does first what somebody waits for', () => {
    const { work, done, add } = shop();
    add('later', 'soon', 10);
    add('town', 'now', 2);
    work.spend(16);
    expect(done).toEqual(['town', 'town', 'later', 'later']);
    work.spend(20);
    expect(done).toHaveLength(8);
  });

  it('lets a click make something urgent that was only prepared', () => {
    const { work, done, add } = shop();
    const job = add('town', 'idle', 10);
    work.spend(16);
    expect(done).toHaveLength(0);
    job.rank = 'now';
    work.spend(16);
    expect(done).toHaveLength(8);
  });

  it('prepares things only while nothing else goes on', () => {
    const { work, done, add, wait } = shop();
    add('eyes', 'idle', 100);
    for (let i = 0; i < 19; i += 1) work.spend(16);
    expect(done).toHaveLength(0);
    work.spend(16);
    expect(done).toHaveLength(6);
    work.touch();
    work.spend(22);
    expect(done).toHaveLength(6);
    wait(600);
    work.spend(16);
    expect(done).toHaveLength(12);
    work.spend(96);
    expect(done).toHaveLength(12);
  });

  it('hurries behind a still picture', () => {
    const { work, done, add } = shop();
    work.isCovered = true;
    add('world', 'now', 100);
    work.spend(16);
    expect(done).toHaveLength(24);
  });

  it('forgets what is called off', async () => {
    const { work, done, add } = shop();
    const [job, other] = [add('old world', 'now', 20), add('new world', 'now', 3)];
    work.spend(16);
    job.stop();
    work.spend(24);
    expect(done.slice(8)).toEqual(['new world', 'new world', 'new world']);
    expect(await job.done).toBeNull();
    expect(await other.done).toBe('new world');
    // Too late: it stays what it was.
    other.stop();
    expect(await other.done).toBe('new world');
  });

  it('goes on after work that fails', async () => {
    const { work, add } = shop();
    // eslint-disable-next-line require-yield
    function* broken(): Generator<void, void> {
      throw new Error('No ground.');
    }
    const job = work.add({ name: 'broken', rank: 'now', does: broken() });
    const next = add('town', 'now', 2);
    const said = expect(job.done).rejects.toThrow('No ground.');
    work.spend(16);
    await said;
    expect(await next.done).toBe('town');
  });

  it('finishes everything for a tool, and names the pieces that take too long', async () => {
    const { work, add } = shop();
    const jobs = [add('ways', 'idle', 3, 12), add('town', 'now', 3), add('ways', 'soon', 1, 20)];
    work.finish();
    expect(work.has()).toBe(false);
    expect(await Promise.all(jobs.map(({ done }) => done))).toEqual(['ways', 'town', 'ways']);
    expect([...work.tooLong]).toEqual([['ways', { pieces: 4, milliseconds: 20 }]]);
  });
});
