# 0028: One entry for each kind of thing

- **Status:** proposed
- **Date:** 2026-12-25

## Context

An agent that did not know the project added a world, a structure, an event, and a system with the documents as its only help. The world needed no code. The structure touched eleven files, and six of them said nothing when they were forgotten: nobody would have built it, it would have drawn no power, and nobody would have been inside when it burned. What the page knows about events was spread over seven lists in four files.

## Decision

- **A kind of structure has one entry**, in `STRUCTURE_TYPES`. It says what the thing costs, how many the council wants, what it draws and when it goes dark, how much air it holds, who is inside, what holds it up, when a sinking town cuts it loose, where it stands, and what the report says of it. Systems and picture read the entry instead of keeping lists of names.
- **A kind of event has one entry**, in `EVENT_TYPES`. It says what the page, the report, and the questions have to know. What happens stays code in a system, because a rule written as data is only code in a worse language.
- **The compiler asks, and then the tests.** Every field is demanded, also where the answer is "none". `structures.test.ts` finds a structure that nobody wants, that draws nothing, or that does nothing, and names the file to change.
- **No plugins, no registry, no validated files.** One record per thing is enough.
- **The object stays in `CATALOG`** in the picture and not in the entry. The core must not know the names of drawings, and one kind may look different from world to world. The compiler asks for it as well.
- **A system that remembers puts it into the state.** The compiler already asks for the first value, so this needed only a sentence in the documents.

This changed no colony: 106 runs on 76 worlds gave the same state, report, and news to the last bit.

## What came in from the drill, and what did not

The measure was whether a visitor sees it, whether it follows from physics, and whether it changes how a colony ends. Nothing came in.

- **The burst main stays out.** Its physics is right: water takes 9% more room as ice, and a main freezes when the power fails. But in 96 pairs of runs with the same luck, with and without it, 31 colonies had a burst and none of them ended differently, and in 16 of the 31 not one more or fewer person died. A trial in which the burst stopped every water plant changed no ending either, in 29 pairs, 8 of them with a burst. The council keeps water for 120 days, which would explain it. In the picture, a hall would only stand dark until it is repaired.
- **Dust in the lungs stays out.** Its numbers are invented, nobody sees it in the picture, and its effect was no larger than chance.
- **The Moon's south pole stays out for now.** Two things make that place: ridges where the sun almost never sets, and the Earth over the horizon. The model has a rule for neither. It would give the town a night of 15 days, an empty sky, and a ship every 12 years, because ships fly between two orbits around the sun. Both rules are worth having, and other worlds would use them.
- **The common hall stays out.** It looked like a second school.

## Consequences

- A new structure needs its name, its entry, an object, and the rule that gives it an effect. [Adding something](../architecture.md#adding-something) says how.
- An entry has 25 fields. That is long, but each is a question that somebody has to answer anyway.
- A few lists of kinds remain in the picture: `UNITS`, `WORKPLACES`, and what gets no paths or no soil against its walls. Forgetting them makes a thing look plain and breaks nothing.
