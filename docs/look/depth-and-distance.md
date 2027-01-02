# Depth on the ground and in the distance

**A design with a sketch behind it.** In place of the gullies of step 2, [water runs over the land](../decisions/0105-the-land-has-worn.md) before anybody sees it. That is built and still switched off: it missed its first goal, and won on twelve worlds by lot. Nothing else of this page is built. Several people made it on 26 and 27 December: some looked for the causes, one designed, and one drew the design and changed much of it. The base is `src/view` at `08bfba3`. The sketch is the commit "wip: sketch depth and distance" on `work/depth`. It is there to read and not to merge.

**Tried** means drawn by the engine and seen, or measured on such a picture. Pictures of the sketch are 480 x 300 at quality medium, drawn in software, unless a size is named. **Computed** means run in Node on the real land without the engine. **Estimate** means neither. No picture of the sketch has run on a graphics card.

![The dusty world r73798 today, and with gullies that follow the slope](depth-forms.jpg)

**What the lead sees in the pictures, and what follows.** The flanks of r73798 become mountains, and that is the best of it. Mars gains little: an edge that is worn, and one ridge that looks like two tents. At a high star, nothing changes there. The ground between the houses, which Eren looks at most, does not change at all, because people have leveled it. So this design alone does not answer his remark. Steps 1 and 2 get built after night and ice are merged. The trial of step 3 comes right after step 1 and does not wait for step 2, since the ground of the town needs it most. Steps 4 to 7 wait until strangers have judged the first three. What others do is collected in [references](depth-references.md).

**The same at 1280 x 800, drawn afterwards, takes some of that back.** From 1200 m, the lit flank is covered with short strokes of one length and one direction, like combed fur. From 200 m, the gullies are soft as if cloth lay over them: no rock comes out at their edges, and no scree lies in them. Both are still far better than today's flank. So whoever builds step 2 judges at full size from the first day, breaks the strokes up in length and width, lets gullies join on their way down, and lets rock and scree of the skin follow them. If the flank still looks combed after that, it is not done.

![The flank of r73798 with worn slopes, at full size](depth-forms-large.jpg)

## 1. The goal

The owner feels that ground lacks depth at certain distances, and that far views are among the first things to show that a computer drew them. He wants every scene as if he stood there and looked, or had gone there and filmed it. He asked whether the test settings are to blame, and whether a trick could stand in for real depth.

**The settings: mostly no.** Medium and high show the same contrast on the ground, 6.18 and 6.27 % (tried). A picture of 480 x 300 loses a fifth to a third of it (tried), but the views that look flat lose only 1 to 2.4 points and are flat at every size (tried).

**About "certain distances" he is right.** The skin of the ground lies in three maps around the eye. Where one ends, the next has texels 5.2 times as wide (computed). At 960 x 600, fine contrast falls 1.8 times across that line in view 04d (tried). At 1440 x 900 it falls 4.9 times (tried, measured on a narrower strip). So small test pictures hide this fault, and his screen shows it more.

**His trick:** bent light without height is what the skin does near the eye, and it is right there. Real parallax helps to about 30 m: a ledge of 0.3 m moves by 10 pixels there and by 1 at 300 m (computed). Farther out, the land itself has to have forms.

## 2. What the sketch decided

| Idea | What the pictures show | Verdict |
|---|---|---|
| Round bumps from noise, on all land | Crumpled leather, the same on every world (computed, drawn on the processor) | Dropped |
| **Gullies that follow the slope** | On the dusty world r73798 a smooth cone becomes a mountain with worn flanks, from 200 m and from 1200 m (tried). It looks filmed | **Carries the design** |
| Low forms along the wind on plains | Quiet and believable, but weak (tried) | Keep, expect little |
| Low scarps in layers on plains | Outlines of worms (computed, drawn on the processor) | Dropped |
| **Pages as the skin** | The line in 04d is gone, and the grain goes on to the back (tried) | **Carries the design** |
| A soft border for the three maps | Contrast still falls 2.0 times, and black dashes appear on the ground (tried) | Dropped until somebody finds the cause of the dashes |
| Color that follows the bend | 3 to 7 % more fine contrast under a high star, and 5 % from the same paint moved 4 km away (tried). Stronger, it makes stains on the plain of Mars (computed, drawn on the processor) | Put off, see step 6 |
| Forms forced into the town | No form to see. Together with the color, only larger stains (tried) | Dropped |
| Level ground out to 2.5 km | 3 or more ridges in 35 % of directions on Mars, against 52 % on round ground, both with forms (computed) | Dropped |
| No more steepened slopes from 0.7 to 24 km | Better on the flanks of r73798. On r95825 the wide hills of the plain vanish (tried) | Only where gullies are |

