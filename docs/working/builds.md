# Builds that one can enter

For whoever works on loading, on smooth pictures, or on what goes out. Eren enters from a MacBook Pro (M1 Pro) and an iPad Pro. **Nothing may freeze.** Fewer or coarser pictures for a while are fine. Reasons and rejected ways are in [decision 0082](../decisions/0082-nothing-freezes.md).

## 1. What a visitor feels

Milliseconds unless it says more. "First" is the limit for the first build on the Mac. "Before" is `8c35c8e`. "Now" is `2648d12d` of the evening of 28 December, in Chrome on the M1 Pro with no other job of the workshop beside it, one walk for each column. The tablet was walked earlier that day, with `4ade7249`. Two walks differ by up to a third, single stops by up to 100 ms.

- **New card:** every program is new to the card, as on a first visit. With the mouse, 1512 by 860 points.
- **Comes back:** the same page for somebody who has been to these worlds before.
- **Tablet** has the size of an iPad Pro of 11 inches (`--device tablet`), for somebody who comes back. The workshop still drops `large-tablet`, so the size of 13 inches was not walked.

**Nothing was measured on Safari or an iPad,** so those goals are chosen. **Bold** is above the limit. A stop behind the still picture is not a stop of the town, but a click has to wait for it as well.

| What | In the tool | Goal: Mac, iPad | First | Before | Now: new card | Now: comes back | Now: tablet |
|---|---|---|---|---|---|---|---|
| Something of the world to see | `still` | 1 s, 1.5 s | 1.5 s | 6.9 s | 0.02 s | 0.02 s | 0.02 s |
| First live picture | `firstSeconds` | 4 s, 6 s | new card 35 s, comes back 9 s | 6.9 s | 31 s, second visit 7.8 | 6.6 s, second visit 8.4 | 6.5 s, second visit 8.6 |
| Another world, until it is live | `firstSeconds` | 4 s, 6 s | none | 8.8 s | 17 on Mars, 10 on Titan, 3.4 back on Mars | 5.7, 5.1, 3.4 | 5.6, 5.1, 3.3 |
| Longest time without a sign while loading | `silent` | 1 s, 1 s | new card 3 s, comes back 2 s | about 6 s | 2.5 s | 1.5 s | 1.5 s |
| Visible answer to a click | `answer` | 100, 100 | 200 | 5 to 798 | 18 to 160 | 18 to 189 | 16 to 144 |
| From "Settle here" to a town in the picture | `arrives` | 5 s, 5 s | 8 s | not measured | 2.6 s on Maren, 6.7 s on Mars | 2.6 s, 6.7 s | 2.7 s, 6.7 s |
| Longest stop behind the still picture | `behind` | 100, 150 | only `silent` | 464 | 2151 | 107 | 79 |
| Longest gap: landing | `longest` | 100, 150 | 250 | 4259 | 141, 158 | 142, 153 | 145, 157 |
| Longest gap: another luck, a deed | `longest` | 100, 150 | 250 | not measured | 133, 242 | 135, 218 | 241, 225 |
| Longest gap: another world, once it is live | `longest` | 100, 150 | 250 | 343 | 167, 116, **295** | 209, 119, **253** | 191, 107, 214 |
| Longest gap: moving | `longest` | 100, 150 | 250 | 279 to 836 | 81 to 207 | 78 to 143 | 63 to 121 |
| Longest gap: first days | `longest` | 100, 150 | 250 | not measured | 245 | 198 | 181 |
| Longest gap: each eye | `longest` | 100, 150 | 250 | not measured | **281** | **263** | **259** |
| Longest gap: years pass | `longest` | 100, 150 | 250 | 371 to 643 | 136, **287** | 150, 199 | 109, **267** |
| Gaps that stand out, in one step | `stalls` | 0, 0 | 5 | up to 172 | up to **9** | up to **8** | up to 5 |
| 19 of 20 pictures within, in each step | `slow` | 34, 34 | 100 | 210 to 416 in a town | 61 to **117** in a town | 62 to **110** | 47 to 79 |
| Pictures a second in a town | `rate` | 30, 30 | none, 24 is wanted | not kept | 13 to 32 | 15 to 32 | 18 to 39 |
| Page memory, MB | `heapMegabytes` | 500, 400 | 800 | 1091 | 532 | 508 | 516 |
| Card memory, MB, estimate | `cardMegabytes` | 800, 450 | 850 | 818 | 802 | 791 | 673 |
| Net: first picture, one town, whole walk, MB | `megabytes` | 3, 10, 20 | 3, 13, 35 | 1, 16 for the walk | 1.6, 11, 30 | 0, 11, 29 | 0, 9, 30 |

