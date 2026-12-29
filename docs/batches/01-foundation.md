# Batch 1: the working foundation

> This batch is finished. The page stays as a record. The [board](../working/board.md#what-holds-today) says what still holds.

One long autonomous run. Do not wait for Eren during it; make the best reversible choice and note it. Eren reviews the result afterwards.

First read `CLAUDE.md`, `CONTRIBUTING.md`, the [working guide](../working/guide.md), the [brief](../brief.md), and the [visual direction](../visual-direction/README.md) with its images. Where they disagree, this page wins, then the visual direction, then the brief. Correct the brief and the art directions where they contradict this page.

## What we are building

A **parametric simulation of space colonies**. The person who starts a run enters parameters and decides what to observe: where the colony goes, how long it survives, or why it collapses. The simulation supplies consistent rules and an ending that can be explained.

- **One system, not a few handmade worlds.** Real planets are presets with known parameters. Imagined planets are drawn at random. Any parameter can be edited before a run.
- **Randomness is consistent.** Values are drawn together under physical constraints: mass, radius, gravity, temperature, and atmosphere must agree.
- **The picture follows from the parameters.** Thicker air brings more haze; no star means a black sky. A scene that works for only one planet is wasted work.
- **Every value is labeled** as measured, derived, theoretical, or invented, with a source where one exists.
- People are individuals with names and lives. One seamless move leads from space to a single lit window.

Presets to begin with: Mars (calibration), Venus at cloud height, TRAPPIST-1e, and a **starless planet**, Eren's favorite, heated from below, where the colony's windows are the only light. Settlements that move come later; do not assume that a settlement never moves.

## Work, in order

1. **Simulation engine.** Parameters in; a colony lives, grows, shrinks, or dies; a readable log and a final report give the causes. The same seed gives the same result, and tests prove it.
2. **Planet generator.** Presets from real data, and consistent random planets.
3. **Picture from parameters.** The chosen light and air, adapting to any planet. Show the presets and several random planets the tuning never saw.
4. **Descent.** Space to one window and back in one move. Prove it with plain shapes, then with the real look. Record it frame by frame and report jumps, cracks, and flicker. Without a graphics card, claim nothing about real smoothness.
5. **Room for good objects.** [Batch 1b](01b-objects.md) designs them at the same time in another session, under `objects/` on its own branch. Do not design final objects or edit that folder. Use plain stand-ins with the right size, place them through one small documented interface, and leave replacing them for later.
6. **Many runs.** Hundreds of planets, many colonies on each. Find absurd results, trace the cause, fix the rule, and run again. This fills the remaining time and is what makes the simulation good.

## Rounds

Work in rounds until about 10:30 Turkish time (UTC+3). Finishing the list once is only the first round.

- **Round 1:** the whole chain runs, however plain: parameters, planet, colony, picture, descent, report. Push it.
- **Every later round:** run it as a visitor would, have a fresh reviewer name the weakest part, make that part clearly better, prove it, push it. Move between the simulation, the planets, the light and air, and the descent, so that none falls behind.
- **Before you decide that you are finished,** compare the result with "What we are building" above. While something there is missing, faked, or ordinary, there is another round to do.
- Stop earlier only if two rounds in a row brought no visible or measurable gain. Never add features just to fill the time.
- If the usage limit interrupts you, everything is already pushed. Continue from `docs/plan.md` and the log.

The plan is one page, `docs/plan.md`: what stands, what comes next, and the risks. Repeated parts in fixed sets are enough for now; a richer production system for objects comes later.

## How the team works

The lead is Opus 5.6 at extra-high effort. It **does the central work itself**: the engine, the planets, the picture, the descent, and every decision. It is not a dispatcher.

It brings in helpers when that saves time or adds fresh eyes, and sets the scale itself. Choose each helper's model and effort on purpose; otherwise it inherits the most expensive setting.

| Work | Model and effort |
|---|---|
| Collecting planet data, reading sources, listing | Sonnet 5.6, medium |
| Reading that needs judgment | Opus 5.6, low |
| A separate, well-defined piece of code | Opus 5.6, medium |
| Fresh review of images, simulation, or code | Opus 5.6, high |
| Running hundreds of colonies | Plain scripts, no model |

- Give a helper a written task and a clear result to return, not a copy of the conversation.
- Usually at most three helpers at once. Two never edit the same file. The lead checks their results.
- After each numbered step, a fresh reviewer who did not build it tries to break it.
- After that review, read the new log entries and improve the way of working, as the [guide](../working/guide.md#learning-as-we-go) describes. Compare the models and efforts you used with their results.
- No ultracode, extra plugins, or MCP servers in this batch.

## Already learned

- Browser engines differ slightly in `sin`, `exp`, `log`, and similar functions. The core needs its own versions, built from basic arithmetic and square root.
- Key random numbers by system, entity, and date. With a plain sequence, the difference between two forked futures is mere noise.
- The two dangers are events nobody can explain and a settled world where nothing changes any more.
- A stylized planet with a radius of 20 to 60 km avoids most precision trouble in the picture, while the simulation keeps the real physical values. No open project was found that descends from space to a single window.
- In orbit, keep a light at least 1.5 to 2 pixels wide and lower its brightness instead of its size, or it flickers.
- A proposal, not a decision: one lit window is one person awake, so a dying colony goes dark light by light.

## Limits

- Everything in the repository is English. Talk to Eren in short, plain Turkish, using "siz".
- Never push to `main`, merge, publish, enable Pages, or spend money. Push branches often and open few, reviewable pull requests.
- The repository is public: no personal information, and a GitHub noreply address for commits.
- Only well-known npm packages, plus Blender. The first pull request with code adds CI for types, linting, tests, and the build.
- No AI-generated concept art. Show real running scenes, and improve your own images several times. Make visuals look better than a first pass would.
- Never say that something works unless you ran it. Report failures plainly.

Finish with one short message: images first, then what stands, what broke, what the many runs revealed, what changed in the way of working, links, and at most one question.
