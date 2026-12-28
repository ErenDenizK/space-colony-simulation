# The second leg, seen from the person and the circle

The numbers marked **(trial)** come from a small program written for
this design (`mind-scratch/mind.js`, monthly steps, untuned). Everything about real crews and disasters is from memory and was not
checked against a source; each such place says "from memory".

## 1. The heart

**An event does not change people. What changes them is whom they hold responsible for it, and that follows whom they already like.**
The lamps at the lock fail and somebody dies. Those who are fond of Cato say it was the council. Those who are not say it was Cato.
Both heard the same facts. From then on they are two towns with one air plant. The next vote, the next leader, the next leak all
start there. So the system stores three kinds of things and derives the rest:

- **Leanings**: what kind of person one became by 25.
- **Marks**: what one has lived through, each with a weight and a name on it ("this was Cato", "this was the council", "this was nobody").
- **Ties**: whom one is warm or cold toward, and how much.

One loop: strain in the surroundings -> a matter that needs an answer -> wishes -> who decides -> an act that somebody
carries -> marks with names on them -> ties and trust move -> who sits with whom, who tells whom what -> the next strain.

## 2. What a person is

**Fixed at birth**
- birth date (age, and which years were the forming ones) and parents (whose child; born here or not)
- **skin**: how strongly things reach one, 0.2 to 1
- **ear**: how much one goes by one's friends, 0.1 to 0.9

Skin and ear are drawn for every person alike. They never depend on gender, name, or origin.

**Formed by 25, then nearly still: four leanings**, each a range from -1 to +1

| Leaning | one side | other side |
|---|---|---|
| share | by what each brings | by what each needs |
| hand | my own judgment | one hand decides, and we hold to it |
| dare | keep safe | take the risk |
| here | the old world still counts | this place comes first |

A child starts with a part of its parents' leanings and a larger part of its own, and moves toward the friends of age 10 to 25, but only toward
those not too far away (a gap under 0.6 on that leaning). After 25 **friends change what one does today, not who one is.**
This one rule is the cure for "everybody falls to the middle". When I let adults keep sliding toward their friends, the spread of
leanings fell from 0.42 to between 0.02 and 0.2 in most towns in 50 years: one opinion with 40 names. With the rule it stays near 0.35 **(trial)**.

**Changing**
- **reserve**, 0 to 1: sleep, food, rest, and company in one number. It falls with hunger, double shifts, crowding, and loss, and returns
  toward a level set by how many warm ties one has.
- **trade and years in it**: what one's hands know.
- **marks**, at most 6. A seventh pushes out the lightest.
- **ties**, at most 14, from -1 to +1. The five warmest are one's friends.

What one says one thinks today = leanings + sum of marks (weight x direction). **No attitude is stored without its reason.** Ask "why is Kell
against the council?" and the answer is a mark with a month on it. When the mark fades (half gone in about 5 years), the old Kell is back.

**How strongly an event reaches a person**

    weight = size x nearness x (0.4 + skin) x own factor x age factor x (1.5 - reserve) x 0.8

- nearness: was there; loves the one it struck (tie); lives in that corridor; only heard of it
- own factor: 0.7 to 1.3, fixed for this person and this kind of event. This is the little chance the owner asks for. It is drawn once, so the same
  person always takes a fire harder than hunger, and running it again gives the same person
- age factor: 1.6 from 12 to 25, 0.75 past 50 (forming years, from memory)
- reserve: the same blow lands almost three times as hard on somebody worn out (1.5 against 0.5). Bad years make people easier to hurt

**Which way it moves them** comes from who is held responsible, not from the event:

| held responsible | what it does |
|---|---|
| nobody, and help came | share up, dare down: people move together |
| nobody, and no help came | share down: "I look after mine" |
| a person | tie to that person falls; hand up: "somebody has to keep order" |
| those who decide | trust falls; hand down |
| (good things) somebody who made it happen | tie up, share up, here up |

