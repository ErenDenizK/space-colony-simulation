# 0028: One entry for each kind of thing

- **Status:** proposed
- **Date:** 2026-12-25

## Context

An agent that did not know the project added a world, a structure, an event, and a system with the documents as its only help. The world needed no code. The structure touched eleven files, and six of them said nothing when they were forgotten: nobody would have built it, it would have drawn no power, and nobody would have been inside when it burned. What the page knows about events was spread over seven lists in four files.

## Decision

- **A kind of structure has one entry**, in `STRUCTURE_TYPES`. It says what the thing costs, how many the council wants, what it draws and when it goes dark, how much air it holds, who is inside, what holds it up, when a sinking town cuts it loose, where it stands, and what the report says of it. Systems and picture read the entry instead of keeping lists of names.
- **A kind of event has one entry**, in `EVENT_TYPES`. It says what the page, the report, and the questions have to know. What happens stays code in a system, because a rule written as data is only code in a worse language.
- **The compiler asks, and then the tests.** Every field is demanded, also where the answer is "none". `structures.test.ts` finds a structure that nobody wants, that draws nothing, or that does nothing, and names the file to change.
- **No plugins, no registry, and for now no validated files.** One record per thing is enough to find what is missing. The brief asks for files, so this departs from it, and Eren decides. See [below](#what-the-brief-asks-and-what-we-have).
- **The object stays in `CATALOG`** in the picture and not in the entry. The core must not know the names of drawings, and one kind may look different from world to world. The compiler asks for it as well.
- **A system that remembers puts it into the state.** The compiler already asks for the first value, so this needed only a sentence in the documents.

The first step changed no colony: 106 runs on 76 worlds gave the same state, report, and news to the last bit. A second step, in a commit of its own, changes results a little. A shrinking town now keeps as many clinics, schools, and foundries as the council would want for so few people, and one that runs out of nitrogen closes halls in the same order in which a sinking one cuts them loose. Before, the first had numbers of its own, in which a new structure would have been missing, and the second an order of its own. In 96 pairs of runs, two colonies had other numbers and none another kind of end.

## What the brief asks, and what we have

The [brief](../brief.md) says: "Worlds, structures, and events must need no change to core code. A system must need only its own module and its registration." It also wants worlds, structures, technologies, and event rules as "versioned, validated files". **This part of the proof is not met.** A world needs only data. A structure and an event need one entry and the rule that gives them an effect, and both are core code. A system that remembers something also needs a place in the state, and a step for the shared colony. The entries are records that the compiler checks, not files.

**What it would take** is a description of effects as data, checked when it is read. From reading the rules, it could hold two kinds of structure and one kind of event:

- Works that turn one store into another with power, hands, and wear. Five of the sixteen kinds are of this sort: water plant, oxygen plant, foundry, workshop, and electronics works.
- Generators, five more kinds. Each has a formula of its own today, so the data would have to name what it depends on.
- Blows that come at a rate, have a strength, and break structures by their weakness. A quake is one, and a part of a flare.

Houses, greenhouses, batteries, clinics, schools, and the envelopes that carry a floating town would stay code, and so would storms, doses, illness, and fire. Each of them touches rules that nothing else shares.

**The price** is a small language of our own. Today's rules would either be rewritten in it, which risks every result, or stand beside it, which gives two ways to do one thing. Causes would need sentences with gaps in them. A new sort of effect would still need code. Nobody has tried this, so it is a judgment and not a measurement.

**The brief stays as it is until Eren decides.** If he prefers today's way, this wording would be true:

> **Content is data.** Each world, each kind of structure, and each kind of event has one entry in a record, checked by the compiler and by tests. The generator emits worlds in the same format. What a structure or an event does is a rule in a system.

> A world must need only data. A structure and an event must need one entry and the rule that gives them an effect. A system must need only its own module, its registration, and a place in the state for what it remembers. The compiler or a test must name whatever is missing.

## What came in from the drill, and what did not

The measure was whether a visitor sees it, whether it follows from physics, and whether it changes how a colony ends. Nothing came in.

- **The burst main stays out.** Its physics is right: water takes 9% more room as ice, and a main freezes when the power fails. But in 96 pairs of runs with the same luck, with and without it, 31 colonies had a burst, and none of them met another kind of end. In 20 of the 31, exactly as many people died. In the others it was between 30 fewer and 40 more, in both directions, as with any small change of luck. A trial in which the burst stopped every water plant changed no ending either, in 29 pairs, 8 of them with a burst. The council keeps water for 120 days, which would explain it. In the picture, a hall would only stand dark until it is repaired.
- **Dust in the lungs stays out.** Its numbers are invented, nobody sees it in the picture, and its effect was no larger than chance.
- **The Moon's south pole stays out for now.** Two things make that place: ridges where the sun almost never sets, and the Earth over the horizon. The model has a rule for neither. It would give the town a night of 15 days, an empty sky, and a ship every 12 years, because ships fly between two orbits around the sun. Both rules are worth having, and other worlds would use them.
- **The common hall stays out.** It looked like a second school.

## Consequences

- A new structure needs its name, its entry, an object, and the rule that gives it an effect. [Adding something](../architecture.md#adding-something) says how.
- An entry has 25 fields. That is long, but each is a question that somebody has to answer anyway.
- A few lists of kinds remain in the picture: `UNITS`, `WORKPLACES`, and what gets no paths or no soil against its walls. Forgetting them makes a thing look plain and breaks nothing.
