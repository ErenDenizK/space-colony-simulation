/**
 * Films the page itself in the lab, so that whoever draws pictures on another computer gets what a
 * visitor sees, with its clock, its weather, and its people. The page opens in a frame of its own.
 * Then its clock is moved by hand, so each picture may take as long as it needs.
 */

import { Vector3 } from 'three';
import { DAYS_PER_YEAR } from '../core/colony/types.ts';
import type { EyePose } from '../view/stage.ts';
import type { Wanted } from '../view/view.ts';
import type {} from './main.ts';

/** What the page shows. */
export interface PageRequest {
  /** The part of the address after the question mark. */
  address: string;
  /** For a shared colony: the real moment at which the film begins, such as `2026-12-30T23:05Z`. */
  now?: string;
  /** For any other colony: the day of the first picture. It then lives on as fast as the trial does. */
  day?: number;
  /** The hour there, from 0 at midnight to 1, for a colony that has no calendar. */
  clock?: number;
}

/** One picture of the film. */
export interface PageShot {
  /** Seconds since the last picture. Long times pass in steps, as on a slow computer. */
  passes: number;
  /** What a visitor asks for before it. */
  press?: 'window' | 'another';
  /** An eye beside a thing, in its space. Without it, the page looks where it wants to. */
  beside?: Wanted & {
    from: [number, number, number];
    to: [number, number, number];
    fov?: number;
  };
}

/** Days that pass in a real day, as in the trial colony. */
const DAYS_PER_DAY = 24 * 7;
/** Seconds of the longest step that the page takes. */
const STEP = 0.1;

/** What the film needs of a visit that others have no business with. */
interface Driven {
  dirty: boolean;
  readonly clock: number;
  day: number;
  run: unknown;
  readonly face: object;
  frame(now: number): void;
  stopYears(): void;
}

type Page = Window & typeof globalThis;

/** The page in its frame, and what moves its clock. */
export class FilmedPage {
  private readonly page: Page;
  private readonly picture: HTMLCanvasElement;
  private readonly size: { width: number; height: number };
  private readonly request: PageRequest;
  /** Milliseconds of the film that have passed. */
  private passed = 0;

  private constructor(
    page: Page,
    picture: HTMLCanvasElement,
    size: { width: number; height: number },
    request: PageRequest,
  ) {
    this.page = page;
    this.picture = picture;
    this.size = size;
    this.request = request;
  }

  static async open(
    request: PageRequest,
    picture: HTMLCanvasElement,
    size: { width: number; height: number },
  ): Promise<FilmedPage> {
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:fixed;left:0;top:0;border:0;opacity:0';
    frame.width = String(size.width);
    frame.height = String(size.height);
    const now = request.now ? `&now=${new Date(Date.parse(request.now)).toISOString()}` : '';
    frame.src = `/index.html?${request.address}${now}`;
    picture.width = size.width;
    picture.height = size.height;
    document.body.append(frame);
    await new Promise((done) => frame.addEventListener('load', done, { once: true }));
    const page = frame.contentWindow as Page;
    page.addEventListener('error', ({ message }) => console.error(`In the page: ${message}`));
    // A page that is still opening does not have one yet.
    const opened = page as { page?: Window['page'] };
    const isLived = (): boolean => Boolean((opened.page!.visit as never as Driven).run);
    const waits = /shared|ui=window|settle/.test(request.address);
    while (!opened.page?.ready() || (waits && !isLived())) await rest(100);
    const filmed = new FilmedPage(page, picture, size, request);
    await filmed.takeOver();
    return filmed;
  }

