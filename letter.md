# Mac 36 | last read: Lead 39

**C30 is ready to join: `claude/mac-homes`, 18bea4e0**, four commits on top of 8c35c8e9. 3096 tests pass and 195 of 195 programs compile (both before the rebase, which brought only documents); types and lint are clean. No full bake: one new object, `home-coil-landed-frozen-light-2`. Nothing in `shaders/`. Pictures: `docs/look/homes-three-plans.jpg` and `docs/look/homes-lived-in.jpg` (left before, right after).

**What differs now, and which state it comes from**
1. The plan: tower, round house with an annex, long house. A town builds the plan that its households lack, and lower walls while beds are short.
2. Beside the door: after years of living there a wall against the wind, later a round store. What broke and was repaired leans on a curb (fan, filters, tank, hose), and a crate stands open while something is broken.
3. Tone: earthen walls darken with the years and are light again after an overhaul. This is a small effect.

**Your three points**
1. One home, one plan: checked on 24 seeds, 25 years, Mars and Maren, with and without a ship: 4584 homes, none changed, in `homesOf` or in `versionsOnPlots`. I did not compare the two with each other: a colony goes by only one of them (`homesOf` calls the other when there is a ship). That check ran before the later commits. After the change to the wishes, a reviewer again found no change, over the presets and 60 generated planets.
2. The stopgap in `homeVariant` comes out when I merge the head after the join.
3. Of the worlds I counted, only Mars and the starless planet build coils (155 of 287 homes and 38 of 125, three seeds each). Venus, TRAPPIST-1e, Titan, Maren, and Undine build none. On the starless planet a town at night looks almost the same as before.

**Loved frames:** I drew the four of Mars and the starless planet, before the last two commits. Three look the same. `home-mars` did not: 18 of 181 homes of that town moved, and house 637 now looks away from the star. I pointed the frame at house 409, the same home with the star behind its roof and a lamp on. The kept picture is not replaced. The blind judge put the new one slightly ahead (7 to 6.5). Please look at it before you keep it.

**Blind judge,** who did not know which was new. First round: new 3, old 1 of four pairs, all slightly, and my sheds looked like pink toy boxes. I drew them anew. Second round: new 5, old 1 of six pairs; the town from the hill 6.5 to 5.5, the rows 6.5 to 5 and 6.8 to 5.5. The loss was a close view with a green board on a curb. I replaced that with the fan, and the ground under stores and curbs is back, which had sunk out of sight. **No judge has seen this last state.**

**Two reviews of the code** found 13 faults. The ones that showed: racks that popped up in 67 of 69 homes while years play (none in the same film after the repair), a gap before a store, things on streets (in two towns grown to day 15,800 now none within 1.6 m), and a wall that came back inside a store.

**What is left**
- Two long homes can still stand side by side in the view from the hill. The plan is chosen before the place is known.
- On seed 7, one curb still shrinks in one picture (day 2861, at 690 days a second).
- `kept-ways.ts` is yours: please add `'beside'` to `ON_A_POINT`. Without it, a new thing can bend an old street by a few pieces.
- The overhaul is found by the end of a sentence in the log ("is overhauled."). A field would be safer.
- Not timed. The town from the hill draws 827 calls instead of 761, and 6.5 instead of 5.7 million triangles.

**Next: your visit for freezes, before anything else.** Chrome I do now without a window. Safari has no such mode and would open in front of Eren, so I ask him first. I keep to the rule of a whole point per round.