Each listener weighs the candidates: *evidence - 0.7 x tie to that person*, *deferred repairs and orders - 0.7 x trust in the seat*, and
"nobody" as the floor. A push in the direction one already leans counts up to half more, against it up to half less. That is why one event drives two people
apart. Test: with ties in the formula, circles that share an accident named **different culprits in 19 of 100** cases, without ties in 1 of 100
**(trial, 346 and 390 events)**. From memory: after storms and floods people often draw together; after a disaster
with a human culprit they quarrel for years. The formula gives both from one line.

## 3. Bonds and circles

**Ties grow out of hours, not out of likeness.** Hours come from the shift list, the corridor, the household, and free time with those one likes.
Hours x (0.75 - 1.3 x distance of leanings - 0.4 x tiredness) moves the tie. Without hours it fades to nothing. So hours with somebody very unlike,
when both are tired, make an enemy; the same two in different corridors would be strangers. **The town's plan makes its friendships**, and a new corridor
is a political act that nobody meant as one.

**A circle is not a thing one joins.** Everybody sits where their five warmest sit. That gives groups of about 3 to 15, found anew every few months.
Its voice is the member the others are warmest toward. Nothing else is stored about a circle.

| Circles... | because |
|---|---|
| pull together | shared danger with nobody to blame; a feast somebody made; a wedding across |
| harden | free hours go only inward, ties across starve; in the end no one is left who hears the other side |
| split | two leanings inside are far apart and one event names two culprits; or the voice dies and nobody is second |
| make up | a shift that forces both to work; a child of both; the wronged one is made good; those who carried it die |

**Friendless people matter most.** Somebody with no warm tie recovers slowly, hears no warnings, and is easy to blame. Every town makes some.

## 4. How many minds become one act

Every matter has 3 to 5 answers. An answer speaks to leanings, lands on somebody, and has somebody who brings it.

    wish = what I lean to - what it loads on me and mine + tie to the one who brings it + ear x what my friends want
           - a mark from the last time this was tried

The rule is one record: **who counts, how much is enough, on what, until when, who can undo it.** Every form is a filling of it.

| Form | who counts | wears out by | falls when |
|---|---|---|---|
| everybody | all from 16 | slow; the same circle always loses | losers stop turning up, few decide |
| council | the voices of the largest circles | small circles have no voice | those without a voice are more than those with one |
| one person | the most looked-to; own wish, own friends, own tiredness | every mark lands on one name | enough of those needed for the work refuse |
| crafts | each trade one vote | care and children have no hands on a valve | the uncounted stop caring for the counted |
| elders | the five oldest | the forming years of the old were another world | the young outnumber them, or they die within a winter |
| emergency | one person, one matter, an end date | the matter does not end | the date passes; with a high "hand" they do not give it back |
| nobody | each trade does its own | works while strain is low | the first thing that needs two trades at once |

**What the losers do** follows from one number: *how much worse than my wish* minus (0.15 + half my trust in the seat + 0.2 x hand + 0.15 if I was
counted myself). Below 0: goes along. Then grumbles, drags (works at half), refuses. Refusing spreads through friends: each needs enough of their own
friends doing it. Being heard is worth something even to those who lose (from memory).

### 40, 35, 25: no average (trial, 100 grown people in 14 circles)

Water is short until new ice is reached. The starting points of the three answers were set so that wishes come out 40/35/25. All that follows is computed.

- **A, half water for all, ten weeks**: 40. **B, close the old quarter, its people move in with others**: 35. **C, send six to the ice now**: 25.
- Half water plus half a sortie is not a plan. Second wishes: of 25 for C, 14 go to B and 11 to A. "Could live with it": A 68, B 65, C 52.

| Who decides | Taken | Against | go along | grumble | drag | refuse |
|---|---|---|---|---|---|---|
| everybody, most votes | **A** | 60 | 23 | 17 | 11 | 9 |
| everybody, second round | **A**, 51 to 49 | 49 | not run | | | |
| council of 7 voices (3:3:1, larger circles break the tie) | **B** | 65 | 10 | 14 | 11 | 30 |
| one person, Quin, the most looked-to, who wants C | **C** | 75 | 8 | 17 | 6 | 44 |
| elders (4:1:0) | **A** | 60 | 12 | 21 | 11 | 16 |
| crafts (3:2:0) | **A** | 60 | 12 | 21 | 11 | 16 |

