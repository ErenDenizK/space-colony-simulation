# 0100: What only an eye in orbit sees

- **Status:** built on `claude/night-space`, waits for the lead and for Eren. Three judges who knew neither side saw ten worlds, five known ones and five by lot ([before left, after right](../look/orbit-0102.jpg)). All three chose the new one on seven. On one, it got one vote and two ties, two were ties, and none was lost: 1.2 points more on average. The goal was eight of ten and one point. All was drawn without a graphics card
- **Date:** 2027-01-02
- **Belongs to:** step 7 and the two skies of [the planet from space](../look/planet-from-space.md), C16

## Context

Clouds, air, and the night side were good already. What lay below them was of one tone: a flat blue sea with a coast of smooth lobes, land without water on it, an even sheet of ice, and two skies like a painted ball. A finer mesh at every coast, as the design had it, would have cost seconds of loading and would have changed only the coasts.

## Decision

**All of it is worked out in the programs that exist, and only for an eye far above.** `uAfar` goes from 0 at 4 km to 1 at 14 km, as for the land of step 6, so nothing changes below 4 km. Beside the town, coasts stay as they are at every height, so none moves where the eye arrives.

- **Coasts** (`shaders/far-coast.ts`): low noise lowers the land beside the sea by at most 4.6 m and lifts the bed by at most 1.7 m. Flat shores move a long way, cliffs hardly at all. The two limits come from `open-sea.ts`, which sorts the triangles by what the sea can do to them. With more, coasts would end at straight borders.
- **Shallows:** far from the surf, the water is clearer than beside a beach, so the bed shows through some ten meters. Banks of noise vary its depth.
- **Rivers** (`rivers.ts`): the land is filled from the sea upward, and the rain of all land is added up along the lowest ways out. A river follows the sides of triangles and is two bytes at each corner, without a texture. It needs a sea, clouds, and water that is not ice. None runs within 5 km of the town, where no ground knows of it. Their width is exaggerated, because on worlds so small no true one could be seen.
- **Regions of the land** (`REGIONS` in `afar.ts`): wind sweeps some bare and drops its dust in others, as on Mars. Without air the difference is less than half as large. The two tones give back together what they take, so the mean light of the land stays within about 4 % of that of the simulation (computed on 28 worlds).
- **Open sea:** cloudy water from below that currents have drawn out, and less of it in methane. **Frozen sea:** cracks that run around a part of the planet, darker with what has welled up in thick ice, and some open water in thin ice. Such a sea is 2 to 8 % darker than before (computed).
- **Haze:** belts along the latitudes, stronger the deeper the haze is. They fade toward the edge of the disc, where a ray crosses all of them.

## Tried and refused

- Noise of a few kilometers in the sea and in the haze: grains on one, marbled paper on the other. What one sees from orbit has to be as wide as a tenth of the disc.
- Regions with the same strength and sharper borders on a world without air: a camouflage pattern.
- Open cracks in thin ice, as many as in thick ice: scratches beside the edge of the night. In a first vote TRAPPIST-1e lost by them, and eight other worlds won.
- Cracks bent by the same noise as the ice: scribble. They need swells far wider than the distance between them.

## What it costs

- No new texture and no new program. One more number pair at each corner of the mesh, about 1.7 MB.
- Rivers take about 0.15 s while a world loads (measured in Node on a cloud machine). Nobody has measured the milliseconds of a picture on a real card.
- Rivers and ragged coasts fade away on the way down, since the ground near the eye does not know them.
- On the way down to Maren, Mars, and r49, drawn in steps of 2 % of the way, nothing jumps, and each picture from below 4 km is the same as before. On r49, the wide cracks can be seen to fade between 12 and 5 km, and the ice gets up to 4 codes brighter from step to step than it did before. From 40 km up, those cracks look flat, like gray paint.
