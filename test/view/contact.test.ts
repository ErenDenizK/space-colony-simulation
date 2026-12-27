/** Where things touch the ground, read from their meshes. */

import { BoxGeometry, BufferGeometry, Float32BufferAttribute } from 'three';
import { describe, expect, it } from 'vitest';
import { LINE_SIZE, TALLEST } from '../../src/view/contact-line.ts';
import { CONTACT_REACH, CONTACT_SIZE, contactOf, type Contact } from '../../src/view/contact.ts';

/** A model made of boxes, each with its size and the middle of its lowest side. */
function modelOf(...boxes: (readonly [wide: number, high: number, deep: number, ...number[]])[]) {
  const position = boxes.flatMap(([wide, high, deep, x, y, z]) => [
    ...new BoxGeometry(wide, high, deep)
      .translate(x!, y! + high / 2, z!)
      .toNonIndexed()
      .getAttribute('position').array,
  ]);
  const geometry = new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute(position, 3))
    .setIndex(Array.from({ length: position.length / 3 }, (_, i) => i));
  return { levels: [{ error: 0, mesh: { geometry } }] } as never;
}

const at = ({ middle, half }: Contact, image: Float32Array, x: number, z: number): number => {
  const texel = (value: number, side: 0 | 1): number =>
    Math.floor((((value - middle[side]) / half[side]) * 0.5 + 0.5) * CONTACT_SIZE);
  return image[texel(z, 1) * CONTACT_SIZE + texel(x, 0)]!;
};

describe('where a thing touches the ground', () => {
  // A floor of 6 m by 4 m on two feet, 0.2 m above the ground.
  const contact = contactOf(
    modelOf([6, 1, 4, 0, 0.2, 0], [0.4, 0.3, 0.4, -2, 0, 0], [0.4, 0.3, 0.4, 2, 0, 0]),
  )!;

  it('is below its feet and not below what they carry', () => {
    const { away, awayLow } = contact;
    expect(at(contact, away, 2, 0)).toBeLessThan(-0.1);
    // Halfway between both feet.
    expect(at(contact, away, 0, 0)).toBeCloseTo(1.8, 0);
    expect(at(contact, away, 2, 1.2)).toBeCloseTo(1, 0);
    // Wind closes the gap below the floor, so for it the thing begins at the outer edge.
    expect(at(contact, awayLow, 2, 1.8)).toBeLessThan(0);
    expect(at(contact, awayLow, 0, 3)).toBeCloseTo(1, 0);
  });

  it('tells a foot from a wall', () => {
    const { wide, wideLow } = contact;
    expect(at(contact, wide, 2, 0)).toBeCloseTo(0.2, 1);
    expect(at(contact, wideLow, 0, 2.2)).toBeGreaterThan(0.9);
  });

  it('is no sheet on the ground, no thin foot of a slope, and nothing that lies buried', () => {
    const room = [4, 1, 4, 0, 0, 0] as const;
    const alone = contactOf(modelOf(room))!;
    for (const flat of [
      [9, 0.03, 9, 0, 0, 0],
      [9, 0.3, 9, 0, -0.3, 0],
    ] as const) {
      const both = contactOf(modelOf(room, flat))!;
      for (const x of [2.5, 3.5, 4.4]) {
        expect(at(both, both.away, x, 0)).toBeCloseTo(at(alone, alone.away, x, 0), 0);
        expect(at(both, both.awayLow, x, 0)).toBeCloseTo(at(alone, alone.awayLow, x, 0), 0);
      }
    }
    // A step of 0.3 m gathers less than a wall does.
    const step = contactOf(modelOf([4, 0.3, 4, 0, 0, 0]))!;
    expect(at(step, step.wideLow, 2.3, 0)).toBeLessThan(0.7 * at(alone, alone.wideLow, 2.3, 0));
  });

  it('is known as far around as any drift reaches', () => {
    expect(contact.half[0]).toBeGreaterThan(3 + CONTACT_REACH - 0.1);
    expect(contact.half[1]).toBeGreaterThan(2 + CONTACT_REACH - 0.1);
  });

  it('tells the room behind a wall from the yard between two wings', () => {
    // A closed room of 6 m by 4 m, and in front of it two walls that reach 4 m out.
    const home = contactOf(
      modelOf(
        ...([
          [6, 1, 0.3, 0, 0, -4],
          [6, 1, 0.3, 0, 0, 0],
          [0.3, 1, 8, -3, 0, 0],
          [0.3, 1, 8, 3, 0, 0],
        ] as const),
      ),
    )!;
    expect(at(home, home.awayInside, 0, -2)).toBeLessThan(-1.5);
    expect(at(home, home.awayInside, 0, 2)).toBeGreaterThan(1.5);
  });

  it('is nowhere for what hangs in the air, and open for what has not arrived', () => {
    expect(contactOf(modelOf([1, 1, 1, 0, 2, 0]))).toBeNull();
    expect(contactOf({ levels: [{ error: 0, mesh: null }] } as never)).toBeUndefined();
  });
});