**What forms do not do.** Know this before anybody builds:

- **They do not reach the ground of the town.** People have leveled it, so forms begin at 230 m from its middle and are whole at 520 m. Of the 22 close views in [48 views by lot](lots-1226.md), 16 look at a place within 230 m and 3 more within 520 m (computed). In 05a and 05b nothing changes (tried).
- **They do not save a high star.** On Mars, fine contrast changes by +1 % from 1200 m, +3 % from 200 m, and -9 % from the ground (tried). That belongs to the design of noon.
- **They hardly add layers.** Three or more ridges stand behind one another in 44 -> 52 % of directions on Mars, 19 -> 19 on r73798, 8 -> 19 on Maren, and 27 -> 31 on r95825, from an eye at 2 m (computed). An earlier trial promised 65 % on Mars. It got them from the bumps that look like leather.

## 3. Causes, the ones that carry most first

| Cause | Numbers | Step |
|---|---|---|
| No forms between 10 and 300 m | Median bulge of Mars across 10, 20, 40, and 80 m: 0.01, 0.04, 0.13, and 0.36 m. Nature has about 0.25, 0.4, 0.65, and 1.1 (computed, craters left out) | 2 |
| Detail that changes by distance and not by size | The maps above. Over 420 m of height there is no such map at all | 1 |
| Ground of the town without bodies | Slabs, banks, and drifts are paint and bent light (seen in 05a and 05b) | 3 |
| Paint that knows nothing of form | 78 to 86 % of the contrast at noon (tried) | noon, 6 |
| Triangles too wide for a free eye | 27 m wide and 270 m away in 08a, about 230 pixels at 1440 x 900 (computed) | 4 |
| Edges in the distance break | A pixel gets the air of one depth, although four samples of it may lie at 20 m and at 5 km. 10 % of edge pixels are wrong by over 20 steps in an imitation (computed) | 5 |
| Too little stands behind one another | See section 2. 39 of 48 views show no horizon (counted) | 7 |

## 4. The steps

Begin after `work/night` and `work/relief` are merged, because they change the same files. After each step: `npm run shaders`, `npm run check`, the views of section 6 before and after, `tools/look/loved.ts`, and a measurement on the M1 Pro. No program may read more than 16 textures.

### Step 1. The skin follows the pixel

Make pages (`land: 'pages'`, decision 0062) the usual way. They choose their texels by the size of a pixel, so no line is left.

- **Numbers:** fine contrast across the old line of 04d falls 1.2 times with pages and 1.8 times without (tried, 960 x 600). Goal: at most 1.5 times in 04d, 05a, 05b, and 02a at 1440 x 900.
- **Cost:** pages took 8 to 21 ms off a picture near the ground and added 7 from orbit when 0062 was made (tried, on the Mac). They need 180 MB. Measure both again.
- **Before step 2:** a walk of 60 m and a way down as film on the Mac. No page may be seen to arrive. No film was drawn here.
- **Stop:** if pages are softer or dearer on TRAPPIST-1e. Then look for the black dashes first. They stand where the map loses detail, so shade between two levels of detail is a guess worth testing.

![The same ground with three maps, with a soft border, and with pages](depth-skin.jpg)

### Step 2. Slopes that water, slides, and wind have worn

A new `src/view/forms.ts` holds the forms from 260 to 13 m as one function of the place, with a twin in GLSL. The mesh takes from it what its triangles can carry, as height. The shader takes light from the same function, down to the size of a pixel. The sketch has all of this.

**Gullies, on slopes**

- Five sizes: 260 m from crest to crest, then half each time. Depth is 5.5 % of the width, a tenth less at each size, times a share between `smoothstep(0.05, 0.3, slope)` and the strength for the world.
- Each cell of a grid holds stripes that run down the slope. The next size follows the slope that the larger one has made, by 0.8 of it. At 1.3, light and height no longer agree: the slope is wrong by 45 % of its own size instead of 30 % (computed). At 0.8 the pictures lose nothing.
- **Neighboring cells differ in width by up to 2.5 times.** With equal widths the flank looks like pleated cloth (computed, drawn on the processor).
- **A slope counts only as far as it goes on.** Use the smaller of two slopes: the one at the place and the one measured over 220 m. Otherwise a gully 14 m deep cuts a scarp 15 m high to pieces, and thin ledges on r95825 turn into rows of lumps (tried). The rule helped on the processor (computed) and is not in the engine yet. It needs one more number at each corner of the mesh.
- Slopes are no longer steepened (`region` in `shaders/terrain.ts` and `shaders/land.ts`) **where gullies are**. On open ground this stays until step 7 has brought real hills. The flattening from 9 to 34 km goes in [the planet from space](planet-from-space.md), step 6.

