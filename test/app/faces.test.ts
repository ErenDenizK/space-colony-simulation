import { describe, expect, it } from 'vitest';
import { FACE_NAMES, faceIn, USUAL } from '../../src/app/faces.ts';

const faceOf = (query: string): string => faceIn(new URLSearchParams(query));

describe('the face that an address asks for', () => {
  it('is the one with that name', () => {
    for (const name of FACE_NAMES) expect(faceOf(`planet=mars&ui=${name}`)).toBe(name);
  });

  it('is the usual one where none is named, or one that is gone', () => {
    expect(USUAL).toBe('edges');
    for (const query of ['', 'planet=mars', 'ui=lights', 'ui=']) expect(faceOf(query)).toBe(USUAL);
  });
});
