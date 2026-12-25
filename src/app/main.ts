/** The page: one planet, one colony, one line of time, and one way down. */

import '@fontsource-variable/atkinson-hyperlegible-next';
import './style.css';
import type { Report } from '../core/colony/report.ts';
import { DAYS_PER_YEAR, type ColonyParameters, type ColonyState } from '../core/colony/types.ts';
import { readChanges, writeChanges, type Choices } from '../core/changes.ts';
import { RULES_VERSION } from '../core/colony/engine.ts';
import { createExperiment, defaultColony } from '../core/experiment.ts';
import { clamp, smoothstep } from '../core/math.ts';
import { checkPlanet, type PlanetIssue } from '../core/planet/check.ts';
import { generatePlanet } from '../core/planet/generate.ts';
import type { Planet, PlanetParameters } from '../core/planet/parameters.ts';
import { derivePlanet, type PlanetFacts } from '../core/planet/physics.ts';
import { PRESETS } from '../core/planet/presets.ts';
import { eveningClock } from '../view/sky.ts';
import { QUALITIES, type Quality } from '../view/stage.ts';
import { ColonyView } from '../view/view.ts';
import type { WorldData } from '../view/world.ts';
import { colonyControls, planetControls } from './controls.ts';
import { make, spoken } from './dom.ts';
import { Jobs } from './jobs.ts';
import { farewell, portrait } from './people.ts';
import { Story } from './story.ts';
import { colonyToday } from './today.ts';
import { Timeline, lastDayOf, paceAt } from './timeline.ts';

const YEARS = 100;
/** Seconds that a whole run takes to pass before the visitor's eyes. */
const PLAY_SECONDS = 55;
/** Seconds for the way down, or back up. */
const DESCENT_SECONDS = 19;
/** Height of the star, as a sine, when a planet appears: enough light to see what the place is. */
const ARRIVAL_SINE = 0.34;
/** Height of the star once people live there: dusk, so that their windows can be seen. */
const SETTLED_SINE = -0.1;
/** Where the eye waits while the years pass: near enough to see the settlement grow. */
const HOVER = 0.46;
/** Seconds in which the first evening falls. */
const EVENING_SECONDS = 4;

type Page = 'planet' | 'colony' | 'story';

const options = new URLSearchParams(location.search);

function chooseQuality(): Quality {
  const wish = options.get('quality');
  if (wish === 'low' || wish === 'medium' || wish === 'high') return QUALITIES[wish];
  const small = Math.min(screen.width, screen.height) < 600;
  return QUALITIES[small ? 'low' : 'medium'];
}

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const sheet = document.querySelector<HTMLElement>('#sheet')!;
const quality = chooseQuality();
const jobs = new Jobs();
const view = new ColonyView(canvas, quality, () => {
  // An object has arrived in more detail.
  dirty = true;
});
view.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

let base: Planet = PRESETS[0]!;
let planet: Planet = base;
let facts: PlanetFacts = derivePlanet(planet.parameters);
let seed = 1;
let colony: ColonyParameters = defaultColony(planet, seed);
/** A colony that has lived, with everything that it takes to bring it back. */
interface Lived {
  planet: Planet;
  colony: ColonyParameters;
  seed: number;
  state: ColonyState;
  report: Report;
}
let run: Lived | null = null;
/** The colony that lived before something was changed, to compare the next one with. */
let earlier: Lived | null = null;

let day = 0;
let clock = 0.8;
let playing = false;
let running = false;
let worldReady = false;
/** Where the eye is going: 1 is the window, 0 is orbit, null stays put. */
let heading: number | null = null;
/** Speed of the eye along the way, in ways per second. */
let drift = 0;
/** The first evening after the landing, while it falls. */
let evening: { from: number; to: number; start: number } | null = null;
let dirty = true;
/** Counts the runs, so that a stopped one cannot speak for the next. */
let runTicket = 0;

// ---------------------------------------------------------------------------
// The sheet

const planetName = make('h1');
const planetSummary = make('p');
const residentName = make('h1');
const residentLife = make('p');
const nextWindow = make('button', {
  class: 'quiet',
  text: 'Another window',
  attributes: { type: 'button' },
  on: {
    click: () => {
      view.retarget(true);
      playing = false;
      heading = 1;
      showResident();
      showActions();
    },
  },
});
const heads = [
  make('div', { class: 'head' }, planetName, planetSummary),
  make('div', { class: 'head' }, residentName, residentLife),
] as const;

