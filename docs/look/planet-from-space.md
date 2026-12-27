# The planet from space

**A design.** Whether a step is built stands at its head. Four people made it on 26 December: one looked for the causes in the code, one for how good renderers and real photographs do it, one designed, and one tried the design and rejected half of it. The base is `src/view` at `0832be7`.

**Tried** means drawn at 480 x 300 in software, on Maren unless another world is named. **Computed** means run in Node with the project's own tables and curve. **Estimate** means neither. None of it has run on a graphics card.

## 1. The goal

The owner looked at Maren from space, below its giant. The distant giant pleased him. Of the near planet he said that its sea is not like a sea, its land not like land, and its clouds have no volume: a round ball with a texture made in Roblox, flat and without detail. He wants it as if he stood there and looked, or had gone there and filmed it, and he puts beauty before speed.

So: a photograph taken from orbit. A dark sea, clouds that range from veil to white core and throw shade, land whose tones have reasons, and a thin rim of air. The giant stays as it is. Everything follows from the numbers of the world, on every world. No effect may be noticed as an effect.

## What the real card shows today

After the design was written, a Mac drew eight worlds from 1,000, 5,000, and 20,000 km, with a high star and at the edge of the night. The designers have not seen these pictures.

![Eight worlds from space](space-1226.jpg)

- **Close to a photograph already, so keep them:** Undine from 5,000 and 20,000 km, r244 from 20,000 km and at its edge of the night, and the Moon at the edge of the night from 1,000 km. They have what the design asks for: clouds with a direction, dark water, and light from the side.
- **It falls apart under a high star:** Maren, Venus, Mars, and the Moon from 5,000 km. Maren is the worst of all.
- **Faults that the design does not name.** Give each a cause before you repair it.
  1. A straight seam stands in Undine's clouds (5,000 km, edge of the night, x 960 and y 520 to 790 of 1440 x 900).
  2. Clouds of r244 from 1,000 km at the edge of the night look like cracked mud, and one of them is cut into a lit and a dark half by a hard line.
  3. On TRAPPIST-1e from 1,000 km, foam along the coast is a dotted white line, and clouds have fine rings like a record.
  4. Titan's town shines white through the whole haze by day, 5,000 km away. The haze hides the land, so it has to hide the lamps too.
  5. Titan has two hard rings in its haze. Step 5 covers them.
  6. Mars and the Moon have broad patches with an edge like the border on a map. Step 6 covers Mars; do the Moon with it.
  7. Venus is an even white sheet under a high star, with a wide rainbow ring. The ring is real on Venus and is seen there only faintly.

## 2. Why it looks flat today

| Cause | Numbers (Maren) | Where |
|---|---|---|
| Too much exposure | A white sheet under the star would develop from 1.83. Land and cloud both lie on the shoulder of the curve, where 10 % more light is 4 codes instead of 8 to 10 | `stage.ts` `adapt`, `orbit` |
| Land as bright as cloud | In linear light, land 0.63 and cloud 0.74 of white. The simulation's own ground reflects 0.13 on average, which leaves about 0.19 for the land. We draw 0.36 | `look.ground.plain`, `groundColor` |
| A pale sea | 84 % of its green light is air, and that air is lit as if sand lay below it | `air.ts` `scatterTable` uses `ground.plain` |
| Clouds of one tone | They send back 0.34 to 0.51 whatever their depth, and the height of the star is missing in the formula. Change between neighboring pixels in the picture that he saw: 1.0 of 255. The giant has 5.5 | `passes.ts` `marchCloud` |
| Detail thrown away | From orbit, noise is filtered for the length of a step (422 m), not for a pixel (21 m). `torn` fades out between 4 and 14 km. `detail` is mixed 72 % to a constant | `cloudSpot`, `cloudSides`, `marchCloud` |
| Coarse land | Triangles of 450 m are 21 pixels wide. The coast is a row of smooth lobes. Normals are flattened by half from 34 km | `terrain-mesh.ts`, `terrain.ts` line 752 |
| Air 6.8 times too thick | The blue rim is 13 % of the radius wide, a real one about 3 % | `look.ts` |
| Two bodies that look broken | Lava is a black zigzag as if drawn with a marker. Steam over its lake is a white blob with a straight cut at the rim | `molten`, `plumeOf` |

