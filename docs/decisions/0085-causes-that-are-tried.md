# 0085: A cause is tried, not only told

- **Status:** proposed
- **Date:** 2026-12-28

## Context

The report about an ended colony follows a trail back from the end: each event names what brought it about. That says what came before what. It does not say what made the difference, because the town might have ended without it as well. On Venus with luck 1, the trail leads to reactors that burn their last fuel in year 14. But 17 of 20 such towns live on until the money for the ships ends in year 5, and none of 20 does after that.

An experiment that repeats exactly can answer the real question. Take one thing out of the past, keep the rest, and let the town live again.

## Decision

- **An intervention of the kind `undo` takes one event out of the past.** What chance brings does not come. What wore out or ran short is given back once, and is called a gift, because it adds something that nobody had.
- **What a visitor did is a cause like any other.** A life that begins on a day knows the deeds up to that day and none that came later. Otherwise every second life would hold the deed, and whoever ended the ships in year 4 would read that the town was lost on the day it landed. Such a trial leaves the deed out: "Without what you did, 19 did."
- **From that day on, the town lives many times with other luck,** as often with the event as without it. Both lives of a pair share their luck.
- **"Living on" means to last ten years longer than the town really did.** An event decides when it takes away at least 30 of 100 lives and the doubt leaves at least 10.
- **The doubt decides what is said, and stays out of the words.** The interval is that of Agresti and Min for pairs. The search looks after 8, 20, 40, and 100 pairs, and the interval is wider at every look but the last, because whoever looks often enough finds something. Every number that the page says rests on at least 20 pairs, and the page stops at 40. What is still open then is called "Too close to call".
- **"When was it lost?" and "What could have saved them?" are two questions.** The first is answered by the day on which the chance falls, the second by taking something out. A vote to go home can be the last thing that could have saved a town, and yet not what brought it down.
- **The trail stays.** It tells how the end came about, and that is true. The page no longer says that its first step is the reason, or that a trouble was the last push.

## On the page

- After an end, the story opens with "Nobody knows yet why Kestrel ended." and one large question, "What decided it?". The answer replaces that sentence once the search is over, and not before, because a few more lives can still turn it.
- **An answer counts towns:** "Three of 20 such towns held on. Without the lung fever, 18 did." It says no share, no range, and no time. Below, each town is a dot at the year of its end.
- **Whatever changed nothing gets an answer worth reading:** what ended the other lives, and how long the town went on living after it was lost.
- Every step of the trail that can be taken out has its own question. The one that most often decided an end is marked, and only if it promises anything. After an answer that changed nothing, the page offers a better question.
- **The search first asks whether the town was lost at the landing.** If at most three of 20 such towns hold on, it tries other landings and stops. A town that lived for less than 25 years is then called lost on the day it landed. Of an older one the page says that few towns like it last much longer, because nobody believes the other sentence after 54 years and 338 people. Otherwise it looks for the days on which the chance falls, and takes out what came then.
- **Lives are lived in groups,** and the search decides only between them. So the answer is the same with one worker or six, and whatever was asked before. Questions about single steps share their lives with the open search, and nothing else. Two cores stay free. Nobody works while the story is closed or the page hidden.

## What was measured

Ended colonies of 7 presets and 28 generated planets, with five lucks each, in a random order. Those that take longer than 0.8 seconds to compute were left out, 14 of 101. "Decides" here means at least 30 of 100 lives and a sign test below 0.05.

| | |
|---|---|
| The first cause that the report names decides, of 31 colonies | 10 |
| Something that was tried decides | 12 |
| Lost from the day of the landing on: 3 of 20 such towns or fewer last ten years longer | 16 |
| A random event of the same time decides, in two studies of 33 and 31 | 0 and 1, and that one was the death of the last people |

- **The trail is a poor judge.** Two of three times, taking out the first step does not save the town. One town on planet 22 was lost when the money for the ships ended in year 5, and lived for 37 more years. The report blames a breakdown in year 35.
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
- A new kind of event needs a case in `undoingOf()`. Without one, the type check and a test fail, and the function throws.
- With the search as it is now, `node tools/causes.ts ends` looked at the first 19 towns, luck 1. Of 13 that ended, 7 were lost at the landing, and in the other 6 an event decided. The first cause that the report names decided 4 of the 13.
- Whoever adds a rule runs `node tools/causes.ts kinds` before and after.
- The page asks only about towns that have ended, so [decision 0074](0074-nobody-knows-the-end.md) holds. The shared colony offers no doubt, because its luck is nobody's to try.

## What the search takes

Measured on the page in Chromium on 28 December, on a shared machine with four cores, of which the search gets two. Other work kept 11 to 18 programs waiting for them all the time.

| Town | Lost | Seconds to the answer |
|---|---|---|
| Kestrel, planet 8, luck 1, ended in year 4 | in year 2 | 25 to 35 |
| Undine, planet 5, luck 1, ended in year 18 | at the landing | 47 to 54 |
| Perch, Mars, luck 1, ended in year 4 | in year 2 | 46 to 53 |
| Marrow, planet 22, luck 2, ended in year 42 | in year 5 | 115 to 168 |

Doubting one step of the trail of Marrow took about 12 seconds. The first dots stand after a few seconds, and what is known so far can be read while the search goes on. An answer takes 50 to 400 lives. A town whose single life takes long tries nothing new after fewer lives, down to 120, and the number depends on the town and not on the computer. Four events are always tried. With fewer, the page blamed only a vote for the end of planet 9 with luck 2, and said nothing of the storm before it, in which 182 people starved.

## What was not tested

- No fast machine and no tablet has timed the search. The times above come from a slow machine with other work on it.
- No screen reader has read the page. Its names, order, and live regions were checked by hand.
- No person has read the answers yet. Whether "held on" is understood without the line that explains it is open.
