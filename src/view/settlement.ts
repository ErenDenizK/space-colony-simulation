/**
 * Where every structure stands.
 *
 * A structure keeps its place for the whole run, because each one is placed
 * after those that came before it and never moves. Where one has fallen, the
 * next of its kind takes the place. Homes stand in front, in a pattern that the
 * planet asks for. Workshops stand behind them, and fields spread at the edge.
 */

import type { Structure, StructureKind } from '../core/colony/types.ts';
import { clamp, smoothstep } from '../core/math.ts';
import { RandomStream } from '../core/random.ts';
import type { Pattern } from './look.ts';
import { objectModel, type ObjectKind } from './objects/catalog.ts';
import { planPaths, type WornPath } from './paths.ts';

export interface Placement {
  kind: ObjectKind;
  variant: number;
  /** The simulated structure it shows, or null for scenery. */
  structure: number | null;
  x: number;
  y: number;
  z: number;
  heading: number;
  scale: number;
  /** Day on which a new structure takes the place of this fallen one. */
  until?: number;
}

export interface SettlementPlan {
  placements: Placement[];
  /** Ways worn into the ground. Empty where there is no ground. */
  paths: WornPath[];
  /** Direction that the homes look toward, as an angle around y. */
  front: number;
}

/** Height of the ground at a place, and whether anything can stand there. */
export type GroundProbe = (
  x: number,
  z: number,
) => {
  y: number;
  /** Too steep or too wet to build on. */
  steep: boolean;
  /** Under water or ice. */
  wet?: boolean;
};

interface Slot {
  x: number;
  z: number;
  heading: number;
  cost: number;
}

type District = 'homes' | 'works' | 'gardens' | 'panels' | 'reactors' | 'wells' | 'wind';

const DISTRICTS: Record<StructureKind, District> = {
  house: 'homes',
  clinic: 'homes',
  school: 'homes',
  'electronics-works': 'works',
  workshop: 'works',
  foundry: 'works',
  'water-plant': 'works',
  'oxygen-plant': 'works',
  'battery-bank': 'works',
  greenhouse: 'gardens',
  'solar-field': 'panels',
  reactor: 'reactors',
  'heat-well': 'wells',
  'wind-turbine': 'wind',
  'lifting-envelope': 'works',
};

function place(front: number, angle: number, r: number): { x: number; z: number } {
  return { x: Math.sin(front + angle) * r, z: Math.cos(front + angle) * r };
}

/** A place given as meters to the right of the center and meters ahead of it. */
function ahead(front: number, right: number, forward: number): { x: number; z: number } {
  const s = Math.sin(front);
  const c = Math.cos(front);
  return { x: right * c + forward * s, z: forward * c - right * s };
}

function homeSlots(
  pattern: Pattern,
  front: number,
  probe: GroundProbe,
  random: RandomStream,
): Slot[] {
  switch (pattern) {
    case 'lanes':
      return laneSlots(front, random);
    case 'ring':
      return ringSlots(front, random);
    case 'strand':
      return strandSlots(front, probe, random);
    case 'rows':
      return rowSlots(front, random);
    case 'yards':
      return yardSlots(front, random);
    case 'street':
      return streetSlots(front, random);
  }
}

/** Straight rows in blocks of four, with lanes between the blocks. */
function rowSlots(front: number, random: RandomStream): Slot[] {
  const slots: Slot[] = [];
  for (let row = 0; row < 20; row += 1) {
    const forward = 26 + row * 37;
    const lean = random.between(-0.02, 0.02);
    for (let i = -26; i <= 26; i += 1) {
      // Every few houses, a lane runs through all rows, and some places stay open.
      const block = Math.floor((i + 2) / 4);
      if (random.chance(0.09)) continue;
      const right = i * 19.5 + block * 15 + random.between(-1.2, 1.2);
      slots.push({
        ...ahead(
          front,
          right,
          forward + Math.floor(row / 3) * 16 + right * lean + random.between(-1.6, 1.6),
        ),
        heading: front + random.between(-0.035, 0.035),
        cost: Math.hypot(right * 0.62, forward) + random.between(0, 26),
      });
    }
  }
  return slots;
}

