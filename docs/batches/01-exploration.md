# Batch 1: exploration

One long autonomous run: research, a short plan, and proofs of the riskiest parts. Eren reviews the result, then batch 2 builds the first world. Do not wait for Eren during the run; make the best reversible choice and note it. You own the research, scope, and plan. Use helper agents where they really help.

Read `CLAUDE.md`, `CONTRIBUTING.md`, the [brief](../brief.md), and the [visual direction](../visual-direction/README.md) with its three images first. The visual direction replaces the candidate looks in `docs/art-directions.md`.

## Decided

- Colonies grow by themselves; visitors can also run experiments.
- Worlds differ for real. People are individuals with names and lives.
- One seamless move leads from space down to a single lit window.
- Artistic, not photorealistic, in the direction written down in the repository.
- The foundation accepts later additions cleanly, in both the simulation and the view.
- Mars is too ordinary to be the showpiece. Eren is drawn to more extreme or unreal worlds, and most of all to the **starless planet**: drifting without a sun, heat from below, the colony's windows the only light.
- This is a simulation. Worlds rest on real data, real planets, or stated scientific theories.

## Open: research and propose

- **The three worlds.** Starting suggestion: the starless planet as the showpiece, a tidally locked exoplanet such as TRAPPIST-1e with its permanent sunset, and a floating settlement in a sea of clouds such as Venus. Mars stays in the background as the calibration case, because its data is best. A city on rails that stays at dawn on a slowly rotating planet comes later; do not make it impossible by assuming that settlements never move.
- **Data.** Use sources such as the NASA Exoplanet Archive and NASA fact sheets. Label every value as measured, derived, theoretical, or invented, and link the source. For the starless planet, find what the literature says about heat, ice, atmosphere, and habitability, and say what nobody knows.
- Technical structure, order of work, and the content of the first release.

## Deliver

1. **A short plan** in `docs/plan.md`, about two pages: worlds, what the first release contains and leaves out, the route from batch 2 on, risks, and the answer to each risk. Have fresh skeptics attack it from the simulation, rendering, and viewer's side, and fix what breaks. Correct the brief and the art directions where they contradict it. No more documents than needed.
2. **A small simulation that runs:** the core, the three worlds as data, about ten named people, and a readable log with causes. The same seed gives the same result, and a test proves it. Show over many seeds how the three worlds lead to different lives and failures.
3. **A descent proof** with plain shapes: space to one window and back in one move, on a small stylized planet. Record it frame by frame and report jumps, cracks, and light flicker. Without a graphics card, claim nothing about real smoothness.
4. **The look, one step further,** in real running scenes: the starless planet from orbit, its settlement, and one window up close, plus one image of each other world. Give most of the effort to objects that survive a close look. Criticize and improve your own images several times. No AI-generated concept art.

If time runs short, protect items 2 to 4 over polishing documents.

## Already learned

- Browser engines differ slightly in `sin`, `exp`, `log`, and similar functions. The core needs its own versions, built from basic arithmetic and square root.
- Key random numbers by system, entity, and date. With a plain sequence, the difference between two forked futures is mere noise.
- One real day is about one colony month, so a five-minute visit covers about 2.5 colony hours. Visitors need recognizable people, small daily life, and a three-line "while you were away". The dangers are events nobody can explain and a settled world where nothing changes.
- No measurement was found of whether people keep watching a colony they cannot control. Plan an early test with a real viewer.
- A stylized planet with a radius of 20 to 60 km avoids most precision trouble, while the simulation keeps the real physical values. No open project was found that descends from space to a single window: this is the riskiest part.
- In orbit, keep a light at least 1.5 to 2 pixels wide and lower its brightness instead of its size, or it flickers.
- A proposal, not a decision: one lit window is one person awake, so a dying colony goes dark light by light.

## Limits

- Everything in the repository is English. Talk to Eren in short, plain Turkish, using "siz".
- Never push to `main`, merge, publish, enable Pages, or spend money. Push branches often and open few, reviewable pull requests.
- The repository is public: no personal information, and a GitHub noreply address for commits.
- Only well-known npm packages. The first pull request with code adds CI for types, linting, tests, and the build.
- Never say that something works unless you ran it. Report failures plainly.

Finish with one short message: images first, then what stands, what broke, the proposal for batch 2, links, and at most one question.
