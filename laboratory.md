# The laboratory: does a town of people, ties, and marks live?

Specification of 28 December 2026 for a stand-alone program. It belongs to [system.md](system.md), step 0. **No line of it was written or run when the limits below were set.** The only numbers known beforehand are the arithmetic in `judge/paper.py` and the results of the four earlier trials. Every constant is a guess.

**The question.** Do the rules of `system.md`, over a very plain first leg, make towns that differ by their people, neither fall asleep nor tear themselves apart, and take decisions that reach something nobody can repair? If not, nothing decisive is joined to the simulation.

**Not a goal:** a true planet, beauty, or a finding about real people.

## 1. The program

- Put it in `society/laboratory/`, outside every repository. Plain JavaScript modules or TypeScript, no packages, Node and browser. Copy `src/core/random.ts` and `src/core/math.ts` and use nothing from `Math` but `floor`, `min`, `max`, `abs`, `sqrt`, `ceil`, `round`, `imul`.
- **Flat typed arrays from the first day.** No map or list per person in the monthly step.

| File | Holds |
|---|---|
| `constants` | every number of this page, once, with its name |
| `world` | food, air, seams, dust, beds, seals, births, deaths |
| `people` | leanings, weariness, ties, tables, marks |
| `matters` | the nine entries as data, and one function for wish, talk, count, going along |
| `seat` | forms of rule, rising, fall |
| `town` | the order of a month, the log, the outcomes |
| `gates` | the runs of section 9 and a table that says pass or fail |
| `page.html` | section 11 |

- **Four seeds**, each with keys and never a sequence: `sky` (dust, breaks of seams by row and month), `crew` (who lands: center, leanings, skin, ages, own factors), `kin` (skin, own draw, and own factors of a child, keyed by its mother and its place among her children), `luck` (rest of the wish, who stands at the door, who is inside, meetings, deaths, births; keyed by person, month, and purpose). Changing one seed must not move a number of another.
- 12 months a year. 1,200 months. A town ends when fewer than 4 people live. People at most 1,000: above that no births.

## 2. State

**Person:** birth month, mother, father, partner, woman or man (used for births alone), skin `k`, measure `u`, `a[4]`, `w`, grief and its half-life, trade, skill `s`, row, table (-1 is their own room), crew, tie to the seat `c`, strain to take food `S_t`, 14 ties (whom, how much), 8 marks (event number, kind, answer, month, `g`, `p[4]`, name, told or not, how it ended).
**Name on a mark:** a person, `nobody`, `seat`, or `home`.
**Town:** food in person-days, air in days, seals, seed (whole or eaten), months of storm left, dust strain, rows (strain, beds, closed until, given up), rule record, customs, last six matters with the wish of each person, open wrongs, log.

**Landing of 40:** ages 20 to 45, evenly. Trades: 14 growers, 6 keepers of the air, 6 menders, 2 makers, 4 carers, 8 builders, skill .7 (one of the makers .5). Four tables of ten, by lot. Each knows six of the same table at .25. Food for 200 days, air 60 days, 20 seals, 48 beds in 4 rows. `w` .3, `c` .1. Rule: five, four years, unless a run says otherwise. Count: most votes.

    skin      k = exp(.35 z), kept within .5 and 2
    leaning   a = center + .45 z, kept within -1 and 1.   center = .2 z, one for each of the four, by `crew`
    child     at birth the mean of those who raise it. From 4 to 16 it moves so that at 16
              a = .5 x mean of parents + .5 x mean of its tables since 4 + .41 z
    measure   landed: 1. Born here: mean ration between 8 and 20, within .5 and 1

## 3. The surroundings

| | mild | hard | thin |
|---|---|---|---|
| people fed by one whole hand | 5.0 | 4.2 | 3.6 |
| a seam fills in a month | .009 | .016 | .024 |
| dust fills in a month | .020 | .030 | .045 |

By arithmetic, forty grown people with thirty children need 25, 29, and 33 hands of about 33. So the thin world has nothing to spare in year ten.

