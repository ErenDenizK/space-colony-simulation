# Board: who works on what

Several sessions work on this project at the same time, each on its own machine. This page says who owns which files, what each one does now, and what holds today where older pages say something else. Only the lead session edits it.

If a session breaks off, somebody else continues from three things: this page, the branch, and the handover page of that session.

## Where this is going

On 26 December, Eren looked at the page and decided. His words, passed on by the planning session:

- "Bu bir oyun mantığıyla çalışacak bir simülasyon." It is a simulation that works like a game: the visitor moves the camera, looks into things, steps in, sometimes decides, and analyzes. What stays: a colony grows by itself, computation decides how it ends, and nobody can touch the shared colony. Control is what becomes game-like, not the picture.
- **A free camera** from the star system down to a small window. Today's way down stays as a film mode.
- "Mac'de 60 kare istiyorum." Sixty pictures a second on a MacBook.
- "Kesilen prosesler olmamalı." Nothing that grows, is built, or is born may pop into the picture.
- Stepping in: the visitor changes something while looking at it, and then sees what came of it and why.
- "Ses yapalım." Sound, made from the numbers of the world.

The order, also his: first the mode of today, in which one watches, steps in, tries things out, and reads what came of it. The system behind it, the picture, the movement, and the use of it have to be at their best. Then speed is brought to its goal. A mode in which the visitor decides for the colony comes later. Nobody builds it now, and nobody builds anything that stands in its way.

The measure for the picture: "Her açıdan, her uzaklıktan, her mesafeden her şey inanılmaz kaliteli gözükecek." The frames named in [the choice of the look](../look/choice.md) are the floor, not the goal. Nine of ten views drawn by lot, from any height, direction, hour, and world, have to reach it. Somebody who did not build it judges.

