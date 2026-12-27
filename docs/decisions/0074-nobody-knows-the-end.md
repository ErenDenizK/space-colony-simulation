# 0074: Nobody knows the end beforehand

- **Status:** accepted. The large page does not follow it yet.
- **Date:** 2026-12-27

## Context

The large page computes a colony up to its last day and then plays it back (`src/app/worker.ts`). The shared colony and the small window compute only up to today. Eren wants an experiment that is lived while it is seen. He also doubts whether computing a century first is right, and asks us not to throw away what can honestly be known beforehand. What matters to him is that curiosity stays alive. He left the technical side of this to the lead.

Two questions hide in one:

- **Is the course fixed by its beginning?** Yes. The same planet, crew, luck, and interventions always give the same course. An experiment needs that. Without it, nobody could change one thing, keep the rest, and see what the change did.
- **Does anybody know the course before it has happened?** That is a choice of ours, and here the answer should be no.

## Decision

A colony is computed up to the present moment of whoever watches it, and no further. Neither the page nor its parts can ask how it goes on.

- **Fast years are lived fast.** They are real steps, computed as they pass.
- **There is no jump to the end.** One can let years pass and stop at whatever matters.
- **What can be known is said.** Tides, seasons, the date of a ship, how long the stores last at today's use, and when a machine is worn out follow from laws and counting. People in a colony would work them out too, so the page may show them, each with what it rests on.
- **What cannot be known is not hinted at.** That is the next storm beyond its first signs, an illness, an accident, and the end.
- **Chances come from other colonies.** "Eight of twenty lived here for sixty years" is counted from colonies with other luck. The visitor's own luck is never among them, because then the page would know the answer.
- **"What if" reaches up to today.** Both courses are computed to the same day and go on together from there.

## Reasons

- **It costs nothing.** On 27 December we ran eight colonies on four presets both ways. Living step by step gave exactly the same state as computing everything at once. A step of ten days took 0.2 to 1.6 ms on average and 50 ms at worst, on a busy machine. We have not measured it in a browser.
- **The rules already work this way.** The luck of a day is looked up in the step of that day. No step waits for a later one, as the comparison above shows.
- **A page that knows the end gives it away.** The length of a time bar, a list that is already full, or a story told toward its end all do, even if no sentence says it.

## Consequences

- The large page asks its worker for the next steps and not for a whole life. Its time bar ends today.
- The report about an end is written when the colony ends.
- What reads the finished century today has to be found and changed: the story, the beats, the time bar, and the comparison. Nobody has listed all of it yet.
- Some records know their own end from the first day, such as a storm with its `endDay`. The page must not tell it before.
- The record keeps how strong a storm, a quake, and a flare was, and where a new field of water lies (rules 20). A past that nobody wrote down would have to be computed again, with rules that may be gone by then.
- A colony that lives on for weeks has to survive new rules. The shared colony already does, with checkpoints, and one's own colony takes the same way.

## Where the log knows too much

Found on the same day by reading the rules. Each of these told what nobody in the town can know at that moment. **All three are repaired since rules 20,** and `test/core/what-the-log-knows.test.ts` guards them:

- **A storm was called great on its first day** because it would last long. That was so for 10 of 24 great storms on Mars. Now its strength is told at once, and its length when it is over.
- **The first storm and the first quake already came with their true rate** ("about once in 4 years here"). Whoever has seen one knows of one. Now the town says what it has counted.
- **A disease of the crops was told with its whole loss on its first day,** while the picture lets it spread. Now it is told with the new beds what the last harvest lost, and that it was worse than the time before only when that harvest is in. The readings of the large page follow the log: until then, they say since when the plants are sick, and not how much it will cost.

**One thing is still known too early, but not told.** A council that has seen a storm of more than 110 days wants power without sun, and it wants it from the first day of that storm. To wait until the days are over would be right. It would also change the course of old colonies on Mars, so it has to come with a change that does so anyway.

A log that repeats itself hides what is new. On Maren, 85 of 91 quakes told in 180 years repeated an earlier sentence, and ten were stronger than any before. So a blow of a known kind is news when it is the hardest so far. No rule does that yet. The record now keeps the strengths that it needs.