**Plains**

- Five sizes from 210 m, drawn out along the wind up to 2.6 times. Heights grow with the size to the power of 0.72, as on measured land. Broad patches are swept and rough, others lie under sand and are smooth.

**Kinds** follow from the numbers that already feed the skin: wetness, snow, reach of the wind, and air. Without air next to nothing, because craters carry that land. Under fresh ice and fresh rims, nothing.

- **Numbers with the sketch** (computed, craters left out, across 10, 20, 40, and 80 m): Mars 0.07, 0.16, 0.35, 0.67 m; r73798 0.07, 0.18, 0.39, 0.85; Maren 0.19, 0.52, 1.13, 2.22, about twice nature at 80 m, so weaker there.
- **Contrast of fine and middle sizes** (tried, low star): r73798 from 1200 m +67 and +46 %, from 200 m +17 and +70 %. r95825 from 1200 m +46 and +13 %. Mars from 1200 m +9 and +21 %, from 200 m +4 and +5 %.
- **Mean light** changes by -6 to +6 % and the balance of red to blue by at most 1 % (tried). Goal: light within 3 %.
- **Motion:** two pictures a few pixels apart differ, after the best shift, by 1.2 to 2.0 steps of 255, against 0.8 to 1.5 today. Measured against the added detail that is the same, within a sixth. Nothing swims (tried, three pairs, no film).
- **Towns stay** where they stood, because the search for a site does not know the forms (computed for Mars, r73798, and Maren).
- **Agreement:** shader and mesh differ by at most 6 mm of height (computed). Keep this as a test.
- **Cost:** 2 to 7 microseconds for each corner, 0.7 to 1 s more in the worker for each world on a busy machine (computed). In software a picture took 4 to 12 % longer (tried). On the Mac 1 to 3 ms without pages and next to nothing with them (estimate). No texture.
- **Known faults:** two hills beside a crater on Mars came out as pointed tents (tried). Where water runs, more land drains into closed hollows than today: 11 -> 41 % of a square on Maren (computed). So these are worn slopes and no river valleys. Valleys that join are a work of their own.
- **Before step 3:** thin ledges on r95825 are whole. Three strangers name no pattern, cloth, or leather.
- **Files:** `forms.ts`, `shaders/forms.ts`, `terrain-mesh.ts`, `world.ts`, `stage.ts`, `shaders/terrain.ts`, `shaders/land.ts`. Ice and craters work in `shaders/terrain.ts` too. The planet from space, step 6, wants slopes at 450, 225, and 112 m: it has to ask `forms.ts`, or the land changes on the way down.

### Step 3. Bodies on the ground of the town

This is where most close views look, and the first design missed it. Forms cannot help there, but thickness can. Slabs of rock, banks beside ways, and drifts behind houses are in the map of heights of the floor already, and only the light knows it.

- **Trial first (half a day), nothing of it was drawn:** let the innermost part of `near-ground.ts` carry the heights of the floor map to about 60 m from the eye, so that a slab of 10 to 20 cm hides what lies behind it. Draw 05a, 05b, 10b, and an eye at 1.7 m.
- **Pass:** strangers call the slabs of 05a stone and not paper. Feet, wheels, and houses stay within 2 cm of the drawn ground.
- **Cost:** 1 to 2 ms (estimate). If the trial fails, parallax for the nearest 30 m is next, at 1.5 to 4 ms (estimate).

### Step 4. A mesh that goes with the eye

This is what C19 on the board becomes. Squares of 256 corners a side, each twice as wide as the one inside, from 40 m to 10 km, so that a triangle is 18 to 36 pixels wide in a picture of 900 lines (computed).

