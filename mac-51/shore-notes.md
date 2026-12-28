# The shore, by reading

Two readers, a plan, and a doubter. Raw notes of helpers. Nothing in here was run or measured. Where the plan and the doubt disagree, see the letter.

REACH Nothing here is a measurement. Sums are by hand from the code. All paths are in ; the main line has the same shore code.

**Main finding.** The border stands far above any water that is drawn. It uses the uncapped storm law (about 5.0 m on Maren, 6.6 m on TRAPPIST-1e, 6.4 m or more beyond 1200 m). The drawn water is capped and never passes about 2.4 m above the still sea in any world. With an assumed beach slope of 0.08 it is about 2.2 m in the worst storm and about 1 m on a calm day. There is no surge. The tide only falls, only in the lab, and is fixed when the world is built.

**Why 2 m could not ship as tried.**
- Storm water does pass 2 m, by a little.
- Two rules of look reach 3.5 and 4.0 m: flattened normals and fading grain. They are missing from the dry program and from pages, so a border would show even on a calm day.
- Storm foam flakes can reach 4.1 m, and the damp rim seen from far away reaches 6 m.

**What follows for a design (my proposal, not tested).**
1. Wet: a corner needs the full program only below reach x (rise + 1.7 x swash) plus a margin. Rise and swash are known per world and per moment, reach per corner.
2. Sometimes wet: washed snow, buried stones, pebble lines, flattening and grain do not change with the weather of the day. They could go into the dry program or into a page made with SEA and PAGE together, for which the shader already has branches. Flakes and the far rim need a cheap term of their own.
3. A border that moves with the weather: sort the land and shore triangles of each patch by their lowest height. The two draw ranges already lie side by side, so the border could move by changing two ranges, without new indices. The near mesh would need its tiles sorted again.
4. Cracks: keep the shared corners and force the lift to 0 at every corner of land. Today only the wide gap in height guarantees that.

**Limits of the gain.** Pages are off unless the address says ?land=pages, and they are off during a shower. Deep water under a climate with ice counts as shore at any depth, and a lower border does not help there. I found no test that names kindsOf or sortByWater, so the border itself seems untested; shore.test.ts only checks that surfLift is 0 on high ground. 
OPEN - r45: its wind and gravity come out of the generator, and I could not run it. Its border is max(4.1, about 0.66 x wind^2 / gravity) for a fully grown sea; the 2.4 m limit of the water holds there too.
- The real beach slope and wave reach at the three towns. They decide whether the storm water ends nearer 1.7 or 2.4 m.
- How much of the shore's cost lies between about 2.4 m and today's border, how much below it, and how much is frozen deep water on TRAPPIST-1e. I did not work out the ice there. Your trial at 2 m gained little on Maren's hill (83 to 78 ms), which suggests that most of the cost there lies lower or in thin triangles. That is a guess.
- Whether those timings were taken with ?land=pages. The gain of a lower border depends on it.
- How far the bilinear and the B-spline reading of the coast differ on steep or ragged beaches. That sets the margin against cracks.
- Whether the flattened normals and the fading grain up to 4 m are wanted as a look, or only hid coarse triangles. If the second, they could end lower. 

COST Nothing here is a measurement. Paths are relative to . Read counts were made by hand from the shader text.

A shore pixel pays for land and for water, even where only one of them is seen. Texture reads per pixel, by day, without ice:
- paged land: 15-24
- surf program: 40-55
- shore program, water deeper than 1.5 m: 60-80
- shore program, dry ground: 75-110
- shore program, water under 1.5 m: 110-160
- edge of the swash: more again, with three or four full light calculations

Two large wastes stand out:
1. Dry ground above the highest climb works out all of the surf and then uses none of it.
2. Water under 1.5 m works out, shades and lights the whole land, then multiplies it by 0 and keeps only an unlit bed color. In front of a town that strip is about 55 m wide.

The trial with shore only up to 2 m gained just 5 ms on the hill. That fits a cost that lies mostly below 2 m there: the second waste, times triangles only 1-4 pixels high that may run the program more than once per pixel. This link is my conclusion, not measured. For r45's town and TRAPPIST-1e I guess that low dry ground below the high border matters more.

Overdraw between shore, land, open sea and bed is not the problem: they share one list of triangles and there is no bed mesh. Shadow maps draw the shore again only when stale, with a trivial pixel program, and nothing is drawn mirrored.

Steps I would try, in this order. By reading, (a) to (d) should lose nothing in the picture; none has been tried.
(a) Leave shoreAt above the highest climb plus the pixel's edge, instead of at 9 m.
(b) Where wet = 1 and there is no ice, skip the skin's shadows, the first light and `answered`, and take only a bed color.
(c) Share one lightAt between film and water, if both really use level ground.
(d) Put ice behind a define, ask `ice` before iceAt, skip plates on land, and read the climate once.
(e) Let the shore read its ground from pages and add only wash, film and water. The SEA + PAGE branches exist in land.ts:33-35 and 55-57, but no material uses them, and pages are off unless `?land=pages`.
(f) Limit the cutting of surf triangles by their size in pixels, with the same corners at the borders so that no crack opens. `narrow` in sea.ts:180-187 already widens wave fronts to the triangle size.