describe('the dark line at the foot of a small thing', () => {
  /** How dark the ground is there, from 0 to 1, and how high the thing beside it stands, in meters. */
  const lineAt = (contact: Contact, x: number, z: number): [dark: number, high: number] => {
    const { middle, half, dark } = contact.line!;
    const texel = (value: number, side: 0 | 1): number =>
      Math.floor((((value - middle[side]) / half[side]) * 0.5 + 0.5) * LINE_SIZE);
    const [u, v] = [texel(x, 0), texel(z, 1)];
    if (Math.min(u, v) < 0 || Math.max(u, v) >= LINE_SIZE) return [0, 0];
    const at = 2 * (v * LINE_SIZE + u);
    return [dark[at]! / 255, (dark[at + 1]! / 255) * TALLEST];
  };
  // A crate of 1.2 m by 0.8 m, 0.6 m high.
  const crate = contactOf(modelOf([1.2, 0.6, 0.8, 0, 0, 0]))!;

  it('is darkest at the edge and gone within a third of its height', () => {
    const shades = [0.62, 0.66, 0.7, 0.74, 0.78].map((x) => lineAt(crate, x, 0)[0]);
    expect(shades[0]).toBeGreaterThan(0.7);
    expect(shades).toEqual([...shades].sort((a, b) => b - a));
    expect(shades[4]).toBeLessThan(0.2);
    // The height is known to a layer of 7 cm, and the edge to a cell of 5 cm.
    expect(lineAt(crate, 0.9, 0)[0]).toBe(0);
    expect(lineAt(crate, 0, 0.42)[0]).toBeGreaterThan(0.7);
    expect(lineAt(crate, 0.62, 0)[1]).toBeCloseTo(0.6, 0);
  });

  it('is there for a crate on skids and for what stands below a roof', () => {
    const lifted = contactOf(
      modelOf(
        [1.2, 0.6, 0.8, 0, 0.12, 0],
        [1.2, 0.12, 0.1, 0, 0, 0.3],
        [1.2, 0.12, 0.1, 0, 0, -0.3],
      ),
    )!;
    expect(lineAt(lifted, 0.62, 0)[0]).toBeGreaterThan(0.6);
    const below = contactOf(modelOf([1.2, 0.6, 0.8, 0, 0, 0], [6, 0.1, 6, 0, 2, 0]))!;
    expect(lineAt(below, 0.62, 0)).toEqual(lineAt(crate, 0.62, 0));
  });

  it('is narrower and paler around a thin leg, also below a bench', () => {
    const leg = [0.06, 0.4, 0.06, 0, 0, 0] as const;
    for (const thing of [modelOf(leg), modelOf(leg, [2, 0.06, 0.6, 0, 0.4, 0])]) {
      const contact = contactOf(thing)!;
      expect(lineAt(contact, 0.04, 0)[0]).toBeGreaterThan(0.05);
      expect(lineAt(contact, 0.04, 0)[0]).toBeLessThan(lineAt(crate, 0.62, 0)[0]);
      expect(lineAt(contact, 0.25, 0)[0]).toBe(0);
    }
  });

  it('is nowhere around walls and mats', () => {
    expect(contactOf(modelOf([6, 3, 4, 0, 0, 0]))!.line).toBeNull();
    expect(contactOf(modelOf([2, 0.05, 2, 0, 0, 0]))!.line).toBeNull();
  });
});