One town, one morning, the same hundred wishes: three different acts. The same answer A costs 9 refusals when everybody was counted and 16 when five elders
said it. **What the 60 do:** 23 carry their buckets. 17 do and say so at every table. 11 are late, forget, wash when nobody looks; the ten weeks
become twelve. 9 refuse, and 8 of them wanted C: they go to the ice by themselves at night (the counts are from the trial, these pictures are the design). If they bring ice, A's trust falls. If one does not come back, A's circles say
"they", C's circles say "you made us". Whichever comes true, it is a mark with a name on it, and it votes next time.

### How a form comes, wears, and falls

There is no crisis meter. Each person's trust in the seat = the marks naming it (for and against) + half the tie to the one who sits there. "Who decides?" becomes a
matter like any other when a third of the grown say openly that they have had enough. One says so when one's own anger plus the share of one's own friends who
say it is high enough. At a burial or a feast everybody sees everybody. The five answers are the forms; a form that failed me carries a mark against it, so
towns learn, and learn wrong. A fall is quiet or not by one fact: does the one at the top hold a trade nobody else holds?
**Coup**: a circle that runs the air changes the locks. It needs no soldiers, only hands: one trade, one circle, trust far below zero, and "hand" high.

## 5. Justice

**A wrong is a mark that names a person and that enough people hold.** No list of crimes. In an airtight town five kinds come up:
against the air (a door left, a leak hidden), against the share (taking), against the body, against the word (a false entry in the log), and against a person (everybody
stops speaking to them; the wrong nobody confesses to).

- **Who judges** is whoever decides. Friends of the accused are on the bench: in 40 people nobody is a stranger. The tie enters the wish openly.
- **What a sentence can be**: make it good by work; lose the key or the say for a time; never alone near a lock; move to another corridor; silence (nobody speaks to them);
  a closed room, which costs two guards, air, and food; the lock, which is death and is called by its name.
- **The one who knows the pump.** If the guilty hold the only hands for a trade, every sentence costs the town. They know it, and so does everybody. Two scales arise
  without anybody writing them.
- **Silence** is cheap to order and takes reserve every week, as hunger does; a slow sentence of death that nobody signed.
- **Feud**: a mark on both sides, no answer that both accept, and circles that do not touch. It goes on by blame: every accident names the other side.
- **Mercy** is an answer like others. It restores the guilty one's hands and reserve, and the wronged one gets a mark: "for him you had pity". Mercy without making good starts
  feuds; making good without mercy makes outcasts.

## 6. What is shared

Fairness is not a number of the town. Each person compares with those they see: friends, neighbors, workmates. Four things are compared: food, hours, dirty or
dangerous work, and the room (window, quiet, way to work). The measure is the own leaning "share": to one "the same" is fair, to another it is robbery.
So every split wrongs somebody. Trades with few hands get tired, make mistakes, and get powerful, all at once.

## 7. Children, generations, culture, joy

- **Those born here** have no mark of the old sky. "Here" is simply where they are. They vote from 16, and in about 30 years they are most. Nothing says what they will want;
  it depends on what happened when they were 12 to 25. A hunger in year 9 is a law in year 40.
- **Stories are told marks.** A parent's heaviest mark goes to a child at 0.6 of its weight, with the name on it. Children inherit culprits they never met.
  When the last witness dies, a name turns into a circle's name, then into "them".
- **Customs** are answers that were taken three times and hurt nobody. They cost no meeting. **A taboo** is a custom whose reason is dead: nobody sleeps in corridor two, and no
  one living knows that it once leaked. Some still save lives. Breaking one is a matter that splits by age.
