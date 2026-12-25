# 0020: Friends and grief go in, as life and not as a cause of endings

- **Status:** proposed
- **Date:** 2026-12-25

## Context

Grief fell on everybody alike, and the log could not say who missed whom. The question was whether people can hold a colony together or break it. The measure is that of [decision 0013](0013-no-quarters-that-split.md): the same runs with the same luck, with and without.

## What was tried

1. **Friends, grief, quarrels.** Everybody has one to five friends, from the ship, the house, the work, childhood, or the one who taught the trade. A death weighs as much as before in sum, but first on those who were close. One death in four turns into a quarrel, if there is somebody to blame.
2. **Quarrels at work.** Two who don't speak worked 15% less, and had 1.5 times the accidents.
3. **A vote that friends sway.** Each grown-up voted, moved by those close to them.
4. **Skills that die with somebody.** Each engineer could mend three kinds of machines, taught along friendships. A kind that nobody knew could hardly be repaired.

## What the trials showed

The version that stays, against the same runs without it:

| | Crews of 12, 24, 40, and 80 | Crews of 200 and 300 |
|---|---|---|
| Pairs of runs | 224: 28 worlds, two seeds | 40: the presets and random 3, 6, and 9; three seeds |
| Ended without ties | 148 | 17 |
| Ended with ties | 145 | 16 |
| Ended only without, and only with | 7 and 4 | 2 and 1 |
| Endings with people on their trail | 3 | 0 |
| Of those, ended also without ties | 3 | 0 |

The large runs were meant to be 168, as in decision 0013. The machine was too busy, so they are 40. The starless planet and random 9 lack one run each.

- **No ending needs its people.** Three trails of 161 led through somebody who went home. All three colonies also ended without ties.
- **Nor do people hold a colony together.** Between two early versions and the runs without, five or seven colonies lived where one died. More worlds and other seeds took that back: 2 against 2 in 42 runs, and 7 against 4 in the 224 above. Such small differences are chance.
- **Quarrels at work did nothing.** In 42 runs with 465 quarrels, one of 442 accidents came from one.
- **Friends decided one vote in 31,** by 2 to 0.
- **Lost skills only named a death that was coming.** In 84 runs with crews of 4 and 12, 69 colonies ended with this rule and 68 without. Eleven trails led through the last who could mend something, and all eleven colonies ended without the rule as well.

Our reading, which we did not test: machines and stores decide who lives, and no single person is needed for them long enough. A quarrel would have to be made deadly by hand, as the quarters would have been.

## Decision

- Friends, grief for those who were close, quarrels, and loneliness go in, in `ties.ts` and `systems/ties.ts`. They earn their place by what a visitor reads, not by what they end.
- Who goes home on a ship depends on friends: a family thinks of it sooner when its friends go, and later when they stay. The log names the first who goes and whom they lost, and one who stays because of a friend.
- Work, accidents, and votes know nothing of friends. A vote counts grown-ups, and the log says how many were for and against. Before, the mean mood decided.
- Lost skills stay out.
- `tiesOf(state, id, day)` says who matters to somebody on any day, the closest first.

## Consequences

- Of the 224 small runs, 193 had a quarrel, 193 had somebody left with nobody, 93 had somebody who went home after a named loss, and 95 somebody who stayed because of a friend. In 221, at least one such line reaches the story on the page, which shows them while fewer than 150 people live there.
- More people go home: 4,501 in place of 2,565 in the small runs. Fewer colonies are given up at once: 25 in place of 31.
- A run takes about 15% longer: 70 microseconds for each year of a person, against 61, on a busy machine.
- Every old experiment replays differently, so `RULES_VERSION` is now 13.

## When to try again

If single people ever carry something that no one else can do for years, such as a rare machine or a small hospital, ties could decide an ending. Skills should then come first, and ties after.