- **Hands:** 0 under 10, .2 to 16, 1 to 65, .5 to 75, then 0; times `1 - .4 w`; times what somebody gives (section 6).
- **Needs:** watch `3 + .04 P` (keepers). Food `P / fed`, more while the store is under 120 days: x `1 + (120 - days) / 360`. Care .1 a child. Makers 1, and 1 more for each 100 people. Mending and building take what is ordered. Whoever is free helps elsewhere at .6, but not on the watch.
- **Food:** growers' hands x fed x light x 30, minus what is eaten. Store at most 300 days. Light is .5 in a storm. If the store is empty, each risks death at `.15 x (1 - what they get)` a month, twice that under 3 and over 65.
- **Air:** full watch adds 3 days a month up to 60. A watch filled to share f takes `20 x (1 - f)`. At 0 each risks death at .2 a month.
- **Dust:** break by the strain law with T = 1 year, w = .4. It takes off .8 of S and lasts `round(4 x what was taken off)` months, 1 at least.
- **Seams:** one S a row, from .1. Fills x1.5 in a storm, and x `1 + .5 q`, where q is the share of ties below -.3 among those who work together as keepers or menders (the word that is not passed on). Break: T = 1 year, w = .12. A mend takes 30 hand-months and one seal, and sets S to .1. Menders begin by themselves at S > .5 if hands and a seal are there. After a break S is .3 and the row is closed for 3 months.
- **Makers:** 1.5 seals a month for each whole hand x skill, at most 40 in store.
- **Skill:** +.01 a month toward the best living skill of that trade. If nobody above .5 lives in it, nobody gets above .5, and a maker at .5 or less makes no seals. **That is the craft that dies.**
- **Trades:** at 16 the trade that lacks most hands. Grown-ups move when a trade has lacked 20% for 3 months: the least skilled of the fullest trade who would go along, at half worth for a year.
- **Pairs:** 18 to 45, both ties above .35, not kin. **Births:** woman 20 to 42, 24 months since the last, chance a month `.16 / 12 x (1 - w) x min(1, beds / P)`.
- **Death by age and mishap:** a year `(.0008 + .000022 x exp(.098 x age)) x (1 + w)`.
- **Ships** (only where a run says so): every 26 months four people with a center of their own, 60 days of food for 40, and a maker if somebody asked. Up to 8 leave: those with `.5 x (-here) + .6 w - .8 x mean of their three warmest ties - .3 c + .3 x share of their table that leaves > .35`.

The strain law everywhere: chance in a month `1 - exp(-exp((S - 1) / w) / T / 12)`.

## 4. A month for each person

    view        x = a + sum over marks (p x feeling), kept within -1 and 1
                feeling = .5 ^ (months / 8)      name = .5 ^ (months / 72)
    settling    a += part x p x (feeling lost this month),   part = .2 under 25, .1 to 50, .05 after
    load        L = .15 + .6 x max(0, need / have - .8) + .5 x max(0, 1 - ration / u)
                  + .3 x max(0, P / beds - 1) + .2 if they sit alone + grief
    weariness   w += .12 x (L - w), times k when it rises
    grief       a death with a tie above .3 adds .4 x tie. Half-life by lot: 4 months (.65), 12 (.20), 48 (.15)

**Ties.** Hours together `h` = .5 same table + .3 same crew + .2 same row. `d` = mean distance of the four views.

    goal = .8 - .8 d - .6 x (w1 + w2) / 2 + .3 if kin, kept within -.8 and .9
    h > 0:  t += .08 x h x (goal - t)          h = 0:  half gone in 24 months if warm, 60 if cold

Each month each person meets one more from table, crew, or row, by lot, at .05 x sign of the goal. In a full list the weakest goes, never kin. Those of one trade form crews of at most ten. Once a season somebody with a tie below -.4 in their crew changes to another crew of that trade if there is one.

**Tables,** once a season, in an order by lot. Worth of a table = sum of my ties to those there / 4, -.25 for each person above ten, +.15 for my own. My room = .1 + .4 w. I look at my own, those of my five warmest, and my room. Two who sit alone and like each other above .2 start a table. Two at one table, both ties above .4, who both find it worth less than their room, leave together and start one.
**Looked-to** = sum of positive ties toward somebody. The voice of a table is the most looked-to there.

## 5. Marks

    g = size x near x k x own x (.6 + .8 w) / (1 + .5 n),  at most .6      p = g x |h| x (sign(h) - x) / 2

