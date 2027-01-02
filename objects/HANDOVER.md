# Homes and bodies for the page

State of 2026-12-26, 03:30 UTC. Nothing is running, and nobody works here until Eren writes.

| Part                                                                     | State                                                                                        |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| Houses that grow, doors, the child's body                                | done, seen in the page on four worlds                                                        |
| Second version of halls, plants, masts, racks, homes                     | done, seen in the lab only                                                                   |
| How buildings come to stand                                              | done in the lab; the page does not show it yet, and additions to houses have no plan         |
| Town at sea, second version                                              | done, seen in a trial page of older date; not reviewed again, not wired into the newest page |
| People asleep, ill, at a bedside, silent, child                          | done in the lab; not reviewed blind, not in the page                                         |
| What hangs under a deck, lamps at night, the drill rig on the frozen sea | not begun                                                                                    |

Six tests fail on purpose until `handover/page.patch` is applied: they need the child in the page's list of figures.

What the page needs to know to use what was made here. Nothing in `objects/` places anything: the page decides where a home stands and where a person goes.

## Which home a house is

`src/homes/plan.ts` decides from five values of the world, the order of building, and whether those it was built for were born here. It has no imports.

```ts
const plan = planHome(
  { gravity, outsideBar, kelvin, milliSievertPerYear, floats, icy, dry },
  { number, crew, bornHere: builtFor(house, state.people) ?? 0 },
);
// 'crate' is the house that came in the hold. For all others:
if (plan.way !== 'crate') homeId({ ...plan, way: plan.way }, number);
```

| Rule, in this order                                  | Home     | Seen on              |
| ---------------------------------------------------- | -------- | -------------------- |
| The first fifth of the crew                          | `crate`  | every world          |
| The town floats                                      | `hull`   | Venus                |
| The air outside pushes with 0.25 bar or more         | `eaves`  | TRAPPIST-1e          |
| Water is scarce, or born here below strong radiation | `strata` | the moon, later Mars |
| Everything else                                      | `coil`   | Mars, frozen worlds  |

Those who landed and those who were born here build each of the four in a different way. Weight, ice, and deep cold change the walls. All 126 versions come from `homeVersions()`.

`recipes/home-*.ts` makes them. Each needs one file of one line next to the other recipes:

```ts
export { recipes } from '../../../../objects/recipes/home-coil';
```

The description comes with the recipe: lamps, windows, stands for people, and the door. The first hull homes have stairs that lead aside, so they have no door that people can walk through straight ahead.

A description may have a `far` part. The wound homes carry a second wall without coils, because coils thinner than a pixel flicker. The page draws it for coarse levels once its tool reads `far`. Until then `skip` leaves the second wall out, and nothing breaks.

## How the houses from the ship grow

People add to a house in the hours that work leaves them, so a house shows the years that people lived in it, not the date. Five people reach the first stage after about 4 years and the second after about 15. An empty house stays as it came.

`recipes/grown-crate.ts` makes 48 additions: four kinds of world, two stages, six houses. An addition stands at the same place, heading, and scale as its house, and it has no lamps and no rooms. The page needs a kind of scenery for it with these two days:

```ts
const [first, second] = grownOn(house, state.people, state.clock.day);
grownId(grownWorld(world), 1, crate); // from `first` until `second`
grownId(grownWorld(world), 2, crate); // from `second` on
```

`crate` is the number in `house-0` to `house-5`. A house that falls or is taken apart has to take its addition with it.

## Doors

`describeHome().door` is a `HomeDoorway`: the threshold, the ends of the floor, the height of a sill, how far in, and the motion `door`. The house from the ship and the greenhouse have a lock. Its inner door is the motion `inner`, and it opens once the outer one is shut. A home whose stairs lead aside has no doorway. `handover/page.patch` makes the page follow.

## How something is built

`makingOf(built, planFor(id, built))` gives every corner two values, and a shader turns one number, `work`, from 0 to 1 into any moment of the building. Nothing is cut out and nothing is transparent. `src/kit/MAKING.md` explains it.

- Every object works. Without a plan of its own, `makingOf` finds an order by itself.
- About twenty have a plan: house, greenhouse, the homes with coils, layers, eaves, and tanks, the halls, plants, masts, racks, and the pad. `src/making/` holds those that are framed and raised. The others sit next to their object.
- The additions to the ship's houses use the default order for now.
- `handover/making.md` lists what the page needs, how many temporary triangles each building has, and what is still weak.

## The town at sea

`skiff`, `weed-rack`, `lantern-mast`, `raft-link`, `raft-edge`, `raft-stand`, and `breakwater`. This is their second version, after a review. `handover/sea.md` has origins, versions, and what the page needs.

## People at home

`recipes/resident.ts` sculpts the figures of `src/objects/resident/` on 31 bones. Number 20 is a small child that reads on a seat too high for its feet:

```ts
import { residents } from '../../../../objects/recipes/resident';
import { FINISH } from '../../../../src/view/objects/model.ts';
export const recipes = residents(FINISH);
```

A `Household` poses everybody in one room. It keeps nothing between two frames, so any moment can be drawn again.

```ts
const home = new Household(
  { seed: house, world, celsius: celsiusAtHome(powerShare), eye: [0, 1.6, 6] },
  people.map(({ version, self, at, heading, scale }) => ({
    figure: sitterOf(version).life,
    ...{ self, at, heading, scale },
  })),
);
home.bones(who, seconds, numbers); // then MOTIONS.pose(place, model.joints, numbers)
```

- `at` and `heading` are those of the stand, and `scale` that of the placement. `eye`, `world.windHeading`, and `at` are in the space of the house.
- `self` comes from the record of the person, `tired` from `tiredness(health, foodDays, laborCoverage, shiftDone)`.
- Those who sit get up now and then and stand about 0.2 m in front of their seat. With `tableMeters` they stay seated, and with `restless` below 1 they get up less often.
- One pose costs 26 to 52 microseconds here, on a busy machine without a graphics card.
- In hard times people touch each other if they stand 0.55 to 0.7 m apart.
- `act` lets somebody sleep, lie ill, sit at a bedside, sit at a table without a word, or be a child against a grown person or on the floor. `handover/people.md` has the places and which record each comes from. `cot` and `cover-0` to `cover-3` are the bed and its blankets.

## People outside

`src/body/walk.ts` moves the walker of 27 joints. Nobody chooses a style: weight, air, wind, footing, age, years here, tiredness, and the suit decide.

A child has a body of its own. `outlineOf(self, gravity)` names the version of the walker and its scale.

- `treadOf(self, world)` is two steps in place, for people that the page moves. Move them by `meters` in `seconds`, and their feet stand still.
- `waitOf(self, world, rests)` is a loop for those who wait, or who catch their breath.
- `journeyOf(self, world, line)` walks a whole way, with turns, stops, and gusts.
- `canStand(self, world)` says whether the wind is too strong to be outside.