**What the trial decided.** Two designs replaced the marched clouds by one lit surface. Drawn, that gives gray porridge, or crumbs once it has enough contrast. The march we have, with its light and its filter repaired, looks most like a photograph at both a high and a low star. So **the march stays**, one program from orbit to the ground, and there is no hand-over that could pop. The trial is kept as [a patch against `0832be7`](planet-trial.patch). It is a sketch to read and not to merge. Delete it when step 2 is in.

## 3. Words used below

- `far` = `smoothstep(log(0.6*airTop), log(3*airTop), log(altitude))`, uniform `uFar`. It is 0 on the ground and 1 in the first picture. On a world without air, take 2,000 m for `airTop`.
- `pixel` = distance to the eye / (`uPixelsPerRadian` x scale of that image), in meters.
- `cover` = `uCloud.x`. `u` = place within the cloud: 0 at its edge, 1 in the thickest one, evenly spread: `(rank - (1-cover)) / cover`.
- `through(tau, s)` = `lightThrough(0, tau, s)` of `physics.ts`, the law that already feeds the solar panels. In GLSL, once, in `CLOUDS`:

```glsl
float cloudThrough(float tau, float s) {
  s = max(s, 0.02); float d = 0.15 * tau;
  return ((2./3. + s) + (2./3. - s) * exp(-min(d / s, 60.))) / (4./3. + d);
}
```

## 4. The steps

After each step: `npm run shaders`, `npm run check`, all views of section 6 before and after, and `npm run measure` on the M1 Pro at medium. Today Maren from orbit takes 60 ms and Mars 73. If a step ends more than 5 ms above that, build part A of step 8 next. It depends on nothing. Do not lower quality to get through.

### Step 1. A card that can say no

- `tools/light.ts` (Node, no browser): for every preset and seeds 1 to 30, the developed color of land, sea, snow, and cloud at `u` = 0.2, 0.6, 0.9, from `buildAirTables` and the curve of `DEVELOP_FRAGMENT`. Put that curve into one pure module, used by this tool and by `globe-tone.ts`.
- `tools/pixels.ts`: reads a drawn picture in the page that drew it (2D canvas, no new package) and prints the table of section 5. Masks: sea `b > 1.35 r`, land `r > 1.28 b`, cloud: saturation below 0.14 and brightness above 150. They hold for Maren under a yellow star. For other worlds, give rectangles by hand.
- `tools/look/space.json`: the views of section 6. `test/view/space-light.test.ts`: the order sea < land < thick cloud (snow may be brighter than cloud), and the darkest sea below 25 % of the cloud core in linear light.
- **Before step 2:** both tools agree within 15 codes on today's Maren, and `pixels.ts` gives today's column of section 5. Somebody with an open network measures the same numbers in one real photograph with a high star (Apollo 17, AS17-148-22727) and one from the station with a low star, and corrects the goals. The designers could not open them.

### Step 2. One light for sea, land, and cloud

Show these five together. In parts they look worse than today: with the lower exposure and the new law but today's depth, clouds turn into dirty veils (tried).

1. **Exposure.** New `src/view/exposure.ts`, used by `Stage.adapt` and `src/app/frost/globe-tone.ts` (today a copy). `B` = the brightest large thing: the largest of `lum(plain)`, `lum(frostColor) x snow share`, `(1 - through(tau(0.9), 0.8)) x lum(cloud color)` where `cover > 0.03`, `0.4 x smog`, and 0.05. White `W = 1.05 * B^-0.24`, exposure `= PI * W / lum(starlight as the adapted eye sees it)`. Computed: Maren 1.19, TRAPPIST-1e 1.10, Undine 1.18, Titan 1.22, Mars 1.41, Venus 1.11, fourteen random worlds between 1.08 and 1.4. Without a star, `near` stays. Drop the extra closing by star height. TRAPPIST-1e at a sine of 0.16 then gives land at 104/92/75 (tried): dark, as a photograph would be. If the owner finds that gloomy, open the eye by at most half a stop, by the star height in the middle of the view. `held()` in `bodies.ts`: raise `open` from 0.42, by `far`, until the giant is within 4 codes of today (tried without: its brightest point is 10 codes darker).
2. **Depth inside clouds**, solved once per world in `clouds.ts`:
   `tau(u) = 0.9*smoothstep(0, 0.4, u) + body*clamp((u-0.4)/0.6, 0, 1)^0.8`. Find `body` by bisection so that `cover * mean(1 - through(tau(u), 0.6)) = 1 - through(cover*opticalDepth, 0.6)`. The clouds then send back exactly the light that the simulation has them send back. Computed: Maren 17.6, TRAPPIST-1e 21.8, Undine 19.4, Titan 13.2, Mars 12.4, r18 (97 % cover) 125.