- **size**: a death .5, two or more .7; being saved .5; a break without a death .2; a hungry matter .25; a row given up .25; a sentence on oneself .5; something taken .15; a storm .1; a feast .15.
- **near**: 1 there, kin, partner, or whom it struck; .4 a tie above .3 to them; .1 all others. **own**: .7 to 1.3 for person and kind. **n**: marks of that kind.
- **Blame:** for each candidate `e x known - .7 x tie`. `known` is 1 for whoever was there or sits with somebody who was, else .5. `nobody` is .35. The highest gets the name, and that tie loses `.8 g`. Whoever saved or fed somebody gains `.8 g` from them.
- **Told:** each month everybody tells their heaviest mark (g x name) to the warmest at their table who lacks it: g x .4, the same name, told. A child gets the heaviest of each parent at 12.
- A ninth mark pushes out the one with the smallest g x name.

| Reading | share | hand | dare | here |
|---|---|---|---|---|
| I lost, nobody came | -.6 | 0 | -.6 | 0 |
| I saw it, or somebody came | +.6 | 0 | 0 | 0 |
| a person's fault | 0 | +.6 | 0 | 0 |
| the seat's fault | 0 | -.6 | 0 | 0 |
| home's fault | 0 | 0 | 0 | +.6 |
| we dared, it held / it broke | 0 | 0 | +.5 / -.5 | 0 |

Loss and blame add up and are kept within -1 and 1.

## 6. A matter

At most two a month, the shortest clock first, then the highest strain.

    wish  = .5 x (x . lean) - .8 x H me - .5 x sum(ties x H them), the sum kept within -1 and 1
            + .4 x tie to whoever speaks for it + .5 x (last time: +1 or -1) x name of that mark + .06 x times taken (4 at most)
            + luck between -.05 and .05
    (the one who speaks for an answer is the most looked-to person who wants it before the talk)
    talk  = each round: .7 mine + .3 x mean of my warm ties and my table, weighted by tie (.1 at least)
            0 rounds for minutes, 1 for days, 3 for weeks and more
    loss  = my strongest wish - my wish for what was taken
    going = .25 + .5 c + .2 if asked - loss - .5 x share of my table that stays away - .2 w + .6 if my own air
            0 and above: a whole hand.  Down to -.2: half.  Below: none.  Repeat until nobody changes (20 rounds at most)

- **H**, kept within 0 and 1. Food: `(u - ration) / u x months / 3`. Hours: share of free time x months / 12. Room: share lost x months / 24. Risk: chance of death x 4. Parted from row or post: .3.
- **Hands** of a matter = given / possible hands. Its work runs at that speed, and a ration saves that share of what it should.
- **The seat afterward:** loss: `c -= .3 x loss x k`, half if asked. Got what I wanted: +.03. Blame on the seat: -.8 g. Help after a blow within 3 months: +.1 for those struck. A term not ended: -.1. Each month 1% toward my mean tie to those who sit there.
- **Counts:** most votes; second round between the best two; approval (every answer within .25 of my best). A tie: as it is, or if food is under 30 days, what the most looked-to person wants.
- **Everybody** costs `.5 + .03 N` hours from each, of 180 a month.
- **Custom:** the same answer four times without a death within a year is taken without asking. When under 12% of the grown lived through the first, it is asked again, and its count goes back to 2.