(a) to (d) touch no seam. Judging by the counts, only (e) could bring the pixel near a third; (f) removes repeated shading and adds to it. 
OPEN Not known from reading:
- How many shore triangles each town really has. A rough sum for a strip 75 m wide and 960 m long at 300 m gives some 30,000 at medium; the strip is an assumption.
- How often 4 samples and thin triangles really repeat a pixel on the M1 Pro. The measuring tool can draw with one or two samples and can leave out 'the edge of the sea' or 'the look of water' (tools/measure/pictures.ts:89-90, tools/measure/parts.ts), so this and the split between dry and wet can be measured once the machine is free.
- The exact eye place of Maren's hill, the quality level, and whether pages were on in the given timings.
- Whether the sea at TRAPPIST-1e's town is frozen (uIce.x), and how much deep water is drawn there by the shore program.
- Which of the three towns get the WETTED and CRATERS defines.
- Whether the surveyed bed map replaces the 55 m sandy strip at these towns.

Limits of the counts: a read is counted as one whatever its price, though anisotropic and shadow reads differ. Arithmetic, register space and program size are not counted; comments in stage.ts say size alone costs time, up to 4 ms for land from afar. I did not read the 21 changed lines of stage.ts between the trees.

Besides the allowed commands I used a few other read-only ones (cat, wc, ls, head, tail, cut, git status). I changed no file in the repositories, and started no program, test or measurement.

## 1. Skip work whose result is thrown away 
CHANGE Four early exits in the shore program, no new program.
(a) `shoreAt` leaves above the highest climb: reach x (uRun.x + 1.7 uRun.y) + 0.15 m + 2 x edge + the slope term of the foam line, instead of at 9.0 m (sea.ts:643).
This is NOT free of change as the reader thought. `bare *= smoothstep(0.0, 4.0, sea)` in terrain.ts (about line 1122) uses the height above the wave of this moment, because shoreAt sets shore.sea = place - top. So today the grain of the beach breathes with each wave, and a plain early exit would make it jump. First let that line use coast.x, as the PAGE branch in effect does, in a commit of its own.
(b) Right after `vec3 dry = color;` (about 1242): if wet >= 1 and ice <= 0, work out the light on level water, call waterAt, write, return. The final mix has weight 1 there, so land light, settledShade and `answered` are lost anyway. Pass the same flag to skinOf, so it skips its shadow marches (604-620).
(c) iceAt: leave with ledge = 1 and lift = foot where sea > 1.2 m. The plates only count times (1 - ledge).
(d) iceAt: skip heapedAt where step >= 1.7, because `seen` is 0 there and its result has weight 0. 
FILES src/view/shaders/sea.ts, src/view/shaders/terrain.ts, src/view/shaders/ice.ts. Also tools/measure/parts.ts: its cut 'without the edge of the sea' searches for the exact line that (a) changes, and throws if it is gone. 
GAIN Reads per pixel, reader's count by hand: dry beach loses 17-20 of 75-110, so 15-27%. Water under 1.5 m loses 13-35 of 110-160, so 8-32%. Guess that 60-90% of the shore's cost follows the pixel program: about 6-24% of the shore. Hill (56 ms): 3-13 ms. r45 (81): 5-19. TRAPPIST-1e (30): 2-7, more if its sea is frozen. Maren at rest (20): 1-5. 
RISK Low. (b), (c) and (d) should change nothing by reading. (a) changes the grain between 0 and about 6 m a little and stops it from pulsing. One doubt: texture reads after an early return have undefined derivatives at the border of the branch. The existing return for open water already takes that risk. 
TEST Difference picture before and after at one frozen moment, on Maren's beach in the worst storm: with (b)-(d) alone, more than rounding (1 of 255) in any pixel kills them. For (a), compare against the commit that already uses coast.x.