/** Horseshoes of five homes that face a shared yard. One yard is filled after the other. */
function yardSlots(front: number, random: RandomStream): Slot[] {
  const yards: { right: number; forward: number; far: number }[] = [];
  for (let row = 0; row < 13; row += 1)
    for (let i = -7; i <= 7; i += 1) {
      const right = (i + (row % 2) * 0.5) * 78 + random.between(-6, 6);
      const forward = 50 + row * 70 + random.between(-6, 6);
      yards.push({ right, forward, far: Math.hypot(right, forward) + random.between(0, 30) });
    }
  yards.sort((a, b) => a.far - b.far);
  return yards.flatMap(({ right, forward }, index) => {
    const open = front + random.between(-0.22, 0.22);
    const center = ahead(front, right, forward);
    return [0, 0.92, -0.92, 1.84, -1.84].map((around, order) => {
      const from = ahead(open, Math.sin(around) * 21, -Math.cos(around) * 21);
      return {
        x: center.x + from.x,
        z: center.z + from.z,
        heading: open - around + random.between(-0.05, 0.05),
        cost: index * 10 + order,
      };
    });
  });
}

/** Long, gently bent streets of homes that share their walls and their bank of soil. */
function streetSlots(front: number, random: RandomStream): Slot[] {
  const slots: Slot[] = [];
  const bend = 170;
  for (let street = 0; street < 14; street += 1) {
    const r = bend + street * 58;
    const step = 16.4 / r;
    for (let i = -30; i <= 30; i += 1) {
      const angle = (i + (street % 2) * 0.5) * step;
      if (Math.abs(angle) > 1.25) continue;
      slots.push({
        ...ahead(front, Math.sin(angle) * r, Math.cos(angle) * r - bend + 32),
        heading: front + angle + random.between(-0.012, 0.012),
        cost: street * 130 + Math.abs(i) * 16.4,
      });
    }
  }
  return slots;
}

/**
 * Curved lanes with doors on both sides, filled from the middle outward. Homes on the two
 * sides of a lane look at each other, and gardens lie between their backs.
 */
function laneSlots(front: number, random: RandomStream): Slot[] {
  const slots: Slot[] = [];
  for (let row = 0; row < 16; row += 1) {
    // The first row looks out over the lane, the next one looks back at it.
    const inward = row % 2 === 1;
    const r = 36 + Math.floor(row / 2) * 47 + (inward ? 29 : 0);
    const step = 19.5 / r;
    const half = Math.floor(1.75 / step);
    for (let i = -half; i <= half; i += 1) {
      const angle = (i + (inward ? 0.5 : 0)) * step + random.between(-0.09, 0.09) * step;
      const gap = random.chance(0.1 + 0.012 * row);
      slots.push({
        ...place(front, angle, r + random.between(-1.5, 1.5)),
        heading: front + angle + (inward ? Math.PI : 0) + random.between(-0.07, 0.07),
        // Some places stay empty for a long time, which keeps the lanes loose.
        cost: r * (1 + 0.2 * angle * angle) + (gap ? 170 : 0) + random.between(0, 22),
      });
    }
  }
  return slots;
}

/** Homes in rings around an open square. Four ways lead out between them. */
function ringSlots(front: number, random: RandomStream): Slot[] {
  const slots: Slot[] = [];
  for (let row = 0; row < 14; row += 1) {
    // The first ring looks at the square, the next stands back to back with it.
    const inward = row % 2 === 0;
    const r = 52 + Math.floor(row / 2) * 45 + (inward ? 0 : 16);
    const count = Math.floor((Math.PI * 2 * r) / 19.5);
    const loose = 0.04 + 0.03 * row;
    for (let i = 0; i < count; i += 1) {
      const turn = ((i + (row % 2) * 0.5) / count) * Math.PI * 2;
      const around = Math.atan2(Math.sin(turn), Math.cos(turn));
      // Ways out run between the quarters.
      const way = Math.abs(((around / (Math.PI / 2) + 4.5) % 1) - 0.5) * (Math.PI / 2) * r;
      const gap = random.chance(loose);
      if (way < 11 && row > 0) continue;
      if (row === 0 && Math.abs(around) < 0.42) continue;
      slots.push({
        ...place(front, around, r + random.between(-1, 1)),
        heading: front + around + (inward ? Math.PI : 0) + random.between(-0.04, 0.04),
        // The circle begins beside the school and closes toward the front.
        cost:
          Math.floor(row / 2) * 46 +
          (inward ? 0 : 16) +
          (Math.PI - Math.abs(around)) * 26 +
          (gap ? 150 : 0) +
          random.between(0, 14),
      });
    }
  }
  return slots;
}

