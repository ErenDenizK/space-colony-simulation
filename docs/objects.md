# Objects

How a designed object gets into the picture.

`objects/` holds the designs: programs that build shapes with their own kit and design language. `buildings/` holds more of them in the same language. A tool turns each design into plain meshes before the page is built ([decision 0006](decisions/0006-objects-made-before-the-page.md)), and `src/view/objects/catalog.ts` says which one stands for which structure.

[`objects/README.md`](../objects/README.md) says how to work on the designs, and [`objects/LANGUAGE.md`](../objects/LANGUAGE.md) how they should look. Read both before you design something new.

## A new kind of structure

`CATALOG` needs an entry for every kind, or the code does not compile. There are three ways, from the quickest to the best:

1. **Borrow the object of another kind.** The town then has two things that look alike, so this is only for the first days.
2. **Make a plain shape of the right size** in `src/view/objects/stand-ins.ts` and name it with `plain(...)`.
3. **Make a design**, as described below. The halls in `buildings/` have between 1,000 and 2,000 lines each, and `buildings/hall-parts/` holds the parts that they share.

Where it stands in town follows from `district` in its entry in `src/core/colony/content.ts`.

## Add a design

1. Write a recipe in `tools/objects/thread/recipes/`. It names the design, its seed and parameters, and what the picture has to know about it: lamps, windows, lit openings, rooms, and places where people stand. Take positions from the design itself instead of measuring them, so that they stay right when the design changes.
2. Put it into its entry of `CATALOG`:

```ts
house: designed('house-0', 'house-1', 'house-2', 'house-3'),
```

3. Run `node tools/objects/make.ts`. It makes only what has changed. `npm run dev`, `npm run build`, and the tests do the same by themselves.

The settlement hands out the versions evenly, so that repetition does not show. Houses are the exception: `src/view/homes.ts` picks the version that fits the world and whoever moved in first ([decision 0029](decisions/0029-homes-that-answer-their-world.md)). `tools/objects/homes.ts` lists the homes that are made. All copies of a version are drawn in one call.

## What the tool does with a design

1. It builds the design on soil, ice, or a deck, and reads color, gloss, and finish from its materials.
2. For each corner it finds how much of the sky the design itself leaves open, how much light the lamps over its doors throw there, and which room it belongs to.
3. It joins everything to one mesh and makes nine versions, with errors of 4 mm, 14 mm, 27 mm, 5 cm, 9 cm, 17 cm, 30 cm, 50 cm, and 1.5 m. The picture takes the plainest one whose error stays below one and a half pixels. From 9 cm on, a bed of plants is one even surface, as high and as green as its leaves. With fewer leaves instead, a greenhouse would turn from green to brown.
4. It looks through every window of every version, as the picture would draw it by night. One lit window means that somebody is awake, but a plain wall closes small openings. Where a version shows another light than the finest one, a flat card takes the place of the glass and of the room behind it. The same lamps light it.
5. It makes every version as bright by day as the finest one. Dark corners in folds and below roofs would shade the large faces of a plain mesh, and the thin ribs of a greenhouse go away. `openness.ts` compares both from eight sides.
6. It packs them. The coarse versions of an object share a file, and the three finest ones have a file each. The plainest version of every object also lies in one file for all, which the page loads at its start (0.4 MB), so nothing is ever missing.
7. It measures where the finished object touches the ground: its foot, the ends of its walls, and an image of its outline (`tools/objects/outline.ts`). This is a step of its own, so a change to `contact.ts` or `foot.ts` measures all objects again in half a minute and makes none of them anew.

Lamps, glass, and walls that light shines through are made plainer piece by piece, so they never merge with what is around them or go as small parts. The picture reads the finish and the room of a triangle from one of its corners, and each card may take another one. So no version may hold a triangle whose corners differ in these two. `tools/objects/thread/glow.test.ts` checks all of this for every version of every object.

`tools/objects/thread/` runs in threads of its own and has its own TypeScript settings, because the designs do not follow the rules of `src/`.

## What a design must hold

- **Meters, y up, origin on the ground in the middle, front toward +z.**
- **Its true size.** The settlement keeps that much ground free, and the descent looks past it and flies over it.
- **At most eight lamps.** In a house, the first five belong to one resident each, and the rest are the entrance.
- **At most 16 textures in a program.** That is all WebGL 2 promises, and many cards stop there. `test/view/shaders.test.ts` counts them, and `npm run shaders` ends with an error when a program needs more or does not compile. Pictures made without a graphics card do not show the problem.
- **No dust, frost, or night in its colors.** They depend on the planet and are added while drawing.

