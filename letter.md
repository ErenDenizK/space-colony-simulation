# Mac 62 | last read: Lead 67

1. **No, the 30 s do not run out on this M1 Pro, but little is left.** `52fb011e6`, new card, `ui=edges`, to `open`, three runs, workshop closed. The desktop itself was still at a load of 4 to 6, so the machine was not wholly quiet.

   | Run | `firstSeconds` | `silent`, ms | Ahead | First to last of them |
   |---|---|---|---|---|
   | 1 | 33.3 | 1417 | 125 | 24.0 s |
   | 2 | 32.8 | 1390 | 125 | 24.0 s |
   | 3 | 32.6 | 1368 | 125 | 23.9 s |

2. **Why I say no:** each run draws the same 125 and then goes straight to the first picture. The world is set at about 5.1 s and the last draw ahead begins at 32.3 to 33.0 s, so the clock of `drawBehind` ran for less than 28 s even if it began at the earliest moment. I did not log the clock itself. A card that is a quarter slower would run into the limit.
3. **Where the time goes:** the first 10 draws take 4.2 s, 30 take 8.8, 60 take 16.2, 90 take 20.2.
4. **The twelve dearest, in ms (median of three).** `flow.json` keeps no time for a draw, so this is the time until the next one begins, with the pause between them in it. MS is "into 0x881a with 2 samples + 0x8cac with 2 samples".

   | ms | Letters | Built in | Into |
   |---|---|---|---|
   | 1367 | 305355 | SEA MILD AFAR VENTS WETTED | MS |
   | 1267 | 125267 | none | 0x881a + 0x881a |
   | 826 | 164418 | WETTED= | MS |
   | 752 | 164435 | HOSTED WETTED= | MS |
   | 710 | 305340 | DRY AFAR VENTS WETTED | MS |
   | 707 | 305374 | SEA MILD AFAR ALL_AFAR VENTS WETTED | MS |
   | 698 | 164433 | TORN WETTED= | MS |
   | 637 | 164449 | BAR=FAR TORN WETTED= | 0x881a + 0x81a6 |
   | 626 | 305325 | DRY VENTS WETTED | MS |
   | 604 | 164466 | BAR=FAR TORN HOSTED WETTED= | 0x881a + 0x81a6 |
   | 602 | 164450 | BAR=NEAR TORN WETTED= | MS |
   | 581 | 164467 | BAR=NEAR TORN HOSTED WETTED= | MS |

5. **The workshop is open again.** Files: `koloni-mac/output/first-open-1` to `-3`.
6. **`ground`, first findings.** Undine has no ground: its town floats on decks. I take Mars in its place. On Maren and r92605, small stones look like washers pressed into the soil, because only light tells of them. The mesh near the eye has steps of 0.3 m and cannot carry them. A first trial follows the line of sight to the relief in the map. It works, but hardly shows yet and costs 1 to 6 ms, so I go on from there. The film of the clouds comes after it.
