# 0107: Three people whose news one hears

- **Status:** proposed. The goal below was written down before anything was built
- **Date:** 2027-01-02
- **Belongs to:** step 6 of [the roadmap](../plan.md), R6 and R8

## Context

Whoever comes back to a living colony reads the heaviest event, what led to it, and a few lines beside it. The names change from visit to visit, so nobody there is met twice. Since rules 21 the log holds who leads, who disagrees, why, and what came of it ([0091](0091-who-leads-and-who-disagrees.md)). Nothing on the page follows a person through it.

## The goal, written down first

Twenty towns on known and drawn worlds, half finished at the landing and half built by their people, none of them used while building. Each is visited three times.

1. **Readers without context** see only the lines of three visits. In at least 14 of 20 towns, a reader can name all three people, say what one of them wants, and wants to know how it goes on. The same readers read the same towns from the page as it is today.
2. **Nothing untrue.** A checker compares 400 sentences with the state and finds none that it contradicts.
3. **No form to fill in.** At most 1 in 20 sentences reads as a form.

## Three ways of telling, tried by hand first

Three writers told the same five towns by the same facts, each in another way, and three readers who knew neither read all of it in different orders.

| | Wants to go on, of 5 towns | Place, by all three readers |
|---|---|---|
| **One thread** through all three people, with but, yet, and because | 4, 3, 3 | 1, 1, 1 |
| A portrait of each | 3, 3, 2 | 2, 2, 2 |
| First what changed, and at the end what each one waits for | 2, 2, 2 | 3, 3, 3 |

So the thread is built. It took from the portraits that few names stand in it, and the small things that made the readers believe in people: a bed given to somebody one does not speak to, a house in which a father had died. The list of what each one waits for "kills it", and is gone.

## Decision

- **The record alone decides who the three are** ([`three.ts`](../../src/core/colony/three.ts)), and only what had happened by then. Whoever comes back finds the same three, nothing has to be kept, and no rule changes. First one hears of who leads, then of whoever wants something else because of somebody close, and by day 160 of three.
- **They stay.** When one dies or leaves, the one takes the place whose life is tied to theirs or to the other two. Somebody of whom nothing was heard for two years gives the place to one whose story weighs twice as much. Between two visits, 2.4 of 3 people stay.
- **What happened to people is read in one place** ([`turns.ts`](../../src/core/colony/turns.ts)). The log keeps who asked for what only as a sentence, and a test reads every such sentence, so that a change of its words is noticed.
- **The story begins with what has changed the most,** and joins it with what led there. Umut refused Priya a clinic while her son lay ill, her son died, and the town wanted her to lead instead. Each of these is an old line of the log. None of them said so alone.
- **Little is said of whoever had quiet years.** Addresses, ages, and trades filled the gaps in the first version, and every reader named them as a form.
- **Nobody is given a feeling, a thought, or a reason that the record does not hold.** "He has not spoken to her since" is in the record. That he is bitter is not.
- **A name leads to the person,** today, with the card that everybody in the town has.
- **A town that has come to its end has no such lines.** Why it ended is the story then.
