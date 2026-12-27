import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const TOOL = fileURLToPath(new URL('../../tools/turns.ts', import.meta.url));

/** Runs the tool in a queue of its own, and says what it printed and with which code it ended. */
function ask(
  folder: string,
  words: string[],
  limits: { atOnce?: number; patience?: number } = {},
): Promise<{ code: number; said: string }> {
  return new Promise((done) => {
    const child = spawn(process.execPath, [TOOL, ...words], {
      env: {
        ...process.env,
        TURNS_FOLDER: folder,
        TURNS_AT_ONCE: String(limits.atOnce ?? 1),
        TURNS_PATIENCE: String(limits.patience ?? 30),
      },
    });
    let said = '';
    child.stdout.on('data', (more: Buffer) => (said += more.toString()));
    child.stderr.on('data', (more: Buffer) => (said += more.toString()));
    child.on('exit', (code) => done({ code: code ?? -1, said }));
  });
}

/** A command that writes down when it begins and when it ends. */
const noted = (file: string, name: string, seconds: number): string[] => [
  'bash',
  '-c',
  `echo "${name} begins" >> ${file}; sleep ${seconds}; echo "${name} ends" >> ${file}; echo ${name}`,
];

const pause = (seconds: number): Promise<void> =>
  new Promise((done) => setTimeout(done, seconds * 1000));

describe('slow work that takes turns', () => {
  it('runs one after another, whoever asked first', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'turns-'));
    const file = join(folder, 'order');
    const answers = [];
    for (const name of ['a', 'b', 'c']) {
      answers.push(ask(folder, noted(file, name, 0.4)));
      await pause(0.3);
    }
    const said = await Promise.all(answers);
    expect(said.map(({ code }) => code)).toEqual([0, 0, 0]);
    expect(said[1]!.said).toContain('b');
    expect(readFileSync(file, 'utf8').trim().split('\n')).toEqual(
      ['a', 'b', 'c'].flatMap((name) => [`${name} begins`, `${name} ends`]),
    );
  }, 30_000);

  it('hands on the exit code of the command', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'turns-'));
    expect((await ask(folder, ['bash', '-c', 'exit 3'])).code).toBe(3);
    expect((await ask(folder, ['no-such-program'])).code).toBe(127);
  }, 30_000);

  it('answers before the command is done, and lets the caller come back', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'turns-'));
    const file = join(folder, 'order');
    const first = await ask(folder, noted(file, 'long', 3), { patience: 1 });
    expect(first.code).toBe(75);
    const id = /wait (\S+)/.exec(first.said)![1]!;
    expect((await ask(folder, ['list'])).said).toContain(id);
    const second = await ask(folder, ['wait', id]);
    expect(second).toEqual({ code: 0, said: 'long\n' });
  }, 30_000);

  it('takes a slow tool in, if a session of Claude Code starts it', () => {
    const folder = mkdtempSync(join(tmpdir(), 'turns-'));
    const tool = join(folder, 'slow.ts');
    writeFileSync(
      tool,
      `import { takeTurn } from ${JSON.stringify(TOOL)};
      await takeTurn();
      console.log(process.env.TURNS_TICKET ? 'in turn' : 'at once', process.argv[2]);`,
    );
    const run = (env: Record<string, string | undefined>): string =>
      spawnSync(process.execPath, [tool, 'x'], {
        encoding: 'utf8',
        env: { ...process.env, TURNS_FOLDER: folder, TURNS_TICKET: undefined, ...env },
      }).stdout;
    expect(run({ CLAUDECODE: '1' })).toBe('in turn x\n');
    expect(run({ CLAUDECODE: undefined })).toBe('at once x\n');
  }, 30_000);

  it('does not wait for somebody who is gone', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'turns-'));
    const gone = { id: '1-1', command: ['true'], folder, keeper: 2 ** 30, asked: 1 };
    writeFileSync(join(folder, '1-1.json'), JSON.stringify(gone));
    expect((await ask(folder, ['echo', 'here'])).said).toBe('here\n');
    expect((await ask(folder, ['wait', '1-1'])).code).toBe(1);
  }, 30_000);

  it('lets a tool that asks the workshop first go at once', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'turns-'));
    const file = join(folder, 'notes');
    const busy = ask(folder, noted(file, 'slow', 3));
    await pause(1);
    // Without its two arguments, it only says how it is used.
    const { said } = await ask(folder, [process.execPath, 'tools/shoot.ts']);
    expect(said).toContain('Usage: node tools/shoot.ts');
    expect(readFileSync(file, 'utf8')).not.toContain('slow ends');
    await busy;
  }, 60_000);
});