/** Rows that follow the water's edge, as seen from the settlement's square. */
function strandSlots(front: number, probe: GroundProbe, random: RandomStream): Slot[] {
  const step = 20;
  const reach = 24;
  const raw: number[] = [];
  for (let i = -reach; i <= reach; i += 1) {
    let forward = -60;
    while (forward < 330) {
      const { x, z } = ahead(front, i * step, forward);
      if (probe(x, z).wet) break;
      forward += 8;
    }
    raw.push(forward);
  }
  // Homes keep to the long lines of the shore and leave out its small bays.
  const line = raw.map((_, i) => {
    let sum = 0;
    let weight = 0;
    for (let k = -4; k <= 4; k += 1) {
      const value = raw[clamp(i + k, 0, raw.length - 1)]!;
      sum += value * (5 - Math.abs(k));
      weight += 5 - Math.abs(k);
    }
    return Math.min(sum / weight, raw[i]! + 6, 250);
  });
  const shoreAt = (right: number): number => {
    const at = clamp(right / step + reach, 0, line.length - 1.001);
    const i = Math.floor(at);
    return line[i]! + (line[i + 1]! - line[i]!) * (at - i);
  };
  const slots: Slot[] = [];
  for (let row = 0; row < 12; row += 1) {
    // Pairs of rows share a street. Those nearest to the water look out over it.
    const inland = 32 + Math.floor(row / 2) * 62 + (row % 2) * 31;
    const back = row % 2 === 1 && row > 1;
    let right = -reach * step + (row % 2) * 9.5;
    while (right < reach * step) {
      const slope = clamp((shoreAt(right + 24) - shoreAt(right - 24)) / 48, -0.7, 0.7);
      const forward = shoreAt(right) - inland + random.between(-2.5, 2.5);
      const gap = random.chance(0.08 + 0.02 * row);
      if (!gap)
        slots.push({
          ...ahead(front, right, forward),
          heading: front - Math.atan(slope) + (back ? Math.PI : 0) + random.between(-0.05, 0.05),
          cost: Math.abs(right) * (0.72 - 0.02 * row) + row * 34 + random.between(0, 24),
        });
      // Closer together near the middle, and scattered toward both ends.
      right += (18.4 + 9 * smoothstep(90, 330, Math.abs(right))) * Math.hypot(1, slope * 0.5);
    }
  }
  return slots;
}

/**
 * Rows that bend around the center inside a sector, like terraces.
 * With `turned`, each thing faces outward; otherwise all face the same way.
 */
function fieldSlots(
  front: number,
  sector: number,
  spread: number,
  start: number,
  across: number,
  along: number,
  jitter: number,
  turned: boolean,
  random: RandomStream,
): Slot[] {
  const slots: Slot[] = [];
  for (let r = start; r < 2100; r += along) {
    const step = across / r;
    // Far out, nothing else needs the room.
    const half = Math.floor((spread * (1 + (r / 1100) ** 2)) / step);
    const lean = random.between(-0.5, 0.5) * step;
    for (let i = -half; i <= half; i += 1) {
      const angle = sector + i * step + lean + random.between(-jitter, jitter) / r;
      const at = place(front, angle, r + random.between(-jitter, jitter));
      slots.push({
        ...at,
        heading: turned ? front + angle + random.between(-0.05, 0.05) : front + sector,
        // Gaps keep rows from reading as a grid.
        cost:
          r * (1 + 0.12 * Math.abs(i * step)) +
          (random.chance(0.16) ? along * 2.2 : 0) +
          random.between(0, along * 0.5),
      });
    }
  }
  return slots;
}

function groundSlots(
  pattern: Pattern,
  front: number,
  probe: GroundProbe,
  key: string,
): Record<District, Slot[]> {
  const random = new RandomStream(key, 'slots');
  const sorted = (slots: Slot[]): Slot[] => slots.sort((a, b) => a.cost - b.cost);
  const behind = Math.PI;
  // Homes around a square need room on all sides.
  const round = pattern === 'ring';
  return {
    homes: sorted(homeSlots(pattern, front, probe, random)),
    works: sorted(fieldSlots(front, behind, 0.62, round ? 128 : 74, 37, 40, 5, true, random)),
    gardens: sorted(
      fieldSlots(front, behind + 1.22, 0.5, round ? 150 : 112, 29, 50, 1.5, true, random),
    ),
    panels: sorted(fieldSlots(front, behind - 1.2, 0.42, 190, 66, 78, 2, false, random)),
    reactors: sorted(fieldSlots(front, behind + 0.42, 0.25, 420, 70, 70, 10, true, random)),
    wells: sorted(fieldSlots(front, behind - 0.15, 0.95, 250, 84, 84, 20, true, random)),
    wind: sorted(fieldSlots(front, behind + 0.1, 1.2, 380, 95, 105, 24, false, random)),
  };
}