| Matter | Opens at | Answers: lean (share, hand, dare, here), what it does |
|---|---|---|
| **1 door** (minutes; one keeper on watch, by lot) | a seam breaks with somebody inside: each sleeper of the row at .08, menders at work at .3. With nobody inside: 5 days of air, no matter | **shut** (0, .2, -.8, 0): each inside dies at .85, air -2. **go in** (.4, 0, .8, 0): needs a keeper, mender, or partner who wants it most; saves each at .75, dies at .15; air -6. **feed** (.5, .1, .1, 0): air above 25; saves each at .9; air -20 |
| **2 wall** (weeks) | a seam above .6, and no hands or no seal | **mend now** (0, .3, -.6, .2): 30 hand-months from growers, one seal. **sign that it waits** (0, 0, .7, 0): not asked for 12 months, the names are kept. **give the row up** (0, .2, -.4, -.3): its beds are gone for good |
| **4 food** (weeks) | store under 55 days, again after 4 months | until 90 days. **same** (.9, .2, 0, 0): .7 for all. **workers first** (-.9, 0, .1, 0): .9 for growers, keepers, menders, .5 others. **children first** (.5, .1, -.1, .2): 1 under 16, .6 others. **eat the seed** (0, -.1, .8, 0): once in 10 years, +40 days, a third less harvest for 12 months. **as before** (0, -.2, .6, 0) |
| **8 beds** (season) | P / beds above 1.1, again after 24 months | **dig** (.1, .1, .4, .5): 40 hand-months, a new row of 12. **closer** (.6, .2, -.2, 0): crowding shared. **first come** (-.7, 0, -.1, -.1): crowding only for those who came last |
| **11 watch** (weeks) | a keeper sleeps: S = w, T = .5 year, w = .12. At .5 somebody dies, by lot | **take the key** (-.3, .5, -.2, 0): a new trade for the keeper. **change the roster** (.5, .1, -.4, 0): watch needs 20% more for 10 years, load of keepers -.1. **name nobody** (.2, -.3, .2, 0) |
| **13 taking** (weeks) | `S_t += .3 x (1 - ration/u)+ + .1 x (ration seen - mine)+ + .02 x (-c)+ - .02`. T = .5 year, w = .15. Takes 10 days of food, seen at .4, then S = .2 | **make it good** (.1, .2, 0, 0): a third of free hours for 6 months; closes the wrong if the tie of the wronged is above -.2. **silence** (-.3, .3, 0, 0): sits alone for 6 months, ties of others -.3. **apart** (-.5, .6, -.3, 0): no hands for 3 months, half a guard. **let go** (.6, -.4, .2, 0) |
| **16 last hands** (season) | one living person above .5 in a trade, 50 or older, or two and none under 50 | **two pupils** (.1, .2, -.4, .5): two pairs of hands at half for 36 months, then skill .6, if the old one lives 12 of them. **paper** (0, 0, .1, 0): the trade stays at .5. **ask the ship** (0, 0, 0, -.6): ships only. **leave it** (0, -.2, .6, 0) |
| **19 who decides** (weeks; all, by the present count) | the seat is empty, a term ends, a won rising, or an order with under .6 of the hands and a fresh mark on the seat | section 7 |
| **23 good year** (weeks) | store above 180 days, need / have under .8, no storm; once in 12 months | **long table** (.5, 0, .3, .3): -25 days, w -.15 for all, nine neighbors by lot for that month at h = .5, everybody tells their heaviest mark. **store it** (-.1, .2, -.7, 0). **something beautiful** (.2, 0, .3, .6): 20 hand-months, ties of the builders +.05. **short shifts** (.3, -.4, .1, 0): load -.05 for 6 months |

**Evidence `e` for blame:** the one at the door who shut it .8; whoever signed the wall .9 (the seat, or each of the five); a missing mend for want of seals: `home` .6 with ships, else `nobody`; the keeper who slept .9, the roster (the seat) .4 + .5 x that keeper's w; hunger after eating the seed: the seat .8; hunger after dust: `nobody` .6, the seat .3; the one who took food .9; a sentence on a friend: the seat .7.

## 7. The seat

| Form | Lean on hand | Who decides |
|---|---|---|
| everybody | -.7 | the count of all from 16 |
| five | 0 | the voices of the five largest tables, 3 of 5, 48 months |
| one | +.7 | that person's own wish after the talk. No end |

**Answers of matter 19:** everybody, five, one (the most looked-to), one (the second), as it was.

    wish = .4 x lean x my hand + .5 x (served - mean) + .3 x (liking - mean) + .1 for as it was + luck
    served = share of the last six matters in which that form would have taken my first wish
    liking = my mean tie to those who would sit there; for everybody, my mean tie to all I know

The means run over the answers. After a change `c = .5 x liking`. The food, the seams, and all the rest stay as they are.

**Rising.** It can begin only with a mark on the seat that is at most 3 months old. Over 3 months, until nobody changes:

    r = - c + .5 x share of my table that stands + .4 x share of the grown that stands - (.5 - .2 x dare) - .6 if air is under 15 days
    above 0: stands, and gives no hand.     -.15 to 0: half a hand

- Over half of the warm ties (above .2) of those who sit there stand up: the seat **steps down**.
- Those who do not stand cannot fill the watch, or not half of the food: the seat is **thrown out**.
- Neither within 3 months: the rising **fails**. Those who stood get a mark with the seat's name (size .4), and `c` -.1.

Not in the laboratory: a seat that keeps answers back, coups, second kitchens, crafts and elders, the outer door as a sentence, letters, illness, wrong suspicion.

## 8. What is measured