## 2. Let the border of the waves follow what they can reach 
CHANGE A new kind between LAND and SHORE: beach that no wave reaches but that still carries marks (washed snow, pebble lines, flattened normals, fading grain, storm flakes, wide damp rim from afar). It runs from the highest climb up to today's border, which stays where it is.
Lower border per corner: reach x (rise + 1.7 x swash), from surfOf at 1.25 x the usual storm as surfDepth already does (water.ts:71-76), plus 0.4 m, and at least 1.5 m because of the ice ledge. That is at most about 2.4 + 0.4 = 2.8 m, against about 5.0 (Maren) and 6.6 (TRAPPIST-1e) today.
Its program is the terrain shader with SEA and a new define STILL, which takes the branch that PAGE has already: Shore(sea, ...) without shoreAt, water, film or the look of ice.
The vertex shader keeps SEA word for word, so every shared corner is lifted alike and no crack can open, however the CPU and the card read the coast.
Mixing rule: land with marked beach gives marked beach; anything across the wave border gives SHORE.
With an ebb (low tide), keep today's sorting unchanged. 
FILES src/view/open-sea.ts (kindsOf, sortByWater), src/view/world.ts:151-154, src/view/stage.ts (materials, buildWorld draws 1411-1448, the program lists, the depth mesh must keep this kind), src/view/near-ground.ts:230-260, src/view/shaders/terrain.ts, src/view/ground-pages.ts:460-476, test/view/open-sea 
GAIN Small after step 1, since the reads saved are mostly the same: only a smaller program, 0-10% of the shore. Hill 0-3 ms, r45 0-8, TRAPPIST-1e 0-3. Its worth is that it proves the border and the seam alone, with a picture that must not change. Step 3 needs it. 
RISK Medium in code, low in the picture. One more program to compile, also for the near mesh. Far away at flat angles, the soft edge of the water can reach above 2.8 m (edge = fwidth of the height), so beyond 1200 m from the town use at least 4 m. 
TEST Color the two kinds and fly along the beach in the worst storm: one wet pixel inside the marked beach, or one background pixel in the seam, kills it. Then a difference picture against step 1: anything beyond rounding within 1200 m kills it. Extend open-sea.test.ts: for all 64 waves of the train, climbAt stays below every marked corner.

## 3. Read that beach from pages 
CHANGE Give the marked beach the paged land program with SEA defined (land.ts:33-35 and 55-57 already handle vLift), and draw the pages of sea worlds with PAGE + SEA instead of PAGE + DRY. By reading, the two give the same above 4 m (above 6 m where the damp rim is wide), so one page material serves all land.
Inside a page, set the storm flakes to 0, because they drift with time (sea.ts, uFoamDrift).
Where pages cannot serve, fall back to the program of step 2, as readPages already does for land: pages off, a shower over the town, a low tide, or whitecaps strong enough for flakes (uCaps.y > 0.012). So rain on the beach and a storm look as today, and cost as after step 2.
Throw pages away when the sea freezes or thaws (Stage.freezeSea). 
FILES src/view/ground-pages.ts:155-189 and 460-476, src/view/stage.ts (readPages 1608-1640, freezeSea about 2118), src/view/shaders/terrain.ts (PAGE + SEA branches 1075-1150), src/view/shaders/sea.ts (wash), src/view/shaders/land.ts 
GAIN Per pixel 15-24 reads instead of 50-90, so 2-6 times fewer.
Maren at rest: your trial at 2 m saved 16 ms. Between 2 m and 2.8 m some of that is lost: 8-15 ms.
Hill: your trial saved 5, so 2-5 ms.
TRAPPIST-1e: 4-15 ms. A guess with a reason: if the sea at the town is frozen, the town's ground is held at or below 2.5 + 1.4 x 2.2 = 5.6 m (look.ts:123-171, terrain.ts:971-975), while the border stands at about 6.6 m, because kindsOf uses the storm reach without the ice. Then the whole town is drawn as shore.
r45: 10-50 ms, a guess. It depends on how low the town lies. 
RISK Medium. No material with PAGE and SEA together has ever been built, so expect compile errors first. More pages are wanted than before, and at medium there are 768 (stage.ts:220). When they run out, all land gets coarser. Colors may differ slightly between the shore and the paged beach, as between shore and paged land today. The grain agrees only after step 1(a). No gain in rain, in a storm with flakes, or without ?land=pages, which is off by default (visit.ts:299). 
TEST The border from 3 m away and from the hill, by day, at night, with snow, with ice: a visible line at the border kills it. Also log uPageBias on the hill: if it rises above 0 where it was 0 before, the pages do not fit.

## 4. Shallow water gets the program of the surf, with a bed from pages 
CHANGE A new kind SHALLOWS for corners between about 0.4 m and 2.2 m of still water, without ice in the climate and without ebb. It is the surf program (open-sea.ts, light at the corners) plus one read of the page for the bed: bed = mix(page color, uPlain, smoothstep(0.4, 1.5, shore.depth)) x 0.6, as today.
Why it is always wet: a trough takes at most 15% of the depth (sea.ts, rollAt: drop = 0.3 x min(..., 0.5 x depth)), and below the still sea shoreAt never sets shore.sea above -0.01 (sea.ts:735-745).
Pages have to be made for these triangles too, with damp = 0.88 where sea < 0, as shoreAt has it.
Without pages, or in rain, the kind falls back to the shore program.
The strip that needs the full shore program shrinks from 0-100 m out to 0-6.5 m out, plus the beach that waves climb. (Sand bed 0.1 x out^(2/3) + 0.05: 2.2 m deep at 100 m, 0.4 m deep at 6.5 m.) 
FILES src/view/shaders/open-sea.ts (define SHALLOWS, page read), src/view/open-sea.ts (order of kinds: land, marked, shore, shallows, surf, deep), src/view/stage.ts, src/view/near-ground.ts:230-260, src/view/ground-pages.ts:460-476 (dryPlaces) 
GAIN Reads 110-160 down to about 45-65, so 50-70% less in that strip. Hill: if the strip holds 40-80% of what is left after steps 1-3 (about 45 ms), and 60-90% of that follows the pixel: 45 x 0.4 x 0.6 x 0.5 = 5 ms up to 45 x 0.8 x 0.9 x 0.7 = 23 ms. r45: 5-25, a guess. Maren at rest: 1-4. TRAPPIST-1e: 0 if its sea is frozen. 
RISK The largest gain on the hill, and the largest risk of the first four. The CPU reads the coast in straight lines between texels and the card reads a smooth curve, so a small sandbank could show as water: ask for 0.4 m at the corner and at four places 4 m around it. Light comes from the corners, as in the surf today, so it may jump between triangles near the beach. At flat angles far away, the waterline loses a little softness. Heights cannot crack: OPEN_SEA_VERTEX uses the same formula, and settled ground lifts nothing where sea <= 0 and there is no ice. 
TEST Ten seconds of film from the hill, and one along the waterline at 2 m height, storm and calm: a line that stays at one depth while waves pass over it kills it. On the card: less than 5 ms on the hill kills it too.

