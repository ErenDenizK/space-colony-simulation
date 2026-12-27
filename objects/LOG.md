# Log for the objects

Surprises worth remembering, newest first. The [guide](../docs/working/guide.md#learning-as-we-go) explains when to write here.

## 2026-12-27: The ship before an art director

- **A lab that leaves something out hides the worst fault.** Things that a tool puts down had neither points of light nor soil in the page. So the maker of the ship never saw that from 300 m away it was a block of flats with even rows of yellow squares, nor that rust-colored soil lay around its cloth ten meters up in the air. Whoever judged it first built it into a town. Tools can do that now, with `fixed`. Look at a thing the way the page will use it.
- **Relief that is made plainer and plainer looks like crumpled paper.** From the street on, a second cloth stands in for the quilt: nearly smooth, with painted cushions, and with round straps that the page draws as lines. There it looks more like cloth than the quilt does, at the same price.
- **A small window closed again in the smooth cloth.** Holes are cut along the edges of a mesh, and no corner of the large faces lay inside the window. Rows as far apart as a window is high mended it. `glow.test.ts` found it, and no picture had shown it.
- **Strips above and below a window tear from afar,** as soon as they are thinner than what a mesh may be off. The room then shines around its own window. A wider plate behind the cloth closes them and costs nothing.
- **The room that should be the brightest was darker than most cabins,** by the numbers of `glow.ts`: 0.09 against 0.2 to 0.3. Two lamps had to light a room of twelve meters. Measure what is meant to stand out before you make its window larger.
- **The dust of the page is as bright as the open ground,** and that is brighter than the ground beside a landing. It settled on every level face of a foot, so plate, ribs, and screws became one orange slice of fruit. Metal that people keep clean asks for no dust, and brings a drift of its own in its hollows, in the color of the ground right there.
- **The black window frames were built inside out, for the third time.** Every round made them paler, and none helped, because a ring from `profileRing` faces out only where its profile runs from the outer edge inward. `cloth.test.ts` asks the cloth and nothing else. One ray from the eye to each surface, compared with the normal that is stored there, found all of them in minutes, and `home-ship.test.ts` now asks the frames. The normal that the ray itself returns is no help: three.js turns it toward the ray.
- **Three patches were three kinds of tan.** Evening light and dust take the color out of cloth. What still tells patches apart from 40 m is how dark they are.
- **A picture of an old ship was a picture of a ruin.** The town in the lab, Mars with seed 1, is given up on day 1560. In year 20 nobody has swept for 16 years, so all of it lies under orange dust, new or old. To see what people have mended, ask for a year in which they still live there.

## 2026-12-26: A ship to live in

- **Three rough models at dusk beside a house settled the shape in an hour.** Two of them were more sensible on paper. Only one looked like something that the people of these houses would make.
- **A small renderer without a browser changed how often one looks.** Ten helpers shared one browser, and a picture could wait for a quarter of an hour. Triangles drawn by the processor, with a sun and its shadow, took a minute and showed nearly every fault.
- **A wall was gone for two hours and nobody missed it.** A careless edit had removed the wall around the doors. The hold was open, lit, and full, so every picture of it looked good. Compare with an earlier picture, not only with what you hope to see.
- **Lines through things are easy to find by machine.** A script asked for every rod whether its middle line crosses a triangle of another part. It found a leg that went through the mast, crates in crates, and braces through a window. Eyes had found none of them.
- **Close lining is a lamp from afar.** `glow.test.ts` found that coarse meshes of the ship let the light of its rooms out around the door and the windows. Cloth that ends inside a frame instead of at its edge, and a room that is clearly smaller than its crate, mended it.
- **Ropes that meet in one point became one rope.** The page draws thin rods anew from their middle lines, and it takes everything that shares a corner for one part. Two stays and a brace ended at the same point, so a stay ran to the wrong end of the brace and a tensioner hung in the air. Rods that end a hair past their point stay apart.
- **A seam between two parts opens from afar.** A flat wall and its round corner met exactly, but each is made plainer on its own, so from 8 m on one looked right through the hold. A script that asks where a coarse mesh shows sky and the finest one does not found it at once. Lay something solid behind a seam.
- **A sum of light hides scattered points.** `glow.test.ts` passed while floors of the cabins came through the cloth as bright grit, because it adds up the light of all windows. What a lamp lights has to end well behind the cloth, by more than the coarsest mesh is off.
- **Cloth that is built inside out turned black again,** as in the three objects below. Both layers of the umbrella looked the same way, so the side that faced the evening was as black as a hole. The small renderer lights both sides alike and hid it, and pictures from the page were taken for a design with dark cloth. `tests/cloth.test.ts` now asks the ship too. Ask it about every object that has cloth.
- **The brightest place had the darkest front.** The hold shone, and door, stair, and ramp before it stayed black, because light does not leave a room by itself. A lamp for the outside, what a lit floor throws up, and an opening for the wide door are three separate things. The wall between the doors stayed dark even then: light is kept at the corners of a mesh, and a plain wall has none in its middle. Corners alone do not help, because plainer meshes drop them again and smear what is left into shards. Cover plates have a shape of their own, and they stay.
- **A name that starts like others gets their tests.** `homes.test.ts` takes every folder that begins with `home-`, so the ship failed six tests for houses. The full run had been cut off before it got there, and nobody saw it. Let the whole run end before you call something done.
- **A thing with more windows than lamps wants to be several things.** Pieces that stand on each other gave each cabin a lamp of its own, and made the load and the years cheap as well.

## 2026-12-26: Every side, every stage, every door

- **A repair that saves light hid a wall of plants.** The page puts a lit card where a plain mesh dims a window. A greenhouse is one large window, so from 60 m on a flat green slab stood before it. Only a picture from far away showed it. Look at every object from its middle distance too.
- **One line in a shared tool costs an hour of baking.** Every object depends on it, and all four cores were busy. Look first in the page with what is baked already, and change shared tools last.
- **A blind review found what the makers called done.** Boats that flood, lamps that light nothing, and weed that would not dry were all in the first town at sea. The makers had looked at the same pictures.
- **A name that nobody passed on kept every door shut.** The door of each home was designed, baked, and tested. The page worked out the way in with rays and forgot to name the motion. Before you build something new, find out where the old one gets lost.
- **Rays that feel for a door find curtains and rails.** The design knows where its threshold is. Let it say so.
- **Backs were bare because every picture looked at the front.** One sheet with 24 views from around, above, and afar shows it at once. `&round=1` draws it.
- **An addition to a house counted as a second house.** The page gave it a drift, a pad, and a shade of its own, so grown houses stood in a black pit.
- **Stage names outlast shapes.** A plan of building that names its parts (`{ stage: 'straps' }`) still fitted a greenhouse that somebody had redrawn meanwhile. Plans that find parts by their size fitted 15 of 16 redrawn buildings, which was more than expected.
- **A building that comes to stand is most silent at its end.** Lamps and small furniture sit behind windows, so the last tenth of the work showed nothing. Keep one job outside for it.
- **Several people and one machine:** a mesh that takes 20 seconds alone took over 20 minutes while everybody drew pictures.

## 2026-12-25: Asking people who know nothing

- **Blind viewers found what everybody who knew the answer had missed.** Three viewers with fresh eyes got gray pictures of houses and films of walks without any name. They read air, ground, and the order of the years from the houses in every one of 36 answers. The walks failed at first: a strong body under 1.9 g looked old, and an old body on Mars looked heavy. Numbers and our own eyes had said that both were fine.
- **They also find faults that nobody asked about.** All three said that the first house on Mars hovers, and that a tiled roof is black.
- **Cloth that is built inside out turns black in the page.** The page works out for each corner how much sky it sees on the side of its normal. The lab draws both sides alike and hides the mistake. It happened in three objects on one day. `tests/cloth.test.ts` asks two of them now.
- **Old, tired, and heavy are three things.** Mixing them into one number of "effort" made them look the same. Each has its own cause, so each got its own.
- **One person in a test is not enough.** A slide of the feet of up to 11 cm stayed unseen in the page, because its test asks one person per world and that one happened to stand well.
- **Lighter was also more beautiful.** Greenhouse, battery bank, water plant, and house lost half to four fifths of their triangles near the eye, and looked better, because what went was detail smaller than a pixel. Clear parts with clear tones came in its place.

## 2026-12-25: Homes and bodies in the real page

- **Fine relief turns into grit from afar.** Coils of 10 cm looked perfect at 20 m and like television snow at 150 m. The mesh was sound: grooves thinner than a pixel gave stray bright points, whatever the simplifier did. Painting the bands and leaving the relief out for coarse levels made it calm, and 40 to 65 percent lighter. Look at everything from 150 m in the page before it is called done.
- **Strips that only touch come apart when each is made plainer.** Neighbors have to share their corners exactly.
- **Two copies of three.js broke tests without a clear message.** The tests here also run tools of the page, which bring their own copy. `resolve.dedupe` in `vite.config.ts` keeps one.
- **A test kept passing while it read nonsense.** The page widened its corners from 16 to 20 numbers, and tests here still stepped by 16. Import such numbers, never write them down.
- **Joints in the right place are not enough.** A hand turned over at 50 m/s while every joint was where it should be. Test a point some way out from each bone.
- **A storm of 30 m/s on Mars moves nobody,** because the air is so thin. That looked like a fault and is right.

## 2026-12-25: The rest of the set

- **Shared parts made a family without a style police.** Doors, windows, straps, and bags were taken out of the winning house before anybody designed the next object. Seven designers who never spoke to each other then built objects that a fresh reviewer placed in one colony (belonging 6 to 9.5 of 10). The weakest was the person, the one object that could use almost none of those parts.
- **Triangle budgets did not hold.** Six of eight objects ended at up to two and a half times their budget, although every brief named it, because each review asked for finer curves and nobody was asked to take anything away. Next time the test should set the budget before the first round, not after the last.
- **The person was harder than the ship.** Three rounds brought it from craft 4 to 5, while hard objects reached 7 or 8. Faces, hands, and cloth over a body need another method than parts made of rounded boxes and swept straps.
- **Low scores were useful, high ones less so.** From round 2 on, nearly every object got 8 for whole and character. The list of concrete faults kept moving the work, not the number.
- **Helpers shared one scratch folder and overwrote each other's scripts,** because they chose names such as `count.ts`. Give each helper its own folder in the brief.
- **Flat decks drew blocks into soft shadows.** The width of a soft edge was read from single texels. Soil hid it for hours; the first wide, flat, plain surface showed it at once. Blending between texels softened the blocks. A second fault remains: under a very low sun a deck shades itself, so people on the platform in `clouds` have almost no shadow. Two attempts made the shadows on the ground worse and were taken back. Test a stage on a flat plate too.
- **People and crates gave the settlements their scale.** In the first composition everything stood apart in one row. Overlap, a lower camera, and a rover crossing the front helped more than any new object.

## 2026-12-25: The house contest

- **Designers judged their own houses kindly, reviewers did not, but they agreed on faults.** Five designers reported about 12 to 22 rounds and named few weak points. Three reviewers who had built nothing (Opus 5.6, high) found the same shadow streaks, blunt strap ends, and floating plates in several houses. Faults that appear in more than one entry were mostly faults of the stage or of a shared habit, and cheaper to fix once.
- **Fresh reviewers kept asking for contact with the ground.** It was the lowest craft point in every round of both finalists. It needed parts made for it: a lip of soil, a sunken plate, a dark line.
- **Blender and code reached the same quality.** One finalist came from each. What decided was reach: the language of the winner carries over to a rover or a balloon.
- **One stage fault looked like bad craft in every entry.** Contact darkening read the depth between two pixels, which drew faint stripes on every slanted wall. Designers worked around it for an hour. Look for a stage fault first when several people report the same thing.
- **Chromium refuses some ports** (6668, 6697). A random port for the picture server failed now and then. It now stays above 9000.
- **Clouds as a mesh look like snow.** Marching them once as a volume into a panorama takes about 5 seconds without a graphics card, and nothing afterwards.

## 2026-12-25: The stage

- **Software rendering is fast enough to work with.** One 1600x1000 frame with soft shadows, contact darkening, and light in the air takes 0.7 to 0.9 seconds without a graphics card (4 cores, SwiftShader). A picture takes about 4 seconds in total, so looking often is cheap.
- **Blender installs from PyPI.** `download.blender.org` is blocked in this environment, but the official `bpy` package (5.2.6 LTS, Python 3.13) is a complete headless Blender.
- **A hard bloom threshold draws a contour across a bright sky.** It looked like a shadow of the house in the air. A wide threshold removes it.
- **Contact darkening invented dark bands at the edge of the picture,** because samples outside the frame returned the depth of its border. They are skipped now.