**What is still above its limit** is above it by less than 50 ms, by a few pictures in a hundred, or by up to four single stops of 0.1 to 0.2 s in a step. So neither walk passes the gate. The first eye that somebody opens takes 0.26 to 0.29 s, once, and coming back to a known world stops for 0.25 to 0.30 s right after the picture has come to life. In both, the card or the browser holds the picture, not the script. The rest is the rate in a town, see below.

**A single stop of 0.2 to 0.3 s can come anywhere in a town.** Six short walks through one deed had it at 0.1, 0.2, 2.5, 3.9, 11.4, or 12.5 s, two of them with the code of that morning. One of the six also stood still for 0.4 s after the landing on Maren, with 24 stalls where the others had 4 to 6. The time goes to the card or the browser, and what else the Mac did is not known. If such a stop falls on a click, the click waits: "Step in" answered after 13 to 189 ms. So one walk does not tell whether a change helped.

**What these numbers hide.** "Before" was measured before two repairs of the tool. `answer` ended with the next picture, even if nothing in it had changed: the landing answered in 5 ms and then stood still for 4.3 s. Now it waits for a change that belongs to the hand, so its numbers are larger. `heapMegabytes` counted garbage too, which is now collected first, so its numbers are smaller. The walk has also grown by a landing on Maren, another luck, a deed, and the eyes, and takes about 23 MB instead of 16. A first picture within 4 s probably needs repair 14: building Maren alone took 8 s of the processor on a shared Linux machine, and may take 3 to 4 on the Mac.

**The whole walk may load 35 MB.** The first limit, 20, came from a walk that saw one town, and this one lands on three worlds with three ways to build. A list of all 277 files showed that none comes twice, that the second visit asks for nothing, and that packing them again saves 0.2%. 11 of 28 MB were the files with the plain meshes of 87 designs, 15 the finer ones that the way to a street and to a window asks for, and 1 the outlines. A visitor waits for one town at a time, so a landing has a limit of its own: 13 MB.

**In a town, the ground sets the pace.** The pace went down to one pixel for each point in every town, and the M1 Pro still drew 13 to 18 pictures a second. Leaving out one part of the picture after another showed why: of 75 ms, 44 go to the ground of the planet, nearly all of it to pixels and not to corners. Its triangles are thinner than a pixel out to the horizon, and the card works out each of them for every pixel that it touches, about four times as many as there are. Fewer pixels hardly help against that. Two samples in place of four brought 16 to 23. Fewer and larger triangles were tried and bring less than a fifth unless one sees them. Where there is a sea, the program of the shore is the dearest part, see [0036](../decisions/0036-small-pictures-that-add-up.md).

**On an iPad, memory is the open risk.** With a town, medium asks for 690 to 780 MB on a large one (reckoned). Two samples and ground maps of 1024 save about 150, and 1.1 instead of 1.5 pixels a point about 75 more. So 450 takes all of that and a little more, and "high" is out of the question. When memory runs out, Safari is said to load the page anew without a word, and to give up when that happens again. The address brings world, luck, and deeds back, but the same load would end in the same way. So the page notes when it is entered and left, and after an end without leaving it begins at "low" and says so.

**When it gets tight,** this gives way in order: work that can wait, how often shadows and ground are renewed, the size of the picture. Quality returns one step at a time, after calm seconds and never during a turn.

## 2. How the page opens

1. **The file itself** shows a still picture of this world, taken from where the live one begins, and one line of text. Worlds without a picture show [their sign](../decisions/0049-the-planet-as-its-own-sign.md).
2. **The world** is built in the worker, with the noise and waves that the page computes today. The line names the real step: "Raising the land of Maren".
3. **The card** gets land in patches, near ones first, and its programs ("Lighting the ground"). Then it draws once with each of them, before the first picture. **What every world shares comes first, while the worker still builds this one:** objects, their shadows, the sky, and most passes, 37 of 122 on Maren. It begins when the noise is there and the glass has been drawn once. Until the card has proved to be new, it gets time to take in what it was sent, up to a second once the world is there, because a draw behind that looks slow and says nothing about the card. A card that knows them is done within a moment. On one that is new to them, all follow, also those of the way down and of the other eyes, up to 30 s from when the world is there: a line fills with their count, and below it stands that only the first visit to a world on this device takes this long.
4. **The live picture** fades in from the same eye within 0.6 s. A click before that is remembered, and the page says so.