- **Names** of the dead come back when the ties to them were warm.
- **Joy has causes too**: free hours, something over in the store, and one person who begins. A long table, a first harvest, a game between shifts, a birth, singing in the
  lock because it echoes. Joy gives reserve back, makes ties across circles that no meeting can make, and leaves a good mark with a name on it.
  Whoever makes the feast is looked to. Quite a few leaders will be people who cooked.

## 8. How it pushes back on the surroundings

The strongest line in the design: **a town dies at the handover.** Each plant is kept by people who follow each other on shift. If the one going off is cold toward the one coming on, the
word is not passed ("the seal hums again"). Wear rises faster, and nobody ordered it. From memory: handovers are a known weak spot in hospitals and plants.

- tired and unpracticed hands wear machines faster; dragging and refusing take hands from the field
- anger moves walls: a second table, a second kitchen, own doors, a new quarter dug by the young. Two kitchens use more water and more light
- circles choose fields, paths, and what gets repaired first: their own corridor

And the other way: dust takes light, light takes harvest, hunger takes reserve, low reserve makes every mark heavier. The planet does not decide what the town becomes. It decides how
often the town is asked.

## 9. Twenty-four events

Brought by a state, not drawn from a deck. The planet's own laws give the strain; chance gives only the day and who stood there.

| # | Event | What brings it | Answers | What cannot be had back |
|---|---|---|---|---|
| 1 | A plant stops | wear, tired hands, a word not passed | mend it running / empty a corridor / double shifts | a life / a home / the reserve of all |
| 2 | Water runs short | use above what the ice gives | half for all / close a quarter / go for ice now | trust / a neighborhood / six people at risk |
| 3 | Food runs short | dust, blight, few hands in the field | same for all / more for field hands / plant the seed store / ask the old world | field hands' strength / the weak / the seed / pride, and nine months |
| 4 | Blight | bad water, one crop on all beds | burn it all / wall off a part / eat it and hope | the variety / the ones inside / health |
| 5 | Sickness | crowding, low reserve, a newcomer | close the doors / nurse together / work on and say nothing | the closed-in / the nurses / the word of those who hid it |
| 6 | Too few rooms | births, a ship | draw lots / longest here first / dig / fewer births | privacy / the young / a season's hands / children not born |
| 7 | Dust for months | the planet's year | cut light / cut heat / cut the plan | mood / the old / the future |
| 8 | Food is taken | hunger, "by what each brings", little fear of the seat | make good / lose key and say / silence / look away | the wronged one's peace / a worker / a person / the rule |
| 9 | A mistake that kills | a word not passed | name the one / name the order / name nobody and change the handover | a person / the seat / the wish for a culprit |
| 10 | A false entry in the log | fear of being blamed | punish / forgive those who tell / two people for each entry | later honesty / justice for the hurt / hours forever |
| 11 | One trade refuses | few hands, long hours, need of them | give more / rotate / force them / train others | equality / quality for two years / the tie to them / a year |
| 12 | One is shut out | cold ties from many sides | one takes them in / other corridor / leave it | that one's own friends / the old quarter / the person |
| 13 | A feud | two marks, two culprits, no ties across | a third judges / part the quarters / a shared shift / wait | one side's trust / one town / somebody's safety / a generation |
| 14 | Somebody strikes somebody | low reserve, cold tie, the same shift | closed room / make good / part them / the circle settles it | two guards / the hurt one's calm / a good crew / open justice |
| 15 | A leader refuses to go | "hand" high, an end date passes | give way / stop work / take the keys | the rule / a harvest / the idea that keys are safe |
| 16 | The most looked-to person dies | age, an accident | name a follower / leave the chair empty / a feast in the name | the second in line / quick answers / the quarrel one owed |
| 17 | A ship brings strangers | the orbit, an earlier plea | spread them out / a corridor of their own / turn it away | the old circles / one town / those people |
| 18 | The old world wants something back | debt, "here" low or high | pay / lie / refuse | food / honesty toward one's own / help next time |
| 19 | A child wants to go outside | 12 to 16, "dare" high, a story | take it along / forbid / a test for all | calm / the child's trust / the ones who fail |
| 20 | The first born here have a say | sixteen years | same say / say after a proof / a council of their own | the elders' majority / their patience / one voice |
| 21 | A birth not planned for | a pair, short stores | feast / fewer births from now on / share the load by lot | caution / others' children / goodwill of the childless |
| 22 | Plenty | good harvest, few to feed | the long table / store it / short shifts | the store / the evening / the lead over wear |
| 23 | A taboo is broken | those who never knew the reason | keep it / open the corridor / tell the story again | a room / the old ones' peace / the culprit's rest |
| 24 | A trade is down to one | death, nobody trained | learn from them now / write it down / ask the old world | their last quiet years / what hands know / independence |

