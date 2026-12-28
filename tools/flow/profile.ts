/** Finds the places in our own code that filled a gap, from a profile of the processor. */

import { existsSync, readFileSync } from 'node:fs';
import { SourceMap } from 'node:module';
import { join } from 'node:path';
import type { Cause } from './numbers.ts';

/** What the browser sends. Times are microseconds of a clock of its own. */
export interface Profile {
  nodes: {
    id: number;
    callFrame: { functionName: string; url: string; lineNumber: number; columnNumber: number };
    children?: number[];
  }[];
  startTime: number;
  samples?: number[];
  timeDeltas?: number[];
}

/** The function that `hideProbe` runs for a moment, to lay one clock over the other. */
const SYNC = 'flowSync';
const WORDS = new Set(['if', 'for', 'while', 'switch', 'return', 'catch', 'function', 'await']);

/** Gives a function its name and place in the source, if the build has kept its maps. */
export function namerFor(folder: string): (frame: Profile['nodes'][0]['callFrame']) => string {
  const maps = new Map<string, { map: SourceMap; lines: Map<string, string[]> } | null>();
  const known = new Map<string, string>();
  const mapOf = (url: string) => {
    const name = url.replace(/^https?:\/\/[^/]+\//, '').replace(/\?.*$/, '');
    if (!maps.has(name)) {
      const path = join(folder, `${name}.map`);
      if (!name || !existsSync(path)) maps.set(name, null);
      else {
        const read = JSON.parse(readFileSync(path, 'utf8')) as {
          sources: string[];
          sourcesContent?: string[];
        };
        const lines = new Map(
          read.sources.map((source, i) => [source, (read.sourcesContent?.[i] ?? '').split('\n')]),
        );
        maps.set(name, { map: new SourceMap(read as never), lines });
      }
    }
    return maps.get(name) ?? null;
  };
  return ({ functionName, url, lineNumber, columnNumber }) => {
    if (!url) return functionName || '(unknown)';
    const key = `${url} ${lineNumber} ${columnNumber}`;
    const before = known.get(key);
    if (before) return before;
    const found = mapOf(url);
    const entry = found?.map.findEntry(lineNumber, columnNumber) as
      { originalSource?: string; originalLine?: number; originalColumn?: number } | undefined;
    let name = functionName || '(no name)';
    if (found && entry?.originalSource !== undefined) {
      const line = entry.originalLine ?? 0;
      const text = found.lines.get(entry.originalSource)?.[line] ?? '';
      const said = [
        ...text.matchAll(/(?:function|const|let)\s+([\w$]+)|([\w$]+)\s*(?:<[^>]*>)?\(/g),
      ]
        .map((match) => match[1] ?? match[2]!)
        .find((word) => !WORDS.has(word));
      const file = entry.originalSource.replace(/^(\.\.\/)+/, '').replace(/^.*node_modules\//, '');
      name = `${said ?? name} (${file}:${line + 1})`;
    }
    known.set(key, name);
    return name;
  };
}

/**
 * Milliseconds in each function within a span of the clock of the page, without those that it calls, and
 * then the same for whole ways through our code. `synced` is what `flowSync` returned during the profile.
 */
export function hotIn(
  profile: Profile,
  synced: number,
  from: number,
  to: number,
  nameOf: (frame: Profile['nodes'][0]['callFrame']) => string,
): { self: Cause[]; whole: Cause[] } {
  const nodes = new Map(profile.nodes.map((node) => [node.id, node]));
  const parents = new Map(
    profile.nodes.flatMap(({ id, children = [] }) => children.map((child) => [child, id] as const)),
  );
  const { samples = [], timeDeltas = [] } = profile;
  const times: number[] = [];
  let time = profile.startTime;
  for (const delta of timeDeltas) times.push((time += delta));
  const sync = samples.findIndex((id) => nodes.get(id)?.callFrame.functionName === SYNC);
  if (sync < 0) return { self: [], whole: [] };
  const offset = times[sync]! / 1000 - synced;
  const self = new Map<string, number>();
  const whole = new Map<string, number>();
  for (const [i, id] of samples.entries()) {
    const at = times[i]! / 1000 - offset;
    const until = (times[i + 1] ?? times[i]!) / 1000 - offset;
    const ms = Math.min(until, to) - Math.max(at, from);
    if (ms <= 0) continue;
    const names = new Set<string>();
    for (let one: number | undefined = id; one !== undefined; one = parents.get(one)) {
      const node = nodes.get(one);
      if (!node || node.callFrame.functionName === '(root)') break;
      const name = nameOf(node.callFrame);
      if (one === id) self.set(name, (self.get(name) ?? 0) + ms);
      names.add(name);
    }
    for (const name of names) whole.set(name, (whole.get(name) ?? 0) + ms);
  }
  const sorted = (all: ReadonlyMap<string, number>): Cause[] =>
    [...all]
      .map(([name, ms]) => ({ name, ms }))
      .filter(({ name, ms }) => ms >= 2 && !name.startsWith('(idle)'))
      .sort((a, b) => b.ms - a.ms);
  return { self: sorted(self), whole: sorted(whole) };
}
