# Builds that one can enter

For whoever works on loading, on smooth pictures, or on what goes out. Eren enters from a MacBook Pro (M1 Pro) and an iPad Pro. **Nothing may freeze.** Fewer or coarser pictures for a while are fine. Reasons and rejected ways are in [decision 0082](../decisions/0082-nothing-freezes.md).

## 1. What a visitor feels

Milliseconds unless it says more. "First" is the limit for the first build on the Mac. "Today" is `8c35c8e` in Chrome on the M1 Pro, while the Mac also drew for others. A visit without that found the same order. **Nothing was measured on Safari or an iPad,** so those goals are chosen.

| What | In the tool | Goal: Mac, iPad | First | Today |
|---|---|---|---|---|
| Something of the world to see | `still`, new | 1 s, 1.5 s | 1.5 s | 6.9 s |
| First live picture | `firstSeconds` | 4 s, 6 s | 7 s | 6.9 s |
| Longest time without a sign while loading | `silent`, new | 1 s, 1 s | 2 s | about 6 s |
| Visible answer to a click | `answer` | 100, 100 | 200 | 5 to 798 |
| Longest gap: opening | `longest` | 100, 150 | 250 | 464 |
| Longest gap: landing | `longest` | 100, 150 | 250 | **4259** |
| Longest gap: moving | `longest` | 100, 150 | 250 | 279 to 836 |
| Longest gap: years pass | `longest` | 100, 150 | 250 | 371 to 643 |
| 19 of 20 pictures in a town within | `slow` | 34, 34 | 100 | 210 to 416 |
| Page memory, MB | `heapMegabytes` | 500, 400 | 800 | 1091 |
| Card memory, MB, estimate | `cardMegabytes` | 800, 450 | 850 | 818 |
| Net: first picture, whole walk, MB | `megabytes` | 3, 20 | 3, 20 | 1, 16 |

**When it gets tight,** this gives way in order: work that can wait, how often shadows and ground are renewed, the size of the picture. Quality returns one step at a time, after calm seconds and never during a turn.

## 2. How the page opens

1. **The file itself** shows a still picture of this world, taken from where the live one begins, and one line of text. Worlds without a picture show [their sign](../decisions/0049-the-planet-as-its-own-sign.md).
2. **The world** is built in the worker, with the noise and waves that the page computes today. The line names the real step: "Raising the land of Maren".
3. **The card** gets land in patches, near ones first, and its programs ("Lighting the ground").
4. **The live picture** fades in from the same eye within 0.6 s. A click before that is remembered, and the page says so.

There is no percentage, because nobody knows it. After 8 s in one step, the line says that this machine needs longer.

**After the first picture:** storms, the weather map, fine ground, the coarsest mesh of all 215 objects (0.41 MB), and the programs of the other eyes.

**Prepared for what comes next:** in orbit, the run of this luck and the layout of its town. On the way down, the meshes of the plan, nearest first, while the eye waits high up. In a town, meshes and scaffolds of the next years.

**Idle** means that nobody has touched anything for half a second, the last twenty pictures came in time, and the page is in front. Safari may lack `requestIdleCallback`, so nothing depends on it.

## 3. The rule: costly work goes through one place

**Whatever can take over 4 ms on the page goes through `src/view/work.ts`:** the queue of `Programs`, taken out and widened. `Programs` keeps what it knows about the card and gives its timer away. Work is a generator, like `Reading.of`, and `work.add({ name, rank, does })` returns a promise and a way to call it off.

| Rank | For | In one picture |
|---|---|---|
| `now` | What somebody waits for | 8 ms, or 24 ms behind the still picture |
| `soon` | What will be seen within seconds | 4 ms |
| `idle` | What may be needed | 6 ms, only when idle |

- `Visit.frame` spends the budget once, after the picture. Tools finish all of it at once.
- A piece ends within 4 ms, so generators yield inside their loops. The walk reports pieces above 8 ms by name.
- The card gets one shadow map or one piece of ground in a picture, and at most 4 MB of uploads.
- Another world calls off the work of the last one. A late moment of the years is skipped, never queued.
- What needs no object of the page goes to a worker. `jobs.ts` takes the same ranks, with at most two workers beside the picture.
- `atOnce` stays for tools and tests.

First users: the layout at a landing, programs, meshes, uploads of land, scaffolds. The weather map, near ground, and pages of land already have budgets and move over when somebody changes them anyway.

## 4. Builds

