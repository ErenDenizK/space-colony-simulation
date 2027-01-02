/**
 * Where the ship comes down. Before a landing, three small lights lie on the planet. Whoever touches one
 * falls down to that place, stands on ground that nobody has leveled, lets a day pass, and compares it with
 * the next. What the page tells is what the rules know, and it says as well where the place changes little.
 *
 * It waits behind `places=on`, because lives at three places differ on too few worlds
 * (`docs/decisions/0097-choose-where-the-ship-comes-down.md`).
 */

import { Vector3 } from 'three';
import { directionOf, writePoint } from '../../core/land/point.ts';
import { GROUND_WORDS, rowsOf, verdictWords } from '../../core/land/prospect-words.ts';
import type { Prospect } from '../../core/land/prospects.ts';
import { KIND_WORDS, whyWords } from '../../core/land/why.ts';
import type { SiteFrame } from '../../view/terrain.ts';
import { lookedAround } from '../../view/standing.ts';
import { make } from '../dom.ts';
import type { Pane, Place } from '../frost/pane.ts';
import type { Visit } from '../visit.ts';
import { key, mark, say, show } from './parts.ts';
import { type Room, edge, isNarrow, underTop } from './room.ts';

/** From this height on, in radii of the planet, the lights are gone. They fade in the picture before. */
const LOWEST = 0.2;
/** How long the values of a planet have to rest before anybody looks for its places, in milliseconds. */
const RESTS = 400;
/** A light at the rim of the planet can hardly be touched. */
const LEAST_FACING = 0.06;

export const mayChoosePlaces = ({ options }: Pick<Visit, 'options'>): boolean =>
  options.get('places') === 'on';

/** Where a place of the planet lies in the axes of the picture. */
export function onGlobe(toward: readonly number[], frame: SiteFrame): Vector3 {
  const along = (axis: readonly number[]): number =>
    axis.reduce((sum, value, i) => sum + value * toward[i]!, 0);
  const { east, up, south, distance } = frame;
  return new Vector3(along(east) * distance, (along(up) - 1) * distance, along(south) * distance);
}

export class Places {
  private readonly visit: Visit;
  private readonly pane: Pane;
  private readonly page = make('section', { class: 'sheet places' });
  private readonly why = make('p', { class: 'why', attributes: { role: 'status' } });
  private readonly tabs = make('div', { class: 'places-head', attributes: { role: 'group' } });
  private readonly comparison = make('details', {
    on: { toggle: () => this.pane.measure() },
  });
  private readonly dayKey: HTMLButtonElement;
  private readonly orbitKey: HTMLButtonElement;
  private readonly lights = make('div', { class: 'place-lights' });
  private places: readonly Prospect[] = [];
  /** The planet that the places belong to, and the axes in which their lights were drawn last. */
  private of = '';
  private litIn: SiteFrame | null = null;
  private waiting = 0;
  private held: { id: number; x: number; y: number } | null = null;

  constructor(room: Room, visit: Visit) {
    this.visit = visit;
    this.pane = room.page('piece places-pane');
    mark(this.pane.node, 'role', 'group');
    mark(this.pane.node, 'aria-label', 'Where the ship comes down');
    this.dayKey = key({
      words: 'One day here',
      name: 'Let one day pass within twenty seconds',
      act: () => visit.passDay(),
    });
    this.orbitKey = key({
      words: 'Back to orbit',
      name: 'See all three places from above',
      act: () => this.leave(),
    });
    document.body.append(this.lights);
    this.watchHands(visit.canvas);
  }

  /** Whoever stands turns their head with the same hand that turns the planet. */
  private watchHands(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('pointerdown', ({ pointerId: id, clientX: x, clientY: y }) => {
      if (this.visit.isLooking) this.held = { id, x, y };
    });
    canvas.addEventListener('pointermove', ({ pointerId, clientX, clientY }) => {
      const { held, visit } = this;
      const { stands } = visit.view;
      if (held?.id !== pointerId || !stands) return;
      const perPixel = 46 / innerHeight;
      stands.gaze = lookedAround(
        stands.gaze,
        (held.x - clientX) * perPixel,
        (held.y - clientY) * perPixel,
      );
      this.held = { ...held, x: clientX, y: clientY };
      visit.redraw();
    });
    for (const kind of ['pointerup', 'pointercancel'] as const)
      addEventListener(kind, () => (this.held = null));
  }

