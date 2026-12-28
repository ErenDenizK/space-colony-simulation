# 0084: A storm stands over its town, and one sees it from space

- **Status:** proposed. It is built on the branch `work/front`, and Eren has not seen it
- **Date:** 2026-12-28
- **Belongs to:** "one whole, from near and from afar" in [the brief](../brief.md), and step 1 of [one weather](../working/one-weather.md)

## Context

Eren wants to read the weather of the town from the view of the planet. A storm was one number for the town, and from space it only made the whole planet hazy.

A first version gave each storm an arm of cloud that passed over the town with every shower. A stranger found the storm from space, but not the town. A doubter found three faults in the idea itself: between two showers, which is most of the time, the town in a storm stood under a clear sky. With the next shower, the arm leaped back over the horizon. And on worlds that are closed all around, a storm cut holes into the clouds.

## Decision

**A storm stands, and its showers turn around it.** A low lies beside the town for the whole storm, and an arm of cloud covers the town. Each shower is a band with the shape of that arm that turns around the low. It gathers far upwind and dissolves far downwind.

**Nobody learns anything too early.** A band begins to show when `showers.ts` lets its shower be known, and not before. The standing arm says only what the record says already: there is a storm. When it ends stays unknown, as [0074](0074-nobody-knows-the-end.md) asks.

**Everything asks the same weather.** Clouds from space, the cloud from below, rain, shade on the ground, and the eye that gets used to the light read one map and one shape. No world has a case of its own. Size and winding follow from gravity, rotation, and heat, and how far a storm can open the sky follows from how much of it is closed already.

**Calm days do not change.** The calm map is copied bit by bit.

**A storm makes no way for the eye.** On other days, clouds open over the town for whoever comes down to it. In a storm, that hole told of the eye and not of the weather, so whoever wants to see the town goes through the cloud.

## What was turned down

- **An arm that passes once in a storm.** It would need to know when the storm ends.
- **An arm that moves with each shower and waits out of sight.** That is the first version. The town in a storm has a clear sky for more than nine tenths of the time, while the record takes light from its panels.
- **A new map for each moment.** It takes a third of a second of work, and showers pass within a minute. The band is added in the shader, which costs a few lines for each look at the map.

## Consequences

- Snowy worlds have the standing arm as well, without bands.
- Storms of the record last 10 to 160 days, and the low stands still for all of them. Step 2 has to move it.
- The light of a town in a storm is that of a closed sky, also between the showers. The loved frames that stand in a storm change with it, and Eren has to see them.
