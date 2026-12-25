# Log

Surprises worth remembering, newest first. The [guide](guide.md#learning-as-we-go) explains when to write here.

An entry is a few lines: what happened, why, and what it cost or saved. Name the model and effort when they mattered.

## 2026-12-25: Batch 1, the working foundation

- **The dullest preset was only standing in the shade.** TRAPPIST-1e looked like brown mud, and three rounds went into its soil and haze. The map of the weather had been turned so that the town could be seen from space. Nobody had asked whether its star could see it too. Clouds now leave a gap for the light, and the same ground looks golden. When a picture is flat, look at the light before the colors.
- **A smooth line needs smooth numbers.** The shore looked like a saw. A finer map did not help, because the sea floor drops 20 m within one cell and pulls the zero line around. Storing the height squeezed near zero gave an even line at the same size.
- **A colony of 520 sawed off the branch it sat on.** On Venus, a storm tore 11 of 80 balloons. The council then cut loose every foundry, and at the next storm all 29 workshops, one line in the log for each. Nobody could mend a balloon after that, and 244 people suffocated. The end looked like bad luck. It was a fixed list that began with what the colony needed most. A sinking platform now meets denser air first, and gives up what is broken or spare.
- **Two more people meant certain death.** On TRAPPIST-1e, 90 settlers lived in 24 of 24 runs and 94 in none. The reviewer (Opus 5.6, high) found the cliff by moving one number in small steps, and blamed the workshops. The cause was power: works get it last, so they made too few parts to pay for the turbine that would have fed them, while 280 people stood idle. Print what each year earned and spent. The loop is visible in one table.
- **The report blamed the last straw.** In 18% of endings, the first cause that the page named came after most people were already dead. A trail of causes answers why the last ones died, not why the colony did. It now goes on from the largest loss before that.
- **Repairing a reactor refueled it.** One field held both wear and fuel. The oldest reactor ran for 71 years on fuel for 14. If one number means two things, some rule will treat it as the wrong one.
- **Pictures can be right one by one and wrong together.** A reviewer who saw twenty planets side by side (Opus 5.6, high) said that they were one town, recolored. The lead had judged each alone. The site and the plan of the town now follow the land.
- **Light leaked where two shadow maps met.** Mixing their results let light through where both said shade. Add up the light and what is left open instead.
- **One seed gave every planet the same fate.** The random keys held no planet, so ten planets lost their ships to the same election in the same year. It looked like a dominant cause and was a shared key. Two rounds went into balancing before a table by seed showed it.
- **Writing the model down found more errors than testing it.** A helper (Opus 5.6, medium) described every rule in `docs/model.md` from the code and returned a list of what could not be right: a planet turning the wrong way, two reactors from one kit, electronics out of nothing. No test had asked.
- **The stranger's review was the most useful hour.** A fresh agent (Opus 5.6, high) used the page as a visitor. It found that the story could not be followed on a phone, that the first look was dark, and that causes sounded wrong. The lead had seen all of it a hundred times and noticed none.
- **A reviewer's finding was right and its explanation wrong.** The moiré on open ground was not ripples but the shadow map shading itself. Reproduce first, then believe the cause.
- **Three times, a fault looked like geometry and was the air.** Ropes broke into dashes because the coarse air image around them had missed the sky. Drawing thin things over the finished picture, each with its own air, ended it. Patching the edge filter twice before cost about an hour.
- **Numbers per person showed what totals hid.** On a dry planet, one person needed 13 kW in year 40 and 94 kW in year 99. The rule for poor ground counted twice: a plant won less and also used more. A cap of seven building sites, right for a village, starved a town of 2,000. Compare per head and at every size.
- **Four toddlers were left behind.** Seats on the last ship were given out by number, and the smallest have the highest. It read as a touching story until someone asked who had flown.
- **A review that proves its findings is worth ten opinions.** The code reviewer (Opus 5.6, high, 17 minutes) wrote a small script for each claim. Fourteen of fifteen held, and the same scripts later showed that the fixes work. The worst one, a page that freezes after two quick clicks, had survived eighty passing tests.
- **The end of the journey was the same on every world.** The lead had polished the last window for hours. A second visitor (Opus 5.6, high) went to six worlds and saw one room six times. Driving the room from the state, with a trade, a family, the stores, and the world outside, did more for the picture than all the polish before.
- **A small rounding hid for hours.** The search for paths stored its sums with less precision than it compared them, so it dropped cells and every long path ended after a few meters. It looked fine, because a short path to a field looks like a design. It came out only when a rover had nowhere to drive.
- **A planet where everyone lives was a question about the first ship.** TRAPPIST-1e survived in 40 of 40 runs, which looked like a rule that is too kind. A test with smaller crews showed a sharp edge instead: 12 people never last, 24 seldom, 40 always, because it takes about 45 people to make a computer chip. The rule stayed. The preset now starts close to the edge.
- **One rule moved four planets.** Letting knowledge fade in small groups took the starless planet from 22 survivors in 40 to none, and changed nothing on TRAPPIST-1e. Always rerun every preset with the same seeds, also for a rule that was made for one of them.
- **A broken shader fails quietly.** The ground was simply missing, and the tool for pictures reported success. It now ends with an error.
- **`>/dev/null` hid a crash.** A sweep with a misspelled option died at once, and an old result file was read as the new one. The sweep now refuses options it does not know.
- **Saving a file while a recording runs kills the recording.** Vite reloads the page. Finish the pictures, then edit.
- **Balance is a chain.** Caution once made colonies worse, idle workshops wasted people, and everyone starved in the same week. Each time a single rule stood behind dozens of endings. The table of first causes that `tools/sweep.ts` prints found them faster than reading single stories.

## 2026-12-25: Planning

- **Browsers disagree on basic math.** Chrome's and Safari's engines returned slightly different values for sine, exponential, and logarithm. In a toy colony, stocks differed in 94 of 100 seeds after 100 colony years. Found by measuring, before any core existed.
- **Style sketches were stopped halfway and still settled the direction.** Three of five planned styles were enough to choose from (Opus 5.6).
- **A long planning phase left few results that run.** The throwaway simulation test ended without an answer. The next batch therefore builds, and keeps its plan to one page.