3. **Light of the march.** In `marchCloud`, blend to this by `far`, where `mu = max(sine, 0)`:

```glsl
float tau = tauOf(mix(u, clamp(least(sides), 0., 1.), 0.4));   // map, and the tatters at this spot
lit = direct * mu * (1. - cloudThrough(tau, mu)) / PI
    * slopes * (0.75 + 0.5 * torn) * (0.5 + 0.5 * exp(-0.35 * shade)) * 1.15;
around = uStarLight * skyAt(height, sine) / PI * (1. - cloudThrough(tau, 0.6)) + night as today;
```

4. **Filter of the march.** `grain = mix(grain, min(grain, pixel), far)` in `cloudSpot` (without its `x 3`) and `cloudSides`. `torn` and `detail` keep their strength by `far`. The `1/flat_` in the level of `torn` stays, or the limb flickers. `aside` 500 -> 1,100 m, and the 0.16 in `tall` -> 1.
5. **Air over a dark sea.** Build `scatterTable` twice, over black and over `plain`, one above the other in the same texture (no new unit). `scatteredAt` mixes them by `uBelow`, the share of bright surface below. That is 0 for a pixel of sea, 1 for land, and `1 - sea.coverage` for a ray that ends in space or cloud. By `far` only: near the ground it is 1, as today.

- **Other worlds:** `CLOUD_DECK` worlds have their own march and take only the exposure. `cover <= 0.012` has no map, and nothing changes. A red star colors the cloud, and the order holds (computed: TRAPPIST-1e sea 50/59/66, land 190/161/115, core 222/194/151). On the night side `mu = 0`, and lamps and `uNight` stay.
- **Cost:** no new reads. Finer mip levels miss the cache more often: estimate 1 to 3 ms, paid by step 3.
- **Before step 3:** the "after 2" column of section 5. The other worlds keep the order. The hill, a house, and a storm are the same to the pixel (`far = 0`). The middle of the way down gets darker as well (at 3 km up, a mean of 107 instead of 119, tried), so look at it on purpose. A film of the descent shows no moment where light jumps: at most 2 codes of the mean between frames at 30 per second.

### Step 3. Weather in every size

Today the map ends at waves of 740 m, and the march adds two noises only at the borders. So insides stay smooth and borders look like cotton.

- New `src/view/weather-map.ts` and `src/view/shaders/weather-map.ts`. They draw **W** once per world on the card: RG16F, 4096x2048 (low: 2048x1024), with mip levels, in 32 strips while the world loads. It takes the place of `uCloudMap` on the same unit. 8 bits are not enough: near the thickest clouds, one step is a jump in depth that reads as a contour line.
- `buildCloudMap` stays as the source: belts, swirls, the side of the star, and the gap that `chooseTurn` keeps over the town. W adds four sizes:

```
z  = probit(old map)
z += a[i] * probit(noise.a at period 13*size[i])    size 1500, 700, 330, 150 m    a .45 .35 .27 .21
z /= sqrt(1 + sum of a*a)                           R = Phi(z)
d  = 0.15 * tau(u(R))                               G = d / (4/3 + d)
```