## 10. One year of a town of 40 (trial: world 7, people 78, fourth year)

Nothing below was written by hand; I only tell what the run gave. A council of circle voices decides. The largest circles are Dara's (9), Pell's (5), and Faro's (5).
Food is plentiful. The three plants are worn (0.93, 0.85, 0.72; at 1 a plant stops).

**Fenn**, 26, works crew: by need (0.81), by nobody's order (-1.00), takes risks (0.87). His crew and his corridor lean the other way, and for four years they have shared shifts and hallway. He is cold to Nilo -0.98, Jun -0.90,
Quin -0.88, Hugo -0.79; Cato is cold to him, -0.61. His warmest tie in the whole town is Gara at 0.06. **Cato**, 54, same crew, liked: Quin 0.68, Jun 0.36.

| Month | What happens | Trust gone / say so, in 100 |
|---|---|---|
| 1 to 5 | Quiet. Wear falls a little. | 34 / 13 |
| 6 | Dara's circle and Pell's no longer sit together, nor Dara's and Faro's. No quarrel: at least four ties across fell below -0.35. | 34 / 13 |
| 7 | Rooms run short. Lots 11, **longest here first 19**, dig 8. The council takes the 19. Of the 19 others 13 refuse. Everybody keeps a small mark against it. | 61 / 29 |
| 9 | Wear on the lamps and doors reaches 0.99. | 58 / 29 |
| 10 | **They stop. Cato noticed on his shift and did not tell Fenn.** Mend it running 27, empty a corridor 10, double shifts 1. The council says 5 to 1: mend it running. Ines, 35, dies there. | |
| 10 | Who did it? 20 people carry a mark naming **Cato**. Two name **the council**: Kell, 9, who is fond of Cato, and Moss, 10. Nobody can name the silence between the two; the trial has no word for it, and towns rarely do. | |
| 10 | There is still plenty, and the council votes to store it. 18 had wanted short shifts, 8 a long table. 16 refuse. | |
| 10 | At the burial everybody sees everybody. | 70 / 51 |
| 10 | Who shall decide? **Everybody 10**, one person, Pell 9, elders 8, crafts 7, council 3. The new rule stands on 10 of 37. Two votes more and Pell rules alone. | 0 / 0 |
| 12 | Blight, from the bad water. A child was born since, so they are 40 again. | |

**What came after.** Fenn and Cato were never spoken to about it. Thirty-one months after Ines died **the same lamps stopped again. This time Fenn did not tell Hugo.** Five years after her death
five people still hold it against Cato, and Kell, now 14, still holds it against a council that no longer exists. In the ninth year, after four and a half years of everybody deciding, the elders win: 10 against 9, 9, and 9.
**The other face, from another people on the same planet:** hunger, and Dara decides alone. She asks the old world for help while the lamps are mended running. 33 or 34 lay it on her.
Four say nobody could help it: Nilo, Wim, Brin, and Dara. All four sit in her circle, though not all of her circle spares her. A month later she is brought down.

## 11. What the visitor sees

1. **The evening tables.** Who sits with whom is the whole of politics, and it needs no words. Tables drift apart over days. One evening there are two rooms with light.
2. **They stand.** Nobody raises hands. For a matter people walk to the one who brings the answer they want: 40 here, 35 there, 25 by the lock. One sees who hesitates, who stands
   alone, and who stayed at home with the lamp on.