  private get place(): Place {
    return isNarrow()
      ? { left: edge.left, top: underTop(), x: 0, y: 0 }
      : { left: innerWidth - edge.right, top: edge.top, x: 1, y: 0 };
  }

  settle(): void {
    this.pane.follow(this.place);
  }

  /** Whether there is a choice: nobody has landed, and the eye is at the planet and not out in its system. */
  private get isOpen(): boolean {
    const { run, running, shared, isOutside } = this.visit;
    return !run && !running && !shared && !isOutside;
  }

  /** Looks for places when another planet is shown, and says where somebody stands now. */
  update(): void {
    const { visit, pane } = this;
    const { isOpen } = this;
    document.documentElement.classList.toggle('standing', isOpen && visit.isLooking);
    if (!isOpen) {
      if (pane.isOpen) pane.vanish();
      this.darken();
      return;
    }
    const { landing, parameters, id } = visit.planet;
    const shown = JSON.stringify([
      id,
      { ...parameters, siteAngleDegrees: 0, siteTurnDegrees: 0 },
      landing?.angleDegrees ?? parameters.siteAngleDegrees,
      landing?.turnDegrees ?? parameters.siteTurnDegrees,
    ]);
    if (shown !== this.of && visit.worldReady) {
      this.of = shown;
      this.places = [];
      this.darken();
      this.lights.replaceChildren();
      // A hand that pulls the orbit shows many planets in a second, and only the last one counts.
      clearTimeout(this.waiting);
      this.waiting = window.setTimeout(() => void this.find(shown), RESTS);
    }
    this.write();
  }

  private async find(shown: string): Promise<void> {
    try {
      const places = await this.visit.findPlaces();
      // Another planet may have come meanwhile.
      if (shown !== this.of) return;
      this.places = places;
      this.lay();
      this.update();
    } catch (error) {
      // One can settle without them, where every town has stood so far.
      console.error(error);
    }
  }

  private darken(): void {
    for (const light of this.lights.children) show(light as HTMLElement, false);
    const { frame, stage } = this.visit.view;
    if (frame) stage.setMarks([], frame);
    this.litIn = null;
  }

  private name(i: number): string {
    return `Place ${i + 1}: ${KIND_WORDS[this.places[i]!.proposal.kind]}`;
  }

  private choose(i: number): void {
    const { visit } = this;
    const place = this.places[i];
    if (!place || !visit.worldReady || (visit.isLooking && this.chosen === i)) return;
    void visit.lookAt(place);
    this.write();
  }

  /** Writes all that stays the same while somebody goes from place to place. */
  private lay(): void {
    const { places, page } = this;
    if (places.length === 0) return;
    const tab = (i: number, isLight: boolean): HTMLButtonElement =>
      key({
        class: isLight ? 'place-light' : 'tab',
        words: isLight ? String(i + 1) : `${i + 1}  ${KIND_WORDS[places[i]!.proposal.kind]}`,
        name: isLight ? this.name(i) : 'Go down and stand there',
        act: () => this.choose(i),
      });
    this.tabs.replaceChildren(...places.map((_, i) => tab(i, false)));
    const lights = places.map((_, i) => tab(i, true));
    lights.forEach((light, i) => {
      light.setAttribute('aria-label', this.name(i));
      light.hidden = true;
    });
    this.lights.replaceChildren(...lights);
    const body = make(
      'tbody',
      {},
      ...rowsOf(places).map(({ name, each, same }) =>
        make(
          'tr',
          {},
          make('th', { text: name, attributes: { scope: 'row' } }),
          ...(same === undefined
            ? each.map((text) => make('td', { text }))
            : [
                make('td', {
                  class: 'same',
                  text: places.length > 1 ? `${same}, at each place` : same,
                  attributes: { colspan: String(places.length) },
                }),
              ]),
        ),
      ),
    );
    const head = make(
      'tr',
      {},
      make('td'),
      ...places.map((_, i) => make('th', { text: String(i + 1), attributes: { scope: 'col' } })),
    );
    // Folded at first, so that the planet and the ground are seen, and not a table.
    this.comparison.replaceChildren(
      make('summary', { class: 'key', text: 'Compare them' }),
      make('p', { class: 'verdict', text: `${verdictWords(places)} ${GROUND_WORDS}` }),
      make('table', {}, make('thead', {}, head), body),
    );
    page.replaceChildren(
      make('h2', { text: 'Where the ship comes down' }),
      this.tabs,
      this.why,
      this.comparison,
      make('div', { class: 'deeds' }, this.dayKey, this.orbitKey),
    );
  }

