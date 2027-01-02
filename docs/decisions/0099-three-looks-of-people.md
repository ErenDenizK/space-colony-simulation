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
- **Something to do with the hands.** Partners hold hands, and a small child holds the hand of a parent. In a circle one speaks with an open hand while the others look there. Whoever stands at a stone bows their head. It follows from the errand and the record. Who speaks when is invented.
- **Shade at the feet** (`foot-shade.ts`): a wide one below the body, and a narrow dark one below each sole, which goes as the sole rises.
- **Colors of their own.** Skin, hair, and one piece of cloth have the colors that the same person has at home. The suit keeps the dye of the household.
- **A figure for the old,** from 62 years on, and a build for each person, from 0.90 to 1.14 of the usual girth.
- **Room for two arms** between partners: 0.84 m instead of 0.7 m.

## Why not

- **Changing today's figure step by step.** Eren asked for directions that differ at first sight.
- **A darker ground instead of spots of shade.** The program of the ground has hardly any room left for textures and numbers, and it would pay for it in every pixel.
