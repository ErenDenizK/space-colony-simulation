# 0091: Who leads, and who disagrees

- **Status:** proposed. It is built and measured, and nobody has looked at it on the page yet. The goal below was written down before the first line of the rules
- **Date:** 2027-01-01
- **Belongs to:** the rules of the colony, version 21. [The society](../working/society.md) says what the laboratory found

## Context

[The brief](../brief.md) promises the leader who falls and the rescuer who is loved. Today nobody leads for the first five years, and no decision names anybody: 0 of 1,877 in 168 towns by day 504, which is three real days of the shared colony, and 0 of 1,207 in the 100 towns below.

## The goal, written down first

`node tools/who-decides.ts` founds 100 towns that build themselves, half of them on known worlds and half on drawn ones, and reads their first 504 days.

1. **In at least 80 of 100 towns,** the log holds a decision that names who decided and who wanted something else, and that leads back to an event behind the other wish.
2. **Not more than a few.** More than eight such lines in one town by day 504 are noise, and the rule has to become quieter.
3. **Nobody lives or dies by accident.** Over a hundred years, the share of towns that still have people stays within 5 of 100 of what it was, in the same towns.

If the first number stays below 60, or the third one moves further, the rules do not go in.

## Decision

**Nobody has a talent for leading, and no lot is drawn.** Whoever leads, disagrees, rises, or falls does so because of ties, deeds, and losses that the record already holds.

- **Somebody leads from the first step.** The others ask whoever has the strongest ties among them, and the log names some of those who are close. Nobody has promised anything, so the course of the landing holds until the first vote.
- **Somebody disagrees.** When the council begins a building, it knows what else is missing. Whoever has lost or nurses somebody close, had to repair such a machine, has somebody weak at home while something runs short, or still sleeps in the ship can ask for that instead. The one with the strongest reason speaks, and whoever spoke before speaks more easily, so one meets the same people again.
- **The leader decides, and one sentence says all of it:** "Irem Sato decides for a water plant, against Emre Bakr, who asked for a clinic. His partner Yuki Aksoy died in an accident." The reasons lead back to that accident, and to what the council gave as its own reason.
- **What comes of it has names.** If the feared blow comes before anybody builds against it, people remember who had asked and who had decided against it. If the building stands first, the log says that somebody has what they asked for. If nothing comes, nobody is thanked, because nobody sees what did not happen.
- **Help is remembered** for three years: the medic who nursed somebody back to health, and whoever repaired the last machine of its kind.
- **The seat can be lost.** Four times a year, every grown-up weighs the one who leads against whoever has helped or was right. Those who are close to the leader do not join in a complaint of the whole town. One mistake is forgiven, unless somebody has earned thanks as well. Two are not.
- **Votes no longer draw who stands for them.** It is the three to whom most people look, and among them the years decide as before.

**What gets built does not change,** and the first 504 days had the same 1,207 other decisions as before. An opponent who wins the seat does not turn the town around. That keeps the change small enough to judge. It is also the next step: a leader whose own loss moves the plan.

## What was measured

| 100 towns | Rules 20 | Rules 21 |
|---|---|---|
| With a named leader, a named opponent, and an event behind the wish, by day 504 | 0 | **100** |
| Such lines by then, in all towns, and the most in one | 0 | 228, and 4 |
| Towns in which the one who leads has changed by then | 0 | 7 |
| Seats that changed hands without a vote in five years | 0 | 16 |
| Towns with people after a hundred years | 58 | 55 |

- **Behind the wishes** of the first 504 days in 60 towns stood a bed in the ship (74), a shortage at home (30), somebody who died (15), a machine that they had to repair (15), and somebody who lay ill (6). So more than half of the first disputes are about a home.
- **Of 8 seats that were taken in those 60 towns, 4 went to the opponent,** and 4 to somebody else who had repaired what all depended on. Of 60 first votes, 34 were won by somebody who had helped.
- **Somebody who only helps rises late.** In five years, nobody took the seat without a mistake of the leader. Over a hundred years, it happened 10 times in 100 other towns, next to 25 times after a mistake.
- **A hundred years in those 100 other towns** end with people in 57 under both rules. Together that is 115 and 112 of 200. In the first 100 towns, 8 that had died out now live, and 11 that had lived die out, as one expects when other people win the votes.
- **The log grows by about 15 disputes** in a hundred years, 44 at most, and by about as many lines on what came of them. After the first vote, they are small news.

## What speaks against it

- The wish and the blow are often the same one: a house, and then not enough homes. A visitor who looks at many towns will notice.
- A shortage that nobody could have prevented is held against the leader all the same. That is wanted, because people do that, but the page does not say that they may be wrong.
- Rations, rules, and a vote to go home still name at most the leader.
- **Nineteen tests of the picture fail,** in `afloat`, `another-window`, `beside`, `circles`, `coming-home`, `empty-place`, `errands`, `eyes-stores`, `stance`, `traffic`, and `visits`. They look at the towns of certain seeds, and those towns live otherwise now. No limit was touched. Most of these tests hold for no town but their own: of `circles`, `errands`, and `stance`, 8 of 12 runs failed with the seeds 3 to 6 under rules 20 as well. So faults of the picture stand behind some of them, such as people who walk through each other. Before this is merged, each one needs its own look, or the picture needs towns that are stored.