const switcher = make('nav', { class: 'switcher', attributes: { 'aria-label': 'Planets' } });
const choices = new Map<string, HTMLButtonElement>();
for (const preset of PRESETS) {
  const button = make('button', {
    text: preset.name.replace('The s', 'S').replace(/,.*/, ''),
    attributes: { type: 'button' },
    on: { click: () => void showPlanet(preset) },
  });
  choices.set(preset.id, button);
  switcher.append(button);
}
const another = make('button', {
  class: 'imagine',
  text: 'Imagine a new one',
  attributes: { type: 'button' },
  on: { click: () => void showPlanet(generatePlanet(1 + Math.floor(Math.random() * 99_999))) },
});
switcher.append(another);

const pages: Record<Page, HTMLElement> = {
  planet: make('section', { class: 'page' }),
  colony: make('section', { class: 'page' }),
  story: make('section', { class: 'page' }),
};
const tabs = new Map<Page, HTMLButtonElement>();
const tabRow = make('div', { class: 'tabs' });
for (const [key, label] of [
  ['planet', 'Planet'],
  ['colony', 'Colony'],
  ['story', 'Story'],
] as const) {
  const button = make('button', {
    text: label,
    attributes: { type: 'button' },
    on: { click: () => openPage(key) },
  });
  tabs.set(key, button);
  tabRow.append(button);
}

const factList = make('dl', { class: 'facts' });
const origins = make('p', {
  class: 'origins',
  text: 'These six are derived from the values below.',
});
const warnings = make('div', { class: 'warnings' });
const planetRows = make('div');
const INVITATION = `Settle this planet and watch ${YEARS} years pass. Every person has a name, and nobody knows how it ends.`;
const OLD_LINK =
  'This link was made with older rules, so its story, or even its planet, may have changed.';
const purpose = make('p', { class: 'purpose' });
pages.planet.append(factList, origins, warnings, purpose, planetRows);

const story = new Story((target) => {
  playing = false;
  moveTo(target);
});
const emptyStory = make('p', {
  class: 'hint',
  text: 'Nobody has settled here yet. The story begins when the first people land.',
});
pages.story.append(emptyStory, story.node);

const timeline = new Timeline((target) => {
  playing = false;
  moveTo(target);
});
const playButton = make('button', {
  class: 'quiet play',
  attributes: { type: 'button' },
  on: { click: () => togglePlay() },
});
timeline.node.querySelector('.timeline-words')!.append(playButton);

const hourSlider = make('input', {
  attributes: { type: 'range', min: '0', max: '240', step: '1', 'aria-label': 'Time of day' },
  on: {
    input: () => {
      clock = Number(hourSlider.value) / 240;
      evening = null;
      showHour();
      view.setMoment(day, clock);
      dirty = true;
    },
  },
});
const hourWords = make('span');
const hourRow = make('label', { class: 'hour' }, hourWords, hourSlider);

const mainButton = make('button', {
  class: 'main',
  attributes: { type: 'button' },
  on: { click: () => act() },
});
const againButton = make('button', {
  class: 'quiet',
  text: 'Try other luck',
  attributes: { type: 'button' },
  on: {
    click: () => {
      seed = 1 + (seed % 1000);
      earlier = null;
      colony = { ...colony, name: defaultColony(planet, seed).name };
      buildColonyPage();
      void settle();
    },
  },
});
const undoButton = make('button', {
  class: 'quiet',
  text: 'Undo the change',
  attributes: { type: 'button' },
  on: { click: () => void undo() },
});
/** On a phone, the names of the planets make room for the story, so the way onward is here. */
const onwardButton = make('button', {
  class: 'quiet onward',
  text: 'New planet',
  attributes: { type: 'button' },
  on: { click: () => another.click() },
});
const spaceButton = make('button', {
  class: 'quiet',
  text: 'Back to space',
  attributes: { type: 'button' },
  on: {
    click: () => {
      heading = 0;
      showActions();
    },
  },
});
const foldButton = make('button', {
  class: 'fold',
  attributes: { type: 'button', 'aria-label': 'Fold the sheet away', 'aria-expanded': 'true' },
  on: { click: () => fold() },
});