3. **The one who eats alone.** Click on somebody: first a face, a place, and who is near. Then at most three sentences, each a mark: "Ines died at the lamps. She says it was the council."
4. **The handover at the plant**: two people pass each other. They stop and talk, or they do not. The visitor learns to watch that.
5. **On coming back**: one chain, run backward from the biggest change. "Two kitchens. Because nobody from Dara's circle eats with Pell's. Since Ines. Because Cato did not tell
   Fenn." Every link exists, since every mark has a name and a month.
**The experiment the visitor can run:** same planet, same luck, other people. **(trial, 50 years, 40 grown and children to start)** 30 different peoples on one planet ended between 12 and 91 people (middle 52).
One people under 30 different lucks: 22 to 84 (middle 56). In this test, who they are counts for about as much as luck. Luck should count for less. Every draw is keyed to person and kind of event, so changing one thing does not reshuffle the rest.

## 12. The cut: the fewest quantities

| **per person** | |
|---|---|
| fixed | birth date, parents, skin, ear |
| formed by 25 | share, hand, dare, here |
| moving | reserve; trade and years; up to 6 marks (event, month, weight, name); up to 14 ties (whom, how warm) |
| **per town** | |
| who decides | one record: who counts, how much is enough, until when |
| customs | a list of answers no longer asked about, with the month each began |

Stores, wear, rooms, and light belong to the first leg. **Everything else is derived and must not be stored:** trust, anger, circles, voices, leaders, fairness, crime, feuds, generations,
stories, reputation, "the community's consciousness". The last is not a number: it is where people stand when they are asked.

**Does it fit the time limit?** The heaviest part (1,000 people x 14 ties x 5,200 weeks) took 1.3 seconds in one process with flat arrays. The trial itself is written carelessly, with maps and lists, and
took 41 to 52 seconds for 100 years and up to 1,000 people. So the limit can be met, but only if ties are flat arrays from the first day. That whole version has not been written.

## 13. Where it is weak

1. **Hidden verdict.** Whatever form a town starts with, 18 to 22 of 30 end after 50 years with one person on top **(trial)**. I did not intend it, and it is not a finding about people. It
   comes from my numbers: the answer "one person" collects both a leaning and the warmth for a name; the others have only a leaning. It must be found and balanced, or the simulation preaches.
2. **Knife edge.** Raising the planet's wear by a third turned five of six towns that grew into five of six that nearly died out. Between thriving and dying there is too little of the long, tough middle that
   real settlements have. The missing brake is probably that people in need drop everything else.
3. **Falls too often**: about 13 in 50 years. Real small groups grumble longer. Anger needs a cost for the one who speaks first.
4. **Too many cold ties.** By the fourth year some circles are held together by whom they dislike. People avoid each other more than this; the shift list should bend first.
5. **The burial scene is not proven.** I expected hidden anger to break out when everybody sees everybody. In the story above it does. On average, taking the gathering out changed nothing (12.9 falls with, 13.9 without).
6. **Skin hardly matters to towns** (52 against 51 alive in the middle, the same falls). It matters to who a person is, and the owner asked for it, so it stays. It must not be sold as a cause of history.
7. **Not tried at all**: refusing trades, coups, powers with an end date, all sentences but four, taboos, strangers by ship, second kitchens. They are designed to follow from the same quantities. That is a claim, not a result.
8. **All psychology here is from memory**: drawing together after disasters, quarrels after human-made ones, forming years, being heard, silence as harm. A second pair of eyes should check it before anything is told to visitors as true.

**First to drop** if there is too much: the special counting at gatherings (point 5). Keep the burial as a picture, drop it as a cause. **Next**: skin as a separate number, folded into the own factor.
**Never drop**: the name on the mark. Trust is made of marks, so without them no rule ever fell in 30 towns, and nobody could say why anything happened.