There is no percentage, because nobody knows it. Programs can be counted, so that step says "7 so far" until the world is there and "40 of 120" after that. **No sign can move by itself:** while the card builds a program, everything on the page stands still in Chrome, also what CSS alone moves. So a long draw never follows a long one while there are short ones left, and the count moves between them. After 8 s in one step, the line says that this machine needs longer.

**A town that has stood for years** is announced with its year, and not with a landing. The still picture shows another hour than the card of the start page asks for, so the star moves on during the way down. **A world without a still picture** that is chosen during the wait lets the old one fade. **If the page cannot start,** it says whether a file did not come or the browser has no WebGL 2.

**After a reload,** a tab goes back to the year and to the town or window where somebody was (`place.ts`). It still flies there from orbit, because that hides the wait. The open card and the exact place of a free eye are lost.

**After the first picture:** storms, the weather map, fine ground, and the coarsest mesh of all 215 objects (0.41 MB). The programs of the other eyes too, if the card knows them. If it does not and something is still left, that waits until nobody has touched anything for three seconds and time stands still. An eye that is not there yet says "is being prepared", and the picture stays.

**Prepared for what comes next:** in orbit, the run of this luck and the layout of its town. On the way down, the meshes of the plan, nearest first, while the eye waits high up. In a town, meshes and scaffolds of the next years.

**Idle** means that nobody has touched anything for half a second, the last twenty pictures came as evenly as those before, and the page is in front. Safari may lack `requestIdleCallback`, so nothing depends on it.

## 3. The rule: costly work goes through one place

**Whatever can take over 4 ms on the page goes through `src/view/work.ts`:** the loop of `view.prepare`, taken out and given ranks, in about a hundred lines. Work is a generator, like `Reading.of`, and `work.add({ name, rank, does })` returns a promise and a way to call it off. `Programs` mostly waits for the card, already works in pieces, and keeps its timer for now.

| Rank | For | In one picture |
|---|---|---|
| `now` | What somebody waits for | 8 ms or a third of the last picture, or 24 ms behind the still one |
| `soon` | What will be seen within seconds | 4 ms or a sixth |
| `idle` | What may be needed | 6 ms or a sixth, only when idle |

- The larger of the two counts. At ten pictures a second, 4 ms each would be 40 ms of work in a second, and nothing would ever be done, while the page only waits for the card.
- `Visit.frame` spends the budget once, after the picture. Tools finish all of it at once.
- A piece ends within 4 ms, so generators yield inside their loops. What cannot be cut goes to a worker or into the files. The walk reports pieces above 8 ms by name.
- The card gets one shadow map or one piece of ground in a picture. Each map keeps the direction of the star that it was drawn with, or shadows break where two maps meet. It gets at most 4 MB of uploads.
- Another world calls off the work of the last one. A late moment of the years is skipped, never queued.
- What needs no object of the page goes to a worker. `jobs.ts` takes the same ranks, with at most two workers beside the picture.
- `atOnce` stays for tools and tests.

First users: the layout at a landing, meshes, uploads of land, scaffolds. `Programs`, the weather map, near ground, and pages of land already have budgets and move over when somebody changes them anyway.

## 4. Builds