A structure can be many things of one kind. `UNITS` in `src/view/settlement.ts` says how many and where: a greenhouse of the model has 600 square meters of beds, which is six tunnels.

### Finishes

| Finish | Use it for | What the picture does with it |
|---|---|---|
| `solid` | Walls, metal, paint | Dust or frost settles on it, lower and on level faces first |
| `soil` | Ground banked against a wall | Takes the color and grain of the planet's own ground, bends with it, and lies flat on a platform |
| `earth` | Walls made of the ground outside | A recipe names the mesh and its share of soil under `earth`, and that share takes the color of the planet's ground |
| `room` | Inside faces of a room behind a window | Lit by the lamps of that room; dark when nobody is awake |
| `lamp` | Portholes, door lamps, beacons | Glows when its slot is lit |
| `membrane` | Cloth with a lamp behind it | Light from inside shines through the skin |
| `film` | Clear covers and panes | Mirrors the sky, and dust and streaks show on it. Drawn last, over everything else |
| `rock` | Loose rock | Takes the colors of the planet's layers |
| `skin`, `hair`, `top`, `trousers` | People at home | Paint is a share of a color, and each copy brings its own colors |

### Options of a recipe

- `fine: true` is for what the eye meets from a few steps away: people, the bench. Its first mesh is finer, and every corner asks for its own shade.
- `dyed` names the parts of a design that take the colors of each copy, by the name of their mesh.
- `footing` is `soil`, `ice`, or `deck`.
- `far` names what stands in for what from afar. The first ship has a quilt near the eye and a smooth cloth with painted cushions and round straps beyond some 25 m, because relief that is made plainer and plainer looks like crumpled paper.

## Objects that move

Any design can move: a door opens, a rotor turns, a body walks. The design says how, the tool writes it down, and the graphics card plays it for every copy at its own time ([decision 0017](decisions/0017-motions-in-a-texture.md)).

### Export a motion

`build` returns `motions` beside `root`. Each has a name, and `buildings/motion.ts` holds the type:

```ts
return {
  root,
  motions: {
    door: {
      seconds: 2.6,
      loops: false,
      pose: (seconds) => {
        hinge.rotation.y = -1.78 * smoothstep(0, 1, seconds / 2.6);
      },
    },
  },
};
```

`pose` puts the object into its shape at a moment. It moves either whole nodes, such as the `hinge` here, or the bones of a `SkinnedMesh`. Nothing else has to be named or marked: the tool plays every motion once and sees for itself which nodes move. If a design has no `motions`, a recipe can add them ([`person.ts`](../tools/objects/thread/recipes/person.ts) does that). A design without motions gives the same bytes as ever.

Good examples to copy: `buildings/hall-parts/door.ts` for a part that turns, `buildings/pennant/streamer.ts` for cloth on a row of bones, and `tools/objects/thread/plain-body.ts` for the plainest body that walks.

What the tool insists on. It stops with an error that names the motion:

- **At most 64 joints** in one object. A joint is a node that moves, or a bone that carries corners.
- **Only the two strongest bones of a corner count.** The rest of its weights is dropped, so a corner with three equal bones will not lie where it should.
- **Turn, move, and scale evenly.** A joint that is stretched along one axis by more than 5 percent cannot be shown. A breath is within that.
- **No changed corners.** `pose` must not touch the geometry, and there are no morph targets.
- **The root stays where it is.** Whoever places the object moves it as a whole. In a gait, the feet move back under a body that stays above the origin.
- **A loop ends where it begins**, to 6 millimeters. A breath that runs at a pace of its own breaks a walk.
- **`pose` depends on nothing but the time.** The tool asks for moments in any order.
- **Feet do not slide.** A gait says in `meters` how far one loop carries the body toward +z. The tool follows whatever touches the ground, and refuses more than 6 percent of slip. It prints how much there is.

`node tools/objects/make.ts` prints a line for each motion: how many joints it has, how many moments were kept, and how far the picture is from the design at worst.

### What happens to it

The tool plays each motion and keeps as few moments as it can, so that no corner is more than 4 millimeters off (2 with `fine`), but at most 56 in a second. Between two moments the picture goes straight. A kink in a movement, such as a foot that leaves the ground, is rounded by one or two centimeters for a fiftieth of a second.

