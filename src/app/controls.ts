/** The list of everything that can be changed about a planet and its colony. */

import { COLONY_LIMITS } from '../core/changes.ts';
import { FEWEST_WITH_FAMILIES } from '../core/colony/settlers.ts';
import type { ColonyParameters } from '../core/colony/types.ts';
import {
  PARAMETER_DEFINITIONS,
  type AirMix,
  type Basis,
  type NumericParameterKey,
  type Planet,
  type PlanetParameters,
  type Provenance,
} from '../core/planet/parameters.ts';
import { hasGiant, settle } from '../core/planet/neighbors.ts';
import { whyIdle } from '../core/planet/idle.ts';
import { derivePlanet, GAS_NAMES } from '../core/planet/physics.ts';
import { make, spoken } from './dom.ts';
import { scaleOf, type Range } from './scale.ts';

/** A visitor's own value counts as invented, and the page says whose it is. */
export type Origin = Basis | 'yours';

interface RowOptions extends Range {
  label: string;
  unit: string;
  effect: string;
  value: number;
  origin: Origin | null;
  source?: string | undefined;
  /** Says why moving the slider would change nothing, or null. */
  idle?: () => string | null;
  /** The value that holds now, where something else decides it. */
  held?: () => number;
  /** Runs while the control moves, and once more when it rests. */
  change: (value: number, resting: boolean) => void;
}

const STEPS = 1000;

/** Who lands. Very few people always come as a crew, so then the choice rests. */
export const FAMILIES_ROW = {
  label: 'Families come along',
  effect: 'They bring children: fewer hands at first, and new ones when the first grow old.',
  /** Why it is so on a world where nobody has chosen yet. */
  why: {
    families: 'No ship ever comes here, so people bring their families.',
    crew: 'Ships fly here, so a work crew goes first.',
  },
  idle: ({ crew }: ColonyParameters): string | null =>
    crew < FEWEST_WITH_FAMILIES
      ? `Fewer than ${FEWEST_WITH_FAMILIES} people always land as a work crew.`
      : null,
} as const;

/** What can be decided about the first ship and its crew, beside the luck. Shares go to 100. */
export const CREW_ROWS: readonly (Range & {
  readonly key: keyof typeof COLONY_LIMITS;
  readonly label: string;
  readonly unit: string;
  readonly effect: string;
  /** Whether the colony keeps it as a share from 0 to 1. */
  readonly isShare?: boolean;
})[] = [
  {
    key: 'crew',
    label: 'People aboard',
    unit: 'people',
    effect: 'More hands and more trades, but more mouths from the first day.',
    ...COLONY_LIMITS.crew,
    logarithmic: true,
    whole: true,
  },
  {
    key: 'cargoTonnes',
    label: 'First cargo',
    unit: 'tonnes',
    effect: 'Food, spare parts, and machines for the first years.',
    ...COLONY_LIMITS.cargoTonnes,
    logarithmic: true,
  },
  {
    key: 'caution',
    label: 'Caution',
    unit: '%',
    effect: 'Careful councils keep reserves and spare machines, and grow more slowly.',
    minimum: 0,
    maximum: 100,
    whole: true,
    isShare: true,
  },
  {
    key: 'ambition',
    label: 'Ambition',
    unit: '%',
    effect: 'Ambitious colonies invite more people and build sooner.',
    minimum: 0,
    maximum: 100,
    whole: true,
    isShare: true,
  },
  {
    key: 'training',
    label: 'Training',
    unit: '%',
    effect: 'Skilled crews waste less time and make fewer mistakes.',
    minimum: 0,
    maximum: 100,
    whole: true,
    isShare: true,
  },
];

export const LUCK_ROW = {
  label: 'Luck',
  unit: '',
  effect: 'The same number always brings the same storms, accidents, and children.',
  minimum: 1,
  maximum: 1000,
  whole: true,
} as const;

const GROUPS: readonly { key: (typeof PARAMETER_DEFINITIONS)[number]['group']; label: string }[] = [
  { key: 'star', label: 'Star and orbit' },
  { key: 'giant', label: 'Giant' },
  { key: 'body', label: 'Planet' },
  { key: 'air', label: 'Air' },
  { key: 'ground', label: 'Ground' },
  { key: 'site', label: 'Settlement and supply' },
];

export const GASES: Record<keyof AirMix, string> = {
  co2: 'Carbon dioxide',
  n2: 'Nitrogen',
  o2: 'Oxygen',
  h2: 'Hydrogen',
  ch4: 'Methane',
};