- **Look for the cause in 08a first.** Forms did not repair that view, and neither did forms with triangles of 15 m instead of 27 (tried). A straight dark edge stays across the slope. A shadow thrown by coarse triangles is a guess.
- **Numbers:** no triangle over 40 pixels in 08a. Feet within 2 cm.
- **Cost:** about 65,000 corners in a square, 0.3 s in the worker, 50 ms for a strip when the eye moves (computed). 2 to 4 ms for a picture (estimate).
- **Stop:** if anything pops at the speed of the fastest flight.
- **Files:** `near-ground.ts`, `terrain-mesh.ts`, `ground-map.ts`, `stage.ts`. `heightBelow` answers 0 far from the town, which misplaces the height of the eye. Do step 7 of the planet from space before or after, not beside it.

### Step 5. Edges and lamps as a lens gives them

Not tried. Each sample writes what share of its light is left after the air, and `COMPOSE` weighs with it instead of with one depth. In an imitation, wrong edge pixels go from 10 to 0 % (computed). `FINISH` leaves a lone bright point alone, because today it reads only the four diagonal neighbors and turns lamps into an X.

- **Trial first:** `volcano-noon` or the masts of `wind-home`. Pass: masts unbroken before far land, no edge that glows.
- **Cost:** 10 MB at 1440 x 900 (computed), 1 to 2 ms (estimate). Stop above 2 ms.
- **Files:** `passes.ts`, `stage.ts`, one line in each shader of the scene. The night has just rebuilt these, so only after its merge.

### Step 6. Color that knows the form

Put off until noon is settled, because noon chooses the colors and this only chooses the places. If it is tried again: on slopes only, where a bend is a gully, and never on plains. It has to beat the same paint moved 4 km away in the eyes of strangers, in 5 of 6 pairs. If it does not, leave it out for good.

### Step 7. What stands behind

- **Hills of 300 m to 2 km on open ground**, as height. Today steeper light pretends that they are there, and neither outline nor shadow knows of them. When they stand, the steepening goes. This should also bring the layers that step 2 does not bring. Goal: 3 or more ridges in at least 60 % of directions on Mars (computed today: 44). Not tried.
- **Walls** have ledges and deeper gullies, and buttes with cones of rubble stand up to 1.5 km before them, where there is weather. This came with [the view of Mars](mars-town.md). The search for a site knows none of it, and walls within 600 m of a town keep their old form, because its streets would move otherwise.
- **A question to the owner, with two pictures:** between 300 m and 4 km the free eye looks 36 to 48 degrees down through a lens of 22 to 28 degrees. May it look 20 to 28 down through 36 to 42, so that the horizon is in the picture? Every view of the sketch that looks filmed has a horizon.

### Step 8. Judge

The same 48 views and 24 new ones with a horizon and an eye at 1.7 to 30 m, old and new mixed, with judges who know nothing. Goal: views from 1 to 24 km up rise from 3.8 to at least 6 of 10, and depth is missing in at most 10 of 36 views of ground.

**All together:** 5 to 14 ms more without pages (estimate), less near the ground if pages hold what they have shown. Steps 1 and 2 give most for the least. If only two are built, build these.

## 5. Views, before and after

Star low (14 to 25 degrees) and high (50 to 72).

- **Mars, year 40:** from the ground, eye [-700, 21, 100] to [-1570, 45, -400], angle 46. From 200 m, [0, 200, -300] to [-700, 60, -1000], angle 42. From 1200 m, [0, 1200, 0] to [-803, 825, -464], angle 40.
- **r73798 and r95825:** the same eyes at 200 and 1200 m. r73798 shows whether slopes work, r95825 whether ledges survive.
- **From the lot:** 04d and 05a at 1440 x 900 for the skin, 08a for the mesh, 05b and 10b for the town.
- **Films, on the Mac:** a walk of 60 m, a flight of 5 km, and the way down from 40 km.

## 6. Left out, and why

- **Tessellation:** WebGL 2 has none.
- **More haze:** 28 m of it changed 0.1 % (computed). The amount at the horizon is right.
- **Steeper normals:** they look brushed, and they are one more truth about the same slope.
- **Shade between things on the screen, volumes of air on a grid, maps of horizons:** 0.3 to 0.5 % of contrast (tried), or shadows on 0 to 4 % of the ground with a star at 30 degrees (computed).
- **Blur, vignette, and grain:** they hide faults in a still and show them in motion.

## 7. What nobody knows yet

- All costs marked as estimates, and every film.
- Forms in pages: they work in three views of Mars (tried, an early strength), and nobody has measured what they cost there.
- Forms by the sea, on ice, on worlds without air, and on Maren, where no picture was drawn.
- Steps 3, 5, and 7, which were not tried at all.
- Whether strangers agree. Only one pair of eyes has judged the sketch, and it knew what had been changed.