export function planSettlement(
  structures: readonly Structure[],
  probe: GroundProbe,
  /** Null where decks float in the air. */
  pattern: Pattern | null,
  front: number,
  key: string,
): SettlementPlan {
  return pattern === null
    ? planFloating(structures, front, key)
    : planOnGround(structures, probe, pattern, front, key);
}

/** Days that people need to clear a wreck away before they build in its place. */
const CLEARING_DAYS = 100;

function planOnGround(
  structures: readonly Structure[],
  probe: GroundProbe,
  pattern: Pattern,
  front: number,
  key: string,
): SettlementPlan {
  const slots = groundSlots(pattern, front, probe, key);
  const next: Record<District, number> = {
    homes: 0,
    works: 0,
    gardens: 0,
    panels: 0,
    reactors: 0,
    wells: 0,
    wind: 0,
  };
  const placements: Placement[] = [];
  const taken: { x: number; z: number; r: number }[] = [];
  const free = (x: number, z: number, r: number): boolean =>
    taken.every((other) => (other.x - x) ** 2 + (other.z - z) ** 2 > (other.r + r) ** 2);
  const put = (kind: ObjectKind, structure: number | null, slot: Slot, variant: number): void => {
    const model = objectModel(kind, variant);
    taken.push({ x: slot.x, z: slot.z, r: Math.hypot(model.width, model.depth) * 0.36 });
    placements.push({
      kind,
      variant,
      structure,
      x: slot.x,
      // The doorstep meets the ground. The back digs into a slope or stands on its footing.
      y: probe(
        slot.x + Math.sin(slot.heading) * model.depth * 0.4,
        slot.z + Math.cos(slot.heading) * model.depth * 0.4,
      ).y,
      z: slot.z,
      heading: slot.heading,
      scale: 1,
    });
  };

  const round = pattern === 'ring';
  const mast = round ? ahead(front, 27, -72) : place(front, 0.4, 7);
  put('mast', null, { ...mast, heading: front, cost: 0 }, 0);
  // Ships come down beside the homes, on the first side with solid ground.
  const landing =
    [1.02, 1.5, -1.35, 2.1, -1.9, 2.7]
      .map((angle) => place(front, angle, round ? 235 : 205))
      .find(({ x, z }) => !probe(x, z).steep) ?? place(front, 1.02, 205);
  const pad = { ...landing, heading: front, cost: 0 };
  put('landing-pad', null, pad, 0);
  put('landing-ship', null, pad, 0);
  // Nobody builds where a ship might come down.
  taken.push({ x: pad.x, z: pad.z, r: 62 });
  // The first school and the first clinic face the square. They are the heart of the place.
  const heart: Partial<Record<StructureKind, Slot>> = {
    school: { ...(round ? ahead(front, 0, -52) : ahead(front, -9, -33)), heading: front, cost: 0 },
    clinic: round
      ? { ...ahead(front, 44, -30), heading: front - 0.96, cost: 0 }
      : { ...ahead(front, 29, -20), heading: front - 0.9, cost: 0 },
  };
  for (const slot of Object.values(heart)) taken.push({ x: slot.x, z: slot.z, r: 16 });

  const used = new Set<Slot>();
  const fallen = new Map<StructureKind, { day: number; row: number }[]>();
  for (const structure of structures) {
    if (structure.kind === 'lifting-envelope') continue;
    const wrecks = fallen.get(structure.kind) ?? [];
    fallen.set(structure.kind, wrecks);
    const fell = structure.timeline.find((change) => change.status === 'ruined')?.day;
    const wreck = wrecks.findIndex(({ day }) => day <= structure.builtDay - CLEARING_DAYS);
    const own = heart[structure.kind];
    if (own) {
      delete heart[structure.kind];
      if (fell !== undefined) wrecks.push({ day: fell, row: placements.length });
      put(structure.kind, structure.id, own, structure.id);
      continue;
    }
    if (wreck >= 0) {
      const old = placements[wrecks.splice(wreck, 1)[0]!.row]!;
      old.until = structure.builtDay;
      if (fell !== undefined) wrecks.push({ day: fell, row: placements.length });
      const { x, y, z, heading } = old;
      placements.push({
        kind: structure.kind,
        variant: structure.id,
        structure: structure.id,
        x,
        y,
        z,
        heading,
        scale: 1,
      });
      continue;
    }
    const district = DISTRICTS[structure.kind];
    const model = objectModel(structure.kind, structure.id);
    const radius = Math.hypot(model.width, model.depth) * 0.36;
    const list = slots[district];
    let chosen: Slot | null = null;
    for (let i = next[district]; i < list.length; i += 1) {
      const slot = list[i]!;
      if (used.has(slot)) {
        if (i === next[district]) next[district] += 1;
        continue;
      }
      if (!free(slot.x, slot.z, radius)) continue;
      if (probe(slot.x, slot.z).steep) {
        used.add(slot);
        continue;
      }
      chosen = slot;
      break;
    }
    if (!chosen) continue;
    used.add(chosen);
    if (fell !== undefined) wrecks.push({ day: fell, row: placements.length });
    put(structure.kind, structure.id, chosen, structure.id);
  }
  const paths = planPaths(placements, key);
  scatterBoulders(placements, probe, free, key);
  return { placements, paths, front };
}