let openRow: HTMLElement | null = null;

function row(options: RowOptions): HTMLElement {
  const { shareOf, valueAt } = scaleOf(options);
  const toStep = (value: number): number => shareOf(value) * STEPS;
  const fromStep = (step: number): number => valueAt(step / STEPS);

  const number = make('span', { class: 'row-number', text: spoken(options.value) });
  const slider = make('input', {
    attributes: {
      type: 'range',
      min: '0',
      max: String(STEPS),
      step: '1',
      value: String(Math.round(toStep(options.value))),
      'aria-label': options.label,
    },
  });
  const origin = make('span', { class: 'row-origin' });
  const effect = make('span');
  showOrigin(origin, options.origin, options.source);

  const say = (): string => `${number.textContent} ${options.unit}`;
  const update = (resting: boolean): void => {
    const value = fromStep(Number(slider.value));
    number.textContent = spoken(value);
    slider.setAttribute('aria-valuetext', say());
    if (options.origin !== null) showOrigin(origin, 'yours');
    options.change(value, resting);
  };
  slider.setAttribute('aria-valuetext', say());
  slider.addEventListener('input', () => update(false));
  slider.addEventListener('change', () => update(true));

  const detail = make(
    'div',
    { class: 'row-detail' },
    make('div', {}, slider, make('p', {}, effect, ' ', origin)),
  );
  detail.inert = true;
  const head = make(
    'button',
    { class: 'row-head', attributes: { type: 'button', 'aria-expanded': 'false' } },
    make('span', { text: options.label }),
    make(
      'span',
      { class: 'row-value' },
      number,
      make('span', { class: 'row-unit', text: options.unit }),
    ),
  );
  const node = make('div', { class: 'row' }, head, detail);
  const toggle = (open: boolean): void => {
    node.classList.toggle('open', open);
    head.setAttribute('aria-expanded', String(open));
    detail.inert = !open;
  };
  head.addEventListener('click', () => {
    const opening = openRow !== node;
    openRow?.querySelector<HTMLElement>('.row-head')?.dispatchEvent(new Event('fold'));
    openRow = opening ? node : null;
    toggle(opening);
  });
  head.addEventListener('fold', () => toggle(false));
  const explain = (): void => {
    const idle = options.idle?.() ?? null;
    if (idle && options.held) {
      number.textContent = spoken(options.held());
      slider.value = String(Math.round(toStep(options.held())));
    }
    effect.textContent = idle ? `${options.effect} ${idle}` : options.effect;
    node.classList.toggle('idle', idle !== null);
  };
  node.addEventListener('explain', explain);
  explain();
  return node;
}

/** Writes where a value comes from, with a link to its source. */
function showOrigin(place: HTMLElement, kind: Origin | null, source?: string): void {
  place.replaceChildren();
  if (kind === null) return;
  const word = kind === 'yours' ? 'Your value' : `${kind[0]!.toUpperCase()}${kind.slice(1)}`;
  if (kind === 'yours' || !source || !/^https?:/.test(source)) {
    place.append(`${word}.`);
    return;
  }
  place.append(
    `${word}, `,
    make('a', {
      text: new URL(source).hostname.replace(/^www\./, ''),
      attributes: { href: source, target: '_blank', rel: 'noreferrer' },
    }),
    '.',
  );
}

function choice(options: {
  label: string;
  effect: string;
  value: boolean;
  origin: Origin;
  source?: string | undefined;
  /** Why the choice changes nothing at the moment, or null. */
  idle: () => string | null;
  change: (value: boolean) => void;
}): HTMLElement {
  const box = make('input', { attributes: { type: 'checkbox' } });
  const origin = make('span', { class: 'row-origin' });
  showOrigin(origin, options.origin, options.source);
  let chosen = options.value;
  box.addEventListener('change', () => {
    chosen = box.checked;
    showOrigin(origin, 'yours');
    options.change(box.checked);
  });
  const effect = make('span');
  const node = make(
    'div',
    { class: 'row row-switch' },
    make('label', { class: 'row-choice' }, make('span', { text: options.label }), box),
    make('p', {}, effect, ' ', origin),
  );
  const explain = (): void => {
    const idle = options.idle();
    // What was chosen comes back as soon as it can hold again.
    box.checked = idle === null && chosen;
    box.disabled = idle !== null;
    effect.textContent = idle ? `${options.effect} ${idle}` : options.effect;
    node.classList.toggle('idle', idle !== null);
  };
  node.addEventListener('explain', explain);
  explain();
  return node;
}

