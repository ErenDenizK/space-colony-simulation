/** What came of a walk through both pages: what the new one lacks, and the table that says so. */

/** The pages and sizes that are compared, in the order of the table. The old one is the measure. */
export const COLUMNS = ['old', 'mouse', 'tablet', 'small tablet', 'phone'] as const;
export type Column = (typeof COLUMNS)[number];

/** `never` is for what a page does not offer and never promised, and nobody has to miss it there. */
export type Outcome = 'works' | 'fails' | 'never';

export interface Result {
  readonly ability: string;
  readonly column: Column;
  readonly outcome: Outcome;
  /** What stood in the way, for whoever repairs it. */
  readonly why?: string;
}

/** Whether both pages were tried, and where the new one falls short of the old one. */
export interface Verdict {
  /** What the old page can do, and the new one cannot at some size. */
  readonly lacking: Result[];
  /** What neither page does. It may be a fault of this walk, so somebody has to look. */
  readonly unproven: string[];
  /** Abilities without a result of the old page, so that nothing can be said about them. */
  readonly unmeasured: string[];
}

const find = (results: readonly Result[], ability: string, column: Column): Result | undefined =>
  results.find((one) => one.ability === ability && one.column === column);

export function judge(abilities: readonly string[], results: readonly Result[]): Verdict {
  const verdict: Verdict = { lacking: [], unproven: [], unmeasured: [] };
  for (const ability of abilities) {
    const old = find(results, ability, 'old');
    const fails = results.filter(
      (one) => one.ability === ability && one.column !== 'old' && one.outcome === 'fails',
    );
    if (!old) verdict.unmeasured.push(ability);
    else if (old.outcome === 'works') verdict.lacking.push(...fails);
    // What only the new page promises has to hold as well, or nobody would hear that it broke.
    else if (old.outcome === 'never') verdict.lacking.push(...fails);
    else verdict.unproven.push(ability);
  }
  return verdict;
}

const WORDS: Record<Outcome, string> = { works: 'yes', fails: 'NO', never: '-' };
/** What stands where nothing was tried. */
const UNTRIED = '.';

export function tableOf(
  abilities: readonly string[],
  columns: readonly Column[],
  results: readonly Result[],
): string {
  const rows = [
    ['ability', ...columns.map((column) => (column === 'old' ? 'old page' : column))],
    ...abilities.map((ability) => [
      ability,
      ...columns.map((column) => {
        const result = find(results, ability, column);
        return result ? WORDS[result.outcome] : UNTRIED;
      }),
    ]),
  ];
  const widths = rows[0]!.map((_, i) => Math.max(...rows.map((row) => row[i]!.length)));
  return rows
    .map((row) =>
      row
        .map((cell, i) => cell.padEnd(widths[i]!))
        .join(' | ')
        .trimEnd(),
    )
    .join('\n');
}
