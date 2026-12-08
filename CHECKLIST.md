# Things to check in the app

Run `npm run dev`, then use each item's link: it opens that race at that moment on the race clock.
Tick a box when it looks right; if something looks wrong, tell Claude what you did and what you saw.

## Sepang (round 16)

- [ ] **Bottas's pit box:** [open at 16:00](http://localhost:5173/?round=16&t=16:00) drag the timeline past 15:40. Bottas is gone from the track and sits greyed out in a box beside the pit lane (top of the main straight). Click the box: a card shows DNF, his lap, and what race control said. **Jump to the incident** takes you back to where he stopped.
- [ ] **Full race and Overtake Mode:** [open at 26:15](http://localhost:5173/?round=16&t=26:15) around lap 16 the intervals turn white and "Overtake enabled" appears. At the end: chequered flag, Verstappen, Antonelli, Hamilton.

## Miami (round 4)

- [ ] **Hadjar:** [open at 7:30](http://localhost:5173/?round=4&t=7:30) cars move smoothly with no stutter. At about 7:40 Hadjar crashes, then stays greyed out on the right-hand curve until he's cleared, and is then shown in his pit box.
- [ ] **Sector 2 yellow at 10:27:** [open at 10:27](http://localhost:5173/?round=4&t=10:27) sector 2 is yellow because of Hadjar's crash, and you can see his car there.
- [ ] **Safety Car:** [open at 8:11](http://localhost:5173/?round=4&t=8:11) while the Safety Car is out (about 8:00 to 21:00), Race control doesn't fill up with "Slow under yellow".

## Suzuka (round 3)

- [ ] **Bridge:** [open at 5:00](http://localhost:5173/?round=3&t=5:00) cars passing under the crossover turn faintly grey, then back to full colour.
- [ ] **Sector labels:** [open at 0:30](http://localhost:5173/?round=3&t=0:30) none of the three "SECTOR" labels sits on the track.
- [ ] **Starting grid:** [open at 0:00](http://localhost:5173/?round=3&t=0:00) click **Starting grid**. Every car has its team logo on the engine cover.

## Shanghai (round 2)

- [ ] **Finish line:** [open at 0:30](http://localhost:5173/?round=2&t=0:30) the checkered line is on the main straight, away from the grid boxes.
- [ ] **Tower:** [open at 16:00](http://localhost:5173/?round=2&t=16:00) the order looks right through the race (nobody a lap ahead who shouldn't be).

## Budapest (round 11)

- [ ] **Smooth cars:** [open at 10:00](http://localhost:5173/?round=11&t=10:00) no car jumps half a lap and back, and there are no "Stopped on track" reports for cars that are clearly driving.

## Baku (round 15)

- [ ] **Collision rings:** [open at 67:44](http://localhost:5173/?round=15&t=67:44) drag to about 67:44 and click Norris's "Stopped on track" in Race control. Norris, Gasly and Colapinto all get a dashed ring.
- [ ] **Collision card:** [open at 80:00](http://localhost:5173/?round=15&t=80:00) later in the race, click Norris's pit box. The card says it was likely a collision with Gasly and Colapinto.

## Zandvoort (round 12)

- [ ] **Red flag:** [open at 0:00](http://localhost:5173/?round=12&t=0:00) the replay starts at the real start. After lap 2 the red flag comes out and the cars wait in the pit lane, then the race restarts.

## Any race

- [ ] **Pit stops:** [open at 54:00](http://localhost:5173/?round=16&t=54:00) Race control and the Pit lane panel show stop times only, never lane time. The Pit lane panel sits above Race control.
- [ ] **Tower width:** [open at 30:00](http://localhost:5173/?round=16&t=30:00) switching between the Order, Tyres, Interval and Gap tabs never changes the tower's width or moves the map.
- [ ] **Race control notice about two cars:** [open at 5:20](http://localhost:5173/?round=4&t=5:20) clicking a notice like "Incident involving cars 43 (COL) and 44 (HAM)" rings both cars.
- [ ] **Fantasy tab:** [open at 100:44](http://localhost:5173/?round=16&t=100:44) open **Results**, then the **Fantasy** tab. The Driver of the Day has +10 in their row, and a **Constructors** section below the drivers lists every team with its Q2/Q3 bonus and pit stop points (marked "est." where the time is estimated).