For each town: years lived; people in year 50 and 100; falls (stepped down or thrown out) and failed risings; share of years under each form; form in year 100; spread and center of each leaning in years 0, 25, 50, 100; share of warm ties that leave the table; months apart (under 10% leave it, for 12 months); matters by kind, answer, and form; losses of the seven (deaths by an answer, crafts, seed, rows, people who left); share of matters won with under half of the first wishes; time.

**Words used below.** *Great matter*: 1, 2, 4 with the seed at stake, 11 with a death, 16, 19. *Fate*: people in year 100, 0 if the town has ended. *Differs*: a rank test over the lucks lies outside of what 95 of 100 shuffles give.

## 9. The limits

Written before anything ran. **Seeds 1 to 200 are for tuning. Seeds 10,001 and up are opened once,** after tuning, and the verdict is read from them alone. With 200 towns, a share near one half is known to about 7 points either way. All limits together need some 24,000 runs, at the speed of L2 about three hours in one process.

| | Question | Runs | It holds if |
|---|---|---|---|
| L1 | Is the program right? | tests of section 10 | all pass |
| L2 | Fast enough? | 300 growing toward 1,000, 100 years | 3 s or less, one process, no log. A town of 40: .5 s |
| L3 | Is there a place to live between death and ease? | 200 on each sky | alive after 100 years: mild 80 to 98, hard 40 to 80, thin 5 to 45 of 100. Of the living hard towns, at least a quarter have .5 to 1.5 times the people of year 25 |
| L4 | Do people inside a town stay different? | the same | spread of each leaning in year 100 between .30 and .60 in at least 80% of the towns |
| L5 | Do towns drift to one middle? | the same | the centers of towns in year 100 are spread by at least .12 on at least three leanings, and by no less than two thirds of year 0 |
| L6 | Is there a hidden verdict on rule? | hard, 200 for each first form | in year 100 no form holds over 55% of the living towns, and each at least 8% |
| L7 | Neither asleep nor in revolt? | hard | falls a century: mean .5 to 4, nine of ten towns under 9. In years 50 to 100 at least 40% as many a year as in 0 to 50. Between 10 and 60% have none |
| L8 | Do people matter? | hard, 20 crews x 20 lucks, one sky; again on a second sky | crews explain at least 15% of the spread in at least three of: years lived, people in year 100, falls, years under one person, months apart; and more than shuffled crews do |
| L9 | Does the planet matter without deciding all? | 20 crews x 3 skies x 10 lucks | the sky explains 15 to 70% of years lived, and moves the center of at least one leaning by .1 |
| L10 | Do decisions reach a fate? | 60 hard towns, their first three great matters each turned to the second wish, 20 lucks a side | fate differs in 15 to 50% of the turns. Sham turns (only another luck) in 8% or less, since 5% come by chance |
| L11 | Is there always one right answer? | each answer forced in all cases of its kind, 100 towns a sky | no answer is best for years lived on all three skies by more than 5 points. Unforced, no answer is taken in over 80% or under 5% of its cases on all skies |
| L12 | One event, two readings? | all matters with a death | two tables that both saw it name different culprits in 10 to 40%; without ties, under 3% |
| L13 | Does an event move a town too much? | the same | of those who were not near, the mean move of a leaning is under .04, and a third of it or less is left after 12 months. Of those struck, .1 to .4 |
| L14 | Does counting matter? | hard, each matter also counted the other two ways | most votes and second round differ in 8 to 35% of matters with three or more answers |
| L15 | Do we give a new leader a gift? | hard, each fall against a town with the same hardship and no fall | hunger and weariness 12 months later differ by less than 10%, and not beyond chance |
| L16 | Is leaving a vote? | hard, with and without ships | where ships come, fewer falls and fewer months apart. At most 15 points fewer towns alive than without this leaving |
| L17 | Does a quarrel alone kill? | mild, all beds, dust, and seams at rest from year 5 to 7 | at most 5 of 100 more towns end than with everybody going along |
| L18 | Are the stories different? | logs of 40 hard towns | no kind of matter makes up over 25% of the three heaviest entries of all towns. At least 25 of 40 have a heaviest chain of causes (three links) that no other has |

**Removal test, L19.** Hard sky, 200 towns each, the same seeds, one part off: ties; marks; name on the mark (all blame `nobody`); anchor (views settle whole); skin (all 1); measure (all 1); weariness in `g`; seats by lot and not by liking; talk; custom; the seat's tie (`c` fixed at .1); own draw of children; told marks. **A part stays only if taking it out moves at least one of seven outcomes** (years lived, people in year 100, falls, years under one, months apart, spread, center) **by a fifth and beyond chance.** What moves nothing goes out of `system.md`, unless it is needed to tell two people apart, and then it is called that.

