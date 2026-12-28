# 0084: One weather that moves, from space down to the town

- **Status:** accepted. Eren loved the lights of a storm and wants one weather. The order of the steps is the lead's
- **Date:** 2026-12-28
- **Belongs to:** "one whole, from near and from afar" in [the brief](../brief.md), and steps 1 and 2 of [one weather](../working/one-weather.md)

## Context

Eren wants to read the weather of the town from the view of the planet. A storm was one number for the town, and from space it only made the whole planet hazy.

A first version gave each storm an arm of cloud that passed over the town with every shower. A stranger found the storm from space, but not the town. A doubter found three faults in the idea itself: between two showers, which is most of the time, the town in a storm stood under a clear sky. With the next shower, the arm leaped back over the horizon. And on worlds that are closed all around, a storm cut holes into the clouds.

## Decision

**A storm stands, and its showers turn around it.** A low lies beside the town for the whole storm, and an arm of cloud covers the town. Each shower is a band with the shape of that arm that turns around the low. It gathers far upwind and dissolves far downwind.

**Nobody learns anything too early.** A band begins to show when `showers.ts` lets its shower be known, and not before. The standing arm says only what the record says already: there is a storm. When it ends stays unknown, as [0074](0074-nobody-knows-the-end.md) asks.

**Everything asks the same weather.** Clouds from space, the cloud from below, rain, shade on the ground, and the eye that gets used to the light read one map and one shape. No world has a case of its own. Size and winding follow from gravity, rotation, and heat, and how far a storm can open the sky follows from how much of it is closed already.

**Everything moves by one clock and one wind.** Added with step 2, on the same day. The whole sky goes around the axis with the wind. In that moving air lows are born, wind up, and fade, and belts slide past each other. Clouds, their shade, their mirror image, heaps over the town, and showers turn by the same angle. All of it follows from the planet, the luck of the colony, and the day, so any day can be asked for in any order.

**A storm has a course.** Its first low is born upwind on the first day. Under the cloud that stands over the town, low follows low, and only once the record knows the end does the rear of the cloud set out for the town. It makes clouds more or less likely and draws none itself.

**The sky over the town is what the weather gives.** Until step 2, every world was turned so that its town lay in a gap for ever. Now there are open days and gray ones.

**The graphics card works the weather out for any moment,** in a small pass and a large one, and one picture draws a few strips of the next moment. Two moments lie in one map, and the picture goes from one to the other as the clock does.

**An eye in space sees no showers.** A band passes in an hour or two and would only flash there, while all other weather needs days. From space, the standing cloud of the storm tells that it rains below. The band comes in on the way down.

**Every light asks the same weather.** The star does, and so does the lamp of a night, be it a giant, a far planet, or the band of stars.

**A storm makes no way for the eye.** On other days, clouds open over the town for whoever comes down to it. In a storm, that hole told of the eye and not of the weather, so whoever wants to see the town goes through the cloud.

## The light of a storm

Added on the same day. Eren was shown three pictures and wanted all of them: "All three directions are wonderful. We do not have to choose one."

**One course for all worlds, and numbers instead of cases.** Light, lightning, and bow each follow from the planet. A world gets a part of the course only where its causes come together.

**Lightning needs water.** A cloud charges itself where ice and cold drops collide. The rate follows from the speed of rising air, which follows from gravity, heat, and vapor. Its color follows from the gases of the air.

**No lightning where none is known.** Titan has methane storms, and Cassini heard nothing in all its flybys. Sparks in the dust of Mars are a few centimeters long and cannot be seen from a town. Both stay dark.

**A flash belongs to the seconds of the visitor and not to the calendar.** A day of the colony passes in about nine minutes. With the calendar, a storm would flicker without rest. Like the steps of people, a flash keeps its pace. Where the day stands still, these seconds run on, whether the sea moves or not.

**A storm has the color of the water that hangs in it at once.** The first version took all rain of the shower, which rising air brings in over two hours. So even the edge of a storm was a blue-green wall. Now the edge and the rear are gray and the core is teal. By a low star the core turns green, as great storms do on Earth: yellow light goes through water that keeps red (Bohren and Fraser 1993, from memory).

**Its light is taken on top of the cloud, and its rain washes the air.** By a low star the sky over the town is yellow while the sky above the clouds is still blue, so the place where light enters decides the color below. Rain takes haze out of the air: at 30 mm in an hour, about two thirds are gone after an hour (estimate). Without that, a low star turned the air behind a storm into yellow mist.