const history = make('div', { class: 'history' }, make('div', {}, timeline.node));
const footer = make(
  'footer',
  {},
  history,
  hourRow,
  make('div', { class: 'actions' }, mainButton),
  make('div', { class: 'others' }, spaceButton, nextWindow, onwardButton, againButton, undoButton),
);
const body = make('div', { class: 'pages' }, pages.planet, pages.colony, pages.story);
sheet.append(switcher, make('div', { class: 'heads' }, ...heads), tabRow, body, footer, foldButton);

// What stays in reach while the sheet is folded away.
const smallWords = make('span');
const smallButton = make('button', { attributes: { type: 'button' }, on: { click: () => act() } });
const small = make('div', { class: 'small' }, smallButton, smallWords);
sheet.after(small);

const today = make('dl', { class: 'facts' });
const begun = make('div');
pages.colony.append(today, begun);

function showToday(): void {
  if (!run || !pages.colony.classList.contains('open')) return;
  today.replaceChildren(
    ...colonyToday(run.state, day).map(([label, value]) =>
      make('div', {}, make('dt', { text: label }), make('dd', { text: value })),
    ),
  );
}

function openPage(next: Page): void {
  sheet.dataset['page'] = next;
  for (const [key, node] of Object.entries(pages) as [Page, HTMLElement][]) {
    node.classList.toggle('open', key === next);
    node.inert = key !== next;
    tabs.get(key)!.setAttribute('aria-current', String(key === next));
  }
  showToday();
}

function fold(): void {
  const folded = sheet.classList.toggle('folded');
  showActions();
  foldButton.setAttribute('aria-expanded', String(!folded));
  foldButton.setAttribute('aria-label', folded ? 'Open the sheet' : 'Fold the sheet away');
  // Keep drawing while the sheet slides, so that the picture moves along.
  movingUntil = performance.now() + 700;
}

function pressure(bar: number): string {
  if (bar < 0.0005) return 'Almost none';
  return bar < 0.01 ? `${spoken(bar * 1000)} millibars` : `${spoken(bar)} bar`;
}

function celsius(kelvin: number): string {
  const value = Math.round(kelvin - 273.15);
  return `${value < 0 ? '−' : ''}${Math.abs(value)} °C`;
}

function showFacts(): void {
  const p = planet.parameters;
  const site = facts.site;
  const entries: [string, string][] = [
    ['Gravity', `${spoken(facts.gravity / 9.81)} of Earth’s`],
    ['Temperature', celsius(site.temperatureKelvin)],
    ['Air pressure', pressure(site.pressureBar)],
    ['Starlight', facts.star ? `${spoken(facts.insolationEarth)} of Earth’s` : 'None'],
    [
      'Day',
      !facts.star
        ? 'No sun rises'
        : p.tidallyLocked
          ? 'Never ends'
          : site.dayHours <= 0
            ? 'None in this season'
            : site.dayHours > 72
              ? `${spoken(site.dayHours / 24)} days`
              : `${spoken(site.dayHours)} hours`,
    ],
    ['Year', facts.yearDays === null ? 'None' : `${spoken(facts.yearDays)} days`],
  ];
  factList.replaceChildren(
    ...entries.map(([label, value]) =>
      make('div', {}, make('dt', { text: label }), make('dd', { text: value })),
    ),
  );
  warnings.replaceChildren(
    ...checkPlanet(p, facts).map((issue) =>
      make('p', { class: issue.severity, text: issue.message }),
    ),
  );
}

function buildColonyPage(): void {
  begun.replaceChildren(
    make('h3', { text: 'What the first ship brings' }),
    colonyControls(colony, defaultColony(base, seed), seed, (next, luck) => {
      colony = { ...next, name: luck === seed ? next.name : defaultColony(planet, luck).name };
      seed = luck;
      forget();
      rememberInAddress();
    }),
  );
}

function showHour(): void {
  const cycle = facts.star !== null && !planet.parameters.tidallyLocked;
  hourRow.classList.toggle('open', cycle);
  hourSlider.disabled = !cycle;
  hourSlider.value = String(Math.round(clock * 240));
  const minutes = Math.round(clock * 24 * 6) * 10;
  hourWords.textContent = `${Math.floor(minutes / 60) % 24}:${String(minutes % 60).padStart(2, '0')}`;
}

/** Whether the eye is at the window, or on the way there. */
function isDown(): boolean {
  return heading === null ? view.position > 0.7 : heading === 1;
}

