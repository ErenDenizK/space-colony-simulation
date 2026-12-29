/** Reads the text of a program as a compiler would, for tools and tests without a graphics card. */

export type Defines = Record<string, string>;

/** Leaves only the lines that a compiler would see. Knows as much of the language as is used here. */
export function preprocessed(source: string, given: Defines): string {
  const defines: Defines = { ...given };
  const value = (word: string): string => {
    const next = defines[word];
    return next === undefined ? (/^\d+$/.test(word) ? word : '0') : value(next);
  };
  const holds = (condition: string): boolean =>
    condition.split('||').some((some) =>
      some.split('&&').every((part) => {
        const known = /^\s*(!?)\s*defined\s*\(?\s*(\w+)\s*\)?\s*$/.exec(part);
        if (known) return known[2]! in defines === (known[1] === '');
        const same = /^\s*(\w+)\s*(==|!=|>|<)\s*(\w+)\s*$/.exec(part);
        if (!same) throw new Error(`Cannot read the condition "${part}".`);
        const [a, b] = [Number(value(same[1]!)), Number(value(same[3]!))];
        return { '==': a === b, '!=': a !== b, '>': a > b, '<': a < b }[same[2]!]!;
      }),
    );
  const levels: { on: boolean; done: boolean }[] = [];
  const out: string[] = [];
  for (const line of source.replace(/\/\*[\s\S]*?\*\//g, '').split('\n')) {
    const word = /^\s*#\s*(\w+)\s*(.*?)\s*(?:\/\/.*)?$/.exec(line);
    const on = levels.every((level) => level.on);
    const top = levels.at(-1);
    if (!word) {
      if (on) out.push(line.replace(/\/\/.*/, ''));
    } else if (word[1] === 'define') {
      const [name, ...rest] = word[2]!.split(/\s+/);
      if (on) defines[name!] = rest.join(' ');
    } else if (/^if/.test(word[1]!)) {
      const named = word[2]! in defines;
      const is = word[1] === 'ifdef' ? named : word[1] === 'ifndef' ? !named : holds(word[2]!);
      levels.push({ on: is, done: is });
    } else if (word[1] === 'elif') {
      top!.on = !top!.done && holds(word[2]!);
      top!.done ||= top!.on;
    } else if (word[1] === 'else') top!.on = !top!.done;
    else if (word[1] === 'endif') levels.pop();
    else throw new Error(`Cannot read the line "${line}".`);
  }
  if (levels.length > 0) throw new Error('A switch in a program has no end.');
  const names = Object.keys(defines).filter((name) => /^\d+$/.test(value(name)));
  return names.reduce(
    (text, name) => text.replaceAll(new RegExp(`\\b${name}\\b`, 'g'), value(name)),
    out.join('\n'),
  );
}
