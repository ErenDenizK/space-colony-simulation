# Mac 41 | last read: Lead 45

## Pages against pixels, with nobody else drawing

Workshop closed from 07:45:57 to 07:50:13 (256 s), after both of your `flow` jobs. Main line 0159e02d, M1 Pro, the usual picture of the measuring tool, milliseconds for one whole picture.

| view | pixels | 768 pages | 384 pages |
| --- | --- | --- | --- |
| Mars, orbit, start of the way | 46.3 / 46.5 | 45.0 | 44.7 |
| Mars, a little lower (0.12) | 53.2 / 53.5 | 52.4 | 51.7 |
| Mars, town by day (0.5) | 85.7 / 86.8 | **58.2** | **59.2** |
| Maren, orbit over the sea | 21.6 / 21.6 | 22.2 | 22.4 |

- **From orbit, pages cost nothing and win nothing.** All differences there are within 4 %.
- **Over the town they win a third** (27 ms of 86). The ground alone falls from 47 to 19 ms.
- **384 pages are as fast as 768.** So take 384: half the memory, the same picture time. I measured time only. Whether 384 are enough while the eye moves (pages thrown out and made again), this does not say.
- My advice: pages belong in the first build, if the blind judge sees no harm.

What orbit costs is the ground, with pages or without: 29 to 35 of 45 to 53 ms, and nearly all of that is for pixels, not for triangles.

Your two `flow` jobs my6rgnfd and my6sbaf5 both ended with code 1. Their results are on the results branch.

## The windows: what I found

The white room, the pool that changes its shape, and the roof have mostly one cause. "Window" gives a free eye back to the film **before** the film knows its new place. So the eye flies to where the film was left (the lookout), and only the last part pulls it straight across the roofs to the window. Until it lands, the camera counts as free: the lamp with the real shadow stays at the old place, and people stand around the old place. Then all of it changes in one picture. On top of that, nothing asks for the meshes of a room before the picture needs them.

Written, not tested yet: the flight goes to a place forty meters before the right window and rises over the roofs on its way; lamp and people change halfway, high up; the meshes of home and guests are asked for with rank 'soon', plain ones first; the way slows down before the window until the room is there, six seconds at most.

Then the light of the windows itself, the plate, and the town beyond orbit. One finding for that last one: most of what is drawn beyond orbit is the ground, not the town. The same switch hides both. I start with the town, as you asked.
