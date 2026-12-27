# Light at noon, a trial

**Eren has chosen the joined version** ([decision 0072](../decisions/0072-noon-from-three-causes.md)). Nothing of it is in the picture yet. The code is a prototype on the branch `claude/mac-noon`, one commit on `df2d806`. It was built and drawn on 26 and 27 December by the session with a graphics card, and this page keeps what it reported.

Noon was flat, and the dark hours impressed. Three directions were built, each was looked at by a stranger, and each was revised once. A fourth picture joins all three.

| Direction | What it does | Blind marks, 0 to 10 | Added time per picture |
|---|---|---|---|
| Today | | 4.6 | |
| The eye | Exposure, crowded highlights, real darkness, glare | 5.6 | None that can be measured |
| The shade | Shade of clouds, eaves, light that the ground throws back | 5.1 | 6 to 22 ms |
| The air | A shallow lit layer of dust or vapor, and dust devils | 4.6 | 1 to 2 ms |
| Joined | All three | 6.0 | 6 to 23 ms |
| Joined, cheaper | Without the part of the shade that asks the shadow maps 14 times for each pixel | Not judged | 3 to 6 ms |

The marks are the mean of two judges over nine places: the four of the task, and five more. Of these five, two were not quite new to the builders, who had tried views of their own on Venus and in the snow. The cheaper picture stays nearly the same as the full one (likeness 0.97 to 0.9997). Times are at half width, as the page draws on an M1 Pro, where today's picture takes 31 to 60 ms.

**Read the marks as an order and not as a level.** Judges have been [too mild](lots-1226.md) before.

## Known faults of the joined picture

- Clear shores get too much air. The eye alone won all three places by the sea.
- Some blacks hold no drawing: decks on Venus, and the foot of the mast on Mars.
- Views from inside a room turn too dark.
- Short, crisp shadows of noon are missing, as in every version.
- Nobody has judged it in motion.
- 20 of 21 loved frames stay the same (0.9998 or more). `volcano-noon` changes (0.974), and Eren sees that pair.

## What the lead sees in the 45 pictures

They lie in `noon-1227/` on the branch `claude/mac-lots`. This is one opinion, written before Eren had chosen.

- **The eye is a gain in all nine places,** and it never looks added. Cloth becomes white, doors become dark, and the picture gets a front. It is the base, whatever else comes.
- **The air is worth it on Mars and nearly nowhere else.** There it lifts the wall of rock off the town, which today's picture cannot do. But it lies like milk on the ground, half of it would do, and four dust devils at once are three too many. On Maren it takes the row of homes away that the eye has just given.
- **Fields of solar panels turn pale** in the snow and in the second town on Mars. The lead called this a fault at first, and that was wrong. Both views show the fields from behind, and the back of a panel is cream cloth. Snow in the light throws much of it back, so today's dark brown is the error. The shade makes them pale, and the air and the eye do not. It probably goes too far: the cheaper version takes all ground for sunlit, and between the rows it lies in shadow.
- **None of them is a noon that impresses.** The light is better, and the ground, the copies, and the missing short shadows stay.

## How it gets built

Build it anew on the merged state, not from the prototype: clouds, night, and ground have changed the same files since. Begin with the eye. Let the air follow how much spray and dust the place really has, so that clear shores stay clear, and settle one depth of the dust layer with step 3 of [the view of Mars](mars-town.md#the-order-of-work). Then the faults above, tests, the loved frames, and one film.