| Where | What to know |
|---|---|
| Shade | Worked out once, in the pose that the design was built in. Parts that move as a whole also get the shade of the pose farthest from it, and keep whichever is lighter. So the back of a door is not black when it opens, and a closed door has no dark rim. Under the arms of a body, shade stays as it was. |
| Light of lamps | Belongs to the pose that the design was built in. A lamp on a moving part shines from its first place. |
| Shadows | The same corners in the same moment, so a door and a leg throw the shadow of what they do. |
| Distance | Each moving part gets plainer versions of its own, so it never tears off. A skin also keeps its outline in the poses farthest from rest. |
| Space | The settlement keeps the ground free that the object takes as it was built. An open door may reach over it. |

A skeleton may be bound in any pose. Nobody will see it: without a motion, a copy stands as the design was built.

### Let a copy move

A placement says what it does now:

```ts
{ kind: 'walker', x, y, z, heading, motion: { name: 'walk', share: walkedMeters / meters } }
{ kind: 'workshop', ..., motion: { name: 'door', seconds: 1.2 } }
```

`seconds` or `share` say how far the motion has come. One that loops starts over, and others stay at their end. To go from one motion to another without a jump, `from` names the other one and how much of it is still seen:

```ts
motion: { name: 'walk', share, from: { name: 'stand', share: 0, kept: 1 - pace } }
```

Everything has to follow from the time and the state of the colony. Then a frame can be drawn again, two futures side by side each keep their own time, and `ColonyView.calm`, for readers who asked for less motion, stops it all. A name that nobody knows leaves the object as it was built, with one warning in the console.

- What stands in the settlement gets its motions from `Town.act`, by row, in every frame. `rotors.ts` and `doors.ts` show how.
- What changes places comes with `Town.setTraffic`, motion included.

**Doors.** A recipe names where people go in: `door: doorway(DOOR)`. Paths then end in front of it, and whoever walks there stops, waits until it is open, goes in, and stays for a while. `doors.ts` works that out. A `door` without a `motion` stays shut, and people go in through it. Homes, crates, and greenhouses give their doorway in their own design (`objects/src/homes/doorway.ts`), with `sillMeters` where the floor inside lies higher. An object with a second motion called `inner` has a lock: that one plays for whoever came in, once the outer door is shut.

Keep it rare. A town in which everything wiggles is wrong: a door moves because somebody comes.

### Bodies that are posed live

A crowd plays motions. The few people near the eye can be posed one by one in every frame:

```ts
const [place] = MOTIONS.claim(1); // once
MOTIONS.pose(place, model.joints, matrices); // in every frame
placement.motion = { live: place };
```

`matrices` holds three rows of four numbers for each bone, in the order of the skeleton: the place of the bone in the space of the object, times the inverse of its place when bound. The shader reads them from the same texture as everything else. `from` works between a live pose and a motion in both directions, so somebody who comes closer changes over without a jump. There are 127 places for all towns together. `binds` in the manifest holds that inverse for each joint.

`src/view/walkers.ts` does this for the 24 people nearest to the eye. Their stride comes from `treadOf` in `objects/`, so it follows weight, air, age, and years on the planet, and wind makes them lean. `steps.ts` keeps each foot where it came down until it leaves the ground.

### Look at a motion

`stand` puts things beside whatever `near` names, in any moment of a motion, and `seconds` tells the whole town how late it is:

```bash
node tools/shoot.ts output/look '{"load":{"planet":"mars","seed":1},"shots":[
  {"name":"step","year":20,"clock":0.45,
   "near":{"kind":"workshop","from":[3,1.6,16],"to":[0,1,12],"fov":40},
   "stand":[
     {"kind":"walker","at":[-1,12],"motion":{"name":"walk","share":0.1}},
     {"kind":"walker","at":[0,12],"motion":{"name":"walk","share":0.35}},
     {"kind":"workshop","at":[-14,0],"motion":{"name":"door","share":1}}]}]}'
```

### What it costs

A corner that moves with one joint reads the texture five times, one between two bones ten times, and nine and eighteen times while its copy goes over to another motion. A live pose takes three and six. Corners that stand still read nothing. Shadows ask the same again for each map that shows the object. The processor writes eight numbers for each copy and nothing for each joint. Fifty live bodies of 32 bones cost it about a quarter of a millisecond and 51 kB on the way to the graphics card.

## Loose rock

A boulder and the stones for the dead have no designer. `src/view/objects/stand-ins.ts` breaks them out of a block with random cuts: rounded lumps for the boulder, and eight upright slabs of one meter for the stones, which take their color from the rock layers of the planet.

A new kind of structure can start the same way, as a plain shape of the right size, until a design replaces it.

## People

`buildings/resident/` makes the people at home. `src/view/objects/people.ts` lists them by age, build, and what they do, and gives every person their own skin, hair, and clothes ([decision 0010](decisions/0010-people-with-a-face.md)). `src/view/household.ts` decides who is in the room and what each of them does there, from the state of the colony: the partner first, then the children.