- `a` follows the size^(1/3) of real turbulence. Because each noise is evenly spread, `Phi` gives an evenly spread map again (computed: within 0.0012 at every quantile), so cover stays what the simulation says. **G** is the light sent back at a star sine of 2/3. It may be averaged, so far mip levels keep the right brightness, and `tau = 8.89 * G / (1 - G)`. Use R for borders and heights, and G for light.
- **Direction.** Take the two finest sizes as the mean of 5 reads along the wind (0.7 of a size apart), then divide by their measured spread. The wind follows the contours of level 4 of the old map, plus the belts, with the weight that spin already has in `cloudFieldOf`. Do not stretch the noise itself along a direction that changes from place to place: it tears.
- **No repeats.** Give each size its own fixed rotation and a warp of +-1,300 m from noise at 13,700 m. Fade all four out between 5,200 and 900 m from the town, like `free` in `cloudBorder`.
- `cloudBorder` loses its reads at 13,700 and 6,100 m, and keeps 2,170 m only for `pixel < 60`. Levels are written for the old map: `cloudWeather` divides by the texel `2*PI*R/width` instead of 400, `cloudRelief` goes from levels 3 and 5 to 5 and 7, `veilAt` from 2 and 3 to 4 and 5. `mirrored-sky.ts` asks for the size already. The globe of the interface keeps the old map.
- **Cost:** 45 MB (low: 11). Each spot of the march loses 2 to 3 reads of about 8. So this step pays for step 2 (estimate).
- **Before step 4:** the share of `R > 1 - cover` is within 0.01 of `cover` on five worlds. No line, ring, or repeat in a picture of W itself. Clouds at 22 m per pixel show a mean change of at least 3.5. The sky from the hill has new shapes, the same cover, and still its gap: look at three hills.

### Step 4. Shade that belongs to the cloud above it

- `weatherAt` in `air.ts`, by `far`: read G of W where the ray to the star crosses `base + 0.3*layer`. Then `direct *= exp(-0.28*tau/s)`, and `sky = sky*through(tau, 0.6) + star*s*(through(tau, s) - exp(-0.28*tau/s))` with `s = max(sine, 0.12)`. Together that is `through`, the light that the panels get. Level: `log2(max(pixel, 0.1*layer/s) / texel)`, so far and slanting shade is soft.
- For sea in `open-sea.ts`, read this in the pixel when `far > 0`. At the corners it is 21 pixels wide.
- Do **not** read the 1024 map around the town for this. Far from the town its texels are hundreds of meters wide, and the land gets black pepper (tried).
- The march shades itself with three samples already. Their reach becomes `max(0.35*layer, 2*pixel)` by `far`.
- **Other worlds:** without cover, `tau = 0` and the branch is skipped. Deck worlds have no map and keep their own shade. On locked worlds, shade is long all along the edge of the day, as it should be.
- **Cost:** 1 read on land and 1 on sea instead of 2 of the old map. Land with a sea uses 15 of 16 texture units, and W may take the last one. Count them in `test/view/programs.test.ts`.
- **Before step 5:** at a star sine of 0.4, the offset between a lone cloud and its shade is `height * sqrt(1-s*s)/s` within 20 %. No speckle on land beside clouds: land changes by less than 3 between neighbors there.

### Step 5. A thin rim

- `thin = mix(1, sqrt(max(1, (H/R) / 0.0095)), smoothstep(1.2*airTop, 0.9*R, altitude))` with `H/R` as drawn. Computed: Maren 1.73, Titan 2.06, Venus 1.54, Undine 1.43, TRAPPIST-1e 1.42, Mars 1.18, small icy worlds 1. The square root keeps thick airs thicker than thin ones. More than about 2 makes the rim dull (tried 2.7).
- One uniform `uThin`: scale heights divided, extinction multiplied, so the column and the tables stay. Look up with `height * uThin`. At 2.7 this differs from exact tables by at most 6 codes (computed).
- **Everything with a height in the air shrinks with it:** cloud base and top, the ice sheet `uVeil.y`, `uShells`, and steam. The trial forgot the ice sheet, and white dashes floated outside of the rim, most likely for that reason. Base = `max(base/thin, H99 + 60 m)`, where `H99` is the height that 99 % of land and sea surface stay below (2,000 samples in `buildWorld`). Without that, land shows through the clouds in patches with hard edges (tried), and on Undine all clouds lie under the sea (computed: its water stands at 680 m, the base would be 630). Layer thickness is divided by `sqrt(thin)`.
- **Limb:** the weight 0.85 becomes 1. What is taken away there returns as an even band: `cover * mean(1 - through)` over the thinned layer, without shapes.
- **Sheets of haze** (`shellLight`) have hard edges and draw two arcs at 1.094 and 1.126 R. With `t = (radius of the sheet - closest approach)/w`: path `= w*sqrt(2r/w)*0.886*((t-0.4)^2+0.4)^(-0.25)/(1+exp(-3.2*(t+0.7)))`.
- **Steam** (`plumeOf`) rises at most to the top of the clouds, then leans with the wind. Where the ray ends on ground, fade it over one puff instead of cutting it.
- **Cost:** none. **Before step 6:** the rim of Maren is at most 7.5 % of R wide, and Titan's is still thick and smooth. Nothing white stands outside of the blue. The film between 34 and 9 km shows clouds sinking slower than 1 pixel per frame against the land.