- **Made** with one command, `tools/publish.ts` (repair 6), from a clean commit of the development branch.
- **Named** by day and letter, `2026-12-28-a`, in "About" and in a small line that `?numbers` shows: build, card, size of the picture, pictures a second, longest gap, lost contexts.
- **Goes out only if** `npm run check` and `npm run shaders` pass, `npm run flow` on the resting Mac keeps every limit in the new face, and somebody has looked at pictures of opening, landing, street, window, and space. The numbers are kept in its `build.json`. Limits only become stricter.
- **Delivered** by GitHub Pages, as Eren prefers, from a branch `pages` with finished files only. It is one commit, replaced each time. Pages is still off and has to be switched on once.
- **Side by side:** `builds/<name>/` holds a build, `models/` the meshes of all builds kept, and `index.html` leads to the current one. The Mac walks through a new build at its real address before `index.html` leads there. Nothing reloads under a visitor.
- **Kept:** the last three and the last that Eren called good. `tools/publish.ts back` only changes where `index.html` leads.
- **At most once a day,** and never while he is inside. The workshop runs on the same Mac, so it stops before he enters.
- **On his Mac without a net:** `npm run build && npm run preview`.
- **Few, steady files:** 860 of 881 are meshes. Their names carry a hash, so only changed ones are sent. The way out is a private page on claude.ai: 256 files and 64 MB a call, and no query in the address.
- **Remarks:** a key "Copy this place" copies the address with build, world, luck, deeds, day, hour, and eye. The last three are not in it yet. Each remark becomes a line on the board and closes with the build that repairs it.

## 5. The order of repairs

S is up to two hours, M half a day, L more. Two open branches change `stage.ts`, `town.ts`, `shown.ts`, `floor.ts`, and `copies.ts`, so repairs there stay a few lines long. After repair 4, one walk on the resting Mac shows what a town still waits for.

**For the first build**

| # | What, and where | What a visitor gains | Size | Proof in the walk |
|---|---|---|---|---|
| 1 | A grid in `Yards.near` (`yards.ts:159`), then the layout in pieces through the new `work.ts` (`shown.ts:284`, `view.ts:260`) | No standstill after "Settle here" | M | `land`: 4259 to 250 |
| 2 | An arriving mesh leaves the floor alone (`stage.ts:990`), changed ground renews only its area (`town.ts:489`), and tiles and tracks are kept (`floor.ts:293`, `404`) | Smooth streets, a town at rest that rests | M | `walk`, `turn`: `slow` |
| 3 | Only new contact images are sent (`contact.ts:434`) | No stop of up to 1 s when something is built | S | `first days`: `longest` |
| 4 | Arrivals are gathered for 250 ms, and only new things settle, a few in a picture (`settling.ts:332`) | A calm first minute | M | `first days`: `stalls` 31 to 3 |
| 5 | The opening of section 2 (`index.html`, `loadWorld`, `worker.ts`), with noise and waves from the worker (`stage.ts:758`, `1269`) | A picture at once, true words | M | `open`: `still`, `silent`, `longest` |
| 6 | `tools/publish.ts`, the line of numbers, the new measures and limits, a walk at an address | A build with a name and a way back | M | The walk at the real address |
| 7 | Fingers: larger areas, no zoom by a pinch, safe edges, lost fingers forgotten, one resize after the last (`edges/css`, `gestures.ts`, `visit.ts:308`). A sea that mirrors after a lost context (`mirrored-sky.ts`). Two samples and no "high" on tablets | An iPad that obeys and survives being turned | M | `--device tablet`, then ten minutes by hand |
| 8 | Each program draws one triangle out of sight, with the real formats, samples, and blending | No stop at the first sight of a thing, most of all on Apple cards | M | `down to a window`, first and second time |
| 9 | All coarsest meshes in one file, then asking ahead (`library.ts`, `copies.ts:367`) | No building is missing or pops up | M | Pictures of the way down |

If time runs short, 9 waits, then 8. Without 7, Eren hears that the iPad is not ready. Without 1 to 6, nothing goes out.

**After it**

| # | What, and where | Why it waits | Size |
|---|---|---|---|
| 10 | Pace for everybody (`visit.ts:288`) | Rows of dots while the eye turns. Each step remakes all targets (`stage.ts:2061`), maybe a stop itself. The processor is late too, and fewer pixels do not help that | M |
| 11 | Years: people often, ground and shadows twice a second, scaffolds ahead (`visit.ts:1624`, `shown.ts:779`). Evening: only sky and star in each picture (`visit.ts:1648`) | `shown.ts` is being changed. If repairs 2 to 4 do not bring the years below 250, a small part of this moves up | L |
| 12 | Land to the card in patches (`stage.setWorld`) | `terrain.ts` is being changed | M |
| 13 | Run and layout made in orbit, in the worker | Needs 1, and a `Reading` that can be sent | M |
| 14 | Worlds in IndexedDB, and a trial with coarse land first | The still picture hides the wait | M |
| 15 | Heat and stores programs when idle; one house furnished, not the town; the colony in `localStorage` | Seldom or short | M |

## 6. Left out on purpose

- **A bar with percent.** It would be invented.
- **Finished worlds over the net:** Maren takes 23.8 MB packed (measured).
- **Everything loaded at the start.** A visit needs 16 of 120 MB.
- **Drawing in a worker.** Every click and tool would have to cross over. Look again if 1 to 11 are not enough.
- **A service worker,** which keeps old builds alive when nobody expects it.
- **Quality by the name of a device,** except the ceiling for tablets.
- **Sixty pictures a second as a gate.** It stays the goal. A gate that no build passes is soon ignored.
