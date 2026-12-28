# 0083: A cause is tried, not only told

- **Status:** proposed, on the branch `trial/cause`
- **Date:** 2026-12-28

## Context

The report about an ended colony follows a trail back from the end: each event names what brought it about. That says what came before what. It does not say what made the difference, because the town might have ended without it as well. On Venus with luck 1, the trail leads to reactors that burn their last fuel in year 14. But 17 of 20 such towns live on until the money for the ships ends in year 5, and none of 20 does after that.

An experiment that repeats exactly can answer the real question. Take one thing out of the past, keep the rest, and let the town live again.

## Decision

- **An intervention of the kind `undo` takes one event out of the past.** What chance brings does not come. What wore out or ran short is given back once, and is called a gift, because it adds something that nobody had.
- **From that day on, the town lives many times with other luck,** as often with the event as without it. Both lives of a pair share their luck.
- **"Living on" means to last ten years longer than the town really did.** An event decides when it takes away at least 30 of 100 lives and the doubt leaves at least 10.
- **The doubt is always said.** The interval is that of Agresti and Min for pairs. It is wider while the search still looks after every pair, because whoever looks often enough finds something. Every settled answer rests on at least 20 pairs. Below that, the answer is "Nobody can tell yet", with the most that it may have cost.
- **"When was it lost?" and "What could have saved them?" are two questions.** The first is answered by the day on which the chance falls, the second by taking something out. A vote to go home can be the last thing that could have saved a town, and yet not what brought it down.
- **The trail stays.** It tells how the end came about, and that is true. The page may only no longer say that its first step is the reason.

## What was measured

Ended colonies of 7 presets and 28 generated planets, with five lucks each, in a random order. Those that take longer than 0.8 seconds to compute were left out, 14 of 101. "Decides" here means at least 30 of 100 lives and a sign test below 0.05.

| | |
|---|---|
| The first cause that the report names decides, of 31 colonies | 10 |
| Something that was tried decides | 12 |
| Lost from the day of the landing on: 3 of 20 such towns or fewer last ten years longer | 16 |
| A random event of the same time decides, in two studies of 33 and 31 | 0 and 1, and that one was the death of the last people |

- **The trail is a poor judge.** Two of three times, taking out its first step does not save the town. One town on planet 22 lost its fate when the money for the ships ended in year 5, and lived for 37 more years. The report blames a breakdown in year 35.
- **Half of the ends are decided at the landing,** by the planet and by what the ship brought.

`node tools/causes.ts kinds` takes the heaviest event of each kind out of 27 towns and counts who is still there ten years later, in five pairs each:

| Kind | Towns | Decided | Lives in 100 that it costs |
|---|---|---|---|
| A vote to go home | 4 | 3 | 55 |
| The end of the ships | 8 | 2 | 13 |
| People going home | 12 | 2 | 10 |
| Quakes | 16 | 0 | 5 |
| Storms | 18 | 1 | 3 |
| Deaths | 27 | 1 | 3 |
| Outbreaks | 22 | 0 | 3 |
| Breakdowns, elections, blights, flares | 27, 24, 20, 12 | 0 | 0 |

So a rule for elections, blights, or flares is told and hardly ever felt. There are exceptions: among 18 ends that were tried with 100 pairs each, two were decided by a blight that led to hunger and to a vote to go home, on planet 26 around year 63 and on planet 18 around year 83. They cost 95 and 92 of 100 lives. The usual one changes nothing, which does not make it worthless. Other lucks and larger crews may show more.

## Consequences

- Old experiments replay exactly as before: 22 colonies on 22 worlds over 60 years had the same state, byte for byte. `RULES_VERSION` stays.
- A new kind of event needs a case in `undoingOf()`, or nobody can take it out.
- Whoever adds a rule runs `node tools/causes.ts kinds` before and after.
- The page asks only about towns that have ended, so [decision 0074](0074-nobody-knows-the-end.md) holds. The shared colony offers no doubt, because its luck is nobody's to try.

## What was not tested

- Nobody has seen the buttons and answers on the page. They work in tests that stand in for a page.
- No browser and no fast machine has timed the search.