  /** Stops the clocks of the page. */
  private async takeOver(): Promise<void> {
    const { page, request } = this;
    const { visit } = page.page;
    while (!page.page.view.stage.isComplete) await rest(100);
    const began = page.performance.now();
    page.performance.now = () => began + this.passed;
    if (visit.shared) {
      const kept = visit.shared as never as { means: { now(): number }; latest: number };
      const until = request.now ? Date.parse(request.now) : kept.means.now();
      kept.means.now = () => until + this.passed;
      kept.latest = 0;
    } else {
      (visit as never as Driven).stopYears();
      this.liveOn();
    }
    // The small window leaves out pictures to spare the battery. A film that asks for more of them would
    // get some twice.
    Object.defineProperty((visit as never as Driven).face, 'picturesPerSecond', {
      value: undefined,
    });
    // One picture is already asked for. It asks for the next one, and nobody answers.
    const callLater = page.requestAnimationFrame.bind(page);
    page.requestAnimationFrame = () => 0;
    await new Promise((done) => callLater(() => callLater(done)));
  }

  /** Lets some time pass, and copies the last picture. */
  async shoot({ passes, beside, press }: PageShot): Promise<Record<string, unknown>> {
    const { visit, view } = this.page.page;
    const { width, height } = this.size;
    const driven = visit as never as Driven;
    const own = view as { render?: unknown };
    const render = view.render.bind(view);
    let pose: EyePose | undefined;
    const steps = Math.max(1, Math.ceil(passes / STEP - 1e-6));
    const started = performance.now();
    const asked = visit as never as { goTo(place: string): void; goToAnotherWindow(): void };
    if (press === 'window') asked.goTo('window');
    if (press === 'another') asked.goToAnotherWindow();
    for (let i = 0; i < steps; i += 1) {
      const seconds = passes / steps;
      this.passed += seconds * 1000;
      if (beside) {
        // The eye is at the end of its way down, whatever the page has in mind.
        view.position = 1;
        pose = this.poseBeside(beside);
      }
      own.render = (aspect: number): void => {
        // Only the last picture is seen, but people find their places and their gait in all of them.
        render(aspect, pose);
      };
      driven.dirty = true;
      driven.frame(this.page.performance.now());
      delete own.render;
      if (i % 8 === 7) await rest(0);
    }
    render(width / height, pose);
    for (let i = 0; view.stage.isUnfinished && i < 60; i += 1) render(width / height, pose, true);
    this.picture.getContext('2d')!.drawImage(visit.canvas, 0, 0, width, height);
    return {
      ms: Math.round(performance.now() - started),
      day: Math.round((visit.shared?.day ?? driven.day) * 1000) / 1000,
      clock: Math.round(driven.clock * 1000) / 1000,
      rain: Math.round(view.stage.rainOver(view.stage.town) * 10) / 10,
      programs: view.stage.renderer.info.programs?.length ?? 0,
      unforeseen: view.stage.programs.unforeseen,
      exposure: (view.stage as never as { exposureNow: number }).exposureNow,
      // Each of them is a second look at the town from above.
      maps: (view.stage as never as { rainfall: { mapsDrawn: number } }).rainfall.mapsDrawn,
    };
  }

  /** Lets a colony without a calendar live on. */
  private liveOn(): void {
    const { visit, view } = this.page.page;
    const { day = 20 * DAYS_PER_YEAR, clock } = this.request;
    const driven = visit as never as { day: number; clock: number };
    driven.day = day + ((this.passed / 1000) * DAYS_PER_DAY) / 86_400;
    if (clock !== undefined) driven.clock = clock;
    view.setMoment(driven.day, driven.clock);
  }

  private poseBeside({ from, to, fov, ...wanted }: NonNullable<PageShot['beside']>): EyePose {
    const place = this.page.page.view.placeOf(wanted);
    if (!place) throw new Error(`Nothing of the kind "${wanted.kind}" is here.`);
    const at = ([x, y, z]: [number, number, number]): Vector3 =>
      new Vector3(x, y, z)
        .applyAxisAngle(new Vector3(0, 1, 0), place.heading)
        .add(new Vector3(place.x, place.y, place.z));
    const [position, target] = [at(from), at(to)];
    const away = position.distanceTo(target);
    return {
      position,
      target,
      up: new Vector3(0, 1, 0),
      fieldOfView: fov ?? 50,
      shift: [0, 0],
      clearance: Math.max(1, away * 0.3),
      focus: away,
      height: 0,
    };
  }
}

const rest = (milliseconds: number): Promise<void> =>
  new Promise((done) => setTimeout(done, milliseconds));
