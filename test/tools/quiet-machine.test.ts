import { describe, expect, it } from 'vitest';
import { runsAll } from '../../tools/quiet-machine.ts';

describe('a run of all tests', () => {
  it('is told from a run of some files', () => {
    expect(runsAll(['run'])).toBe(true);
    expect(runsAll(['run', '--shard=1/6'])).toBe(true);
    expect(runsAll(['run', 'test/tools/publish.test.ts'])).toBe(false);
    expect(runsAll(['run', 'test/core/'])).toBe(false);
    expect(runsAll(['run', '--reporter', 'dot', 'lid.test.ts'])).toBe(false);
  });
});
