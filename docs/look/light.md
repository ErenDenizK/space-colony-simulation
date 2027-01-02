# Every minute has its light

A plan for the light of every moment, 28 December 2026. Nothing in it is built. "You" is Eren. The first two moments, the evening and the gray day, have been sketched.
Marked: [M] measured, [E] estimate, [J] my judgment, [G] only a guess. The notes, counts, and scripts behind it are not kept here.
Corrected the same day by a doubter who counted again on 320 other worlds and tried the rule on pictures that nobody had used.

## The first page

You are on a dry world, and the star is sinking. The whole sky is rust. Around the star a cold blue heart opens, and below it a town is already dark, with its windows as the only warm thing left.

You asked for this evening, and we owe it to you. Today the same visitor misses it for two reasons. The sky around the star burns out to white. And **we arrive too late:** our page lets every star sink to the same depth, 5.7 degrees below the horizon, and by then the blue is gone. Worlds without air lose even more there: their last lit summit goes dark at about 1 degree [M].

That is the main thing I learned from the storm: **we do not lack beautiful light. We lack the habit of being there.**

- An untouched colony shows one hour and then stands still for ever [M].
- On about half of imagined worlds the star never moves, or there is none (51 % and 45 % in two lots of 320) [M].
- What you gave ten of ten is met almost never. On Maren, a bow comes once in 2,300 to 4,100 evenings [M].

So the plan has one sentence: **give every world its own hour, give every hour its own light, and spend the great effort on the minutes that people really meet.**

Five moments come next. Four of them are ordinary hours: the evening, the gray day, the black sky, and noon. The fifth is a wall of dust that swallows the star. You asked for that one as well.

## What Eren said to the first sketches

28 December, late. He saw six pairs, today above and the sketch below.

| Moment | His word | What follows |
| --- | --- | --- |
| Lamps at noon, Maren | "This is the kind of thing I want": a small change of settings, and house, fog, and light on the ground all gain | It becomes a law |
| The same on an icy world and on Titan, and the line of light on TRAPPIST-1e | All three are wonderful | They come with the law |
| Line of light, Maren | The way from dark cloud to bright horizon is unbelievably good. But the source no longer shines, and one looks into nothing | Keep the clouds, and give the star its shine back |
| Blue evening, Mars | Both are beautiful, the new one a little more, because its light spreads into the sky and over the land | Keep it, with more shine |
| Rising shadow, Undine | The sky is beautiful, but he takes the old one: its sky colors the houses and a little of the sea | Dropped. A sky that does not reach the ground is only a backdrop |
| Last fire, Undine | Neither is beautiful. The clouds have no volume, and one cannot tell where the light falls on the sea, and from where | Dropped. Clouds need volume first |

**The rule he gave: light comes from somewhere, shines, and arrives.** Dark is not better by itself. His measure for it is the night of GTA 6: black is really black, a lamp really dazzles, and what it hits is lit and mirrors it. We learn the principle and copy nothing.

**Measured on one frame that he sent, against our sketches** (brightness 0 to 255): there, half of the picture lies below 15, and its lamps reach 246. In our Mars evening, half lies below 63 and the brightest reaches 182, so we have neither the black nor the shine. In the dropped shadow, the star stood deeper at the same hour, so the red light on the houses was most likely gone for that reason (not checked).

## What the night drive measures

Eren's measure for light is a night drive in GTA 6. The session on the Mac read a copy of it on 29 December: every second of 24 minutes by a program, nine short clips watched twice by another model, and 16 large frames by eye. It is a 720p copy, so the deepest blacks and the halos are only as true as that. No frame is kept here, and we copy nothing.

| | What was found | What it asks of our nights |
| --- | --- | --- |
| Black | Half of the pixels lie below 16 of 255, four fifths below 32, and 0.2 % above 200 [M] | A town at night may be mostly black |
| Reach | A street lamp lights a few lanes, and between two lamps the mean of the frame falls from 84 to about 20 [M] | Light is a pool with a border, and beside it stays dark |
| Glow | It belongs to the lamp and shrinks with it: half as bright at 1.5 to 1.8 radii of the white core, a tenth at 6 [M] | The halo follows the size of the lamp in the picture, not a fixed width |
| Color | Asphalt and pale paint take the color of the lamp wholly. The same car is yellow under one lamp and ice blue in another light | Walls and ground near a window turn to its color |
| Far | Lamps are small dots with a small round halo, and a faint glow lies above the city. Sharpness hardly falls with distance | A town seen from the hill is sharp points and not a smear |
| The eye | It hardly follows. A lamp may be too bright and the dark too dark | Do not lift the dark when a lamp comes near |

