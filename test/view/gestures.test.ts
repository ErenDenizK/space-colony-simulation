import { PerspectiveCamera, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { askAt, targetOf, type Answering, type Pointer } from '../../src/view/asking.ts';
import { ViewCamera, type CameraTarget } from '../../src/view/camera/camera.ts';
import { bindGestures } from '../../src/view/camera/gestures.ts';

const RADIUS = 40_000;
const [WIDTH, HEIGHT] = [900, 560];

const HOUSE: Answering = {
  asked: { kind: 'structure', structure: 7 },
  ...{ x: 60, y: 0, z: -40, heading: 0.6, size: [10, 4, 5] },
};
const WALKER: Answering = {
  asked: { kind: 'walker', person: 42, errand: null, homeward: false },
  ...{ x: -50, y: 0, z: 30, heading: 0, size: [0.7, 1.8, 0.7] },
};

/** The page around a camera over flat land with one house and one person, without a browser. */
function page() {
  vi.stubGlobal('addEventListener', () => {});
  const walker = { ...WALKER };
  const things = [HOUSE, walker];
  const camera = new ViewCamera();
  camera.setWorld({
    center: new Vector3(0, -RADIUS, 0),
    radius: RADIUS,
    airTop: 9000,
    ground: () => RADIUS,
    finest: () => 0,
    walls: () => [],
    beyond: () => null,
    whereIs: (target) => {
      const thing = things.find(({ asked }) =>
        typeof target !== 'object'
          ? false
          : 'person' in target
            ? asked.kind === 'walker' && asked.person === target.person
            : 'structure' in target &&
              asked.kind === 'structure' &&
              asked.structure === target.structure,
      );
      return thing ? { position: new Vector3(thing.x, thing.y + 1, thing.z), size: 12 } : null;
    },
    film: () => null,
  });
  camera.place(0, 0, 260, 25);

  /** The camera of the picture, which is what a click is judged by. */
  const lens = (): PerspectiveCamera => {
    const pose = camera.pose(WIDTH / HEIGHT)!;
    const one = new PerspectiveCamera(pose.fieldOfView, WIDTH / HEIGHT, 0.1, 1e6);
    one.position.copy(pose.position);
    one.up.copy(pose.up);
    one.lookAt(pose.target);
    one.updateMatrixWorld();
    return one;
  };
  const canvas = Object.assign(new EventTarget(), {
    style: {},
    clientHeight: HEIGHT,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: WIDTH, height: HEIGHT }),
    setPointerCapture: () => {},
  });
  bindGestures(canvas as unknown as HTMLElement, camera, {
    onDouble: ({ clientX: x, clientY: y }) => {
      const pointer: Pointer = { x, y, width: WIDTH, height: HEIGHT, isFinger: false };
      const asked = askAt(lens(), pointer, things);
      const target = asked && targetOf(asked);
      if (!target) return false;
      return 'person' in target ? camera.follow(target) : camera.goTo(target);
    },
  });

  let now = 0;
  const send = (type: string, x: number, y: number): void => {
    const event = new Event(type, { cancelable: true });
    const values = { clientX: x, clientY: y, pointerId: 1, button: 0, pointerType: 'mouse' };
    for (const [name, value] of Object.entries({ ...values, timeStamp: now }))
      Object.defineProperty(event, name, { value });
    canvas.dispatchEvent(event);
  };
  return {
    camera,
    walker,
    pass: (seconds: number): void => {
      for (let t = 0; t < seconds; t += 1 / 60) camera.advance(1 / 60);
    },
    /** Double clicks on the pixel in which a place is seen. */
    doubleClick: (x: number, y: number, z: number): void => {
      const seen = new Vector3(x, y, z).project(lens());
      const at = [((seen.x + 1) / 2) * WIDTH, ((1 - seen.y) / 2) * HEIGHT] as const;
      expect(at[0]).toBeGreaterThan(0);
      expect(at[0]).toBeLessThan(WIDTH);
      for (let i = 0; i < 2; i += 1) {
        now += 90;
        send('pointerdown', ...at);
        now += 40;
        send('pointerup', ...at);
      }
    },
  };
}

const awayFrom = (camera: ViewCamera, { x, z }: { x: number; z: number }): number =>
  Math.hypot(camera.focus!.x - x, camera.focus!.z - z);

describe('a double click', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('goes to the house that was clicked, and shows it large', () => {
    const { camera, doubleClick, pass } = page();
    expect(awayFrom(camera, HOUSE)).toBeGreaterThan(60);
    doubleClick(HOUSE.x, 2, HOUSE.z);
    pass(8);
    expect(awayFrom(camera, HOUSE)).toBeLessThan(0.5);
    expect(camera.at.size).toBeCloseTo(12, 0);
    expect(camera.at.followed).toBeNull();
  });

  it('goes along with the person who was clicked', () => {
    const { camera, walker, doubleClick, pass } = page();
    doubleClick(walker.x, 0.9, walker.z);
    pass(8);
    expect(camera.at.followed).toEqual<CameraTarget>({ person: 42 });
    expect(awayFrom(camera, walker)).toBeLessThan(0.5);
    for (let i = 0; i < 120; i += 1) {
      walker.x += 1.2 / 60;
      pass(1 / 60);
    }
    expect(awayFrom(camera, walker)).toBeLessThan(1);
  });

  it('comes nearer to the ground where nothing stands', () => {
    const { camera, doubleClick, pass } = page();
    doubleClick(20, 0, 60);
    pass(8);
    expect(awayFrom(camera, { x: 20, z: 60 })).toBeLessThan(2);
    expect(camera.at.size).toBeLessThan(140);
    expect(camera.at.followed).toBeNull();
  });
});
