import { describe, expect, it } from 'vitest';
import type { Level, ObjectMesh, ObjectModel } from '../../src/view/objects/model.ts';
import { RoomAhead } from '../../src/view/room-ahead.ts';
import { atOnce } from '../../src/view/work.ts';

const ERRORS = [0.004, 0.014, 0.027, 0.05, 0.3];

/** A model whose meshes come when the test says so, and the errors that were asked for. */
function made(): { model: ObjectModel; asked: number[]; arrive: () => void } {
  const asked: number[] = [];
  const levels = ERRORS.map((error): Level => {
    const level: Level = { error, mesh: null, request: () => void asked.push(error) };
    return level;
  });
  return {
    model: { levels } as unknown as ObjectModel,
    asked,
    arrive: () => levels.forEach((level) => (level.mesh = {} as ObjectMesh)),
  };
}

describe('a room that somebody comes to', () => {
  it('asks for whatever is seen from close by, the plain meshes first', () => {
    const [home, guest] = [made(), made()];
    const room = new RoomAhead();
    room.set(4, [home.model, guest.model]);
    atOnce(room.ask());
    expect(home.asked).toEqual([0.05, 0.027, 0.014, 0.004]);
    expect(guest.asked).toEqual(home.asked);
  });

  it('is ready once the meshes are there and the card can draw them', () => {
    const home = made();
    const room = new RoomAhead();
    room.set(4, [home.model]);
    room.look(0.1, () => true, true);
    expect(room.isReady).toBe(false);
    home.arrive();
    room.look(0.1, () => false, true);
    expect(room.isReady).toBe(false);
    room.look(0.1, () => true, true);
    expect(room.isReady).toBe(true);
    // Somebody else comes in: they were not there before.
    room.set(4, [home.model, made().model]);
    expect(room.isReady).toBe(false);
  });

  it('waits for the way that somebody stands, because nobody is drawn without it', () => {
    const guest = made();
    guest.arrive();
    let asked = 0;
    const joints = { address: null as number | null, request: () => (asked += 1) };
    const room = new RoomAhead();
    room.set(4, [{ ...guest.model, joints } as unknown as ObjectModel]);
    atOnce(room.ask());
    room.look(0.1, () => true, true);
    expect(asked).toBe(1);
    expect(room.isReady).toBe(false);
    joints.address = 0;
    room.look(0.1, () => true, true);
    expect(room.isReady).toBe(true);
  });

  it('never keeps the eye for good, and needs nothing where nobody goes', () => {
    const room = new RoomAhead();
    expect(room.isReady).toBe(true);
    room.set(4, [made().model]);
    for (let i = 0; i < 70; i += 1) room.look(0.1, () => true, true);
    expect(room.isReady).toBe(true);
    room.set(6, [made().model]);
    for (let i = 0; i < 70; i += 1) room.look(0.1, () => true, false);
    // An eye that is still far away has not begun to wait.
    expect(room.isReady).toBe(false);
    room.set(5, [made().model]);
    expect(room.isReady).toBe(false);
    room.set(null, []);
    expect(room.isReady).toBe(true);
  });
});
