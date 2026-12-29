/** Takes out of a shader what its main function never uses. */

interface Item {
  text: string;
  /** What it defines, or an empty list for what has to stay. */
  names: string[];
  uses: Set<string>;
}

const wordsIn = (text: string): Set<string> => new Set(text.match(/[A-Za-z_]\w*/g) ?? []);

/** What a piece at the top level defines. Null for what has to stay: switches, outputs, precision. */
function definedIn(text: string): string[] {
  const code = text.trim();
  if (/^(#|precision|layout|out\b|flat out|centroid out)/.test(code)) return [];
  const struct = /^struct\s+(\w+)/.exec(code);
  if (struct) return [struct[1]!];
  const called = /^[A-Za-z_][\w\s]*?\b([A-Za-z_]\w*)\s*\(/.exec(code);
  const given =
    /^(?:(?:const|uniform|in|flat|centroid|highp|mediump|lowp)\s+)*\w+\s+(\w+)\s*(?:\[.*?\])?\s*(?:=|;|,)/s.exec(
      code,
    );
  if (given) return code.includes(',') && !/[=([]/.test(code) ? [...wordsIn(code)] : [given[1]!];
  return called ? [called[1]!] : [];
}

/** Cuts a shader into its pieces: one for each line of a switch, declaration, and function. */
function piecesOf(shader: string): Item[] {
  const items: Item[] = [];
  let text = '';
  let depth = 0;
  const end = (): void => {
    if (text.trim()) items.push({ text, names: definedIn(text), uses: wordsIn(text) });
    text = '';
  };
  const code = shader.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  for (const line of code.split('\n')) {
    if (depth === 0 && line.trim().startsWith('#')) {
      end();
      text = `${line}\n`;
      end();
      continue;
    }
    for (const sign of line) {
      text += sign;
      if (sign === '{' || sign === '(') depth += 1;
      if (sign === '}' || sign === ')') depth -= 1;
      // A structure ends with a semicolon after its bracket.
      const isDone = sign === ';' || (sign === '}' && !/^\s*struct\b|=\s*\{/.test(text));
      if (depth === 0 && isDone) end();
    }
    text += '\n';
  }
  end();
  return items;
}

/**
 * Keeps what `main` can reach, and all switches. A graphics card may count every texture that a
 * shader names, and it takes time to read what nobody calls.
 */
export function pruned(shader: string): string {
  const items = piecesOf(shader);
  const kept = new Set<Item>(
    items.filter(({ names }) => names.length === 0 || names.includes('main')),
  );
  const used = new Set([...kept].flatMap(({ uses }) => [...uses]));
  for (let grows = true; grows;) {
    grows = false;
    for (const item of items) {
      if (kept.has(item) || !item.names.some((name) => used.has(name))) continue;
      kept.add(item);
      for (const word of item.uses) used.add(word);
      grows = true;
    }
  }
  return items
    .filter((item) => kept.has(item))
    .map(({ text }) => text)
    .join('\n');
}