function showActions(): void {
  const down = isDown();
  const hopeless = !run && checkPlanet(planet.parameters, facts).some(isImpossible);
  mainButton.disabled = running || !worldReady || hopeless;
  mainButton.textContent = running
    ? `Living through ${YEARS} years`
    : !run
      ? hopeless
        ? 'Nobody can settle here'
        : earlier
          ? 'Settle again with this change'
          : 'Settle here'
      : down
        ? 'Back to space'
        : 'Go down to a window';
  // The ruins can be watched for years after the end, but the story is over then.
  const over =
    run !== null && day >= Math.min(run.state.outcome?.day ?? Infinity, lastDayOf(run.state) - 1);
  sheet.classList.toggle('settled', run !== null);
  sheet.classList.toggle('over', over && !down);
  sheet.classList.toggle('changed', run === null && earlier !== null);
  againButton.disabled = running;
  spaceButton.hidden = down || heading === 0 || view.position < 0.02;
  nextWindow.hidden = !down || view.litHomes < 2;
  smallButton.textContent = mainButton.textContent;
  small.classList.toggle('open', run !== null && sheet.classList.contains('folded'));
  small.inert = !small.classList.contains('open');
  today.hidden = run === null;
  history.classList.toggle('open', run !== null || earlier !== null);
  undoButton.hidden = run !== null || earlier === null;
  againButton.hidden = run === null;
  playButton.hidden = run === null;
  // The end is where someone looks for the next planet.
  onwardButton.hidden = down || !over;
  playButton.textContent = playing ? 'Pause' : 'Play';
  emptyStory.hidden = run !== null;
  story.node.hidden = run === null;
}

// ---------------------------------------------------------------------------
// What the visitor does

/** Stops a run that nobody waits for any more. */
function stopRunning(): void {
  runTicket += 1;
  running = false;
  jobs.stopRun();
}

/** Forgets the run, because its conditions no longer hold. */
function forget(): void {
  if (running) {
    stopRunning();
    showActions();
  }
  if (!run) return;
  earlier = run;
  run = null;
  timeline.showEarlier(earlier.state);
  keepLastFrame();
  view.clearRun();
  playing = false;
  day = 0;
  if (heading !== null || view.position > 0) heading = 0;
  showActions();
}

function changeParameters(parameters: PlanetParameters, resting: boolean): void {
  planet = {
    ...planet,
    parameters,
  };
  facts = derivePlanet(parameters);
  showFacts();
  if (!resting) return;
  forget();
  rememberInAddress();
  void loadWorld(false);
}

async function loadWorld(chosen: boolean): Promise<void> {
  // An edit of a planet that is still on its way has to bring it into the picture as well.
  const arriving = chosen || slideEnd === 1;
  worldReady = false;
  showActions();
  const wanted = planet;
  let world: WorldData | null;
  try {
    world = await jobs.world(wanted, quality.terrainSegments);
    if (arriving) await gone;
  } catch (error) {
    fail('This planet could not be built. Change a value or choose another one.', error);
    return;
  }
  // Someone has chosen another planet in the meantime.
  if (!world || wanted !== planet) return;
  if (!arriving) keepLastFrame();
  view.setWorld(wanted, world);
  if (arriving) clock = eveningClock(wanted.parameters, facts, ARRIVAL_SINE);
  view.setMoment(0, clock);
  worldReady = true;
  // Nobody has to wait for bad weather.
  void jobs.stormAir(world.look).then((storms) => {
    if (storms && view.setStormAir(wanted, storms)) dirty = true;
  }, console.error);
  if (arriving) slideTo(-1, 0);
  showHour();
  showActions();
  dirty = true;
}

/** Brings a planet into the picture. `changes` holds what someone changed about it before. */
async function showPlanet(next: Planet, changes = '', words = INVITATION): Promise<void> {
  purpose.textContent = words;
  base = next;
  const chosen = readChanges(changes, untouched());
  planet = { ...next, parameters: chosen.parameters };
  colony = chosen.colony;
  facts = derivePlanet(planet.parameters);
  stopRunning();
  run = null;
  earlier = null;
  playing = false;
  evening = null;
  day = 0;
  heading = null;
  drift = 0;
  for (const [id, button] of choices) button.setAttribute('aria-current', String(id === next.id));
  another.setAttribute('aria-current', String(!choices.has(next.id)));
  rememberInAddress();
  planetName.textContent = next.name;
  planetSummary.textContent = next.summary;
  showFacts();
  planetRows.replaceChildren(planetControls(planet, base, changeParameters));
  buildColonyPage();
  openPage('planet');
  body.scrollTop = 0;
  gone = worldShown ? leave() : Promise.resolve();
  worldShown = true;
  showActions();
  await loadWorld(true);
}