**Built on 27 December**, and drawn on a Mac M1 Pro at 960 x 600. Width of the rim in the first view (blue > 30, share of R), before and after:

| Maren | Venus | r244 | Undine | r14 | r18 | TRAPPIST-1e | Mars | r19 | Titan |
|---|---|---|---|---|---|---|---|---|---|
| 12.7 / 7.4 % | 10.0 / 6.0 % | 8.8 / 6.2 % | 8.1 / 6.2 % | 8.5 / 6.7 % | 7.9 / 5.4 % | 7.9 / 5.5 % | 6.0 / 4.9 % | 4.6 / 3.5 % | 49 / 29 % |

What turned out different:

- 0.0095 left Maren at 8.0 %. It is 0.008 now, and the most (Titan) is 2.24 times.
- The air sinks toward the mean height of land and sea and not toward the radius. Otherwise Undine, whose sea stands at 680 m, would keep hardly any air above it.
- On Titan, `0.9*R` is less than twice `airTop`, so all of its air would swell up within a dozen pictures. The upper end is now at least `3*airTop`, and the share follows the logarithm of the altitude, as `uFar` does.
- The clouds of Mars hang lower than `H99`. The base may sink but never rise, so it stays there.
- The formula for sheets of haze was fitted again, for a sheet whose density is a Gaussian. It also covers rays that begin or end inside. The sheets are 0.8 scale heights wide instead of 0.1 to 0.16. Their bands fade where a ray grazes them from above, because the one place where the pattern is read runs along the edge there and drew torn wedges.
- Titan's haze is still 2 % as thick as at the ground where the air ends in the picture. That was its hard outer edge. For an eye outside it now thins out to nothing from 45 % of that height on.
- An even band of clouds at the edge looked like glass: it was white all around, 5 to 6 pixels wide, and it hid the lowest and bluest air. Two things made it so wide. It was blurred by the width of a pixel before it was added up along the ray, so it was opaque far above the clouds. And weather smoothed over 2.5 km has one tone. Now a ray reads the map at six places, takes the height, depth, and cover of the clouds from it, and three heights within the pixel are averaged at the very end. The edge follows the weather, and blue air lies over it.
- That band reaches down to the ground. The gap below the clouds is 1 to 2 % of the radius here, and it ran along inside the edge as a dark line.
- White dots stood in a row beside the edge (Maren, Undine, r18). A pixel covers a patch there that is up to eight times longer than wide, and the clouds, their slopes, and their relief were asked for the width only.
- The sheet of ice stood over the horizon as a shell with its own edge (r14, TRAPPIST-1e, and r18 from 5 km). For an eye above it, it now fades where a ray misses the ground. That depends on how far the eye is above the sheet, so nothing changes from below.
- Titan had a third edge, on the way down and high above the haze: the halo of the town was added up to the top of the air, however thin the air is there. It now falls with the air on the ray. Titan's horizon showed as an arc on the night side, because rays past the ground took steps twice as long. In thick haze, they now end beside the planet as well.
- Tried and rejected: more air along rays near the horizon, as on a planet of true size, so that bright ground (r14) dissolves there. It drew a new ring on Titan and Maren.
- One hundredth of the land rises out of the sunken clouds. A summit lost their gray light at one height and got a line around it, so it now leaves them bit by bit (`weatherAt`).
- From the town and from the free camera above it, 108 pictures of eight worlds differ by none or one code in nearly every pixel. Single pixels differ by more, at most by 35, in one on Mars. The same code drawn twice differs by up to 21. High above Mars, a third of all values differ by one, because its sheets of haze have another shape.
- The clouds of Maren sink by up to 1.4 pixels per picture (computed for a film of 240 pictures) and not by less than 1. In the film it does not show.
- On the way down to Titan, the mean brightness of the picture changes by up to 5.8 codes between neighbors in a film of 240 pictures, and by 4.3 before. The air swells up over fewer pictures there. No single picture stands out.
- **Cost:** at most 0.7 ms more at 1440 x 900 on Maren, Titan, Undine, and r18 (medians). One run gave 4.4 ms on Maren's edge from close by, and a repeat with more pictures gave 0.4 ms.

