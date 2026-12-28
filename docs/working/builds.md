# Builds that one can enter

For whoever works on loading, on smooth pictures, or on what goes out. Eren enters from a MacBook Pro (M1 Pro) and an iPad Pro. **Nothing may freeze.** Fewer or coarser pictures for a while are fine. Reasons and rejected ways are in [decision 0082](../decisions/0082-nothing-freezes.md).

## 1. What a visitor feels

Milliseconds unless it says more. "First" is the limit for the first build on the Mac. "Before" is `8c35c8e`. "Now" is `dfa8a266` of 28 December, the first commit with rain and the first house, in Chrome on the M1 Pro, one walk for each column:

- **Mouse** is a **first visitor**: every program is new to the card, also on the second visit. The tool is somewhat slower that way.
- **Tablet** has the size of an iPad Pro of 11 inches (`--device tablet`). Its programs were new only once, so its second visit shows somebody who **comes back**.

Walks before this one mostly met programs that the card knew, so their stops at the opening were shorter. **Nothing was measured on Safari or an iPad,** so those goals are chosen. **Bold** is above the limit. A stop behind the still picture is not a stop of the town, but a click has to wait for it as well.

| What | In the tool | Goal: Mac, iPad | First | Before | Now: mouse | Now: tablet |
|---|---|---|---|---|---|---|
| Something of the world to see | `still` | 1 s, 1.5 s | 1.5 s | 6.9 s | 0.04 s | 0.03 s |
| First live picture | `firstSeconds` | 4 s, 6 s | 7 s | 6.9 s | **24, 26** | **17**, comes back 6.8 |
| Longest time without a sign while loading | `silent` | 1 s, 1 s | 2 s | about 6 s | **6.2, 6.9** | 1.8, 1.6 |
| Visible answer to a click | `answer` | 100, 100 | 200 | 5 to 798 | 22 to **234** | 21 to **216** |
| From "Settle here" to a town in the picture | `arrives` | 5 s, 5 s | 8 s | not measured | 3.6 s on Maren, 7.3 s on Mars | 2.8 s, 7.0 s |
| Longest gap: opening, behind the still picture | `longest` | 100, 150 | 250 | 464 | **1888, 2066** | **650**, comes back 107 |
| Longest gap: right after the opening | `longest` | 100, 150 | 250 | not measured | 60 | **410**, comes back **347** |
| Longest gap: landing | `longest` | 100, 150 | 250 | 4259 | **591** on Maren, 163 on Mars | 247, 169 |
| Longest gap: another world, behind its still picture | `longest` | 100, 150 | 250 | 343 | **506 to 644** | **309 to 627** |
| Longest gap: moving | `longest` | 100, 150 | 250 | 279 to 836 | 84 to 220 | 62 to 144 |
| Longest gap: first days | `longest` | 100, 150 | 250 | not measured | **434** | **424** |
| Longest gap: each eye | `longest` | 100, 150 | 250 | not measured | **352** | **333** |
| Longest gap: years pass | `longest` | 100, 150 | 250 | 371 to 643 | 134 and 199 | 232 and 202 |
| Gaps that stand out, in one step | `stalls` | 0, 0 | 5 | up to 172 | **up to 38** | **up to 21** |
| 19 of 20 pictures within, in each step | `slow` | 34, 34 | 100 | 210 to 416 in a town | 71 to **159** in a town | 50 to 100 |
| Page memory, MB | `heapMegabytes` | 500, 400 | 800 | 1091 | 555 | 509 |
| Card memory, MB, estimate | `cardMegabytes` | 800, 450 | 850 | 818 | **881** | 689 |
| Net: first picture, one town, whole walk, MB | `megabytes` | 3, 10, 20 | 3, 13, 20 | 1, 16 for the walk | 1.6, 11, **33** | 1.6, 9, **31** |

