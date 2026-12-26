import { describe, expect, it } from 'vitest';
import { postOf, streetOf, type Outlook } from '../../src/app/window/posts.ts';

/** A town without a street, seen from its lookout. */
const town = (half: number, heading = 0): Outlook => ({ heading, x: 0, z: 0, half, homes: [] });

describe('postOf', () => {
  it('looks the same way as the lookout, in degrees clockwise from north', () => {
    // Around y, zero looks south and a quarter turn looks east.
    const headingOf = (angle: number): number => (postOf(town(50, angle), 1.5).heading + 360) % 360;
    expect(headingOf(0)).toBeCloseTo(180);
    expect(headingOf(Math.PI / 2)).toBeCloseTo(90);
    expect(headingOf(-Math.PI / 2)).toBeCloseTo(270);
  });

  it('gives a town room, and neither loses itself in a camp nor in a city', () => {
    const sizeOf = (half: number, aspect = 1.5): number => postOf(town(half), aspect).size;
    // The homes fit into the width of the picture.
    expect(sizeOf(80) * 1.5).toBeGreaterThan(160);
    expect(sizeOf(0)).toBe(sizeOf(10));
    expect(sizeOf(2000)).toBe(sizeOf(1000));
    // A tall window shows more of the ground, and not less of the town.
    for (const aspect of [0.5, 0.8, 1.2]) expect(sizeOf(60, aspect) * aspect).toBeGreaterThan(120);
  });

  it('has a place for a town without a lookout', () => {
    expect(postOf(null, 1.5).size).toBeGreaterThan(0);
  });
});

describe('streetOf', () => {
  // South lies ahead, so west lies to the right. Two rows of six homes, 24 m apart.
  const rows = [0, 1, 2, 3, 4, 5].flatMap((i) => [
    { x: 12, z: i * 18 },
    { x: -12, z: i * 18 + 7 },
  ]);
  const street: Outlook = { ...town(46), homes: rows };
  const turned = (homes: Outlook['homes'], degrees: number): Outlook['homes'] => {
    const [sin, cos] = [Math.sin, Math.cos].map((f) => f((degrees * Math.PI) / 180)) as [
      number,
      number,
    ];
    return homes.map(({ x, z }) => ({ x: x * cos - z * sin, z: x * sin + z * cos }));
  };

  it('finds the gap between two rows of homes, and which way it runs', () => {
    const found = streetOf(street)!;
    expect(found.turn).toBe(0);
    expect(found.x).toBeCloseTo(0);
    expect(found.z).toBeCloseTo(48.5);
    // From above, with south ahead, a turn to the west is clockwise.
    expect(streetOf({ ...street, homes: turned(rows, 20) })!.turn).toBe(20);
    expect(streetOf({ ...street, homes: turned(rows, -20) })!.turn).toBe(-20);
  });

  it('stays in the oldest street while the town grows', () => {
    const later = [-60, -36, 36, 60].flatMap((x) => [0, 18, 36, 54].map((z) => ({ x, z: z - 40 })));
    const grown: Outlook = { ...town(120), homes: [...rows, ...later] };
    expect(streetOf(grown)).toEqual(streetOf(street));
    // The eye only moves back along it.
    expect(postOf(grown, 1.6).size).toBeGreaterThan(postOf(street, 1.6).size);
    expect(postOf(grown, 1.6).heading).toBe(postOf(street, 1.6).heading);
  });

  it('knows no street among a few homes or in a single row', () => {
    expect(streetOf({ ...street, homes: rows.slice(0, 4) })).toBeNull();
    expect(streetOf({ ...street, homes: rows.filter(({ x }) => x > 0) })).toBeNull();
    expect(streetOf(town(46))).toBeNull();
  });
});