Not done: the globe of the interface (`globe-air.ts`) works out its own air and still has the wide rim.

### Step 6. Land with reasons

**Built on 27 December** (`src/view/afar.ts`, `src/view/shaders/afar.ts`), measured on an Apple M1 Pro. The causes and the goals held. These things turned out different:

- **Height, not air, says when.** `uAfar` goes from 0 at 4 km to 1 at 14 km on every world. At first it was 22 km, but around the Moon an eye at 14.5 km already has the edge of the globe in its picture, and half of that picture showed the old ground. `uFar` follows the air, and on Maren it begins to work at 4.5 km but on r19 at 2.6 km, where a picture must not change any more. The far picture starts at the horizon and reaches the ground right below last (`afarAt`), so only a band is drawn both ways.
- **The border on Mars and the Moon** was the number `patch` of `Terrain.sample`: a steep threshold on a hollow plus noise, made steeper once more in `groundColor`, with one even tone on each side. From far above, nothing reads it any more. The mesh carries a rank instead (`lieOf`): how low each corner lies beside the land around it, spread evenly from 0 to 1 over all land. So a share of the land is a threshold, and a soft one covers a third of the land.
- **The mean is solved, not hoped for.** `tonesOf` finds the share of dust with which the mesh of this world sends back 0.20 or 0.25. It stays between a quarter and three quarters, so some worlds with two pale kinds of ground end higher: TRAPPIST-1e 0.25, r19 0.29, r17 and r2 0.30, the Moon 0.31.
- **The grains of the ground added light.** The brighter look toward the star gave a plain 22 % more light than its color says, averaged over all directions. From far above that is taken away again (`seenAfar`). Without it, a mean of 0.20 still looked like 0.24.
- **Wetness** needs a sea and clouds, not `footing.wet`, which is 0.41 on Maren and 0 on TRAPPIST-1e. Ice keeps it away.
- **Relief** first came from slopes of noise, and the land looked woven and combed. Two causes: a slope measured over less than one of the 64 places of the noise jumps from plane to plane, and `cutThrough` stretches a pattern up to seven times. Now gullies run down the slope that the mesh knows (`gulliesAt`), low swells are measured over at least 15 m, and `cutGently` stretches by at most 1.6. A world without air has no gullies, only swells, and snow fills half of them. On banks in a plain, the slope alone brought rock out in bands like worms. Rock now needs land that is steep as a whole.
- **Mesas and volcanoes** rank like the land around them (`GroundSample.raised`). By their height alone, each top was a flat sheet of dust with the cliff for a border, and on r29 the volcano stood on a yellow badge.
- **Mixing is by area.** Dust and dark ground in one pixel add up like patches side by side. Mixed as a product, the dark one won, and r29 was black and yellow like a camouflage pattern. Less dust drifts over the dark ground too (`BLOWN`), for the same reason. The border is narrower on worlds without air (`SOFT`), where nothing blurs it.
- **Craters without air** have paler walls, and the young ones a bright ring. Their walls have no steps from orbit, because those doubled the rims.
- **Lava.** Three sheets of old flows lie over each other, each with its own tones, crusts, and dust, and they end where luck lets them. The young ones keep their paths, lose the short swing, and end in lobes. The glow by night follows the smoother path, so it differs from before where the eye is above 4 km.
- **Rays of craters** are many small falls that thin out (`raysAfar`), and no longer ribbons with an edge. On a world with lively volcanoes, they are three quarters weaker, because lava has covered them.
- **Cost**, at 1440x900 and medium. From orbit, 3 ms less on Maren, 10 on Mars, 11 on r29, 13 on r2, and 9 on r19. In the town, the same on all but r29, where three runs gave 1.0 to 1.5 ms more. In the short stretch where both kinds of ground are drawn, between about 12 and 6 km, up to 2.4 ms more on Mars, 3.5 on r2, and 1.9 on r29. That is above the goal of 1 ms.
- **Left over.** On r29, the ground from orbit is darker than the same ground from 5 km, because its share of dust is solved for the light of the whole land. On the way down, a picture there differs from the one before it by up to 3.8 codes, in a film of 240 pictures.
- **Below 4 km**, pictures of eight worlds and the loved frames from the town are the same as before.
- **`from-orbit.ts`** works the land out with the same functions. `pixels.ts` counts gray, wet land as land.