/** Leaves loose rock where nobody has cleared it away: more of it farther out. */
function scatterBoulders(
  placements: Placement[],
  probe: GroundProbe,
  free: (x: number, z: number, r: number) => boolean,
  key: string,
): void {
  const random = new RandomStream(key, 'boulders');
  for (let i = 0; i < 420; i += 1) {
    // Rocks lie in loose groups: one large piece with smaller ones around it.
    const r = 40 + 640 * Math.pow(random.uniform(), 0.8);
    const angle = random.between(0, Math.PI * 2);
    const pieces = random.integer(1, 4);
    let size = Math.min(6, random.logBetween(0.5, 2.6) * (0.7 + r / 450));
    let x = Math.sin(angle) * r;
    let z = Math.cos(angle) * r;
    for (let k = 0; k < pieces; k += 1) {
      if (free(x, z, size + 7) && !probe(x, z).wet) {
        placements.push({
          kind: 'boulder',
          variant: random.integer(0, 4),
          structure: null,
          x,
          y: probe(x, z).y - size * 0.12,
          z,
          heading: random.between(0, Math.PI * 2),
          scale: size,
        });
      }
      const turn = random.between(0, Math.PI * 2);
      x += Math.sin(turn) * size * 1.6;
      z += Math.cos(turn) * size * 1.6;
      size *= random.between(0.35, 0.7);
    }
  }
}

const DECK_RADIUS = 31;
/** Decks of one group lie this far apart, with a gangway in between. */
const DECK_SPACING = 85;
/** Groups keep their distance, so that no envelope ever touches another. */
const GROUP_SPACING = 226;

interface Deck {
  x: number;
  y: number;
  z: number;
  /** Direction away from the rest of its group. */
  outward: number;
  taken: { x: number; z: number; r: number }[];
}

/**
 * Places for decks: three moored together make a group, and each group rides at
 * its own height. The first deck looks ahead with nothing before it.
 */
function deckSpots(front: number, random: RandomStream): Omit<Deck, 'taken'>[] {
  const groups: { x: number; z: number; y: number; turn: number; r: number }[] = [];
  for (let row = 0; row < 5; row += 1)
    for (let i = -3; i <= 3; i += 1) {
      const first = row === 0 && i === 0;
      const stray = first ? 0 : 1;
      const right = (i + (row % 2) * 0.5) * GROUP_SPACING + stray * random.between(-12, 12);
      const behind = row * GROUP_SPACING * 0.866 + stray * random.between(-4, 30) + 34 * i * i;
      groups.push({
        ...ahead(front, right, -behind),
        y: stray * (random.between(-34, 26) + 13 * row),
        turn: stray * random.between(-0.7, 0.7),
        r: Math.hypot(right * 0.9, behind) + stray * random.between(0, 30),
      });
    }
  groups.sort((a, b) => a.r - b.r);
  return groups.flatMap((group) =>
    [0, 1, 2].map((k) => {
      const outward = front + group.turn + (k * Math.PI * 2) / 3;
      const at = place(outward, 0, DECK_SPACING / Math.sqrt(3));
      const lead = place(front, 0, DECK_SPACING / Math.sqrt(3));
      return { x: group.x + at.x - lead.x, y: group.y, z: group.z + at.z - lead.z, outward };
    }),
  );
}

