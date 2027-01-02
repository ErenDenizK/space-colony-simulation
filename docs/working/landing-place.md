# Where the ship comes down

A design of 28 December 2026, joined from two rival ones, science and wonder. **Steps 1 and 3 are built and switched off** ([0097](../decisions/0097-choose-where-the-ship-comes-down.md)), and the rest is not. It is the detail behind steps 3, 6, and 12 of [worlds worth choosing](worlds-worth-choosing.md), and where the two differ, that page decides. *Checked* means read or run today by the judge. No picture was drawn. The land trial is unfinished and has only four lucks for each place.

## In short

- **Is our procedural side enough? For planets, yes. For places, no.** A place is an angle today, without land, soil, or ore of its own. On Maren, 10 and 60 degrees even gave the same number of people after 20 years in 5 of 5 lucks (*checked*).
- **The heart: you choose a place because you have stood in it, and years later the ground answers for it.**
- **One rule:** what light shows is free and true. What lies below is unknown until a probe or a life finds it.
- **A place may kill, but only by something that one could have seen or asked about.**

## What the attack left standing

| Claim | What we found |
|---|---|
| Science: three kinds of looks, ranges for everything, and a globe that is blurred until measured | A panel of numbers that hides our best picture. Anybody can see slope and shore. **Ranges stay for ore, soil, and the depth of ice only** |
| Science: a place behind the star, or in the south | Cannot be entered: the angle runs from 0 to 88 degrees (*checked*). The south can borrow the climate of the north for now. The dark side needs work of its own and waits |
| Science: no point is the best | Half true. Of 24 random points on each of five worlds, only 5 to 7 were beaten by no other in room, safety, and ways to rock and water (*checked*). **So the crew proposes three that differ** |
| Wonder: strips and a warm eye, with soil and ore at the very end | Wrong way round. Eren asked for soil and ore, and the strips wait |
| Wonder: "the ground answers" | It would lie today. The trial puts houses, slides, and floods into cells of 24 m, and the picture sets houses at fixed angles (*checked*). Until step 5, the log may say *that* a slope came down and not *where* |
| Both: laws make the place matter | Open. On Maren, four places gave the same length of life and the same people at year 30 in 3 of 4 lucks. On TRAPPIST-1e the low place ended all four colonies. On the starless planet it kept all four alive, and today's place one. A first sign of a choice, and no more |

## What a visitor does and sees

| Time | What happens |
|---|---|
| 0:00 | The planet turns, half of it in the night. Three small lights lie on it: places that the crew proposes. No panel |
| 0:20 | You touch a light, or any other spot. The eye falls through the clouds and rests where the picture is 5 km high: plain, wall, bay |
| 0:45 | It stops at 40 m, then at the height of a person. Nobody has leveled anything |
| 1:15 | **One day here,** in 20 seconds. Behind the wall, the star is gone by noon. On a locked planet nothing moves |
| 2:00 | The crew says what everybody can see, and what nobody can: "The wall keeps the storms off. We do not know how deep the ice lies" |
| 2:30 | You try a second light, at the same height and hour. While you hold its mark, the first place melts over it |
| 6:00 | You doubt, and send a probe. You fall with it. Its arm brings up something dark and wet, or pale and salty |
| 8:30 | You hold "Here". Where ships fly, you now pack for this place. A point of light becomes the ship |
| Some evenings later | The first well finds ice at 9 m. The log sets beside it what was expected: 1 to 4 m, seen from above, no probe |
| Years later | The wall that gave them ore has taken a house. You ask: same people, same luck, the other place? Both lives run up to today |

Whoever chooses nothing gets the place of today. A floating town chooses latitude and height, and a sea without land only latitude.

## What the core holds

```ts
// Experiment. Missing means the crew's choice, which is today's place.
landing?: { latitude: number; longitude: number };  // the angle of today follows from it
probes?: Point[];

placeAt(planet, point): Place        // the truth. Never reads the luck of the colony
expectedAt(planet, point, probes)    // low, middle, and high for ore, soil, and ice
state.site.expected                  // written once, on landing
event.place?                         // where something happened, for the log and any camera
```

- **One truth.** Today the ground of a town is a die (`waterLuck` in `engine.ts`), and the trial of the first load rolls a larger one (`survey.ts`). Both hang on the luck of the colony, so twenty lucks would stand on twenty grounds. Ice, heat, light, and wind belong to the place. Only what comes in time, such as storms, stays with luck. **The two trials have to agree on this before either is merged.**
- **Doubt comes from the planet itself.** A range is what other points really hold that look the same from above. It should contain the truth in 8 of 10 cases.
- **Seams for later modes.** A game gives a budget of probes and adds orders with a place. A film reads `expected`, `found`, and the place of each event. Neither touches a rule.

## Five quantities to begin with

All strengths are invented until a source is opened.