- **Tone by cause**, in `groundColor`, by `far`. Replace the constant 0.6 of `drift`. Bare rock (`uStrata`) where the slope is above 12 degrees and on ridges. Dust (`plain`) on level, open ground. `patch` in hollows (`ground` already knows openness and softness). On worlds with liquid water, low and hollow land is wet: color x (.5, .56, .6) x (1 - snow). No thresholds on bare noise: that is where the camouflage and the rings of decisions 0019 and 0052 came from. Noise only makes the borders of causes ragged.
- **The mean is given by the simulation:** its ground reflects `0.17 - 0.09*w` (w = share of sea). Goal for the mean of all land: 0.20 +- 0.04 with a sea, 0.25 +- 0.05 without, frost apart. Reach it by the shares of rock, hollow, and wet land, never by a factor.
- **Relief.** Remove the flattening of normals by `far`. Below the size of a triangle, tilt normals by the slope of three reads at 450, 225, and 112 m, by .09, .07, .05 (measured in `Terrain` on Maren), times the local slope of the mesh / its mean, and at most 1.5. Fade each below 2 pixels. Plains stay plain, and a high star shows little relief. That is right.
- **Lava** (`molten`; board item C13 works on the same lines, so do it together). Drop the `r*61` swing that makes the zigzag. Each vent gets three ages of flows, the older ones wider and shorter. Fresh rock is 0.45 of the ground's tone, then .65, then .8 with dust. Bend edges with noise at two sizes. By night, nothing changes.
- **Other worlds:** without air, no wetness, and craters stay the relief. Full snow keeps its tone, and slopes still shade it. Titan's land is hidden from space, and nothing may show through.
- **Cost:** +3 reads, -2 of the old drift. **Before step 7:** land changes by 2 to 6 between neighbors at 22 m per pixel, and by no more than 6 at a sine of 0.2. From 4 km down, a picture differs from today only by tone. Mars has no edge that could be traced with a pen.

### Step 7. Coasts and shallows

- In `terrain-mesh.ts`, beyond the fine part, halve every edge whose triangle crosses sea level, twice: 450 -> 112 m. Split by edge, so both neighbors get the same corner and no gap opens. New corners ask `Terrain`, so the coast is the same from orbit and from the beach. Maren has about 8,800 such cells and TRAPPIST-1e 15,700 (computed). At 25 us per sample here, that is about 2 to 4 s of loading on this machine, less on a Mac. Measure `worldMs`.
- `waterAt` in `sea.ts`: the bed through a pixel that spans depths. `w = 0.5*fwidth(depth)`, `k = 2.2*uSwallow`, `clear = exp(-k*depth) * sinh(k*w)/(k*w)`, with `w` at most `depth`. The shelf turns into a soft turquoise line and not into a saw.
- Foam and wet sand narrower than a pixel count by their share. **Other worlds:** frozen seas get the same finer coast. A world of water has no such triangles. Methane has its own `uSwallow`.
- **Before step 8:** at 22 m per pixel, no straight piece of coast longer than 8 pixels on Maren. The mesh is closed (test: each edge has two triangles).

### Step 8. Pay for it, then go below today

- **A. A program for far patches** (`FAR` in `land.ts` and the kinds LAND and DEEP), used for a patch when `pixel >= 12 m` at its nearest corner. It leaves out only what has weight 0 there already: pages, skin, stones, grain, small waves, lamps by the shore. **Gate: the same picture with and without it, to 1 code at every pixel.** Then it cannot pop. Choose by patch and by distance, not by altitude: the free camera can hang 700 m over land far from the town.
- **B. Fewer slivers.** Rings of the mesh are thinner than a pixel near the limb, and each pixel is worked out several times. Merge blocks as in "Far water with fewer triangles" in `docs/working/remaining-shore.md`, for land too. One sample instead of four takes 39 instead of 60 ms, so up to 20 ms lie here.
- **C.** While the eye moves, small pictures that add up (`gathering.ts`). W, shade, and `thin` change slowly and need no history of their own.
- **Goal:** Maren and Mars from orbit at most 45 ms at rest, and 16 ms while the eye moves.

## 5. Numbers that a script checks

Maren, `space-near` of section 6 (22 m per pixel), star sine 0.88. "After 2" was tried, with parts of 4 and 5 in the same picture.