/**
 * Decks that hang below their own envelopes. New ones join at the sides and
 * behind, so the first homes keep their open view.
 */
function planFloating(
  structures: readonly Structure[],
  front: number,
  key: string,
): SettlementPlan {
  const placements: Placement[] = [];
  const random = new RandomStream(key, 'decks');
  const decks: Deck[] = [];
  const spots = deckSpots(front, random);
  const addDeck = (): void => {
    const spot = spots[decks.length];
    if (!spot) return;
    const deck = { ...spot, taken: [] };
    // A gangway to every deck of the group that is already there.
    for (const other of decks.slice(decks.length - (decks.length % 3))) {
      placements.push({
        kind: 'gangway',
        variant: 0,
        structure: null,
        x: (deck.x + other.x) / 2,
        y: deck.y,
        z: (deck.z + other.z) / 2,
        heading: Math.atan2(deck.x - other.x, deck.z - other.z),
        scale: 1,
      });
    }
    decks.push(deck);
    placements.push({
      kind: 'platform',
      variant: 0,
      structure: null,
      x: deck.x,
      y: deck.y,
      z: deck.z,
      heading: deck.outward,
      scale: 1,
    });
  };
  addDeck();

  // Places on a deck, best first: homes at the rim look outward, the rest fills the middle.
  // They leave the two gangways free, which start at five twelfths of a turn from outward.
  const rim: { angle: number; r: number; turn: number }[] = [];
  for (let i = 0; i < 9; i += 1) {
    const angle = ((i % 2 === 0 ? 1 : -1) * Math.ceil(i / 2) * Math.PI * 2) / 9;
    rim.push({ angle, r: 24, turn: angle });
  }
  const inner: { angle: number; r: number; turn: number }[] = [];
  for (let i = -5; i <= 5; i += 1)
    for (let k = -5; k <= 5; k += 1) {
      const r = Math.hypot(i, k) * 5;
      if (r < 24) inner.push({ angle: Math.atan2(i, k), r, turn: Math.PI / 2 });
    }
  inner.sort((a, b) => a.r - b.r);

  const envelopes = structures.filter((s) => s.kind === 'lifting-envelope');
  for (const structure of structures) {
    // Thin panels cover the tops of the envelopes, so they need no deck.
    if (structure.kind === 'lifting-envelope' || structure.kind === 'solar-field') continue;
    const model = objectModel(structure.kind, structure.id);
    const radius = Math.hypot(model.width, model.depth) * 0.33;
    const list = structure.kind === 'house' ? rim : inner;
    let done = false;
    for (let d = 0; !done && d < spots.length; d += 1) {
      if (d === decks.length) addDeck();
      const deck = decks[d];
      if (!deck) break;
      for (const { angle, r, turn } of list) {
        if (r + Math.min(model.width, model.depth) * 0.4 > DECK_RADIUS + 1) continue;
        const slot = place(deck.outward, angle, r);
        const clear = deck.taken.every(
          (other) => (other.x - slot.x) ** 2 + (other.z - slot.z) ** 2 > (other.r + radius) ** 2,
        );
        if (!clear) continue;
        deck.taken.push({ x: slot.x, z: slot.z, r: radius });
        placements.push({
          kind: structure.kind,
          variant: structure.id,
          structure: structure.id,
          x: deck.x + slot.x,
          y: deck.y,
          z: deck.z + slot.z,
          heading: deck.outward + turn,
          scale: 1,
        });
        done = true;
        break;
      }
    }
  }
  // One large envelope over every deck, then two smaller ones beside it. No two are the same size.
  const sizes = decks.map(() => random.between(0.84, 1.08));
  let index = 0;
  for (const [side, scale] of [
    [0, 1],
    [-1.6, 0.46],
    [1.6, 0.56],
  ] as const) {
    for (const [d, deck] of decks.entries()) {
      const structure = envelopes[index];
      index += 1;
      if (!structure && side !== 0) continue;
      const at = side === 0 ? { x: 0, z: 0 } : place(deck.outward, side, 34);
      placements.push({
        kind: 'lifting-envelope',
        variant: 0,
        structure: structure ? structure.id : null,
        x: deck.x + at.x,
        y: deck.y,
        z: deck.z + at.z,
        heading: deck.outward,
        scale: scale * sizes[d]!,
      });
    }
  }
  return { placements, paths: [], front };
}