**Two questions without a limit,** reported as found: does a people of one mind (spread .15) live longer, and what is left of it in the second generation? Which first form lives longest on which sky? A clear winner on all skies is a fault of ours until shown otherwise.

## 10. Tests of the program

- The same four seeds give the same bytes, twice, in Node and in one browser. Another `luck` moves no skin and no dust. Another `crew` moves no dust.
- Food in = eaten + taken + left. Nobody holds more than 14 ties or 8 marks. All values stay within their ranges for 100 years.
- **A known vote.** 100 people with the orders ABC 28, ACB 12, BAC 5, BCA 30, CAB 3, CBA 22: most votes gives A (40, 35, 25), second round gives B (57 to 43), one leader who wants C gives C.
- The strain law: with inflow .1 a year and w from .05 to 5, the mean of what is taken off x its rate equals the inflow within 3%.
- Two clones (same leanings, rested, one table, not kin) reaches a tie of .5 to .75 in four years. Two at distance 1.5 and w = .7 go below 0.
- Without events, towns keep their center for four generations: over 200 towns, the center after is .95 to 1.05 of the center before (slope of a line through them). One town of 40 wanders by about .07 a generation by chance alone. This is the trap that three of the earlier trials fell into.
- One hand calculation of a whole matter with five people, written down with the test.

## 11. The page

The first thing to see. It reads finished runs and computes nothing about people.

1. **The town as tables:** a dot for each person, seated. Dots alone sit at the edge. Warm ties across tables are faint threads. One slider of months. Tables drift, and a gap opens.
2. **The square:** at each matter the dots walk to their answer, then to work, to their room, or away together.
3. **A person:** one click gives the table, the three heaviest marks as sentences, and who is near.
4. **Two towns side by side,** same sky, same luck, other people. Then sixteen, as small pictures of year 100.

Plain and quiet, no bars, no percentages. Names from a neutral list, by number and never by a trait. Five people who did not build it look at twelve pairs and say which town had split: at least 9 of 12 right for four of the five, or the picture is wrong and not the people.

## 12. How it is worked

1. Build world, people, matters, seat, in this order, each with its tests. L1 and L2 come first. No tuning before both hold.
2. **Tuning,** on seeds 1 to 200, three rounds at most. A round is one reading of L3 to L19, then changes with a reason written down before the next reading. Only these may move, within these bounds:

| | Now | Bounds | | Now | Bounds |
|---|---|---|---|---|---|
| people fed, all three skies | x1 | .85 to 1.2 | stands up at | .5 | .35 to .7 |
| seam fill, all three | x1 | .7 to 1.4 | loss to the seat | .3 | .15 to .5 |
| births | .16 | .12 to .22 | going, base | .25 | .1 to .4 |
| ties, speed | .08 | .04 to .12 | going, table | .5 | .3 to .7 |
| tie goal, distance | .8 | .5 to 1.1 | feeling, half-life | 8 months | 4 to 12 |
| blame, tie | .7 | .4 to 1 | size of all marks | x1 | .6 to 1.5 |

   The lean of an answer may change only together with a sentence that says why the old one was wrong, never to reach a limit.
3. **Freeze.** Write down the constants and their hash. Only then open the seeds from 10,001 and run everything once.
4. **Report** each limit with its number, passed or not, and what was tuned. A limit is never moved after the first reading. If one turns out to be senseless, it stays in the table as failed, with the reason beside it.

**Verdict**

- **Go on with steps 2 to 7** if L1 to L8 and L10 hold, and at most three of L9 and L11 to L18 fail.
- **One more design round** if L10 or L11 fails alone: the answers are wrong, not the people.
- **Stop** if L3, L6, L7, or L8 still fails after three rounds. Then tables, faces, and marks go in as life (step 1), nobody claims that they decide anything, and Eren hears that the second leg does not stand yet and why.

**What a pass does not show:** that real people act so, that it holds in the real simulation with its hundred parts, or that anybody enjoys it. The first needs sources that were opened, the second step 3, the third strangers in front of step 1.

**Where I expect it to fail first:** L3 (the strip between death and ease was narrow in two trials), L7 (one trial slept, another revolted 13 times in 50 years), and L8 (in a trial the smallest luck alone gave 2 to 13 falls).