| What | Today | After 2 | Goal at the end |
|---|---|---|---|
| Open sea, R/G/B | 108/134/166 | 77/97/123 | 60/80/108, each +-15 |
| Land, median | 226/206/170 | 183/167/133 | 155/145/130, +-15 |
| Cloud, darkest and brightest 5 % (codes) | 173 and 234 | 155 and 218 | at least 60 apart, the brightest at 212 to 225 |
| Sea / cloud core, linear light | 0.28 | 0.16 | below 0.15 |
| Land / cloud core, linear light | 0.76 | 0.55 | 0.25 to 0.45 |
| Change between neighbors in cloud, mean | 2.1 | 2.9 | 3.5 to 8 |
| The same on land | 1.2 | 3.3 (partly pepper) | 2 to 6 |
| The same on open sea | 0.9 | 0.9 | below 1.5 |
| Pixels above 250 | not counted | not counted | below 0.1 %, glint apart |
| Width of the blue rim (blue > 30), share of R | 13 % | 11 % | at most 7.5 % |
| Cloud cover in W against `cover` | - | - | +-0.01 |
| The giant, mean of its lit part | 40 | 37 | within 4 codes of today |

Expected on other worlds after step 2, star sine 0.8, straight down, +-12 (computed; land before step 6):

| World | Land | Sea | Cloud at u = 0.6 / 0.9 | Snow |
|---|---|---|---|---|
| TRAPPIST-1e | 190/161/115 | 50/59/66 | 207/179/138, 222/194/151 | 229/200/158 |
| Undine | - | 40/62/91 | 193/190/186, 213/209/203 | - |
| Mars | 207/129/77 | - | - | 226/183/165 |
| Titan, Venus | 181/157/99, 223/215/194 | - | Titan 184/159/99 | - |
| r18 (97 % cover), r19 (locked, snow) | 147/144/133, 184/157/124 | 47/63/88, 52/51/51 | 218/219/221, 193/172/142 | r19: 225/205/178 |

## 6. Views, before and after

1440x900, medium, year 3. `space` is a field of `tools/shoot.ts`.

- **Maren:** `first`: `s: 0`, clock 0.45, his picture. `space-near`: radii 2, height 60, fromStar 60, toMiddle .35, fov 10. `space-low`: the same with toMiddle .55 and clock .68 (sine 0.39). `space-whole`: radii 2.4, height 35, fromStar 70, toMiddle .9, fov 48.
- **Each world below:** altitudes of about 60, 22, 9, and 4 km (radii = 1 + altitude/R) over the same place, each at star sines of 0.85 and 0.2, plus `space-whole`. Then the hill, which must not change except for the shapes of clouds in step 3.
- **Worlds:** Maren, TRAPPIST-1e (red star, sea, snow), Undine (only sea), Mars (thin air), Titan (thick haze), Venus (closed deck), `starless`, r2 (no air, craters), r4 (frozen sea, no air), r18 (97 % cover), r19 (locked, half sea, snow), r29 (lava, no air). Seeds as in `generatePlanet`.
- **Films:** the whole descent on Maren and Undine, and a slow free flight at 12 km from the town. Look at every world with somebody who has not built it. Ask one question: photograph, map, or game?

## 7. Left out, and why

- **One lit surface instead of the march:** drawn and rejected, see section 2.
- **A drawn map of the land with rivers and rain:** 2048x1024 samples cost 15 to 60 s here, and the coast needs more. Steps 6 and 7 get most of it from the mesh. Rivers follow later, if somebody misses them.
- **Rows, cells, and storms with an eye:** nothing in our numbers asks for them. Only belts, swirls, spin, wind, and star side are given.
- **A rim of true width:** 3 % of R would leave no air to fall through on the way down, and air is our subject.
- **Bloom, lens flare, grain, a stronger contrast curve:** they hide flatness and do not repair it.
- **Tidal flats, leads in sea ice, moonlit clouds:** good, but nobody will miss them in this picture.

## 8. What nobody knows yet

- All costs marked as estimates.
- The descent between 34 and 9 km. Only still pictures were drawn.
- Steps 3, 6, 7, and 8, which were not tried at all.
- Worlds other than Maren in a picture, except TRAPPIST-1e under a low star, where the clouds gained depth and the faults of step 5 showed too.
- Real photographs as a measure.
