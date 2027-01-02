# 0099: Three looks of people wait for Eren

- **Status:** proposed. Three looks are built and stand behind a switch, and today's stays the normal one until Eren has chosen
- **Date:** 2027-01-02
- **Belongs to:** R36 in [the plan](../plan.md), after [0066](0066-suits-that-can-be-found.md) and [0087](0087-people-in-company.md)

## Context

From 4 m and from 15 m, people outside looked like dolls. All limbs were equally thick, both arms hung down, no shade lay at their feet, and two partners became one body. Everybody had the same face, and the old could not be told from the young.

## Decision

**The address chooses the look:** `?people=weight`, `?people=drawn`, or `?people=seen`. Without it, everything is drawn as before. `src/view/figures.ts` holds the switch.

| Look | The idea | Told from afar by |
|---|---|---|
| `weight` | Heavy suits with years of use | The load: harness, pack, folds, and boots |
| `drawn` | Slim painted figures, as in a drawn film | The outline: long coat, large hood, scarf |
| `seen` | One sees who it is | The head behind clear glass, and pale hands |

**A look is only a set of meshes.** All three share the bones, the walk, and the sizes of today's figure (`objects/src/objects/person-looks/`). So none of them changes what people do, and when one is chosen, the two others can go without a trace.

**What every new look gets besides its meshes:**

- **Weight.** Whoever stands has it on one leg, and changes the leg after 7 to 15 seconds. Whoever walks sinks into each step (`bearing.ts`).
- **Time for each movement.** What somebody wants to do may change from one picture to the next, and their body goes over to it. Each of them remembers how they held themselves (`Habit`).
- **Something to do with the hands.** Partners hold hands, and a small child holds the hand of a parent. In a circle one speaks with an open hand while the others look there. Whoever stands at a stone bows their head. It follows from the errand and the record. Who speaks when is invented.
- **Shade at the feet** (`foot-shade.ts`): a wide one below the body, and a narrow dark one below each sole, which goes as the sole rises.
- **Colors of their own.** Skin, hair, and one piece of cloth have the colors that the same person has at home. Only if two in a room wear the same top, one of them has another one there. The suit keeps the dye of the household.
- **A figure for the old,** from 62 years on, and a build for each person, from 0.90 to 1.14 of the usual girth.
- **Room for two arms** between partners: 0.84 m instead of 0.7 m.

## What strangers said

![Today and the three looks on Mars, on Maren, and by lamps](../look/people-three-looks.jpg)

The same eight people stood in the same places before the same houses, from 4 m and from 15 m, by day and by lamps, on four worlds (`tools/look/outside.ts`). Three judges who knew nothing saw each look beside today's, with the sides drawn by lot.

| | `weight` | `drawn` | `seen` |
|---|---|---|---|
| Pairs in which most of them preferred it to today's, of 12 | **12** | **12** | **11** |
| Single votes for it, of 36 | 36 | 36 | 34 |
| Pictures in which a reader told that the old person is old, of 4 | 1 | 4 | 4 |

- **The goal was 9 of 12.** All three reach it. At first there were only ten different pairs, because on `r123` the hour never changes and its pictures by lamps were those by day. Two of Titan took their place.
- **A reader of each look** named the couple, the adult with the small child, and who talks to whom in every picture. Whoever read today's figures said that nobody can be recognized as old, and that all arms hang.
- **The goal to tell an old person is missed by `weight`.** There, the shawl and the bent back were only enough in one picture of four.
- **These votes do not compare the three with each other,** and they mix clothes with poses. Nobody has seen today's suit with the new poses.
- **What they disliked:** in `weight`, the line of light under the chin looks like teeth, and brows look angry. In `drawn`, hoods recall gnomes, and hide a face from the side. In `seen`, the clothes look too thin for a deadly world, the glass almost vanishes by day, and hands are large and stiff. In all three, hands that hold each other merge, bodies sink into the dark at night, and nobody was at work, because the scene shows no work.

## Why not

- **Changing today's figure step by step.** Eren asked for directions that differ at first sight.
- **A darker ground instead of spots of shade.** The program of the ground has hardly any room left for textures and numbers, and it would pay for it in every pixel.

## What it costs

Measured in node, without a card, in Mars towns on a machine with four cores.

| | Today | `weight` | `drawn` | `seen` |
|---|---|---|---|---|
| Triangles of the finest grown figure | 12,284 | 11,396 | 7,553 | 14,041 |
| The same from about 15 m, in the next mesh | 3,129 | 3,070 | 1,226 | 1,678 |
| Its file | 90 kB | 94 kB | 51 kB | 112 kB |

- **The poses** take 1.4 times as long as today's: 2.0 ms at the median for 24 people near the eye, instead of 1.4, before people remembered anything.
- **The shade** takes 0.1 ms more at the median, and 1.3 ms for the slowest picture in a hundred. It is at most 192 small squares in one draw.
- **One program more** for the card, only in a new look. All programs of objects have a table of 32 more colors for corners. Neither has been measured on a real card.

## What a check by somebody else found

They had not built it, and tried to break it. Without the switch, they found nothing that changes. Two pictures of today's people, drawn before and after, are the same to the last pixel. In the new looks, they found nine faults in poses, shade, and cost, and all nine are repaired. The worst: in two minutes of a real evening with up to 22 people, hands jumped 98 times by more than 6 cm, and heads 65 times by more than 0.08 rad. With the same script it is now none of either.

## Consequences

- **Whoever sits on the bench still wears today's suit,** because the sitter is an object of its own. It gets the chosen look after the choice.
- People in rooms keep the faces that they have.
- The eye for heat shows the cloth of the new looks at the temperature of clothes at home, and not at that of a suit.
- Once Eren has chosen, the switch, the two other looks, and today's figure go.
