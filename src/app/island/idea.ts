/** What the island can be busy with. It is one thing at a time, and each has a letter. */

export type Idea =
  'time' | 'reading' | 'board' | 'place' | 'values' | 'eyes' | 'hands' | 'asks' | 'tale';

/** The letter that opens each of them, and puts it away again. Escape closes them all. */
export const LETTERS: Readonly<Record<string, Idea>> = {
  y: 'time',
  r: 'board',
  p: 'place',
  w: 'values',
  e: 'eyes',
  s: 'hands',
  c: 'asks',
  n: 'tale',
  '/': 'tale',
};

/** The part of the row that an idea belongs to. The other parts step back while it is open. */
export type Part = 'time' | 'state' | 'tools';

export const PART_OF: Readonly<Record<Idea, Part>> = {
  time: 'time',
  place: 'time',
  values: 'time',
  reading: 'state',
  board: 'state',
  eyes: 'tools',
  hands: 'tools',
  asks: 'tools',
  tale: 'tools',
};