/** The planet and the colony as they are offered before anyone changes something. */
function untouched(): Choices {
  return { parameters: base.parameters, colony: defaultColony(base, seed) };
}

/** Keeps the address in step, so that a planet worth keeping can be opened and shared again. */
function rememberInAddress(): void {
  const address = new URL(location.href);
  address.searchParams.set('planet', base.id.replace('random-', 'r'));
  // The luck belongs to the address only once someone has lived with it.
  if (run) {
    address.searchParams.set('seed', String(seed));
    address.searchParams.set('rules', String(RULES_VERSION));
  } else {
    address.searchParams.delete('seed');
    address.searchParams.delete('rules');
  }
  const changes = writeChanges(untouched(), { parameters: planet.parameters, colony });
  if (changes) address.searchParams.set('change', changes);
  else address.searchParams.delete('change');
  window.history.replaceState(null, '', address);
}

/** Lets the star sink after the landing. Where it never moves, nothing happens. */
function startEvening(): void {
  if (!facts.star || planet.parameters.tidallyLocked) return;
  const goal = eveningClock(planet.parameters, facts, SETTLED_SINE);
  evening = { from: clock, to: goal, start: performance.now() };
}

function isImpossible(issue: PlanetIssue): boolean {
  return issue.severity === 'impossible';
}

/** Says that something went wrong, in the one place that is always on the first page. */
function fail(words: string, error: unknown): void {
  console.error(error);
  purpose.textContent = words;
  openPage('planet');
  showActions();
}

async function settle(): Promise<void> {
  if (checkPlanet(planet.parameters, facts).some(isImpossible)) return;
  running = true;
  playing = false;
  showActions();
  const experiment = createExperiment(planet, seed, colony, YEARS);
  runTicket += 1;
  const ticket = runTicket;
  let result: Awaited<ReturnType<Jobs['run']>> = null;
  try {
    result = await jobs.run(experiment);
  } catch (error) {
    if (ticket === runTicket) fail('This run broke off. Try other luck or another value.', error);
  }
  if (ticket !== runTicket) return;
  running = false;
  if (!result) {
    showActions();
    return;
  }
  show({ planet, colony, seed, ...result });
  if (!options.has('hour')) startEvening();
  openPage('story');
  playing = !options.has('still');
  if (playing && view.position < HOVER) heading = HOVER;
  moveTo((Number(options.get('still')) || 0) * DAYS_PER_YEAR);
  showActions();
}

/** Puts a colony on the planet, on the line of years, and into the story. */
function show(lived: Lived): void {
  run = lived;
  view.setRun(lived.state);
  timeline.show(lived.state, YEARS, earlier?.state);
  story.show(lived.state, lived.report, earlier?.report);
  rememberInAddress();
}

/** Brings back the planet and the colony from before the last change. */
async function undo(): Promise<void> {
  if (!earlier) return;
  const old = earlier;
  earlier = null;
  stopRunning();
  run = null;
  playing = false;
  ({ planet, colony, seed } = old);
  facts = derivePlanet(planet.parameters);
  showFacts();
  planetRows.replaceChildren(planetControls(planet, base, changeParameters));
  buildColonyPage();
  await loadWorld(false);
  if (planet !== old.planet || !worldReady) return;
  show(old);
  openPage('story');
  moveTo(lastDayOf(old.state));
}

function act(): void {
  if (!run) {
    void settle();
    return;
  }
  if (isDown()) heading = 0;
  else {
    playing = false;
    view.furnished = true;
    view.retarget();
    heading = 1;
  }
  showActions();
}

function togglePlay(): void {
  if (!run) return;
  const last = lastDayOf(run.state);
  if (!playing && day >= last - 1) moveTo(0);
  playing = !playing;
  showActions();
}