The strongest frames show a dark shape before lit ground, and not a bright lamp. Fog and wet ground did not occur, so it says nothing about our haze and our rain.

## One system for light and eye

Eren doubted on 29 December that repairing one disliked picture after another leads anywhere, and asked whether the whole should be put in order first. The code says that he is right. The function that decides how bright a picture is (`adapt` in `src/view/stage.ts`) holds 78 numbers set by hand, and 67 commits touched it or its forerunners in four days, merges counted. Each came for one case: a low star, smog, a storm, a wall before the star. They act on each other. When the one weather came in, the eye closed twice for the same star, and two loved pictures went dark. The repair for those was one more case.

So row R2 of the [roadmap](../plan.md#now) goes in this order:

1. **Know the target.** Measure the pictures that Eren loved and those he refused in the same way: how much is black, how far the brightest thing stands above the rest, and how much light arrives beside it. What parts the two groups becomes the target. If nothing parts them, say so, and stop here.
2. **One list of lights.** Star, gap in the clouds, lamp, lava, giant, and lightning each have a place, a color, and a strength. Ground, walls, sea, cloud, and people take their light from this list only.
3. **One rule for the eye.** It gets what arrives from that list and the target, and no names of cases. It still never reads the finished picture, because that would flicker.
4. **One pass over everything.** All loved pictures and the [48 views drawn by lot](lots-1226.md), old beside new. What is still wrong shows what the rule misses. It changes the rule and not the picture.

The old way stays switched on until the new one wins that comparison. The danger is real: a rule for all can take the edge off a loved picture. That is why those are looked at first.

## 1. What made the storm so good

1. One strong light fell off over the whole picture, and most of the picture was quiet.
2. The air had a color with a cause: deep water swallows red, a flash turns the air violet, a low star has lost its blue.
3. Something small stood against it, a warm window or a red mountain.
4. The moment was passing, and somebody had searched for its day, its hour, and the place of the eye.
5. Three directions could be told apart in one second, and each had a true reason, so none was a filter.

**What it did not prove**
- **That a quiet hour can do the same.** News, movement, and a loud subject were part of it. Our best noon so far was "fine tuning" to you.
- **That light alone is enough.** Houses and ground were good enough to stand in the dark. In full light their faults come back.
- **That art comes before cause.** The light was quick because nine times as much work had just built the weather below it. My version of your sentence: art chooses, cause makes it true everywhere, technique serves both.
- **That a number can find beauty.** Our best rule passes 24 of 29 loved pictures, but it was fitted to them. On pictures that it had not seen, it passes 6 of 30 frames of the three loved films, 7 of 48 views from space that you called flat and empty, and two empty color gradients with one orange box [M]. It also passes the white evening on Mars and rates its fall of light above that of the blue one.

## 2. The way: from one idea to all planets

| Step | What happens | Who judges | Stop when |
| --- | --- | --- | --- |
| 1. Find | The light meter lists the dull minutes that are met most | program, then the lead | one page |
| 2. Cause | One page: what makes this light, in numbers, and who meets it | the lead | no cause, no work |
| 3. Sketch | One helper, one real scene, settings by hand, a patch and no commit. First look in 8 directions and at 6 hours. Then **three directions** | its maker, at the size of a stamp: can one tell them apart? | 6 rounds, or 2 rounds without a leap |
| 4. Your word | Three pictures and today's, mixed, without a word | **Eren** | no spark: thrown away, not polished |
| 5. Law | The settings become one formula from parameters. No name of a planet in it | tests | it misses the sketch twice: keep the patch, go on |
| 6. Two worlds | The same law on a second world, and on a third by lot. Each must get its **own** light, and some must get none | somebody who did not build it, beside the loved pictures: "which ingredient is lost?" | one repair, not two |
| 7. In motion | A film of 20 to 30 seconds, the price on the Mac, the loved pictures unchanged | a doubter, then Eren | merge, count again |

**What it costs** [E, from one storm and four slower works]
- A sketch: about 2 hours.
- A law with films: about 6 hours, five times a sketch. Only for what you chose.
- Two tracks at once, no more. Eyes tire, yours as well.
- If the third moment is not cheaper than the first, the way does not spread, and we should say so.

**The light meter.** It works on 300 worlds in two passes. The first uses numbers only: height of the star, clouds, haze, side of the eye. My count of clouds over 320 worlds took under 4 minutes. The second draws small pictures of suspicious minutes only, and measures fall of light, calm, a small warm light, and black.
- **It may:** count how often a moment is met, propose days and hours from the numbers of the world, reject black pictures, and warn when a loved picture changed. Whether the measures of light find *dull* minutes is not shown: the rule refused 14 of 20 new views with good marks. So the first pass decides, and a person looks at the small pictures.
- **It may not:** call anything beautiful, choose between two good pictures, choose the place of the eye, approve a merge, or be a goal that somebody tunes for.
- **Why so strict:** it is blind to the bow, to a sky that burns out, and to hard shadow without air. An earlier score for beautiful places won 8 of 24 pairs and needed 18.

**The test before anything spreads.** Eight weak views, drawn by lot. Houses and ground stay. In four of them only hour and air change and the eye stays, in the other four the side changes as well: 27 of 29 loved pictures look across the land and most weak ones look down, so otherwise the test could not tell light from camera. Mix them with four where only surfaces got better, and show you old and new without a word. If you do not prefer the light in seven of the eight, this plan is wrong and stops there. (Four of five, as it stood here, a coin reaches in 19 of 100 tries, and seven of eight in 4.)

## 3. Three decisions that lift every minute

**A. Each world has its own hour, and light never stands still.**
- *Built on 2 January 2027:* [decision 0092](../decisions/0092-every-world-has-its-own-hour.md) says what came of it, and where it differs from the lines below.
- *What:* one number ruled all worlds. It becomes a law from air, clouds, and giant:
  - dusty air: star 2 to 4 degrees up. Clean air: 4 to 6 below.
  - no air: between 2 above and 1 below. Closed sky: when a gap lies low.
  - a giant overhead: the eclipse may be the first hour.
- The side belongs to the choice: toward the light, across it, or away from it, where the planet's shadow rises.
- *Then the day goes on,* on a calm clock of its own, as the brief already says. At the pace of the small window, 4 degrees pass in 11 seconds on a median world, in 3 on a fast one, and in more than a minute on a slow one [M]. Light may linger while it is rare. **The calendar may not:** agreed is "slower after what matters, never before", because a pause before an event would give it away. The small window and the shared colony follow the real clock, so there the star keeps its true pace.
- *Price:* one helper, about a day [E]. Shadows and ground have to follow the star, and nothing may pop.
- *Already there:* since today, a first visit rests on a clear day (`clear-day.ts`). The new law joins that search and does not start a second one. "When a gap lies low" pulls the other way, so it is only for worlds that have no clear day within reach.
- *Against:* the hour of today was chosen so that windows can be seen. A star that stands 4 degrees up must not put them out; on Mars it does not.
- *Also against:* a chosen hour flatters. So the page shows the hour, and nothing is moved that the story tells. Locked worlds gain only from days, weather, and place. A loved evening will also end.

**B. The eye sets itself for the light and not for the average.**
- *What:* a photographer guards the bright part and lets the rest sink. This is why windows glow in the loved evenings.
- *Cause:* the eye closes for the brightest large thing. It is worked out from the world, never read from the picture, or it would flicker.
- *Already there:* at a low star, the eye closes when it turns toward the light, "and their windows shine" (`dazzles` in `stage.ts`). So this is no new direction. New are noon (one part of decision 0072) and gray days.
- *Price:* no time that could be measured in the noon trial, where the eye was a gain in all nine places by the lead's word.
- *Against:* you have refused half of this once. Clear air, dark surroundings, and light only on the houses was "ugly and cheap" to you (`choice.md`, trial B). The rest may sink only where air still glows in it. And our worst pictures are black (one rose from 1.7 to 6.7 when it became visible). So there is a floor: the way to the next house and a person on it stay readable. Rooms need a floor of their own.

**C. One air rules, in three depths, and one small thing stands against it.**
- *What:* near is dark and clear, the middle carries the color, far is pale. "One color" alone is no rule: 34 of 37 weak pictures have it too. What counts is the opponent.
- *Cause:* gas, dust, drops, and length of the way give the color. The opponent is a lamp, a fire, snow, or the star. Lamps share one warm tone today (`WARM` in `stage.ts`). In orange air it hardly stands out. An eye that is used to orange sees a neutral lamp as blue: one bold trial on Titan.
- *Price:* small for the color, 1 to 2 ms for a shallow lit layer (noon trial).
- *Against:* you love the warm window, so Titan is a trial and no rule. Clean shores must stay clean, because milk over everything was the fault of the noon. Worlds without air have no such depth, and hard shadow does that work.

## 4. The next five moments

"Met": share of time on imagined worlds, at any hour / in an untouched colony of one's own. "The minute itself" is what the text below describes, not the hours around it [M]. The order is chance of a leap times met, and what we owe you [J].

| | Moment | Met | The minute itself, any hour | Worlds | Chance [J] |
| --- | --- | --- | --- | --- | --- |
| 1 | The evening of this world | dusk 1.7 and low star 6.5 / dusk 22.9 | dust and a low star 2.4, of which 1.9 where the star stands still, mostly pale and not blue | 70 % have a star and air, 35 to 40 % also turn | high |
| 2 | The gray day | 13.8 / 10.3 | a bright line about 6, a **gold** one under 0.3 | 26 to 30 % had such looks | high for the lamps, open for the line |
| 3 | The wall of dust | 3.0 / not among the first ten | storm with a low star 0.8 | 36 % (56 % with the thinnest air) | high, but rare |
| 4 | The black sky | 21.8 / 18.6 | last summit 0.08, long shadows 0.08 | 22 to 24 % have a star and no air | open |
| 5 | Noon | 16.7 / 7.7 | the same | 20 % have it for ever | middle |

**1. The evening of this world.** The whole sky is rust, and around the sinking star opens a cold blue heart. The town below is already dark, and its windows are the only warm thing left.
- *Cause:* fine dust throws blue straight ahead. Dusty air: 23 % of worlds, half of them turn. Thick gas makes a red star: 19 %. In clean air the planet's own shadow rises in the east.
- *Your word so far:* you want the blue sunset, and three pictures were promised (`agreed.md`). `wind-low-sun`, with "a blue halo around a low sun", is one of your fifteen. Its world is dusty, and its star stands 5 degrees up for ever.
- *There already:* the trial ([`blue-sunset.patch`](../working/blue-sunset.patch); its pictures are not kept here). It holds back the white and works with the star 4 degrees up. It no longer applies, was tried at two places on Mars only, and does little once the star is gone.
- *Directions:* **Blue heart,** toward the star. **The shadow rises,** away from the star: a slate blue band climbs, a rose one above it, and the windows go on underneath. That also answers your wish for a picture with the star behind the eye. **Last fire:** the land is night, and only the highest clouds burn.
- *How blue, and where:* 50 of 74 dusty worlds have a star below 4000 K, and so do 18 of the 19 whose star stands low for ever [M]. Such a star sends little blue, so its heart is small and pale, as in `wind-low-sun`. A bold blue one is true on 24 of 320 worlds and on Mars. The others need their own color from the same law. The parameters know the depth of the dust and not the size of its grains, which decides between a blue heart and a white one. The picture assumes fine grains everywhere (`hazeForward` in `look.ts`). Write that down as a choice, or derive it.
- *Risk:* the bright sky turns white. Three evenings on one world would be false: cause decides which one it gets. The planet of the picture is small, so the height of the rising shadow has to be worked out for the real one.
- *Since 1 January it is built, behind a switch* (`blueEvenings`, off): the size of the grains follows from how fast they fall on each world ([`grains.ts`](../../src/view/grains.ts)), and half of what a grain takes from a beam bends around it, blue closest to the star. One size of grain would make the heart 1.8 times as blue as its star, so the finest grains count as well (chosen).
- *It only counts toward the star.* A first state changed all of the evening: the loved golden land turned pale, the mauve sky away from the star brown, and the land burned white for minutes while the star set. So the light bends only within 50 degrees of the star and only on evenings, and all light on the land comes from the same tables as before. There the eye holds back the sky, and not the land, and its colors get a little stronger, so the heart stays blue. Only whoever looks into a deeply blue heart gets a darker picture, down to 0.65 of the light, and it comes and goes as one turns. Nothing of it happens while a storm of dust hangs in the air, where gas lies as deep as the dust, and where a red star leaves no blue.
- *Chosen by eye, and not physics:* how blue a glow has to be (`IS_BLUE`), how bright it is shown (`HEART_SHOWN`), and how far the eye closes (`HEART_LEAVES`), all in [`exposure.ts`](../../src/view/exposure.ts). Water and glass still mirror the sky without the heart.

**2. The gray day.** A lid of slate lies on the land, and far away it does not quite close. The town has switched on its lamps at noon: blue outside, amber inside. Where the lid ends, one bright line runs along the horizon.
- *Cause of the lamps:* deep cloud takes the light away and leaves its own color. This is your teal storm without the rain, so it is the surest leap here, and also the least new.
- *Cause of the line:* clouds end somewhere. **In 44 % of gray looks a gap lies within 6 degrees of the horizon** (1,271 looks on 84 worlds; 50 % of 1,380 looks on 320 other worlds with another luck) [M]. In a third it is at least three of 16 directions wide.
- *But it is seldom gold.* In 96 % of gray looks by day the star stands higher than 10 degrees, so the line has the pale color of an open day, or the orange of a cool star. Gold needs a low star, and a gap on that side came in 27 of 1,380 gray looks [M].
- *There already:* the map of clouds knows each gap (`openToward`, `openFor`). Wet ground and layers of mist are drawn.
- *Directions:* **Lamps at noon. The bright line,** gold only where cause allows. **The lid comes down:** the cloud sinks onto the hills, and row after row of houses fades into it.
- *Risk:* of 40 to 44 worlds that are nearly always gray, 15 or 16 almost never have a gap. They need the first or third direction. Nobody has checked yet whether hills hide the gap. How often a town may be gray is a question that is still open with you.

**3. The wall of dust.** A brown cliff higher than the mountains stands behind the town, its upper edge on fire. The last sun lies on the first houses, somebody runs, and then the lamps are all there is.
- *Cause:* a median storm lets about 6 % of the direct light through (depth 2.8) and comes 0.4 times a year on these worlds [M].
- *There already:* you want it, and it was promised with the blue evening. The storm is drawn as an even orange veil. A front with an edge is built for rain, and nobody has tried it with dust [G]. "Dust that begins in one region" is already step 3 of `one-weather.md`, so this joins it and is no new track.
- *Directions:* **The wall** from outside. **Inside:** the star a copper coin, each lamp in a ball of light. **After:** air washed of coarse dust, fine dust high up, and long evenings in another color for weeks (violet is a guess [G]).
- *Risk:* the wall itself passes in hours. So it needs the record of "what came while you were away", or nobody sees it. Thick dust costs time in the air.

**4. The black sky.** The valley is ink, one summit burns, and the dark climbs it. Then the star is gone, and above the black ridge stands its crown, pale as breath, among stars that were there all day.
- *Cause:* no air, no dusk. A summit of 400 m stays lit until the star is 1.0 degree down, about 14 minutes on a median world [M]. The crown is the star's own outer light, which air drowns (from memory; to be checked in step 2).
- *There already:* hard shadow, stars, giants as lamps (on 36 % of these worlds). The crown is missing.
- *Directions:* **Last summit. Long shadows:** star 1 to 2 degrees up, each mast draws a line 30 to 60 times its height toward the eye. **The crown.**
- *Sketched on 2 January 2027:* three ways to look at such a day, each behind a switch ([0101](../decisions/0101-a-black-sky-to-choose-from.md)). The crown is one part of the second. The last summit waits for the hour at which a world opens.
- *Who gets it:* 27 of the 70 worlds have a star that never moves. Of the 43 that turn, 15 have a summit of 400 m in sight, and 12 have nothing above 100 m [M]. So the last summit belongs to about 5 % of worlds, and the crown or the long shadow has to carry the others.
- *The picture is wrong here, and not in the way one expects.* It sinks a star 2.4 times too fast, but its planet is about 90 times too small. So a drawn summit of 400 m goes dark at 3.7 degrees and not at 1.0. **Taking the hurry away would make it 9.2.** Without air, the star has to sink about 9.5 times faster in the picture, by the root of real over drawn radius [M]. Not tried in a picture.
- *Risk:* too much black. No picture that you loved comes from a world without air, and of the Moon at noon you said that none was good [M]. So "high" was only a hope. Long shadows may show the steps of our shadow map.

**5. Noon.** You stand under an awning. The street outside is so bright that it hurts, the sky has gone deep, and a person crosses the light as a dark shape with a shadow no longer than a step.
- *Cause:* the star is high, shade gets only sky and what the ground throws back. Thin air: 18 % of worlds.
- *There already:* the version you chose (0072) and the shadows on `claude/mac-noon-shadows`. **Build those once first, without another round.** Then look for the leap in the place of the eye.
- *Directions:* **Out of the shade.** **One lit field:** the land lies under clouds, and one bright patch walks through the town (clouds for it in 7.4 of 17.3 % of open high-star time). **Dark sky:** the eye closes for bright ground, and the sky falls to deep blue or bronze.
- *Risk:* the greatest of the five. You could hardly tell the versions of nine places apart, and noon shows every weak surface. If the sketch brings no spark, let the day hurry through noon. That does not help the 20 % of worlds where it stands for ever.

**Next in line:** plain night (12 %) with shooting stars, halos in ice (20 % of worlds), the first hour of an eclipse (10 %), ordinary rain with teal and bows as soon as common lows bring it.
**Limits for all:** at most 5 ms more for a picture, **for all five together and not for each** [J]. One takes 26 to 100 ms today by view, a shower or a flash up to about 200 in larger stills, and the goal is 16.7. The noon that you chose takes 3 to 6 of it alone. The light of the storm added 10 to 16 ms in two views of seven, in a measurement that is rough. So the evening, the lamps, and the hour have to come from settings (color, eye, height of the star), and only the wall of dust may ask for steps through the air, in place of the steps of the cloud and not beside them [G]. No new texture: the program for objects has been counted at 15 and at 16 of 16. The clouds are over their limit of memory already. Nothing pops.

## 5. The same way for people, sound, and the interface

The way carries over: *what is met most, a cause, a bold sketch, three directions, your word, one law, a second case, a stranger.* The features do not. Each area needs its own list of what you loved and what left you cold.

- **People.** One gesture that one reads from afar, among people who are quiet. Cause: what this person has just lived through. Three directions for the same minute, "somebody waits": a dark figure before a lit door, a face in window light, two who stand too far apart. The looks promised against "dolls" go through the same steps.
- **Sound.** One voice rules, one small one stands against it, and then silence. Cause: the air of the world, which the code already knows. First sketch: thunder, which is missing, late by its distance. Second: the black sky, where one hears only one's own breath.
- **Interface.** It takes its tone from the air of the hour, stays at the edges, and steps back when the light is rare. It may say one true sentence: "The last summit goes dark in four minutes." Words must stay readable on every sky, and that is measured.

## What I would do first

1. **The evening, blue heart first.** Show the three pictures that were promised and exist. Then bring the trial back to today's code, on Mars, on a dusty world with a warm star, and on one with a cool star that stands low for ever (r123), together with decision A by hand.
2. The test with twelve pairs, with that evening among them.
3. The noon that was chosen, built once.
4. A sketch of the gray day, lamps first. Then your word. The wall of dust joins step 3 of the weather.

**Not known:** the chances are my judgment, the prices rest on few cases, and each world was counted with one luck. Gaps, kinds of worlds, and the rule were counted a second time on others; the shares of time under "Met" only on 69 others. There the gray day had 20 (give or take 4), worlds without air 28 (5), and noon 10 (2). So the shares are good to about a third, and the order of those three by share is not settled. Whether an ordinary minute can reach ten of ten is the real question, and only the pictures can answer it.
