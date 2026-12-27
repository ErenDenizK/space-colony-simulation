# What a command of the visitor changes

Measured on 2026-12-26 on `c1d9211` with `node tools/commands.ts --only mars,venus,titan,trappist-1e --seeds 24 --year 20 --years 100`. Each row compares the same colony with and without one command in year 20, up to year 100.

`alive` counts the colonies that live at year 100, without and with the command. `lived` is the median change of the years that all people together have lived since the command. `more` and `less` count the pairs that differ by over 2%. `p` is a sign test over them.

- **Strong:** ending the ships kills nearly every colony that would have lived on Mars, Venus and Titan. An outbreak costs lived years on all four worlds, and most on TRAPPIST-1e, where 11 instead of 21 colonies live. A ship with people adds lived years on TRAPPIST-1e in all 24 pairs, but the people it brings are counted in them.
- **Weaker:** spare parts help on Mars and Venus, reactors on Mars, people on Venus. Losing a ship hurts on Mars and Titan, not measurably on Venus.
- **Not measurable with this number of seeds:** breaking or renewing one machine, a torn wall, a strike, a quake, a flare, a storm. On TRAPPIST-1e nearly all of these pairs stay within 2%.
- **Limits:** one year for the command, at most 24 seeds, four worlds. With this many rows about three would fall below p = 0.05 by luck, so read the values near 0.02 to 0.04 as hints. A command also changes the later luck of a run: one to three colonies more or less mean little.