function moveTo(target: number): void {
  if (!run) return;
  const last = lastDayOf(run.state);
  day = clamp(target, 0, last);
  view.setMoment(day, clock);
  timeline.move(day);
  story.move(day);
  showResident();
  showToday();
  if (day >= last) playing = false;
  showActions();
  dirty = true;
}

function showResident(): void {
  const id = view.resident;
  if (run === null || id === null) {
    const before =
      run && view.lastResident !== null ? farewell(run.state, view.lastResident, day) : null;
    residentName.textContent = before?.name ?? 'An empty room';
    residentLife.textContent = before?.lines.join(' ') ?? 'Nobody has lived here yet.';
  } else {
    const who = portrait(run.state, id, day);
    residentName.textContent = who.name;
    residentLife.textContent = who.lines.join(' ');
  }
  smallWords.textContent = view.position > 0.77 ? residentName.textContent : timeline.words;
}

// ---------------------------------------------------------------------------
// Movement

let movingUntil = 0;
let worldShown = false;
let gone: Promise<void> = Promise.resolve();
let slideFrom = 0;
let slideEnd = 0;
let slideStart = 0;
let slideDone: (() => void) | null = null;
const SLIDE_MILLISECONDS = 900;

function slideTo(from: number, to: number): void {
  slideFrom = from;
  slideEnd = to;
  slideStart = performance.now();
  view.slide = from;
}

function leave(): Promise<void> {
  // Whoever chooses twice in a row finds the picture leaving or already gone.
  if (slideDone) return gone;
  if (view.slide === 1) return Promise.resolve();
  // The way back to space and the way out of the picture happen as one move.
  slideTo(view.slide, 1);
  return new Promise((resolve) => {
    slideDone = resolve;
  });
}

const still = make('canvas', { class: 'still', attributes: { 'aria-hidden': 'true' } });
canvas.after(still);

/** Lays the last picture over the new one and lets it fade, so that an edit changes gently. */
function keepLastFrame(): void {
  view.render(canvas.width / canvas.height);
  still.width = canvas.width;
  still.height = canvas.height;
  still.getContext('2d')!.drawImage(canvas, 0, 0);
  still.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 700, easing: 'ease-in-out' });
}

canvas.addEventListener(
  'wheel',
  (event) => {
    event.preventDefault();
    if (!run) return;
    playing = false;
    heading = null;
    drift = 0;
    if (view.position <= 0 && event.deltaY > 0) view.retarget();
    const lines = event.deltaMode === 1 ? 30 : 1;
    view.position = clamp(view.position + event.deltaY * lines * 0.00016, 0, 1);
    showResident();
    showActions();
    dirty = true;
  },
  { passive: false },
);

/** The finger or mouse that pulls the eye up and down. Others are ignored. */
let pull: { id: number; y: number } | null = null;
canvas.addEventListener('pointerdown', (event) => {
  if (pull) return;
  pull = { id: event.pointerId, y: event.clientY };
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove', (event) => {
  if (pull?.id !== event.pointerId || !run) return;
  playing = false;
  heading = null;
  drift = 0;
  view.position = clamp(view.position + ((pull.y - event.clientY) / innerHeight) * 0.6, 0, 1);
  pull.y = event.clientY;
  dirty = true;
  showActions();
});
for (const end of ['pointerup', 'pointercancel'] as const) {
  canvas.addEventListener(end, (event) => {
    if (pull?.id === event.pointerId) pull = null;
  });
}

let scale = 1;
const frameTimes: number[] = [];

function resize(): void {
  view.stage.resize(
    innerWidth,
    innerHeight,
    Math.min(devicePixelRatio, quality.pixelRatio) * scale,
  );
  dirty = true;
}

/** Draws fewer pixels when frames take too long. Only judged while everything moves. */
function adapt(elapsed: number): void {
  frameTimes.push(elapsed);
  if (frameTimes.length < 24) return;
  const middle = frameTimes.sort((a, b) => a - b)[12]!;
  frameTimes.length = 0;
  if (middle > 30 && scale > 0.5) {
    scale = Math.max(0.5, scale * 0.82);
    resize();
  }
}

let last = performance.now();
let lastMoment = 0;
/** Speed of time now, and the speed it is changing to. See `paceAt`. */
let pace = 1;
let pacePlanned = 1;