- **Made** with one command, `npm run publish:pages -- make`, from a clean commit of the development branch. **It is built once.** The walk gets that folder with `--build`, and the same files go out, without their maps.
- **Named** by day and letter, `2026-12-28-a`, at the foot of the start page and in a small line that `?numbers` shows: build, card, size of the picture, pictures a second, longest gap, lost contexts.
- **Goes out only if** `npm run check` and `npm run shaders` pass, `npm run flow` on the resting Mac keeps every limit in the new face, once as a new card (`first-walk`) and once as somebody who comes back (`walk`), and somebody has looked at pictures of opening, landing, street, window, and space. The numbers are kept in its `build.json`.
- **Limits only become stricter.** They were raised once, on 28 December, because one number for two different things hides both. A **new card** has to build each program once, which takes an M1 Pro about 25 s. It may show the first live picture after 35 s, with a count that moves at least every 3 s. Whoever **comes back** has 9 s. Whatever happens in the live picture keeps to the same 250 ms for both. Stops behind the still picture are written down (`behind`) and have no limit but that of the count.
- **The walk feels** a landing on Maren, the first world, whose sea costs the card most; another luck and a deed, which lay the town out again; the first look through each eye; turning the page; and leaving and coming back. No number sees a thing pop up or jump, so somebody watches a film of the landing, the way down, and a minute of years.
- **No gate covers the iPad.** The walk with `--device tablet` is Chrome on the Mac, in the size of a small iPad, and `large-tablet` is that of the large one. Until Eren has tried it for ten minutes, a build says "not tried on an iPad".
- **Delivered** by GitHub Pages, as Eren prefers, from a branch `pages` with finished files only. It is one commit, replaced each time, so the tool first fetches the branch and carries over the builds that stay. `.nojekyll` lies beside them. Pages is still off and has to be switched on once.
- **Side by side:** `builds/<name>/` holds a build, `models/` the meshes of all builds kept and `index.html` leads to the current one with the whole query. An address without a place leads to its `start.html`, where one is chosen. That is the page in Turkish, and it lies in `start/`. `404.html` does the same for links to builds that are gone. The Mac walks to the first days of a new build at its real address before `index.html` leads there. Nothing reloads under a visitor.
- **Kept:** the last three and the last that Eren called good. `builds.json` on the branch says which. `tools/publish.ts back` only changes where `index.html` leads. It works after the next delivery and up to ten minutes in which a browser keeps the old page. All builds share one storage, so what the page stores names its form, and an older build leaves alone what it does not know. The way back is tried once before the first build goes out.
- **In orders,** each after `npm run publish:pages --`. On the Mac: `make`, `gate`, `seen "<who looked at which pictures>"`, `push`. Then `npm run flow -- <folder> --address https://erendenizk.github.io/space-colony-simulation/builds/<name>/ --query ui=edges`, then `lead <name>` and `push`. Back: `back`, `push`. `push` leaves a build that has not passed everything at home and sends the rest, so the way back is never blocked. The folder of the site has to be empty, new, or its own. If the server has lost the branch, the folder stays as it is and the next `push` sends all of it. In the cloud, `gate words` runs here, and `passed tests <folder>`, `passed shaders <folder>`, `passed walk <folder>`, and `passed first-walk <folder>` take what the workshop has answered. Each result carries a mark of the sources that it was made from, and another mark is refused. The very first build is led to at once.
- **At most once a day,** and never while he is inside. The workshop runs on the same Mac, so it stops before he enters.
- **On his Mac without a net:** `npm run build && npm run preview`.
- **Few, steady files:** 860 of 881 are meshes. Their names carry a hash, so only changed ones are sent. The way out is a private page on claude.ai: 256 files and 64 MB a call, and no query in the address.
- **Tools say `pace=no`** in the address if they need whole pictures. Everybody else has the pace, whatever the quality.
- **Remarks:** a key "Copy this place" copies the address with build, world, luck, deeds, day, hour, and eye. The last three are not in it yet. Each remark becomes a line on the board and closes with the build that repairs it.

## 5. The order of repairs

S is up to two hours, M half a day, L more. Two open branches change `stage.ts`, `town.ts`, `shown.ts`, `floor.ts`, and `copies.ts`, so repairs there stay a few lines long. After repair 4, one walk on the resting Mac shows what a town still waits for.

**In the first build:** 1 to 10a, and 10b. Nobody has held 7 in the hand or watched the film of 9. Beside them, what a review and two visitors found: the opening that says what goes wrong, one light from the still picture to the town, coming closer that ends at a house, shadows of the lamp without gaps, people who stay when the years stop, a reload that leads back, and the way out of a window over the roofs. What each repair was for stays below, with the words of the time.

**Next, in this order:** the program of the shore, which draws much of a low town (`slow`, [0036](../decisions/0036-small-pictures-that-add-up.md)), the first live picture (14), and clouds that fall into slices from 2 to 4 km, in both qualities (C16).

**For the first build**