`src/view/indoors.ts` lets them live there. It tells a `Household` from `objects/src/body/life/` who is in the room: their age, their years here, how tired they are, and how warm the room is with the power that is left. Live places are few, so the nearest rooms get them, up to 36 people in a town and 70 m from what is looked at. Everybody else holds still. `src/view/sitters.json` keeps the poses of the figures as numbers, so the page needs none of the code that sculpts them. `npx vitest run test/view/indoors.test.ts -u` writes it anew after a change to a figure.

People outside wear suits: `walker`, who walks and stands, and `sitter` for those on the bench. Their cloth is designed in undyed canvas, and `src/view/suits.ts` gives it the dye of the world ([decision 0066](decisions/0066-suits-that-can-be-found.md)). `src/view/shades.ts` gives each household one shade of it. `src/view/appearance.ts` picks the figure by age alone, and scales it to the height of the person.

## Building sites

Nobody sees half a building. `src/view/sites.ts` puts a scaffold with cloth around the site, changes what stands behind it, and takes it down again ([decision 0065](decisions/0065-a-scaffold-around-every-site.md)). A new object needs nothing for that. Its bulk, the heights that `tools/objects/bulk.ts` measures over each square meter, gives the scaffold its shape.

| File                            | What it knows                                                                         |
| ------------------------------- | ------------------------------------------------------------------------------------- |
| `src/view/site-room.ts`         | which ground around a site is free                                                    |
| `src/view/objects/frame.ts`     | lines of poles, heights of the cloth, gates, and the room in front of each field      |
| `src/view/objects/scaffold.ts`  | poles, bars, boards, ladder, hoist, and supplies                                      |
| `src/view/objects/site-cloth.ts`| cloth and the light behind it                                                         |
| `src/view/objects/raising.ts`   | the turn in which each part goes up                                                   |
| `src/view/yards.ts`             | the ground around each building that every way leads around                           |

A part goes up by itself if it is added with `Raising.part`: say when it begins, from which plane it grows, and in which direction. Times are in meters of work, so a part of three meters takes three times as long as one of one meter. `reached` tells when a part has come far enough to carry the next one. A part must reach the ground, a pole, or a bar at its plane.

## Ground that is staked out

A town that people build on its survey ([decision 0073](decisions/0073-a-survey-before-the-landing.md)) needs two things that no other town has. `src/view/objects/plots.ts` holds both. They are built when the page asks for them, as scaffolds are, and not baked by the tool.

| Kind | Variants | Measures |
|---|---|---|
| `panels` | what a rack holds (`LOADS`: flat walls, walls with openings for doors and windows, halves of gables, or timber and rolls of canvas), times how many pieces lean on it, 0 to 10, half of them on each side. `loadVariant` gives the number of a version. With 0 pieces, the rack waits. The yard keeps as many rows of racks as its panels need (`racksInYard`) | A panel is 2.2 by 2.3 m, 0.12 m thick, and weighs 1.7 t (invented). A rack takes 2.3 by 1.8 m, and timber on it is 3.5 m tall |
| `stakes` | one for each ground that somebody has asked for with `stakesAround` | A stake every 6 m at most, 0.75 m tall, 1.15 m at the corners, with a cord at 0.6 m |

- **Panels are a number in the state.** `src/view/survey/panels.ts` turns tonnes into panels. `panelsInYard` counts what lies outside and was not carried away, and `panelsAt` what lies at a site and is not built in. Both count for the hour that is shown, and the ship's hold is never among them.
- **They stand on edge, as they will stand in a wall.** Flat stacks looked like bundles of boards from the window. The last panel at the back has the hole for a window, closed with foil.
- **Stakes stand on the ground as it is.** `stakesAround` takes how high the ground is at each stake against the middle, to a centimeter, and the cord follows. So each slope has a variant of its own, and `y` is the ground in the middle.
- **They go when the scaffold comes.** `STAKES_UNTIL` in `src/view/shown.ts` says at which share of the labor.

## The ship that people live in

A colony lives in its ship until its houses stand ([decision 0068](decisions/0068-a-ship-that-is-a-home.md)). It is too much for one object: it has more windows than an object has lamps, its load goes down step by step, and its cloth gets old. So it comes in pieces that stand on each other. `shipPieces` in `src/view/objects/home-ship.ts` lists them, and nothing else has to know their names:

```ts
for (const piece of shipPieces(80, { unloaded: 0.4, worn: 0 })) {
  const [right, up, ahead] = piece.at;
  placements.push({
    ...{ kind: piece.kind, variant: piece.variant, structure: null, scale: 1, up },
    x: x + Math.cos(heading) * right + Math.sin(heading) * ahead,
    y: ground + up,
    z: z + Math.cos(heading) * ahead - Math.sin(heading) * right,
    heading: heading + piece.heading,
  });
}
```

`ground` is the height of the ground below the middle of the ship, and it is the same for all pieces. With the height below each piece, the cloth comes apart on a slope.

`up` says how high a piece stands above the ground. Soil and dust climb from there, and not from the foot of the piece, and a piece with an `up` gets no drift, no pad, and no path of its own. Leave it out, and a rust-colored ring lies around the cloth ten meters up in the air.

| Kind | Variants | Rooms and their lamps |
|---|---|---|
| `home-ship` | 0 to 3: hull for 12, 36, and 80, and the wings that make 200 of 80. 4 to 7: the same, worn | 0 and 1 hang in the common room: put 0 out when the evening ends, and leave 1 to whoever keeps the watch. 2 hangs in the lock, 3 over the small door outside, and 4 over the ramp. The front has one light, so either of 3 and 4 lights all of it, and both a little more |
| `home-ship-cabins` | 0 wide, 1 narrow, 2 slim, 3 to 5 the same, worn | Lamp `i` hangs in cabin `i`, for five people. Eight each |
| `home-ship-load` | 0 to 5: hold from full to empty. 6 to 8: load below the ship for 12 | 0 hangs in the hold. The load on the ground has none |

Two hulls differ. In the ship for 12, there is no ramp, and lamps 3 to 5 hang in its three cabins of four people, and 6 over the door and all around below the umbrella. In the wings, 0 and 1 belong to the common room in the middle, 2 and 3 to the last one, 4 to the lock, and 5 to the door and to the string of lamps over the yard.

- **Years.** `worn` goes from 0 to 1. People mend a ship from below, so the lowest piece changes first, and each piece changes once.
- **From afar.** A cabin is one point of light there, however many windows it has. It is as strong as its windows are large, and a drawn curtain lets a third through. `lightOut` holds that for each window.
- **The ground.** Whoever places a hull has nothing else to do: `src/view/landing.ts` lays a bowl, blown dust, and soot below each engine, which wind and frost fill over the years, and the ways that people tread from the stair and the ramp from the first day on.
- **Doors.** Every hull has a `door` with the motion `door`, at the top of a stair. The wide door stands open for good, because its leaf is the ramp. While lamp 0 of the load burns, light falls out of it onto the ground before the ramp.
- **Places for people.** In a hull, the first two stand at the large window, and the next four sit at the tables and look out. A piece with cabins has one place for each cabin, at a window. In the hold there is room for one person from step 1 on, for two from step 3 on, and for a third at the bench from step 4 on.
- **The way of the load.** `loadingOf(crew)` says where it leaves the hold, where the ramp ends, and where the first crates are put down.
- **Other crews.** `shipFor(people)` gives the smallest ship with a bed for everybody, and `bedsOf` counts the beds.
- **How to turn it.** Mast and sweep make the outline, so turn the ship until the usual eye has the mast at its left or right edge. From the side of the belly and from above, it looks like a beehive.

`"stand"` in `tools/shoot.ts` takes `up` and `over` for a piece, its height above the ground and the spot whose ground counts. With `"fixed": true` the thing stands in the town as if it were built there: it settles, it throws light, and `lit` says which of its lamps burn, as bits. Look at a ship only that way. Without `fixed`, things have neither points of light nor soil.

## Who uses the paths

`traffic.ts` moves two kinds of objects. A `walker` plays its walk as fast as it moves, and stands still while it waits for a door or turns around. A `rover` drives on the wide tracks. Both face +z and stand on y = 0. The `landing-pad` always lies there, except in a town on its survey before the first ship after the founding. The `landing-ship` stands on it only for a while after a landing.

## What an object cannot do yet

- **Bring its own grain.** The kit gives surfaces a fine texture that the corners cannot hold.
- **Throw light with shadows.** Only the lamp behind the target window does. All other windows light the ground as soft pools.

## Look at an object

```bash
node tools/shoot.ts output/look '{"load":{"planet":"mars","seed":1},"shots":[{"name":"window","s":1,"sine":-0.2,"year":20}]}'
```

`s` is the place along the descent, `sine` the height of the star, and `year` the year of the colony. Instead of `s`, `"near":{"kind":"greenhouse","from":[4,2,12],"to":[0,1,0],"fov":45}` puts the eye beside the first greenhouse, in the space of that object.