**What these numbers hide.** "Before" was measured before two repairs of the tool. `answer` ended with the next picture, even if nothing in it had changed: the landing answered in 5 ms and then stood still for 4.3 s. Now it waits for a change that belongs to the hand, so its numbers are larger. `heapMegabytes` counted garbage too, which is now collected first, so its numbers are smaller. The walk has also grown by a landing on Maren, another luck, a deed, and the eyes, and takes about 23 MB instead of 16. A first picture within 4 s probably needs repair 14: building Maren alone took 8 s of the processor on a shared Linux machine, and may take 3 to 4 on the Mac.

**The whole walk may load 35 MB.** The first limit, 20, came from a walk that saw one town, and this one lands on three worlds with three ways to build. A list of all 277 files showed that none comes twice, that the second visit asks for nothing, and that packing them again saves 0.2%. 11 of 28 MB were the files with the plain meshes of 87 designs, 15 the finer ones that the way to a street and to a window asks for, and 1 the outlines. A visitor waits for one town at a time, so a landing has a limit of its own: 13 MB.

**In a town, the ground sets the pace.** The pace went down to one pixel for each point in every town, and the M1 Pro still drew 13 to 18 pictures a second. Leaving out one part of the picture after another showed why: of 75 ms, 44 go to the ground of the planet, nearly all of it to pixels and not to corners. Its triangles are thinner than a pixel out to the horizon, and the card works out each of them for every pixel that it touches, about four times as many as there are. Fewer pixels hardly help against that. Two samples in place of four brought 16 to 23. The next step is a mesh with fewer and larger triangles far away, see [0036](../decisions/0036-small-pictures-that-add-up.md).

**On an iPad, memory is the open risk.** With a town, medium asks for 690 to 780 MB on a large one (reckoned). Two samples and ground maps of 1024 save about 150, and 1.1 instead of 1.5 pixels a point about 75 more. So 450 takes all of that and a little more, and "high" is out of the question. When memory runs out, Safari is said to load the page anew without a word, and to give up when that happens again. The address brings world, luck, and deeds back, but the same load would end in the same way. So the page notes when it is entered and left, and after an end without leaving it begins at "low" and says so.

**When it gets tight,** this gives way in order: work that can wait, how often shadows and ground are renewed, the size of the picture. Quality returns one step at a time, after calm seconds and never during a turn.

## 2. How the page opens

1. **The file itself** shows a still picture of this world, taken from where the live one begins, and one line of text. Worlds without a picture show [their sign](../decisions/0049-the-planet-as-its-own-sign.md).
2. **The world** is built in the worker, with the noise and waves that the page computes today. The line names the real step: "Raising the land of Maren".
3. **The card** gets land in patches, near ones first, and its programs ("Lighting the ground"). Then it draws once with each of them, before the first picture. A card that knows them is done within a moment. On one that is new to them, all follow, also those of the way down and of the other eyes, up to 30 s: a line fills with their count, and below it stands that only the first visit to a world on this device takes this long.
4. **The live picture** fades in from the same eye within 0.6 s. A click before that is remembered, and the page says so.

There is no percentage, because nobody knows it. Programs can be counted, so that step says "40 of 120" as soon as the first is there. **No sign can move by itself:** while the card builds a program, everything on the page stands still in Chrome, also what CSS alone moves. So a long draw never follows a long one while there are short ones left, and the count moves between them. After 8 s in one step, the line says that this machine needs longer.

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
- **Limits only become stricter.** They were raised once, on 28 December, because one number for two different things hides both. A **new card** has to build each program once, which takes an M1 Pro about 20 s. It may show the first live picture after 35 s, with a count that moves at least every 3 s. Whoever **comes back** has 9 s. Whatever happens in the live picture keeps to the same 250 ms for both. Stops behind the still picture are written down (`behind`) and have no limit but that of the count.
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

**Next, in this order:** the stop when a world changes, then the pixels of a town (`slow`, C27 and the ground from pages), the first live picture (14), and clouds that fall into slices from 2 to 4 km, in both qualities (C16).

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