function frame(now: number): void {
  const seconds = Math.min(0.1, (now - last) / 1000);
  last = now;
  let moving = now < movingUntil;

  if (playing && run) {
    const end = lastDayOf(run.state);
    // Short lives pass more slowly than long ones, but not so slowly that nothing happens.
    const rate = Math.max((YEARS * DAYS_PER_YEAR) / PLAY_SECONDS / 2.2, end / PLAY_SECONDS);
    pace += (pacePlanned - pace) * Math.min(1, seconds * 4);
    day = Math.min(end, day + seconds * rate * pace);
    if (now - lastMoment > 90 || day >= end) {
      lastMoment = now;
      pacePlanned = paceAt(run.state, day);
      moveTo(day);
    }
  }
  if (evening) {
    const passed = Math.min(1, (now - evening.start) / 1000 / EVENING_SECONDS);
    clock = evening.from + (evening.to - evening.from) * smoothstep(0, 1, passed);
    if (passed >= 1) evening = null;
    showHour();
    view.setMoment(day, clock);
    moving = true;
  }
  if (heading !== null) {
    const way = heading - view.position;
    // The way itself is slow at both ends. Anywhere else, the eye slows down before it stops.
    const wanted =
      heading === HOVER
        ? Math.min(1, Math.abs(way) * 9 + 0.03) / DESCENT_SECONDS
        : 1 / DESCENT_SECONDS;
    drift += (Math.sign(way) * wanted - drift) * Math.min(1, seconds * 3);
    const next = clamp(view.position + drift * seconds, 0, 1);
    const there = drift * way > 0 && Math.abs(next - view.position) >= Math.abs(way);
    view.position = there ? heading : next;
    if (there) {
      heading = null;
      drift = 0;
    }
    showResident();
    showActions();
    moving = true;
  }
  // From high above nobody sees into the rooms, and years pass more smoothly without them.
  view.furnished = heading === 1 || view.position > 0.5;
  if (view.advance(seconds)) moving = true;
  if (view.slide !== slideEnd) {
    const slid = Math.min(1, (now - slideStart) / SLIDE_MILLISECONDS);
    view.slide = slideFrom + (slideEnd - slideFrom) * smoothstep(0, 1, slid);
    if (slid >= 1 && slideDone) {
      slideDone();
      slideDone = null;
      view.position = 0;
    }
    moving = true;
  }

  const turned = smoothstep(0.66, 0.88, view.position);
  heads[0].style.transform = `translateY(${-turned * 100}%)`;
  heads[1].style.transform = `translateY(${(1 - turned) * 100}%)`;
  heads[0].style.visibility = turned >= 1 ? 'hidden' : 'visible';
  heads[1].style.visibility = turned <= 0 ? 'hidden' : 'visible';
  sheet.classList.toggle('near', turned > 0);

  if (moving || dirty) {
    const bounds = sheet.getBoundingClientRect();
    const wide = innerWidth > 760;
    view.covered.left = wide ? clamp(bounds.right / innerWidth, 0, 0.6) : 0;
    view.covered.bottom = wide ? 0 : clamp((innerHeight - bounds.top) / innerHeight, 0, 0.7);
    view.render(innerWidth / innerHeight);
    if (moving && seconds < 0.1) adapt(seconds * 1000);
    dirty = false;
  }
  requestAnimationFrame(frame);
}

addEventListener('resize', resize);
resize();
canvas.addEventListener('webglcontextrestored', () => {
  dirty = true;
});

function planetFromAddress(): Planet {
  const name = options.get('planet') ?? 'mars';
  const number = /^(?:r|random-)(\d{1,9})$/.exec(name);
  if (number) return generatePlanet(Number(number[1]));
  return PRESETS.find((preset) => preset.id === name) ?? PRESETS[0]!;
}

seed = options.has('seed')
  ? clamp(Math.round(Number(options.get('seed'))) || 1, 1, 1000)
  : 1 + Math.floor(Math.random() * 1000);
const oldLink = options.has('rules') && Number(options.get('rules')) !== RULES_VERSION;
void showPlanet(
  planetFromAddress(),
  options.get('change') ?? '',
  oldLink ? OLD_LINK : INVITATION,
).then(() => {
  if (options.has('settle')) void settle();
});
requestAnimationFrame(frame);

/** For tools that drive the page. */
declare global {
  interface Window {
    page: { view: ColonyView; moveTo: (day: number) => void; ready: () => boolean };
  }
}
window.page = { view, moveTo, ready: () => worldReady && !running && view.slide === 0 };