| Quantity | Two causes | Two effects | Remedy |
|---|---|---|---|
| **Slope,** "steep" | What broke the ground, and how high gravity lets it stand | Days of work for each house and way. What comes down after rain or a quake | A step with a wall, a line above which nobody builds |
| **Height above water or ice,** "low" | Sea and tide or lasting cold, and relief | Work for each liter. Floods, or ground that softens under warm houses | A longer pipe, a dike |
| **Shelter,** "in the lee" | Heights around, and the ways of wind and star | Less storm, cold, and rays. Less light, and drifts that lie | Panels on the ridge with a cable |
| **Ore,** "the vein" | Heat from below with cracks and rims, and walls that lay it bare | Metal for each day of work. The cracks still shake | Props, a second mine farther off, old wrecks |
| **Soil,** "sweet or salty" | What the rock wore down to, and water that dried up there | The first harvests, and water to wash it. Deep loose soil swings in a quake | Washing for a season, compost |

The first three can be seen, and the trial has them. Ore and soil are new. Thinner air at a height stays out: 18 pairs on Mars showed no clear direction.

## How it joins the other trials

- **Weather:** its list of systems has places, so the landing decides which ones pass. Rain meets the slope, wind meets the wall.
- **Ways of a colony:** steep or loose ground makes digging in dearer or cheaper, and little room speaks for one roof. A town votes by what its ground did to it.
- **First load:** probes are crates. Where ships fly, they go one window ahead, and the ship is packed for the place. Elsewhere everything is packed before anybody knows.
- **Tested causes:** the place becomes a suspect like any event. The page says "the place did it" only after twenty lucks at both places.
- **A planet that answers:** thaw, dark rings on snow, and pits begin at the place, so a scar seen from orbit lies where the finger was.

## Steps

A size of 1 is the work of the scaffold. All sizes are guesses.

| | Step | What one can see or try | It stops if | Size |
|---|---|---|---|---|
| 1 | **Stand there.** The address takes a point, and the ground stays natural around it. No rule changes | Ten stands on Mars and on one drawn world, from 40 m and from eye level, on the open page and without a town. Within a day | Fewer than 5 of 10 are worth standing in. Then the ground at eye level comes first | ¼ |
| 2 | **The place counts.** Slope, water, and shelter from the trial, with one truth | One crew, three places: their lives and logs side by side | Lives differ by more than luck on fewer than 3 of 8 worlds (24 lucks, 60 years), or one kind of place wins over 80% everywhere | 2 |
| 3 | **Choose.** The touch, the fall, one day, three lights, "Here" | The first ten minutes, without the probe | Fewer than 4 of 5 people name a reason without a number, or a stranger finds fewer than 8 of 10 stands on the map | 3 |
| 4 | **What lies below.** Ore, soil, ice, the probe, and what was found | The well that finds ice at 9 m, and the sentence beside it | Colonies that chose with probes live no longer than those without, or fewer than 7 of 10 ranges hold the truth | 3 to 5 |
| 5 | **The town follows its ground.** The picture builds on the cells of the rules, and the free level circle goes | Two towns of one crew, one on terraces and one on a shore. "House 4, below the wall" is true | Blind judges prefer the leveled town in more than half of the pairs | 4 |
| 6 | **Halt.** Eren and people whom he knows try both towns | | | ½ |

Steps 1 and 2 can run side by side. Two prices stand in the way. A new point took 5 to 8 seconds of processor time here, and nobody has tried it on the Mac or an iPad. A century with the land takes 2.7 times as long (median of 48 pairs, busy machine), which has to fall before anybody asks twenty colonies.

## Saved colonies and links

- **Old links** have no point, so they land where they always did. Their lives change with new rules, as the page already says.
- **Living colonies** get neutral numbers for the land and keep their past. The town of the founding keeps its sheet and its level ground.
- **New links** carry `at_-12.4_133.1`, which the grammar can read. The exact pole has to be refused: the survey never ends there.

## The three largest gaps of the procedural side

1. **The place decides nothing.** The rules never read the land. *Closed by* steps 2 and 4.
2. **The land has no past.** No water cut a valley, nothing that flowed or dried left soil or ore behind, and the ground is nearly gray on 58 of 100 worlds. *Closed by* one history, worked out once for each planet: water runs, dries, and leaves things behind. The trial already knows how water drains. This history gives soil, salt, ore, valleys, **and** color, so step 4 begins with it.
3. **Every arrival and town has the same frame.** The same fall, the same heap, 190 m of level ground, and districts at fixed angles. *Closed by* steps 1, 3, and 5.

## For Eren to decide

1. **Is a landing final?** We recommend yes for a colony of one's own. The other place stays open as "what if".
2. **May one know the chances before the landing?** We recommend only on request, after a guess of one's own, and counted from twenty colonies at places that look alike. So it never tells what is hidden.
3. **May towns leave their level ground?** We recommend yes for places that a visitor chooses. The presets keep their loved places until he has seen both.

## Where this may be wrong

- Natural ground may be bare at eye level. Every loved picture stands on leveled land.
- The council evens things out every 30 days. If fair laws do not show in lives, stronger ones are the wrong cure. Hard choices, as in the ways of a colony, are the better one.
- "Low" on TRAPPIST-1e may be a trap and not a choice. Flood marks have to be visible there before anybody lands.
- One history of the land is the least certain part, and may cost more than its size says.