**No ozone.** Without it, an evening sky next to the star is yellow to olive (Hulburt 1953, from memory). Maren, Undine, and TRAPPIST-1e have no oxygen in our data, so they have no ozone either. A redder evening there would need another air. Whoever wants red waits until the star stands lower.

**The deck tears behind some showers.** Air sinks behind a front. That is what lets a low star in, and nothing else in the page was changed for the bow. It is not staged for the eye.

**One eye for the glow and for a person in the shade.** An eye that closed until the sky around a low star was whole left people black. So it closes less, the land sinks by contrast, and the bright sky is held back by as much. Under an open sky it also gets used to the light of a low star and forgets four tenths of its color (chosen by eye), as the white balance of a camera does. In the last minutes before sunset and under a storm it does not, because the color is what one came to see.

**Safety before drama.** WCAG 2.3.1 allows three flashes in a second. Here it is one flash in two seconds with two peaks. Whoever asks for less motion gets a faint glow that rests.

### Where the numbers come from

Read as excerpts in a search and not in full, because the servers of the papers cannot be reached from here:

- Lines of lightning in nitrogen, carbon dioxide, and hydrogen: Borucki and others 1996, Icarus 123, 336 ([entry](https://ntrs.nasa.gov/citations/20020038882)). Air of carbon dioxide is ruled by oxygen at 777 nm, and hydrogen glows near 656 nm.
- Colors of nitrogen, carbon dioxide, and hydrogen in a discharge: [table](https://en.wikipedia.org/wiki/Gas-discharge_lamp). Sources differ for carbon dioxide. The three colors in `lightning.ts` are estimates after these.
- Flashes for the speed of rising air: Price and Rind 1992. The law was found on Earth.
- No lightning on Titan: Fischer and others 2020. Sparks in the dust of Mars: Chide and others, Nature, November 2025.
- Bow of methane at 49 degrees: [Les Cowley, told here](https://www.universetoday.com/articles/rainbows-on-titan). `bowAngles` gives 49.4 for a refraction of 1.286.

From memory: how much light water takes (Pope and Fry 1997), and that a quarter of all flashes reach the ground. Estimates of ours: size of cloud drops, how wide the gap behind a front is, and that every second shower has one.

## What was turned down

- **One direction for the light, or one for each kind of world.** The three are parts of one storm.
- **A bow on a day chosen for it.** It would be the same trick as the gap that lay over each town for ever.
- **An arm that passes once in a storm.** It would need to know when the storm ends.
- **An arm that moves with each shower and waits out of sight.** That is the first version. The town in a storm has a clear sky for more than nine tenths of the time, while the record takes light from its panels.
- **A new map for each shower.** Showers pass within a minute. The band is added in the shader, which costs a few lines for each look at the map.
- **Two renewed layers and nothing else.** That was the design. In strips of small maps, whirls looked the same on every day: always half wound, never young, never old. With lows that live, weather has a course that an eye can follow. The two layers stayed, for the fine grain that the lows wind.
- **An arm drawn for every low.** The strips looked stamped, like the same comma eight times.
- **Small maps from the worker, one for every few hours.** Each takes about half a second there and has to be handed to the card in between two pictures. The card needs 36 strips of about 0.1 ms, at most four in a picture, and a clock that leaps does not wait for a queue.
- **A new map in place of the old one.** Whatever is drawn in pieces would show its seams, and the next moment would leap in.

## Consequences

- Storms are darker than before, and evenings are redder, on every world with air. Mornings with a star a few degrees up are nearly as cool as they were.
- A bow is very rare, because rain belongs to the storms of the record. [One weather](../working/one-weather.md#the-light-of-a-storm) says how rare, and what would change it.
- Snowy worlds have the standing arm as well, without bands.
- Calm days look different from before step 2. The bar was that a still picture looks at least as good, and Eren has to judge that.
- The map takes 62 MB on the card at medium and high quality, always. Before, it took 51 MB, and 144 MB in a storm. Each number of the large map has one byte, rounded up or down by chance. With two bytes, the page was over its limit in the walk, and no picture showed a difference.
- The large weather is written twice, for the card and for the page, which has to know how open the sky over the town is. `tools/weather.ts` compares the two.
- The first view of a world could be gray. So a first visit rests on the first day within six on which the sky before the hill is open, unless the address asks for something. That is a choice of the day to look at, not of the weather. On worlds that are nearly closed, none may come.
- The light of a town in a storm is that of a closed sky, also between the showers.
- Eight loved frames had become gray and stand on clear days close by now. Eren has to see them.
- On calm days, the star is hidden from the town for 30 percent of the day hours on Maren and for 46 percent on TRAPPIST-1e. Whether that is right for beauty is open.
