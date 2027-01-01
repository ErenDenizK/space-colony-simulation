# 0090: A colony of one's own is kept in the browser

- **Status:** accepted for the new interface (`?ui=edges`)
- **Date:** 2027-01-01
- **Carries out:** [0063](0063-a-colony-that-lives-on.md) and [0074](0074-nobody-knows-the-end.md) for whoever founds a colony

## Context

One fixed trial colony lived on by the real clock. Whoever had chosen or shaped a planet could only watch a finished century on it. Eren wants an experiment of his own that lives on while he is away.

The trial already had most of it: a plan, a real moment for every day, and an account for whoever comes back. What was missing is a beginning that somebody chooses, and a place to keep it.

## Decision

**The same kind of plan.** `SharedPlan` may hold an `experiment`: the whole planet, the crew, and the luck. It takes the place of the preset and of the luck of the date. So no later change of a preset reaches a colony that lives already.

**They land at the minute of the founding.** Everything else follows from that moment and the real clock.

**The pace is that of the trial: a week in every hour.** A day without a visit is about half a year, a working week is two years, and a century takes seven months. After one night there is something to read, and the people one knew are still there. The pace stands in the plan, so that a later choice changes only new colonies. 0063 also wants a pace that grows with the town and slows down after something important. That is not built.

**The luck is a new one.** It comes from chance, and from above 1000, which is the highest that the address and the world panel take. With the luck that the panel shows, somebody could have watched the century before, and would know the end.

**The browser keeps the colony after every step,** and never computes again what it has kept. That has two reasons. A long past does not have to be lived again at every visit. And with new rules, it is the only way to leave the past alone: the old rules have lived the days up to the checkpoint, and the new ones live the days that nobody has seen. This is `adopt` from the shared colony ([0027](0027-the-shared-colony.md)).

**One at a time.** Founding another says what it costs, and the key has to be held. The same goes for letting one go. There are no deeds in it yet.

## What happens when something goes wrong

| Case | What the page does |
|---|---|
| The browser keeps nothing | It says so and founds nothing. An older colony stays |
| No room for the whole colony | The plan is small and is kept. The page lives from the landing again each time, which gives the same past, and says that there is no room |
| New rules, and the checkpoint reaches the last visit | It goes on by the new rules from there |
| New rules, but days were read that nobody has kept, or no way leads to the new rules | It says that the colony cannot live on by them, shows nothing new, and leaves what is kept alone |
| An old page is still open, and a newer one has gone on | The old one says that the page has changed, and writes nothing |
| Two windows with the same rules | Both live the same days. Nobody writes an earlier state over a later one |
| Let go in one window, open in another | The other says so, and does not bring it back |
| The clock is set back | The colony stands still until the clock has caught up. What was lived has passed |
| The colony ended meanwhile | The account says so, with the causes, and it stays there until somebody lets it go |

## Consequences

- **Whoever clears the data of the browser loses the colony.** It does not follow to another device either. A file to take along would be the next step, if somebody misses it.
- A clock that was a year ahead for one visit has let the colony live that year. Nobody can tell this from a real year, so it then stands still for as long.
- Every version of the rules now has to lead on for colonies that lie in browsers, and nobody can test those one by one. The stored colonies in `test/fixtures` stand for them.
- All builds of the page under one address share the browser's storage. A page of older rules does not touch a colony of newer ones.
- `node tools/own-colony.ts` founds one, comes back, and lets it go.