```
mars         break-machine greenhouse       pairs  22  alive 17 -> 16  lived -0.0%  more 2 less 8  p 0.109
mars         break-machine water-plant      pairs  22  alive 17 -> 19  lived +0.0%  more 6 less 4  p 0.754
mars         break-machine workshop         pairs  22  alive 17 -> 17  lived +0.0%  more 6 less 5  p 1.000
mars         end-ships                      pairs  21  alive 17 -> 1  lived -94.2%  more 0 less 21  p 0.000
mars         lose-ship                      pairs  21  alive 17 -> 14  lived -10.5%  more 4 less 15  p 0.019
mars         renew greenhouse               pairs  22  alive 17 -> 17  lived +1.8%  more 9 less 7  p 0.804
mars         renew water-plant              pairs  22  alive 17 -> 16  lived +0.0%  more 6 less 6  p 1.000
mars         renew workshop                 pairs  22  alive 17 -> 16  lived -0.7%  more 4 less 10  p 0.180
mars         send-ship people               pairs  22  alive 17 -> 17  lived +4.8%  more 14 less 7  p 0.189
mars         send-ship reactors             pairs  22  alive 17 -> 18  lived +3.4%  more 15 less 4  p 0.019
mars         send-ship spares               pairs  22  alive 17 -> 19  lived +5.7%  more 16 less 3  p 0.004
mars         shake-ground                   pairs  22  alive 17 -> 18  lived +0.9%  more 9 less 8  p 1.000
mars         start-flare                    pairs  22  alive 17 -> 17  lived -0.3%  more 7 less 6  p 1.000
mars         start-outbreak                 pairs  21  alive 16 -> 13  lived -12.0%  more 2 less 17  p 0.001
mars         start-storm                    pairs  20  alive 15 -> 15  lived +4.1%  more 12 less 8  p 0.503
mars         strike greenhouse              pairs  22  alive 17 -> 18  lived +0.7%  more 9 less 9  p 1.000
mars         strike house                   pairs  22  alive 17 -> 18  lived -1.0%  more 7 less 11  p 0.481
mars         strike water-plant             pairs  22  alive 17 -> 17  lived -1.4%  more 6 less 10  p 0.454
mars         strike workshop                pairs  22  alive 17 -> 16  lived +0.6%  more 10 less 7  p 0.629
mars         tear-wall greenhouse           pairs  22  alive 17 -> 16  lived -0.0%  more 2 less 8  p 0.109
mars         tear-wall house                pairs  22  alive 17 -> 19  lived +0.2%  more 5 less 6  p 1.000
mars         tear-wall workshop             pairs  22  alive 17 -> 17  lived +0.0%  more 6 less 5  p 1.000
titan        break-machine greenhouse       pairs  23  alive 12 -> 12  lived -0.0%  more 2 less 3  p 1.000
titan        break-machine water-plant      pairs  23  alive 12 -> 12  lived -0.0%  more 1 less 4  p 0.375
titan        break-machine workshop         pairs  23  alive 12 -> 12  lived +0.0%  more 2 less 4  p 0.688
titan        end-ships                      pairs  22  alive 12 -> 0  lived -95.1%  more 1 less 20  p 0.000
titan        lose-ship                      pairs  22  alive 12 -> 14  lived -7.6%  more 5 less 15  p 0.041
titan        renew greenhouse               pairs  23  alive 12 -> 12  lived +0.0%  more 3 less 4  p 1.000
titan        renew water-plant              pairs  23  alive 12 -> 12  lived +0.0%  more 4 less 3  p 1.000
titan        renew workshop                 pairs  23  alive 12 -> 14  lived +0.0%  more 6 less 5  p 1.000
titan        send-ship people               pairs  23  alive 12 -> 13  lived +3.4%  more 12 less 7  p 0.359
titan        send-ship reactors             pairs  23  alive 12 -> 12  lived +0.0%  more 8 less 8  p 1.000
titan        send-ship spares               pairs  23  alive 12 -> 14  lived +2.5%  more 12 less 6  p 0.238
titan        shake-ground                   pairs  23  alive 12 -> 12  lived +0.0%  more 6 less 6  p 1.000
titan        start-outbreak                 pairs  23  alive 12 -> 12  lived -12.3%  more 4 less 18  p 0.004
trappist-1e  break-machine greenhouse       pairs  24  alive 21 -> 21  lived +0.0%  more 0 less 1  p 1.000
trappist-1e  break-machine water-plant      pairs  24  alive 21 -> 21  lived +0.0%  more 0 less 0  p 1.000
trappist-1e  break-machine workshop         pairs  24  alive 21 -> 21  lived +0.0%  more 0 less 2  p 0.500
trappist-1e  renew greenhouse               pairs  24  alive 21 -> 21  lived +0.0%  more 1 less 1  p 1.000
trappist-1e  renew water-plant              pairs  24  alive 21 -> 21  lived +0.0%  more 0 less 2  p 0.500
trappist-1e  renew workshop                 pairs  24  alive 21 -> 21  lived +0.0%  more 1 less 1  p 1.000
trappist-1e  send-ship people               pairs  24  alive 21 -> 23  lived +33.0%  more 24 less 0  p 0.000
trappist-1e  send-ship reactors             pairs  24  alive 21 -> 21  lived +0.0%  more 1 less 0  p 1.000
trappist-1e  send-ship spares               pairs  24  alive 21 -> 20  lived +0.0%  more 4 less 2  p 0.688
trappist-1e  shake-ground                   pairs  24  alive 21 -> 21  lived +0.0%  more 1 less 1  p 1.000
trappist-1e  start-flare                    pairs  24  alive 21 -> 21  lived +0.0%  more 0 less 1  p 1.000
trappist-1e  start-outbreak                 pairs  24  alive 21 -> 11  lived -39.4%  more 3 less 20  p 0.000
trappist-1e  start-storm                    pairs  23  alive 20 -> 20  lived +0.0%  more 1 less 0  p 1.000
venus        break-machine greenhouse       pairs  19  alive 15 -> 13  lived +0.0%  more 2 less 5  p 0.453
venus        break-machine water-plant      pairs  19  alive 15 -> 14  lived +0.0%  more 4 less 2  p 0.688
venus        break-machine workshop         pairs  19  alive 15 -> 16  lived +0.0%  more 4 less 4  p 1.000
venus        end-ships                      pairs  18  alive 15 -> 0  lived -95.2%  more 1 less 17  p 0.000
venus        lose-ship                      pairs  18  alive 15 -> 16  lived +0.0%  more 4 less 5  p 1.000
venus        renew greenhouse               pairs  19  alive 15 -> 14  lived +1.0%  more 7 less 4  p 0.549
venus        renew water-plant              pairs  19  alive 15 -> 13  lived -0.4%  more 8 less 6  p 0.791
venus        renew workshop                 pairs  19  alive 15 -> 15  lived -2.5%  more 4 less 10  p 0.180
venus        send-ship people               pairs  19  alive 15 -> 18  lived +5.2%  more 12 less 2  p 0.013
venus        send-ship reactors             pairs  19  alive 15 -> 14  lived +0.0%  more 5 less 3  p 0.727
venus        send-ship spares               pairs  19  alive 15 -> 15  lived +5.1%  more 14 less 3  p 0.013
venus        start-flare                    pairs  19  alive 15 -> 14  lived +0.0%  more 5 less 3  p 0.727
venus        start-outbreak                 pairs  19  alive 15 -> 12  lived -6.8%  more 2 less 13  p 0.007
venus        start-storm                    pairs  17  alive 13 -> 12  lived -0.1%  more 3 less 4  p 1.000
venus        tear-wall greenhouse           pairs  19  alive 15 -> 13  lived +0.0%  more 2 less 5  p 0.453
venus        tear-wall house                pairs  19  alive 15 -> 15  lived +0.0%  more 4 less 5  p 1.000
venus        tear-wall workshop             pairs  19  alive 15 -> 16  lived +0.0%  more 4 less 4  p 1.000
mars: 2 colonies were gone before that day
venus: 5 colonies were gone before that day
titan: 1 colonies were gone before that day
```