  /** The place where the ship will come down, or -1 where nobody has chosen one of these. */
  private get chosen(): number {
    const point = this.visit.planet.landing?.point;
    if (!point) return -1;
    const at = writePoint(point);
    return this.places.findIndex((one) => writePoint(one.planet.landing!.point) === at);
  }

  private write(): void {
    const { visit, places, pane, chosen } = this;
    if (places.length === 0) {
      if (pane.isOpen) pane.vanish();
      return;
    }
    [...this.tabs.children, ...this.lights.children].forEach((node, i) =>
      mark(node, 'aria-pressed', String(i % places.length === chosen)),
    );
    const { isLooking, planet } = visit;
    const isChosen = planet.landing !== undefined;
    const isBusy = isLooking && !visit.worldReady;
    say(
      this.why,
      isLooking && chosen >= 0
        ? `${isBusy ? 'On the way. ' : ''}${whyWords(places[chosen]!.proposal)}`
        : isChosen
          ? `The ship will come down at ${chosen >= 0 ? `place ${chosen + 1}` : 'a place of your own'}. Nobody has landed yet.`
          : 'Nobody has landed yet. Choose a place to fall down to it and stand there. Turn the planet to find their lights.',
    );
    say(
      this.orbitKey.querySelector('span')!,
      isLooking ? 'Back to orbit' : 'No place in particular',
    );
    show(this.orbitKey, isChosen);
    show(this.dayKey, isLooking && visit.hasHours);
    pane.fill(this.page);
    if (!pane.isOpen) pane.stand(this.place);
    pane.measure();
  }

  /** Lets go of the place, and goes back into orbit. Returns whether one was chosen. */
  leave(): boolean {
    const { planet, run, running } = this.visit;
    if (!planet.landing || run || running) return false;
    void this.visit.lookAt(null);
    this.write();
    return true;
  }

  /** Keeps the keys on the lights while the planet turns. Runs for every picture. */
  advance(): void {
    const { places, visit, lights } = this;
    const { view } = visit;
    const { frame, stage } = view;
    if (places.length === 0 || !frame || !this.isOpen) return;
    const ways = places.map(({ proposal }) => directionOf(proposal.point));
    if (frame !== this.litIn) {
      this.litIn = frame;
      stage.setMarks(ways, frame);
      visit.redraw();
    }
    const eye = stage.camera.position;
    const center = new Vector3(0, -frame.distance, 0);
    const isHigh = eye.distanceTo(center) / frame.distance - 1 > LOWEST && visit.worldReady;
    ways.forEach((way, i) => {
      const light = lights.children[i] as HTMLElement;
      const at = onGlobe(way, frame);
      const up = at.clone().sub(center).normalize();
      const facing = up.dot(eye.clone().sub(at).normalize());
      const isSeen = isHigh && facing > LEAST_FACING;
      show(light, isSeen);
      if (!isSeen) return;
      const { x, y } = at.project(stage.camera);
      light.style.translate = `calc(${(((x + 1) / 2) * innerWidth).toFixed(1)}px - 50%) calc(${(((1 - y) / 2) * innerHeight).toFixed(1)}px - 50%)`;
    });
  }
}
