# 0065: A hall over every site

- **Status:** accepted by Eren as the first of two steps
- **Belongs to:** scene 1 in [the five scenes](../scenes.md), and every scene in which time passes

## Context

A building used to grow out of the ground. Its corners were cut at the height that the work had reached, so cloth tore, roofs lay flat, and doors stood in the soil. Eren saw it in the first film of the small window and asked for one of two things: cover the site, or show people who put a building together piece by piece. The simple way first, the other one later.

## Decision

- **A hall of cloth hides the work.** A bundle of hoops stands up beside the site and is drawn out over it like a bellows. What stands below changes while the hall is closed. Then the hall is folded away again, and the finished house is there (`src/view/sites.ts`, `src/view/objects/site-tent.ts`). Nobody ever sees a building that is half there.
- **It tells what it hides.** Lamps burn inside in the hours of work. The cloth lets their light through, and the outline of the building lies on it as a shadow.
- **It fits what it covers.** Sizes come in steps of half a meter from the measures of the building. What a family adds gets a hall over the whole house.
- **What makes room and what comes share one hall.** The old walls go and the new ones come under the same cloth, so nobody sees an empty lot between them.
- **No hall comes between the eye and the house it is close to.** Somebody who looks into a window keeps their view.
- **What is too tall or too light goes up in the open.** A turbine is put together on the ground and raised around its foot. Panels, poles, batteries, and shelves open from their feet.
- **It takes its time.** A site lasts at least 6.5 seconds for whoever watches, instead of 2.6. The test that nothing pops (`test/view/unbroken.test.ts`) set that number: a hall is taller than a house, and beside the eye it stood up too fast.

## What comes later

The designed stages of about twenty buildings exist (`objects/handover/making.md`), but baking drops the two values that they need. They belong to the work on the founding, together with people who carry and build. The hall stays useful then, for storms and for worlds whose air nobody can breathe.