export type ParameterChange = (parameters: PlanetParameters, resting: boolean) => void;

/**
 * Lists the parameters of a planet. `change` receives a complete new set each time.
 * `base` is the planet as it was before anyone changed it.
 */
export function planetControls(planet: Planet, base: Planet, change: ParameterChange): HTMLElement {
  let current = planet.parameters;
  const apply = (changes: Partial<PlanetParameters>, resting: boolean): void => {
    current = settle({ ...current, ...changes });
    change(current, resting);
    facts = derivePlanet(current);
    for (const child of node.querySelectorAll('.row')) child.dispatchEvent(new Event('explain'));
  };
  let facts = derivePlanet(current);
  const node = make('div', { class: 'controls' });
  for (const group of GROUPS) {
    node.append(make('h3', { text: group.label }));
    for (const definition of PARAMETER_DEFINITIONS.filter((d) => d.group === group.key)) {
      const provenance: Provenance = planet.provenance[definition.key] ?? { basis: 'invented' };
      node.append(
        row({
          ...definition,
          value: planet.parameters[definition.key],
          origin:
            planet.parameters[definition.key] === base.parameters[definition.key]
              ? provenance.basis
              : 'yours',
          source: provenance.source,
          idle: () => whyIdle(definition.key, current, facts),
          ...(definition.key === 'rotationHours' ? { held: () => current.rotationHours } : {}),
          change: (value, resting) =>
            apply(
              { [definition.key]: value } as Partial<Record<NumericParameterKey, number>>,
              resting,
            ),
        }),
      );
    }
    if (group.key === 'star') {
      node.append(
        choice({
          label: 'One side always faces the star',
          effect: 'The day lasts forever on one side, and the night on the other.',
          value: planet.parameters.tidallyLocked,
          origin:
            planet.parameters.tidallyLocked === base.parameters.tidallyLocked
              ? (planet.provenance.tidallyLocked?.basis ?? 'invented')
              : 'yours',
          source: planet.provenance.tidallyLocked?.source,
          idle: () =>
            hasGiant(current) ? 'A moon always turns the same side to its giant instead.' : null,
          change: (value) => apply({ tidallyLocked: value }, true),
        }),
      );
    }
    if (group.key === 'air') {
      const provenance = planet.provenance.air ?? { basis: 'invented' };
      const total = GAS_NAMES.reduce((sum, gas) => sum + planet.parameters.air[gas], 0) || 1;
      for (const gas of GAS_NAMES) {
        node.append(
          row({
            label: GASES[gas],
            unit: '% before mixing',
            effect: 'The shares are scaled so that they add up to the whole.',
            value: (planet.parameters.air[gas] / total) * 100,
            minimum: 0,
            maximum: 100,
            origin:
              planet.parameters.air[gas] === base.parameters.air[gas] ? provenance.basis : 'yours',
            source: provenance.source,
            change: (value, resting) =>
              apply({ air: { ...current.air, [gas]: value / 100 } }, resting),
          }),
        );
      }
    }
  }
  return node;
}

export function colonyControls(
  colony: ColonyParameters,
  base: ColonyParameters,
  seed: number,
  change: (colony: ColonyParameters, seed: number) => void,
): HTMLElement {
  let current = colony;
  let luck = seed;
  const apply = (changes: Partial<ColonyParameters>): void => {
    current = { ...current, ...changes };
    change(current, luck);
    for (const child of node.children) child.dispatchEvent(new Event('explain'));
  };
  const node = make(
    'div',
    { class: 'controls' },
    choice({
      label: FAMILIES_ROW.label,
      effect: FAMILIES_ROW.effect,
      value: colony.party === 'families',
      origin: colony.party === base.party ? 'invented' : 'yours',
      idle: () => FAMILIES_ROW.idle(current),
      change: (value) => apply({ party: value ? 'families' : 'crew' }),
    }),
    ...CREW_ROWS.map(({ key, isShare, ...look }) => {
      const whole = isShare ? 100 : 1;
      return row({
        ...look,
        value: colony[key] * whole,
        origin: colony[key] === base[key] ? 'invented' : 'yours',
        change: (value) => apply({ [key]: value / whole }),
      });
    }),
    row({
      ...LUCK_ROW,
      value: seed,
      origin: null,
      change: (value) => {
        luck = value;
        change(current, luck);
      },
    }),
  );
  return node;
}
