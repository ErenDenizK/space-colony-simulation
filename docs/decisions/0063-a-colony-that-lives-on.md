# 0063: A colony lives on while its owner is away

- **Status:** agreed with Eren on 2026-12-26. He asked not to take the numbers as exact.
- **Changes:** the pace of [0027](0027-the-shared-colony.md), and the opening film of a century as the main way to watch

## Context

A visitor could see a hundred years in a minute. That shows how a colony ends, but nobody grows attached to it. Eren described something else: an ant farm on the desk, with a camera beside it. The colony digs, builds, and gets into trouble by itself. He looks up from his work now and then, or comes back after a night, and wants to know what happened, how people took it, and why.

He is the one who does the experiment, not a player. Trying the next one quickly is not the aim, but it stays one key away.

## Decision

**Two clocks.** The clock of the colony follows real time and never waits for anybody. The clock of the visitor is free: they watch live, look at an earlier moment, or let days pass quickly.

- At the beginning, one real hour is about one week of the colony. Faster choices exist for whoever wants them.
- The base pace grows with the number of people. A town of thousands may live a year in an hour.
- The colony slows down after something important has happened, so that a repair or an illness can be followed. How long depends on how much the event means for this town, and not on its kind: a death among 24 is not a death among 3,000.
- It never slows down before an event. That would tell what is coming, and the film of a century does it today (`paceAt` in `src/app/beats.ts`).

**The past stays as it was.** Whoever steps into a moment that is over opens a second colony from there. The first one goes on.

**The record is the camera.** No video is kept. A moment is drawn again from the record, by the same scene, from a few places that were chosen with care. The same places serve the film that makes two days pass in seconds. On return, a visitor gets a short account of what happened, may look at one moment again, or goes straight to now.

**Record first.** A picture can be added later, a past that nobody wrote down cannot. From now on, the record says who did what, where, and when. Other eyes, more commands, or a mode in which one decides for the colony can read the same record later. Only the places where they attach are built now.

**Three scales in the telling.** Among the founders, everybody has a name and a job. In a settlement, one hears of families and teams. In a town, one hears of neighborhoods and professions, and of a few people one knows. In the computation, everybody stays a person.

**No cut through the houses.** People at home are seen through their windows.

## What stands in the way

- The rules move in steps of ten days. At one week an hour, a step takes more than an hour, and nothing happens in between.
- Repairs belong to a pool of labor. Nobody in the record repaired anything, so nobody can be missed.
- A trial with steps of one day showed that the first years stay the same: 120 of 120 colonies on four worlds were alive after five years, against 119 with ten days, with nearly the same number of people. About 30 constants meant "in one step" and had to be changed.
- Over a century, the same trial drifted away: none of 20 colonies on Maren were left, against 11. Nobody knows why yet. So a colony may live by days while it is small and by ten days once it is large. The change from one to the other is the riskiest part.
- The daily life itself has to be written. Shorter steps alone did not make the log richer.

## Consequences

- `COLONY_DAYS_PER_DAY` in `src/core/shared.ts` is one number for everybody. A colony of one's own needs a pace that changes, and the page has to compute the same day from it on every visit.
- A day of the colony lasts a few minutes at one week an hour, and seconds in a large town. The sky must not flicker, so light keeps a calm clock of its own once days get too short.
- The page has to stay open for hours without heating the computer. That matters more than the number of pictures a second while the eye moves.
- The shared colony, the film of a century, two futures side by side, and large towns stay. They are the later part of the same thing, or its laboratory.
