# 0107: Three people whose news one hears

- **Status:** built in the new interface, and proposed. The first goal is not reached for sure, and Eren has not seen it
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
- **They stay.** When one dies or leaves, the one takes the place whose life is tied to theirs or to the other two. Somebody of whom nothing was heard for three years gives the place to one whose story weighs twice as much, and somebody without any story gives it sooner.
- **What happened to people is read in one place** ([`turns.ts`](../../src/core/colony/turns.ts)). The log keeps who asked for what only as a sentence, and a test reads every such sentence, so that a change of its words is noticed.
- **The story begins with what has changed the most,** and joins it with what led there. Umut refused Priya a clinic while her son lay ill, her son died, and the town wanted her to lead instead. Each of these is an old line of the log. None of them said so alone.
- **Little is said of whoever had quiet years:** how it stands with what they once asked for, or that they are still there. Addresses, ages, and trades filled the gaps in the first version, and every reader named them as a form.
- **The leader has the reason that the council wrote down.** "He put a house first, because 24 people slept in the ship, and its air filters lasted another 4 months." Readers missed a reason for each refusal, and any sign of another world, and the log held both.
- **Nobody is given a feeling, a thought, or a reason that the record does not hold.** "He has not spoken to her since" is in the record. That he is bitter is not.
- **A name leads to the person,** today, with the card that everybody in the town has.
- **A town that has come to its end has no such lines.** Why it ended is the story then.
- **The account on return makes room.** Beside the three people, general facts and births of strangers are left to the story. So it still takes 11% of a window of 1180 by 820, where the limit is 12%.

## What was measured

Readers and checkers were models without context, each with one file. Two times twenty towns were drawn that nobody had used while building. Between the two tests lies the one round of repairs.

| Of 20 towns | The page as it was | New words, first test | New words, after the repairs |
|---|---|---|---|
| Names three people | 13, and 11, mostly newborns | 20, 20 | 20, 20 |
| Says what one of them wants | 1, and 1 | 20, 20 | 20, 20 |
| Wants to know how it goes on | 3, and 6 | 12, 11 | 14, 11 |
| **All three** | **1, and 1** | **12, 11** | **14, 11** |

1. **Wanting to go on: 14 was the goal.** One reader of two reaches it, and the mean is 12.5. Four rounds of wording before gave 4 of 10, 6, 6, and 5 of 12. What readers miss lies deeper than words, see below.
2. **Nothing untrue: none was the goal.** The last check by somebody else compared 1070 sentences and found ten that the state contradicts, three of them among the 297 of the second test. Eight were one sentence, that there is nothing new of somebody, who had moved or was well again. All ten are repaired. The same script then read 723 sentences, 426 of them from new towns, and each of its 41 remarks turned out to be true words that it did not know. Nobody has read those by eye, so the goal is likely and not proven.
3. **No form: 1 in 20 was the goal, and it is missed.** The strict count is 61 of 297, which is 1 in 5, after 76 of 279.

## What speaks against it

- **Towns resemble each other more than people do.** Nearly every wish is for a house, a clinic, one more machine, or a rule, and the leader says no. After five towns a reader knows the mold. Somebody who has one colony of their own meets it once, but meets it for years.
- **Nobody answers a refusal.** The refused never act alone, leave because of it, or stand against the leader in a vote, and the vote does not say whether the old matter decided it. That needs rules and not words (R32).
- **A quiet town stays quiet.** With no death, no dispute, and no silence, there are children and machines.
- **In the last visits new people come,** and push out those whom a reader has just learned. Keeping the three longer would show more quiet years.

## Consequences

- `src/app/three-words.ts` decides what is told first, `three-wishes.ts` and `three-lives.ts` hold the sentences, `three-memory.ts` looks things up, `three-phrases.ts` turns what the log says in the present into the past, and `three-voice.ts` knows who has been named.
- **Whoever changes a sentence of `systems/seat.ts`, `council.ts`, `wishes.ts`, or the reasons in `planner.ts` changes what can be read here.** Tests notice it for disputes and for who was right. A reason that is not known is left out.
- The old page does not show it, and neither does the small window.
