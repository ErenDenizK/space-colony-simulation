# Tools

Scripts that run the same code without a visitor. Each one says at its top how to call it.

| For | Call |
|---|---|
| Pictures | `node tools/shoot.ts <folder> <json> jpg` |
| The loved frames | `node tools/look/loved.ts <folder>` |
| A film, always drawn here | `node tools/film.ts <folder>` |
| All tests, or some | `node tools/workshop.ts test output/test [files]` |
| Every shader program | `node tools/workshop.ts shaders output/shaders`, or `npm run shaders` here, about a minute |
| A walk through the built page, with its stops | `node tools/workshop.ts flow output/flow --query ui=edges` |
| What the page tells somebody who comes back to a living colony | `node tools/coming-back.ts` |
| Found a colony of one's own, come back to it, and let it go | `node tools/own-colony.ts` |
| What is wrong on worlds by lot and at the ends of the dials | `node tools/strange-worlds.ts numbers`, or `towns` |
| Whether the new page can do all that the old one can, at every size | `node tools/same-page.ts [folder]`, and then the line that it prints |
| What may never be seen while a founding takes time, without drawing it | `node tools/founding-watch.ts`, about three minutes for a world |
| Many colonies | `node tools/sweep.ts --presets --seeds 5` |
| In how many towns somebody leads and somebody disagrees, and how many towns live | `node tools/who-decides.ts`, with `--finished` or `--lives` |
| Another town for the tests of the picture to look at | `node tools/picture-towns.ts` |
| What decided an end, or which kinds of events cost towns | `node tools/causes.ts ends`, or `kinds` |
| What the page says at an end, and whether a separate search agrees | `node tools/last-lamps.ts`, then with `truth=yes` |
| That a change alters no colony | `node tools/same.ts <worktree of the commit before>` |
| Recordings of what one hears somewhere, without a loudspeaker | `node tools/listen.ts <folder> tools/listen-first.json` |
| What lies in a recording: how worlds differ, what an event adds, the clearest tone | `node tools/listen-measure.ts worlds\|pair\|tone …` |
| What turning sound on costs the page, and that it is quiet when it should be | `node tools/listen-page.ts` |
| A letter between the lead and the Mac | `node tools/letters.ts wait <lead\|mac>`, in the background |
| Unfinished work of the lead's machine to GitHub, not for the owner's Mac | `node tools/backup.ts` |

- **What is tested is the folder in which you stand,** and `<folder>` is only where results go. So `cd` into your worktree first, or you test somebody else's code.
- **A workshop on the owner's Mac draws and tests** ([0077](../docs/decisions/0077-a-workshop-on-the-mac.md)), with your files as they are now. If it is closed, `shoot.ts`, `lots.ts`, and `loved.ts` draw here, slowly. `workshop.ts` then does nothing and ends with 69: run `node tools/turns.ts npx vitest run [files]`, `npm run shaders`, or `npm run flow` instead.
- **Exit code 75 means "not yet".** The job goes on. Ask again in a new call with the line that it printed, which is `workshop.ts wait` or `turns.ts wait`. After `loved.ts`, call it once more with `--drawn`.
- **Give slow tools a timeout of 300000 in the Bash tool.** They answer within four minutes, and its default cuts them off before they have said how to ask again.
- **Put everything into one job,** and draw both sides of a pair on the same machine. While somebody measures walks, no other job goes to the Mac.
- **Never loosen `flow/limits.json`** to let a build pass.
- **The shared files in `objects/thread/` bake every object again.** A recipe bakes only its own, and a test none.
- A new tool says at its top what it is for, ends within about a minute or says how far it is, and has a test for the part that decides something.
