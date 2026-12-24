# Batch 1b: objects that survive a close look

A design contest, run in parallel with [batch 1](01-foundation.md). Do not wait for Eren during it. Eren wants ultracode in this session, because the entries are independent of each other.

Read the [working guide](../working/guide.md) and the [visual direction](../visual-direction/README.md) with its images first. Eren called the objects in all three sketches cheap up close. Fixing that is the whole purpose.

## The set

Eight objects for a colony on any world: **house, greenhouse, airlock door, rover, landing ship, balloon platform, antenna with solar panels, and a person.** Sizes in meters, y up, origin on the ground. They share one design language, so that they clearly belong to one colony.

## Work, in order

1. **One stage.** A real-time three.js page with the chosen light and air, a day, a blue night, and a starless setting, and fixed cameras: far, near, and very close. Every entry is judged here and nowhere else.
2. **The house, as a contest.** Five designers work without seeing each other's entries: three with code in three.js, two with Blender driven by scripts and exported to glTF. Each starts from a different idea of how people would build there, not from a different color. If Blender cannot be installed, say so and use code for all five.
3. **Judging.** Reviewers who built nothing compare the entries at full size, using the picture questions in the guide. Improve the best two for several rounds. Keep the best parts of the others.
4. **The language.** Write down on half a page what made the winner work: proportions, edges, thickness, joints, materials, wear, light from inside, contact with the ground. Say which tool won and why.
5. **The rest of the set** in that language, one object at a time per designer, each through at least three rounds of looking and improving. Then view all eight together and fix whatever does not belong.
6. **Variation.** Parameters such as length, number of windows, wear, dust, and lit windows, so that repetition does not show. Then use the set to compose one small settlement on three different worlds.

Work in rounds until about 10:30 Turkish time (UTC+3), or until two rounds in a row bring no visible gain. **Eight excellent objects matter more than twenty acceptable ones; if time is short, make fewer.**

## Limits

- Work on your own branch from `docs/visual-direction`, and only inside `objects/`. Batch 1 owns everything else. Write surprises to `objects/LOG.md`, in the form the guide describes.
- Choose model and effort for every agent on purpose: designers Opus 5.6 at high, reviewers Opus 5.6 at high, mechanical work Opus 5.6 at medium or Sonnet 5.6. At most five agents at once.
- Stay practical for the browser: record triangles, materials, and file size for each object.
- No downloaded models or textures, no AI-generated pictures, no outlines, no surface grain filter, no photorealism.
- Everything else as in the limits of [batch 1](01-foundation.md#limits).

Finish with one short Turkish message to Eren: the images of the set first, the house entries side by side, which tool won, what is still weak, and at most one question.
