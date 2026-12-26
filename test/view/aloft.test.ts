import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import {
  DECK,
  Rafts,
  blockedBy,
  frontAloft,
  inFrame,
  type Load,
  type Watch,
  levelAt,
} from '../../src/view/aloft.ts';
import { bendAround, descentPose, restOn, type DescentPath } from '../../src/view/descent.ts';

const HOME: Load = { home: true, heavy: false, whole: false };
const WORKSHOP: Load = { home: false, heavy: false, whole: false };
const FOUNDRY: Load = { home: false, heavy: true, whole: true };

/** A town as they grow: homes first, then a workshop for every home, and now and then a foundry. */
function townOf(key: string, things: number, front = 0.4) {
  const rafts = new Rafts(front, key);
  const homes: { deck: number; right: number }[] = [];
  for (let i = 0; i < things; i += 1) {
    const load = i < 8 || i % 2 === 0 ? HOME : i % 7 === 0 ? FOUNDRY : WORKSHOP;
    const place = rafts.place(load);
    expect(place).not.toBeNull();
    if (load.home) homes.push(place!);
  }
  return { rafts, homes, watch: rafts.watch() };
}

const KEYS = Array.from({ length: 6 }, (_, i) => `town ${i}`);

/** A place seen by the eye on the watch, in radians to the left of the middle of the view. */
function aside({ eye, target }: Watch, x: number, z: number): number {
  const turn =
    Math.atan2(x - eye[0], z - eye[2]) - Math.atan2(target[0] - eye[0], target[2] - eye[2]);
  return Math.atan2(Math.sin(turn), Math.cos(turn));
}

describe('the rafts of a floating town', () => {
  it('stay where they are while the town grows', () => {
    const [early, late] = [townOf('same', 20), townOf('same', 200)];
    expect(late.rafts.decks.slice(0, early.rafts.decks.length)).toEqual(early.rafts.decks);
  });

  it('never hang before the windows of a neighbor', () => {
    for (const key of KEYS) {
      const { rafts, homes } = townOf(key, 200);
      const { decks } = rafts;
      for (const { deck } of homes) {
        const home = decks[deck]!;
        for (const other of decks) {
          const [x, z] = [other.x - home.x, other.z - home.z];
          const ahead = x * Math.sin(home.heading) + z * Math.cos(home.heading);
          const right = Math.abs(x * Math.cos(home.heading) - z * Math.sin(home.heading));
          if (other.raft !== home.raft && ahead > 0 && ahead < 80)
            expect(right).toBeGreaterThan(DECK.length / 2 + 3);
        }
      }
    }
  });
});

describe('the watch', () => {
  it('sees the evening star over open clouds, with the town beside it', () => {
    for (const key of KEYS.slice(0, 3))
      for (const glow of [-1.6, 0.3, 2.9]) {
        const { rafts, watch } = townOf(key, 200, frontAloft(glow));
        const far = inFrame(glow, 0, 9000);
        const star = aside(watch, watch.eye[0] + far.x, watch.eye[2] + far.z);
        // Inside of the picture, which is half a radian wide to each side.
        expect(Math.abs(star)).toBeLessThan(0.2);
        for (const { x, z } of rafts.decks) {
          const gap = Math.abs(aside(watch, x, z) - star);
          expect(gap * Math.hypot(x - watch.eye[0], z - watch.eye[2])).toBeGreaterThan(20);
        }
      }
  });

  it('has a neighbor at one edge of the view and the first raft near its middle', () => {
    const { rafts, watch } = townOf('any', 20);
    const [first, neighbor] = [rafts.decks[0]!, rafts.decks.find(({ raft }) => raft === 2)!];
    expect(Math.abs(aside(watch, first.x, first.z))).toBeLessThan(0.2);
    expect(aside(watch, neighbor.x, neighbor.z)).toBeLessThan(-0.35);
    expect(Math.hypot(neighbor.x - watch.eye[0], neighbor.z - watch.eye[2])).toBeLessThan(75);
  });

  it('leaves most homes a way that goes through nothing', () => {
    let open = 0;
    let all = 0;
    for (const key of KEYS.slice(0, 3)) {
      const { rafts, homes, watch } = townOf(key, 120);
      homes.forEach(({ deck, right }, i) => {
        const { x, y, z, heading } = rafts.decks[deck]!;
        const glass = inFrame(heading, right, 5);
        const path: DescentPath = {
          window: new Vector3(x + glass.x, y + 2, z + glass.z),
          heading,
          orbitHeading: heading + 1.2,
          radius: 45_000,
          airTop: 7_000,
          floating: true,
          ground: () => -900,
          stand: { eye: new Vector3(...watch.eye), target: new Vector3(...watch.target) },
        };
        const goal = { x: x + glass.x, z: z + glass.z };
        const bend = bendAround(path, blockedBy(watch, goal));
        all += 1;
        if (!bend) {
          // Whoever moves into one of the first homes can be visited in any case.
          expect(i).toBeGreaterThan(3);
          return;
        }
        open += 1;
        const rest = restOn({ ...path, bend }, 1.6)!;
        // The way was looked over in steps, and between them it may cut a corner a little.
        const touches = blockedBy(watch, goal, 0.45);
        for (let k = 0; k <= 200; k += 1) {
          const { position } = descentPose({ ...path, bend }, rest + ((1 - rest) * k) / 200, 1.6);
          expect(touches(position.x, position.y, position.z)).toBe(false);
        }
      });
    }
    expect(open / all).toBeGreaterThan(0.7);
  });
});

describe('the level of a town in the air', () => {
  it('is that of the deck one looks at, and never jumps between two', () => {
    const decks = [
      { x: 0, y: 4, z: 0 },
      { x: 48, y: -3, z: 0 },
    ];
    expect(levelAt(decks, 0, 0)).toBeCloseTo(4, 0);
    expect(levelAt(decks, 48, 0)).toBeCloseTo(-3, 0);
    expect(levelAt(decks, 5000, 0)).toBeCloseTo(0, 6);
    for (let x = -300; x < 300; x += 1)
      expect(Math.abs(levelAt(decks, x + 1, 0) - levelAt(decks, x, 0))).toBeLessThan(0.4);
  });
});