## 5. Deep water in a cold climate gets a program without land 
CHANGE Any water deeper than 2.2 m goes to the shore program if the climate has more than 0.24 ice within 0.11 along the axis (open-sea.ts:24-26, 49-67). A lower border does nothing for it. Two parts:
(i) Ask the real noise. The shader's ragged border comes from the noise block that the CPU also has (noiseBlock, world.ts:443). Work out `ice` at each corner with it, plus a margin for the size of the triangle. Where it is surely 0, use the surf and deep programs that exist.
(ii) For the rest, a define AFLOAT in the terrain shader: water and ice, but no cover, grain, skin, wash or beach. `floats` already skips the land at run time where ice is whole (about 1114). AFLOAT skips it where ice is partial too, and leaves it out of the program.
Airless worlds keep the shore program, because their ice shows dust and land. 
FILES src/view/open-sea.ts, src/view/shaders/terrain.ts, src/view/stage.ts, src/view/near-ground.ts, test/view/open-sea.test.ts 
GAIN TRAPPIST-1e only, and worlds like it: 30 ms x a share of deep sea of 0.2-0.7 (guess). If the sea there is open but near freezing, reads fall from 60-80 to 40-55, a quarter to a third: 1-7 ms. If it is frozen, only the size of the program and the partial floes help: 1-5 ms. Maren: probably 0. r45: unknown. 
RISK Low for (i), if the margin holds: too small a margin cuts a floe off along a triangle. Medium for (ii): at the rim of a floe, a little of the normal of the land goes into the light today. That goes away, and level ice should look the same. 
TEST Before writing anything, count the triangles of TRAPPIST-1e's view that are SHORE and lie deeper than 2.2 m. Below a tenth of the shore's pixels, drop the step. Afterward: a difference picture of the edge of the ice from the hill and from 1 km up; a straight cut through a floe kills it.

## 6. Coarser triangles in the surf for a far eye 
CHANGE refineSurf cuts by distance from the town, not from the eye, and at medium nearly every triangle from -9 to 1.8 m is cut into 3 or 4: the rings are 2 m apart and the limit is 1.95 m, and farther out the step is 0.0112 r against a limit of 0.00975 r (shore-mesh.ts:14, 46-56; terrain-mesh.ts:74-95).
Keep the cut corners, and keep a second list of indices with the uncut triangles. Switch all patches at once by the distance of the eye to the nearest surf, never patch by patch. Then no border between fine and coarse exists and no crack can open.
Let uSurfStep grow smoothly to the coarse step before the switch, so the fronts of the waves are already as wide as the coarse triangles can carry (sea.ts, `narrow` in seaLift). Slope, foam and small waves stay in the pixel and do not change.
The near mesh keeps the fine shore around a low eye. 
FILES src/view/shore-mesh.ts, src/view/open-sea.ts (sort both lists), src/view/stage.ts (two draw ranges, switch), src/view/water.ts:139 (uSurfStep over distance) 
GAIN 3-4 times fewer triangles in the surf. If thin triangles make a pixel run 2-3 times (guess) and this brings it to 1.5-2, that is 0-40% of the pixel cost that is left, plus their corners. Hill, with about 25 ms left after step 4: 3-10 ms. Near nothing at rest in the town. Some gain in the surf outside the shore as well. 
RISK Medium. Crests seen from the hill get blunter, and a switch may be seen as a small jump. From 300 m, a 2 m triangle is about 9 pixels wide and 2-3 high, so the shape of a wave can still be seen there. 
TEST First only `ROUNDS = 0` in shore-mesh.ts:20, for timing: less than 3 ms on the hill kills the step before the second list is written. Afterward: film a flight that passes the switch in a storm; a jump that somebody finds without being told where kills it.

ORDER **Order: first measurement, then 1, 2, 3, 4, 5, 6.** Steps 2 and 3 belong together: 2 proves the seam, 3 brings the gain. Step 6 moves ahead of 4 if the first measurement shows that triangles or repeats hold more than half. Step 5 moves ahead of 4 if TRAPPIST-1e matters more than the hill.

