# 0037: What a visitor can send into a colony

- **Status:** accepted. Which commands stay is open until the measurement is in.
- **Date:** 2026-12-26

## Context

The brief promises that a visitor can send a ship, start a storm, or break a machine. The first try was two buttons, and in 95 colonies neither changed the end of any ([decision 0008](0008-what-if.md)). "What if" took their place, but it only asks about what the record already holds.

Stepping in exists to understand why a colony holds on or perishes. It is not a game of disasters.

## Decision

- **A visitor points at a thing, and the thing has its own few commands.** The things are the sky, the star, the ground, the landing pad, the people, and every building.
- **Only what reaches a colony from outside, or simply happens to it, is a command.** What its people decide stays theirs. A mode in which a visitor decides for them can come later: it would add its own entries to the experiment and take nothing away from these.
- **A command is a question of "What if" with a button.** `commandsAt` in `src/core/colony/commands.ts` returns questions, so two futures, twenty lucks, the report, and the address work as they do for any other.
- **Each goes through the rules of chance.** Only the roll of the dice is replaced. A storm that somebody sends is a storm in the log, in the picture, and in the report.
- **What a visitor sends is as strong as few of its kind.** Chance alone brings such a storm, flare, or quake once in 34 to 73 times. The old buttons sent an average storm and broke any machine, and an average blow is what a town is built for.
- **Nobody can change the shared colony.** It offers no commands, and a stored state with one in it can be neither written nor read.

## The commands

`thing` is what `commandsAt` is asked about. Every command needs somebody alive. The day is any day before the last step of the run.

| Thing | Button | Can be given | In the log | Later entries that name it |
|---|---|---|---|---|
| `'sky'` | Send a great storm | where storms blow and take light or work, and none is blowing | "A great dust storm rises and hides the sky." | the lack of power, what the wind breaks, the end of the storm |
| `'star'` | Let it flare | where a great flare is felt on the ground | "The star flares, and currents in the cables burn out 4 machines." | each machine that burns out, each death from the rays |
| `'ground'` | Shake the ground | on solid ground | "A violent quake shakes the settlement, and 9 buildings crack." | each crack |
| `'people'` | Send an illness that no medicine stops | from 8 people, while no other illness goes around | "A sleeping sickness spreads, of a kind that nobody here has ever seen." | each death, the end of the illness |
| `'pad'` | Send a ship with N people | always; N is a quarter of the town, 6 at least | "A ship lands with 17 people and nothing else." | houses, greenhouses, wells, and oxygen plants for them |
| `'pad'` | Send a ship with 40 tonnes of spare parts | always | "A ship lands with 40 tonnes of spare parts and electronics." | what could not have been built without it |
| `'pad'` | Send a ship with 2 reactors | always | "A ship lands with 2 reactors." | the reactor that is set up |
| `'pad'` | Take the next ship away | while ships come | "The next ship burns at home before it can leave.", or "The ship that is on its way falls silent. It will never land." | what the town then lacks |
| `'pad'` | Let no ship come again | while ships come | "The program ends. No more ships will come." | what the town then lacks |
| a number | Break it | a machine that works | "Something inside greenhouse 1 snaps." | its repair, and what went dark |
| a number | Tear a wall open | a building with air that works, where air rushes out | "A wall tears open. All the air of House 1 is lost." | each death, the repair |
| a number | Let a stone from the sky hit it | where the air is too thin to burn up small stones | "A meteorite destroys House 1." | each death, the new building |

The words in the log depend on the world: at sea, a storm raises waves. Where the planet makes a command impossible, an address that asks for it changes nothing: the core checks that part again.

## Reasons for the details

- **Two futures share everything up to the command.** A test compares the log before it, entry by entry.
- **An entry of a visitor begins with "You changed this."** `isYours` in `events.ts` finds it by that cause. The first cause of the report can then be the visitor, which is the truth.
- **A machine that is replaced is no command.** "What if they had replaced it?" stays with the entry that tells of the breakdown. As an order it was a cause of nothing: no later entry could name a machine that did not break.
- **A colony without a visitor lives on as before.** The rules stay at 18, and the stored fingerprints of the shared colony did not move.