`docs/brief.md` does not say this yet. See [For Eren](#for-eren).

## Sessions

| Session | Branch | Owns | Now |
|---|---|---|---|
| Lead | `claude/clever-keller-fah63r` | Everything that is not listed below, all merging, the rules in `src/core/`, the picture in `src/view/` | Sixty pictures a second, land and sea that cost little, processes without cuts, ways to step in |
| Objects | `claude/youthful-sagan-fspb3n` | `objects/` | Stages of building, roofs and backs for a free camera, things for towns at sea |
| Interface | `claude/interface` | `src/app/` and `index.html` | A new interface beside the old one |
| Eyes | `claude/eyes` | `src/view/camera/`, `src/view/eyes/`, `tools/sweep.ts` and its results | The free camera. Then ways of seeing |

## Measure on the Mac

There is no graphics card where the lead works. Whoever has the MacBook measures from this list and sends the numbers to the lead. Newest first.

| Commit | What to do | What should be seen |
|---|---|---|
| The newest push | `npm run measure -- --pages --only mars` | The skin of the land comes from pages that are drawn once and kept. The tool times pages and pixels one after the other. The ground on the hill should fall by more than half. Look at the count of triangles too: if it is far higher with pages, they are drawn again in every picture. This matters most |
| The same | `npm run measure -- 838b24c` | The color of plates and gravel now comes from the maps of the floor, so Mars from the hill should be back at 80 ms or less instead of 140. Clouds shade the ground through a small map, which should save about 15 ms at sea |
| The same | The sea from the hill once more | The pixel that was darker than black must be gone |
| The same | `npm run measure -- --only hill --scale 0.7 --samples 1`, and the page with `?pace` | While the eye turns, no rows of dots should show anymore. If the picture is good, the page will use it |
| The same | Eyes, keys 1 to 5 on the page | Heat, supplies, and the ground have new looks |


### What it said

On `82f5ca2`, in milliseconds, at medium quality. The canvas was 1440 by 900 at a sharpness of 2. All numbers from before that commit were taken with coarse stand-in meshes, so do not compare with them. Gains below about 5 ms are noise.

| View | Whole picture | No ground | No objects | Neither | No pixels | One sample instead of four |
|---|---|---|---|---|---|---|
| Mars from the hill | 70 | 35 | 51 | 18 | 20 | 49 |
| Mars, halfway down | 72 | 34 | 59 | 18 | 20 | 51 |
| Mars beside a house | 96 | 42 | 69 | 21 | 24 | 76 |
| Mars from orbit | 73 | 33 | 73 | 31 | 33 | 65 |
| Sea from the hill | 168 | 44 | 150 | 36 | 35 | 112 |
| Sea in a storm | 150 | 33 | 138 | 24 | 25 | 106 |
| Sea from orbit | 60 | 17 | 60 | 15 | 15 | 39 |

- The ground and the sea, computed for every pixel, take half of the picture on Mars and three quarters at sea. Leaving out craters alone saves 21 ms on Mars, the look of the water 59 ms at sea.
- Even without ground and objects, 18 ms remain. The goal is 16.7, so the fixed part has to fall as well.
- Windows of far homes are lit at night.

On `838b24c` against `30907bc`, taken in turns, while the MacBook was also busy with something else:

| What | Before | After |
|---|---|---|
| Sea from the hill, whole picture | 181 and 190 | 129 and 148 |
| Its ground alone | 139 and 132 | 85 and 90 |
| Mars from the hill, whole picture | 115 to 139 | 141 and 139 |

- One call was the reason on Mars. The color of the new plates and gravel was worked out again for every pixel, though the map of the floor knew it already. Without that call, the picture took 83 instead of 126 ms.
- Small pictures alone do not reach 60 pictures a second. At half the size with one sample, Mars took 38 ms and the sea 50.
- The free camera works with a real mouse and real keys: turning, going down to a house, walking, and going out to the whole system. Nothing jumped or got lost.
- **The page freezes on the first landing**, for 2 s with a town and for up to 9 s without one. A program is only compiled when something is drawn with it for the first time.
- `H` does not bring the town on Mars into the middle.
- In the evening, the ground seen from above is one flat dark color, and the page opens in the evening.

## How sessions work together

- **Start from the lead's branch, not from `main`.** `main` is almost empty until Eren approves the first pull request. Merge the lead's branch at the start of each job and again before you hand over. Merge, never rebase or force-push.
- **Push to your own branch only,** often. The lead merges it. Never open a pull request.
- **Do not write into files of others.** If you need a hook there, make it one or two lines, name it in your handover, and tell the lead before you build on it.
- **Hand over tested parts:** types, lint, formatting, the tests of what you touched, and a picture or a number from a real run. Say what you did not run. The full suite runs on GitHub after a push to the lead's pull request.
- **Keep a handover page,** `docs/working/handover-<name>.md`, short and up to date at every push: what is done, what is half done and where, what comes next, what surprised you. The lead deletes it at the end.
- **The next job comes as a message from the lead session.** That is how the work is meant to go on. When a job is finished, write to the lead, and take the next one from your own list if no answer has come yet. Nobody waits for Eren.
- **Leave a picture at every finished step,** under `output/` for the lead and in the conversation for Eren, who looks in from time to time.

## What holds today

Some pages were written for a stage that is over. Where they disagree with this list, the list is right.

- [Batch 1](../batches/01-foundation.md), [batch 1b](../batches/01b-objects.md), and [batch 2](../batches/02-depth.md) tell the story of finished tasks. Their hours, their numbers of helpers, and "no ultracode" no longer apply. Their limits do: nothing goes to `main`, nothing is published, no money is spent, nothing personal is written down, and nobody claims what was not run.
- `CONTRIBUTING.md` says that branches are cut from `main` and are named after their type. Until the first pull request is merged, they start from the lead's branch and carry the names in the table above. Everything else in it holds.
- The look is settled: [docs/look/choice.md](../look/choice.md) wins over [the art directions](../art-directions.md) and the three directions in [visual-direction](../visual-direction/README.md).
- The numbers of decisions 0001 to 0039 are taken. The interface uses 0040 to 0049, the camera and the eyes use 0050 to 0059, so that two sessions never take the same one.
- **26 December, in UTC.** Until 03:15, full speed. From 03:15 on, nothing long begins. At 03:40 the side sessions have pushed a state that works and have stopped. The lead merges, writes down here what remains, and has stopped by 03:55. After that nobody works until Eren writes. The limit may run out earlier, so everybody commits and pushes each finished part at once, and holds nothing back for more than 20 minutes.

## For Eren

Only Eren decides these. Nobody changes them before that.

- **The brief.** It does not yet say that this is a simulation game. Proposal, as a new paragraph after the first one: "It works like a game. The visitor moves freely between the star system and a single window, looks into anything, steps in, and sees what came of it. The colony still lives by itself, and computation decides how it ends. Nobody can change the shared colony."
- **`CONTRIBUTING.md`** says that branches start from `main`. Proposal: "from `main`, or from the branch that `docs/working/board.md` names".
- **`CLAUDE.md`** could name this page among the ones to read first.
- **The shared colony:** on which day it begins, and whether the bare address opens it.