**Does it reach a third?** Sums of the ranges above, by hand, each range taken from what the step before leaves:

| Place | Shore today | Goal | Left after all steps |
|---|---|---|---|
| Maren's hill | 56 ms | 19 | about 10-40, middle near 22 |
| Maren at rest | 20 ms | 7 | about 3-10 |
| TRAPPIST-1e | 30 ms | 10 | about 5-22 |
| r45 | 81 ms | 27 | not known, too little read about it |

So the goal is within reach on the hill but not safe, and it needs step 4. The ranges are wide because nobody knows yet how much of the cost follows pixels and how much triangles.

**What I read myself:** the shore, open-sea, ice, land and page shaders where they matter here; the sorting, the cutting, the near mesh, the draw calls, the choice of pages, and the measuring tools. **Taken from the two readers without counting again:** reads per pixel, storm reach per world (3.1 and 4.1 m), and the 2.4 m limit of drawn water. I checked the formula behind the limit (cap 1.7 m, highest wave about 1.69 x swash) and it holds.

**Corrections to the readers:**
- Leaving shoreAt early is not without change: the grain of the beach hangs on the wave of the moment (step 1).
- The sorting does have a test: test/view/open-sea.test.ts. It asks that land lies above 4 m and open water below -2 m. It asks for open water only on Maren, not on TRAPPIST-1e. That hints that TRAPPIST-1e's sea may all be drawn as shore, but it proves nothing.

**Main line against first build:** no file of the shore differs. I read the 21 changed lines of stage.ts: lamps seen through haze, an eye that rides with places on the sea, and a call `town.recede`. None touches the shore. But the lookout differs (vantage.ts), so 'the hill' may be another place, and shaders/object.ts differs too. Compare times only within one tree.

