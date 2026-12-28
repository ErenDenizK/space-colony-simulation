# The picture

Turns a planet and a finished run into one moment that looks filmed there. It reads the core and never changes it. [The architecture](../../docs/architecture.md#the-picture) explains the parts.

- **No code for one planet.** Physics becomes color, haze, and landforms in `look.ts`, and everything after it reads the `Look`. Two drawn worlds stand beside every trial.
- **Nothing pops, and nothing goes through anything.** Things grow, slide, or fade for a reason. `unbroken.test.ts` watches for jumps, and `site-clearance.test.ts` for building sites, but only in a few towns. Ask of whatever stands or moves: what is beside it, who passes, what happens halfway, how it looks from near and far, and what it costs.
- **Real cards are smaller than the one in tests:** at most 16 textures and 224 uniforms for each fragment program (`test/view/shaders.test.ts`). Pack values, and work out what can be worked out.
- **After every change to a shader, and after every merge,** run `npm run shaders`. A merge without conflicts can still lose the ground of every sea world.
- **A program that is first made while somebody looks freezes the page.** Say so in your handover if you add one. The rehearsal that draws them beforehand is on `work/smooth-pages` until that is merged.
- **Say what a repair may cost in milliseconds before anybody sees it,** measured on a real card.
- **The pictures that Eren loves stay as good as they are.** Draw them again before a merge: `node tools/look/loved.ts <folder>`. A new one that he praises joins them in the same week.
- **Look at the full size, and at motion in a sequence of frames.** Before believing a cause, switch the part off and look again.
- **Do not touch `model.ts`, `manifest.ts`, `tracks.ts`, or `corners.ts` in `objects/`,** not even a comment, unless every object should be baked again. That takes hours.

What lifts a picture is one strong light, one color, air with depth, and a small warm sign of life. Finer stones do not.