| # | What, and where | What a visitor gains | Size | Proof in the walk |
|---|---|---|---|---|
| 1 | A grid in `Yards.near` (`yards.ts:159`), then the layout in pieces through the new `work.ts` (`shown.ts:284`, `view.ts:260`), with pauses inside `planSettlement` and `pathsAround`. The grid gives the same ways and takes 7 of 11 s from a large town on Mars on the Linux machine, but nothing from Maren, where `planSettlement` is 2 of 2.5 s | No standstill after "Settle here" | L | `land` on Mars and on Maren: 250 |
| 2 | **Done, except for `floor.ts`.** An arriving mesh leaves the floor alone (`stage.ts:990`), changed ground renews only its area (`town.ts:489`), and tiles and tracks are kept (`floor.ts:293`, `404`) | Smooth streets, a town at rest that rests | M | `walk`, `turn`: `slow` |
| 3 | **Done.** Only new contact images are sent (`contact.ts:434`), into an image with room for all things of the plan, because one that grows is sent whole | No stop of up to 1 s when something is built | S | `first days`: `longest` |
| 4 | **Done.** Outlines are measured when objects are made, and lie in their files (20 kB each, 4.1 MB for all). Today the page measures each thing twice, from a coarse mesh and from a finer one (42 of 43 tried), up to 170 ms in one piece on the Linux machine, and the edge of what lies around it jumps by half a meter. Then arrivals are gathered for 250 ms, and only new things settle (`settling.ts:332`) | A calm first minute, and ground that moves once | M | `first days`: `stalls` 31 to 3 |
| 5 | The opening of section 2 (`index.html`, `loadWorld`, `worker.ts`), with noise and waves from the worker (`stage.ts:758`, `1269`). The eyes give their programs to `Programs`, and their keys wait for them: the first look at warmth stood still for 2.3 s | A picture at once, true words, eyes that open | M | `open`: `still`, `silent`, `longest` |
| 6 | `tools/publish.ts`, the line of numbers, the new measures and limits, a walk at an address | A build with a name and a way back | M | The walk at the real address |
| 7 | Fingers: larger areas, no zoom by a pinch, safe edges, lost fingers forgotten, one resize after the last (`edges/css`, `gestures.ts`, `visit.ts:308`). A sea that mirrors after a lost context (`mirrored-sky.ts`). Two samples, ground maps of 1024, 1.25 pixels a point (1.1 was planned, and pictures side by side spoke against it), and no "high" on tablets. The note about an end without leaving (section 1) | An iPad that obeys and survives being turned | M | `--device tablet`, then ten minutes by hand |
| 8 | Each program draws one triangle out of sight, with the real formats, samples, blending, and layout of corners | No stop at the first sight of a thing, most of all on Apple cards | M | `down to a window`, first and second time |
| 9 | **Done, but nobody has watched the film yet.** After 4, or everything settles twice: all coarsest meshes in one file, then asking ahead (`library.ts`, `copies.ts:367`) | No building is missing. Shapes still change as finer meshes come | M | A film of the way down |
| 10a | One size of picture for a town, chosen during the landing from what the card has shown, between 1.5 and 1 pixels a point, with two samples each. It becomes finer only at rest | More pictures in a town, without rows of dots | S | `slow`: 100. Two pictures side by side |

If time runs short, 9 waits, then 8. Without 7, Eren hears that the iPad is not ready. Without 1 to 6 and 10a, nothing goes out.

**After it**

| # | What, and where | Why it waits | Size |
|---|---|---|---|
| 10b | Pace for everybody (`visit.ts:288`). **Built with 10a:** the cause of the dots was found, see decision 0036 | Rows of dots while the eye turns. Each step remakes all targets (`stage.ts:2061`), maybe a stop itself | M |
| 11 | Years: people often, ground and shadows twice a second, scaffolds ahead (`visit.ts:1624`, `shown.ts:779`). Evening: only sky and star in each picture (`visit.ts:1648`) | `shown.ts` is being changed. If repairs 2 to 4 do not bring the years below 250, a small part of this moves up | L |
| 12 | Land to the card in patches (`stage.setWorld`) | `terrain.ts` is being changed | M |
| 13 | Run and layout made in orbit, in the worker | Needs 1, and a `Reading` that can be sent | M |
| 14 | Worlds in IndexedDB, and a trial with coarse land first | The still picture hides the wait | M |
| 15 | One house furnished, not the town; the colony in `localStorage` | Seldom or short | M |

## 6. Left out on purpose

- **A bar with percent.** It would be invented.
- **Finished worlds over the net:** Maren takes 23.8 MB packed (measured).
- **Everything loaded at the start.** A visit needs 16 of 120 MB.
- **Drawing in a worker.** Every click and tool would have to cross over. Look again if 1 to 11 are not enough.
- **A service worker,** which keeps old builds alive when nobody expects it.
- **Quality by the name of a device,** except the ceiling for tablets.
- **Sixty pictures a second as a gate.** It stays the goal. A gate that no build passes is soon ignored.