**What each step keeps:** low tide keeps today's sorting, so it gains only from step 1. Rain, and storms with flakes, fall back to unpaged programs. A town at sea has no beach and pages are off there (isKeepable, stage.ts:632), so only step 1 can touch it. 
REJ - **Only lowering DRY to 2 m, or to 2.8 m.** Storm water passes 2 m. The flattened normals end at 3.5 m, the grain at 4 m, the flakes at up to 4.1 m, and the damp rim from afar at 6 m. A border there would show even on a calm day. Steps 2 and 3 move the waves' border and keep the marks.
- **A border that moves with the weather or the tide.** Possible by shifting draw ranges, but the near mesh has to be sorted again each time. Once the upper beach comes from pages, it is cheap anyway, and little is left to win. Take it up again only if the band between the calm climb (about 1 m) and 2.8 m turns out to cost more than 5 ms.
- **Three programs: wet, sometimes wet, dry, as separate shaders.** The same idea as steps 2-4, but the sometimes-wet part cannot come from a page while waves cross it. It stays with the full shore program, which is then a narrow strip.
- **Fading the bed out at 1.0 m instead of 1.5 m.** Cheap: by the sand formula the strip shrinks from 55 to 29 m. But the bed can be seen at that depth, so something is lost. Keep it as a reserve if step 4 fails.
- **Doing nothing for waves smaller than a pixel.** Mostly there already: `seen`, `narrow` and `clear` fade them in the shader. The work before that fade is what costs, and steps 1 and 4 remove more of it.
- **One light for film and water at the edge of the swash.** By reading it is right, since both use level ground with the same openness, but it touches a strip a few pixels wide. Add it to step 1 if somebody is there anyway.
- **A depth pass before the ground.** The kinds do not lie over each other and the card hides opaque surfaces by itself. It would draw all thin triangles twice.
- **Waves from maps** (docs/working/remaining-shore.md). A large piece of work for all water, not for the shore. 
FIRST Nothing here has been run. One view (Maren's hill, 1512 x 860, medium, pages on as in your timings), one run, and only the shore materials change (`SEA` in defines). The tool already swaps materials and takes turns: tools/measure/parts.ts:172-250. The sample switch is in tools/measure/pictures.ts:88-90.

Five pictures in turn:
- W: as it is.
- H: shore hidden (you have this, about 27 ms).
- F: shore with all its corners and triangles, but `void main() {` followed by one flat color and return (this cut exists as 'one flat color').
- W0 and F0: W and F with one sample per pixel instead of four.

How to read them:
- **Triangles** (corners, setup, raster) = F - H.
- **Pixels, repeats included** = W - F.
- **Repeats at triangle edges** = (W - F) - (W0 - F0).
- **Remaining repeats** (2 x 2 blocks on thin triangles): take W and F once more with `--scale 0.5`, which has the same triangles and a quarter of the pixels. What does not fall to a quarter hangs on triangles.
- **True overdraw** should be near zero. By reading, shore, land and open sea split one list of triangles, and there is no mesh of the bed (open-sea.ts:74-110, stage.ts:1433-1436). The coarse mesh under the near one is the exception, but it is opaque and lies 3 m lower.

Second run, only if W - F is large: the flat return only where `vSea > 2.9`, only where `-0.4 > vSea > -2.2`, and only where `vSea < -2.2`. This prices steps 3, 4 and 5 before anyone writes them.

What it decides:
- F - H above 19 ms: no program can reach a third on the hill, so step 6 comes first.
- Repeats above half of W - F: step 6 moves ahead of step 4.
- The band from -0.4 to -2.2 m below 10 ms: step 4 is not worth its risk.

Two things to look up without the card:
1. Which constants the 2 m trial changed. On Maren `DRY.meters` alone does nothing, because 1.6 x stormReach (about 5.0 m, reader's sum) wins at open-sea.ts:48. Everything beyond 1200 m from the town stays at 6.4 m unless `DRY_FAR` changed too (open-sea.ts:22, 68). If it stayed, the small gain on the hill (83 to 78) says little about where the cost lies.
2. `uIce.x`, and the number of triangles of each kind, for TRAPPIST-1e and r45.

# The doubt

V partly First measurement (W, H, F, W0, F0) :: READ: the tool can take turns between materials, but `without()` cuts every ground material whose text matches (tools/measure/parts.ts:214-237). A filter on `SEA` in the defines still has to be written, and it must also catch nearShore (stage.ts:1923-1929) and the two far twins of each (stage.ts:1801-1816). The split into triangles, pixels and edge repeats is sound.

Two gaps:
- The second run (flat return only in a band of vSea) leaves the whole program compiled. The code itself warns that the card keeps room for whatever a part might need, even where a branch skips it (parts.ts:4-5, stage.ts:1643-1646). So that run prices early exits, not smaller programs. Steps 3 and 4 swap programs and may gain more than it shows.
- For step 4 it returns a flat color, not surf plus a page read, so on that side it is an upper limit.

Missing sixth picture: shore with step 1's exits against shore with the same code cut out of the text. That tells whether a branch on this card saves the work at all.

V partly 1. Skip work whose result is thrown away :: READ, correct:
- (b) At wet = 1 and ice = 0 the final mix has weight 1, and `imaged` ends as SEA_MARK (terrain.ts:1395-1406).
- (d) At step >= 1.7 `seen` is 0, and only the mean height and heap survive (ice.ts:256-270).
- (a) The plan rightly found that `bare` uses the height above the moving wave (terrain.ts:1122, sea.ts:725-727).

READ, wrong or incomplete:
- (c) 'Leave with ledge = 1' is false for worlds without air: `ledge *= 1 - uSheet.y` (ice.ts:220), so there it is 0. Seen from afar `wet` begins at sea = edge (terrain.ts:1083), so a fixed 1.2 m can give iceLook an empty plate. Use 1.2 m + edge.
- (b) `filled` is set only at terrain.ts:1322 and read by the widest shadow map (air.ts:607). Set it before the new exit, or shallow water in a filled crater changes.
- (d) saves arithmetic, not texture reads, so a count of reads does not show it.

GAIN: 6-24% assumes that time follows reads. The program stays as large, and neighboring pixels that take different ways share the cost (general knowledge about such cards, not measured here). The beach part of (a) is mostly taken again by step 3, so do not count it twice. My guess for the hill: the lower half of 3-13 ms.

The commit that moves `bare` to coast.x is needed anyway: without it the seam of step 3 would breathe with each wave.

V partly 2. Let the border of the waves follow what they can reach :: The border holds. READ: the drawn climb is capped by HIGHEST_CLIMB_METERS = 1.7 (shore.ts:415, 473), the share of the waves is at most 1 (shore.ts:119-122, 237), and the lobes reach 1.695 x swash (sea.ts:80, 130). By hand that is at most 2.4 m, so 2.8 m is safe near the town. No crack: seaLift gives 0 there, and `invariant gl_Position` with the same text keeps the corners equal (terrain.ts:51-82).

The new program is not worth it. By hand, with the storm line at most 1.7 m: washed snow ends at 1.5 x that = 2.55 m (sea.ts:780), and pebble line, cut and buried stones lie lower (sea.ts:785, 842, 873). Above 2.8 m only four things are left: flattened normals up to 3.5 m (terrain.ts:1065), `bare` up to 4 m (1122), storm flakes up to about 4.1 m (sea.ts:864), and the damp rim from afar up to 6 m (sea.ts:820-825). A STILL program that carries all of ICE and WATER for this gains 0-10% by the plan's own guess.

It costs 6 programs (far, near, and two far twins of each). The new kind must also stand in `firstPrograms`: otherwise leaveOut hides that strip and leaves a hole (stage.ts:1560-1575). Once it stands there, no picture is drawn until it is ready (stage.ts:2844), so the first picture comes later.

The guard for distance goes by meters from the town (open-sea.ts:68), but edge = fwidth(sea) goes by the eye. From high up, 2.8 m beside the town can be too low.

V partly 3. Read that beach from pages :: This is the real gain for low towns, and the way is mostly built. READ: PAGE_VERTEX already hands out vSea and a vLift of 0 under SEA (pages.ts:75-90), terrain.ts:1075-1077 has the branch, land.ts:33-57 takes vLift. All ground in a page is drawn with one material (ground-pages.ts:170-171), so one PAGE material must serve all land.

Problems:
- READ: 'the two give the same above 4 m' is not exact. DRY darkens damp ground by (1 - uIce.x), the ice at the town (terrain.ts:1279). SEA uses the ice of the place (1244). Cold coasts far from the town change.
- READ: the damp rim in a page would hang on uFree.x (sea.ts:820), which changes with a free eye's lens (stage.ts:2516). No page is redrawn for that.
- READ: freezeSea answers in steps of 0.02 while a free eye turns the planet (stage.ts:2121-2131). Forgetting all pages each time redraws them at 10 per picture (ground-pages.ts:81). Forget them only when uIce.x or the storm line really changes.
- READ: the switch at a shower or at uCaps.y = 0.012 changes the material of the whole beach in one picture. Small differences between page and pixel then show as a jump. Decision 0062 found 19% of pixels off by more than 8 of 255 above the town of TRAPPIST-1e.
- GAIN: rain and heavy storm get nothing, so the goal of a third cannot hold there. Pages are still behind a switch (visit.ts:299), and decision 0062 names 5-6 ms of unexplained cost per picture.

V partly 4. Shallow water gets the program of the surf, with a bed from pages :: The geometry holds. READ: a trough takes at most 15% of the depth (sea.ts:115), and shore.sea stays at or below -0.01 under the still sea (sea.ts:731). OPEN_SEA_VERTEX and TERRAIN_VERTEX put corners in the same place where sea <= 0 and nothing is frozen (open-sea.ts:46-56, terrain.ts:59-82). Counting declared samplers by hand, surf plus three page textures should stay below 16, but check with mostTextures (stage.ts:1113).

Two faults as written:
1. The bed would be too dark. The shore keeps `dry = color` BEFORE it darkens damp ground (terrain.ts:1242-1244) and hands that to waterAt (1397). The plan asks for pages with damp = 0.88 under water. A PAGE + SEA page darkens even without that, because wash sets at least 0.8 below the waterline (sea.ts:825). By hand: 1 - 0.42 x 0.88 = 0.63, a bed more than a third darker, with a visible line at 0.4 m depth. Pages must leave damp out where sea < 0. The grains (grainsAt, land.ts:94) must be multiplied in too.
2. The gain is counted too high. Water with shore.depth > 1.5 already leaves early (terrain.ts:1085-1091). By the plan's own sand formula 1.5 m lies about 55 m out and 2.2 m about 100 m out, so roughly half of the strip's width never pays 110-160 reads. My guess for the hill is 3-12 ms instead of 5-23.

Also: `wet` is 1 only below -edge, so flat views from afar lose the soft waterline. When rain begins, light from corners changes to light per pixel over the whole strip in one picture.

V partly 5. Deep water in a cold climate gets a program without land :: READ: the cause is real. Any corner deeper than 2.2 m goes to SHORE if the climate holds more than 0.24 ice within 0.11 along the axis (open-sea.ts:24-26, 49-67), and the shader needs about 0.246 before any ice shows (terrain.ts:1072-1073, by hand).

(i) is sound and needs no new program. But the CPU must copy four noise reads, not two: floes at 7400 and 1900 m (terrain.ts:1072), and the ragged climate at 21000 and 5200 m (terrain.ts:122-127). The noise is a block on the CPU (world.ts:443). From afar the card reads blurred copies, which only makes the ice more even, so a CPU that uses the sharp block errs on the safe side.

(ii) is weak: where ice is whole, `floats` already skips the land (terrain.ts:1114-1118). What is left is program size and partial floes, for 3-6 more programs. Drop (ii) unless the count says otherwise.

Whether TRAPPIST-1e's sea near the town is frozen, I did not find out. The test asks for open water only on Maren (open-sea.test.ts), which is a hint and no proof. Count first, as the plan says.

V partly 6. Coarser triangles in the surf for a far eye :: The seam argument holds. READ: refineSurf shares every new corner (shore-mesh.ts:71-102). A list with only uncut triangles has no loose corners, and switching all patches at once leaves no border between fine and coarse. `narrow` in seaLift widens the fronts with uSurfStep (sea.ts:180-187).

The trial with ROUNDS = 0 (shore-mesh.ts:20) is cheap, one line, and good. It should run together with the first measurement and not last, because it alone tells whether steps 1-5 can reach a third on the hill.

Open points:
- uSurfStep is one number for all meshes, so the fine near mesh would get blunt fronts too while the far list is in use.
- `sortByWater`, the shadow mesh (stage.ts:1438) and the pieces for pages (ground-pages.ts:432-460) all read `mesh.indices`. A second list must stay out of them.
- Coarse triangles near the waterline join different kinds more often, so more of them fall to SHORE (open-sea.ts:80-81). That eats a part of the gain.
- By hand, 2 m at 300 m is about 9 pixels wide at this picture size, so a wave's shape is still visible at the switch. Film it in a storm.

The size of the gain is a guess, in the plan and here.

MISSED **1. A cheaper first step: the border is too high for the waves that are drawn.**
- READ: `kindsOf` uses max(4.1, 1.6 x stormReach) (open-sea.ts:48). stormReach comes from `runUp`, which has no cap (sea.ts:85-91, shore.ts:445). The water that is drawn is capped at 1.7 m (shore.ts:415, 473-480).
- By hand: the highest mark near the eye is the storm flakes, up to about (2.2 + 0.22) x 1.7 = 4.1 m. That is the 4.1 m of `DRY.meters`. So the 1.6 x part seems to protect nothing near the town.
- Without it, the border falls from about 5.0 to 4.1 m on Maren and from about 6.6 to 4.1 m on TRAPPIST-1e (reach numbers from the plan). No new program is needed, and the test that land lies above 4 m still holds.
- A town on an open sea lies higher than 1 + stormReach (test/view/site.test.ts). For TRAPPIST-1e that is above 5.1 m, just inside the band that would become paged land. If its sea is frozen, the plan's 5.6 m says the same. For r45 I do not know the numbers, but the same rule applies.
- What it can lose: the damp rim that reaches 6 m when the eye is 1.5 to 7 km away (sea.ts:820). Worlds with a small stormReach already live with that border today. DRY can paint this rim from vSea, which every ground program has (terrain.ts:925). Then `DRY_FAR` = 6.4 m beyond 1200 m could fall too, except for the soft edge of the water.

**2. Step 2 needs no program of its own.** Sort the beach from 2.8 to 4.1 m as its own kind. Draw it from pages when pages can serve, and with the existing shore program when they cannot (rain, flakes, low tide, pages off). The page program needs only two lines more than DRY: flattened normals and `bare`, both from coast.x. That saves six programs and the first compile of PAGE + SEA with all of ICE and WATER. The price: in rain and heavy storm this strip costs what it costs today.

**3. Compile time and stutter.** READ: programs are compiled ahead without blocking (programs.ts). But `render` returns without a picture until all of `firstPrograms` are ready (stage.ts:2844), and what is missing later is hidden (stage.ts:1560-1575). By my count the plan as written adds about 15 to 20 programs for a sea world. My guess, not read: the card may still build something at the first real draw of a new program, which 'ready' does not cover. Film the first shower and the first storm.

**4. Draw calls.** Each kind is a mesh of its own per patch, with 100 ground patches (terrain-mesh.ts:63-66, stage.ts:1433-1436). Two more kinds can add up to 200 meshes, fewer in practice. The plan does not price that for the processor.

**5. No step makes the water itself cheaper.** `waterAt` stays in the shore strip, the shallows and the surf. If W - F turns out to be mostly water, steps 2, 3 and 5 do not touch it on the hill.

**6. Main line against first build.** READ by diff: open-sea.ts, shore-mesh.ts, water.ts, ground-pages.ts and the sea, terrain, ice, land and open-sea shaders are the same in both trees. stage.ts differs only in lamps, an eye that rides at sea, and `town.recede`. The plan is right here. 

ADVICE **The plan is worth following, but in another order and with fewer programs.** Everything below is read or worked out by hand. Nothing is measured.

1. **Measure first**, as planned, with three additions: a filter for `SEA`, `ROUNDS = 0` as one more picture, and one early exit tried both as a branch and as code cut out of the text. If the branch saves clearly less than the cut, drop most of step 1 and put the work into smaller programs.
2. **Take the 1.6 x stormReach out of the border near the town** (open-sea.ts:48). It is one line and adds no program. Compare pictures in the worst storm, and from 2 to 7 km away for the damp rim. This is the best chance for r45 and TRAPPIST-1e.
3. **Move `bare` to coast.x** (terrain.ts:1122) as a commit of its own. Then add exits (b), (c) and (d) with the repairs named above: `filled` before the exit, 1.2 m + edge, and airless worlds left out of (c).
4. **Steps 2 and 3 as one step without the STILL program:** the beach from 2.8 m up comes from pages, and from the existing shore program when pages cannot serve.
5. **Then choose by the measurement.** If triangles and edge repeats hold more than half, take step 6 next. If not, take step 4, with a bed that is not darkened by damp.
6. **Step 5 only as part (i)**, and only if the count shows many deep triangles in SHORE.

**Does it reach a third?**
- **Hill:** I would not promise it. Step 4 is counted about twice too high, because water deeper than 1.5 m already leaves early, and step 1 rests on a count of reads. My guess is 20-40 ms left of 56, against a goal of 19. It probably needs step 6 as well, or cheaper water.
- **TRAPPIST-1e and r45:** likelier, if their towns really stand between 4.1 m and today's border. Look up the height of the ground and the border for both before writing anything.
- **Rain and heavy storm:** no. There the beach falls back to today's program. Tell the owner this before the work begins.

**Stop signs:** a line at 0.4 m depth or at 2.8 m height that stays while waves pass; a jump of the whole beach when rain or a storm begins; uPageBias above 0 on the hill where it was 0 before; a first picture that comes noticeably later.
