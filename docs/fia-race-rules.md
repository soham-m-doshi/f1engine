# F1 race rules, as they matter for this app

A working summary of the **2026 FIA Formula 1 Sporting Regulations (Section B, Issue 07, 25 June 2026)**, written in our own words with article numbers so we can check the source. Official text: [fia.com Section B Issue 07 (PDF)](https://api.fia.com/system/files/documents/fia_2026_f1_regulations_-_section_b_sporting_-_iss_07_-_2026-06-25.pdf). Later issues may exist; the FIA lists them at [fia.com/regulation/category/110](https://www.fia.com/regulation/category/110).

Anything marked *(not from Section B)* comes from general knowledge and should be checked before we rely on it.

## Race distance, time limit and classification

- **Distance (B2.5.2):** the fewest whole laps that exceed 305 km (Monaco: 260 km). Sepang 2026 was scheduled for 55 laps.
- **Formation laps behind the Safety Car (B2.5.2a, B5.10.7):** the race is shortened by *the number of laps run behind the Safety Car, minus one*. Those laps count against the race distance. That is why the Sepang replay starts on **lap 3**.
- **Extra formation lap (B5.9.5) or aborted start (B5.8.3):** each one shortens the race by one lap.
- **Time limit (B2.5.3):** two hours from the start signal; the leader gets the chequered flag at the end of the lap after time runs out. A red-flag suspension is added to the two hours, up to three hours total.
- **Classification (B2.5.5):** order by laps completed, then by order across the Line. A car that completed less than **90% of the winner's laps** (rounded down) is not classified.
- **Finish (B5.16):** chequered flag when the leader completes the distance. If it's shown early, the result is taken from when the leader last crossed the Line before it; if late, from when it should have been shown.
- **Points** *(not from Section B; in Section A)*: 25-18-15-12-10-8-6-4-2-1 for the top ten; reduced scales apply if a race is shortened, and no points below two laps.

## Start procedure

- **Countdown (B5.5):** signals at 10 min, 5 min, 3 min, 1 min and 15 s before the formation lap. Wheels must be on by 5 min; engines start at 1 min; everyone off the grid by 15 s.
- **Formation lap (B5.6):** green lights on the gantry; cars leave in grid order, pole first. No overtaking except to regain your slot after being delayed; a car that can't regain it before the first safety car line must start from the pit lane.
- **The lights (B5.7.2):** cars stop in their grid slots; the five red lights come on **one second apart**; the start is when **all lights go out**, after a delay chosen by the starter. *(This is what the app's starting lights show.)*
- **False start (B5.11):** cars must be stationary from the third red light until lights out. Penalty from 5 s up to stop-and-go.
- **Stalled car (B5.7.1):** driver raises hands, marshals show yellows and push the car to the pit lane inner lane; it can then start from the pit lane.
- **Delayed start (B5.4):** orange gantry lights, "DELAYED START"; the procedure restarts at the 10-minute signal.
- **Aborted start (B5.8):** orange lights, "ABORTED START"; cars stay put; restart from the 10-minute signal; whoever caused it starts from the pit lane.
- **Extra formation lap (B5.9):** orange lights, then green two seconds later; another formation lap; race one lap shorter.

### Starting from the pit lane (B5.3, B5.6.1, B5.7.3)

- Pit-lane starters **line up in the fast lane at the pit exit**, in grid order (anyone arriving after the 5-minute signal goes behind).
- They join the formation lap only after the whole field has passed the pit exit, and must come back into the pit lane at the end of it.
- At the start they **wait in a line at the pit exit**. The pit exit opens once **every car on track has passed the end of the pit lane** after the start; then they're released in order.
- *For the app:* their wait is **not a pit stop**, so no stop timer and no "pit stop" notification; show them as pit-lane starters.

### Formation laps behind the Safety Car, and how Sepang 2026 started (B5.10)

- If the track isn't fit to start, the formation lap(s) run behind the Safety Car (orange lights; wet tyres can be made mandatory). Cars follow in grid order, at most 10 car lengths apart (20 in low visibility).
- When conditions allow, race control sends **"STANDING START"**, light panels show **"SS"**, the pit exit closes and the Safety Car turns its lights off and pits at the end of the lap. Cars then line up on the grid and do a normal light sequence (B5.10.8). Alternatively **"ROLLING START"** ("RS"): the race starts when the leader crosses the Line after the Safety Car has peeled off (B5.10.9).
- **Sepang 2026 matches this:** race control posted "SAFETY CAR LIGHTS ON" (2:21), the formation laps began behind the Safety Car ("RACE START" at 2:26), then "STANDING START" (2:29); the field lined up and the lights went out at 2:32:31. The two laps behind the Safety Car became laps 1–2, and the race started on lap 3.
- **Suspended starting procedure (B5.14.1):** if conditions get worse during those laps, red flags; everyone into the pit lane in a line at the pit exit; then the resumption procedure.

## Safety Car, Virtual Safety Car and red flags

- **Virtual Safety Car (B5.12):** "VSC DEPLOYED", panels show "VSC". Everyone slows to above a minimum time in every marshalling sector; no overtaking (pit lane exceptions). Pitting only to change tyres. **"VSC ENDING"**, then 10–15 s later the panels go green and racing resumes. VSC laps count.
- **Safety Car (B5.13):** "SAFETY CAR DEPLOYED", panels "SC", waved yellows everywhere. Cars queue behind it within 10 car lengths; no overtaking until the Line after the Safety Car enters the pit entry (exceptions: waved past by its green light, entering/leaving the pits, a car with an obvious problem). Pitting only to change tyres. **"LAPPED CARS MAY NOW OVERTAKE"** lets lapped cars unlap themselves; the Safety Car comes in at the end of the following lap. **"SAFETY CAR IN THIS LAP"**: its lights go out, the leader sets the pace, green at the Line. SC laps count. If it's out on the last lap, the race finishes behind it (B5.13.8).
- **Red flag / suspension (B5.14.2):** "RED FLAG – RACE SUSPENDED"; no overtaking; everyone slowly into the pit lane, lining up at the pit exit in arrival order. The clock keeps running (the suspension is added to the time limit). If the race can't resume, results are taken at the end of the **second-to-last lap before** the red flag.
- **Resumption (B5.15):** order taken from the last point all positions were known; 10-minute countdown; Safety Car leads them out; lapped cars may unlap; then a **standing start** (on the grid, normal lights) or **rolling start**.

## Flags and track limits (B1.8)

- **Single waved yellow:** slow down, be ready to change direction (brake earlier / visibly slower in that marshalling sector).
- **Double waved yellow:** slow significantly, be ready to stop; no meaningful lap time. Under SC/VSC, also stay above the minimum time.
- Flags are shown per **marshalling sector** (between light panels); race control names them "TRACK SECTOR n". These are *not* the three timing sectors.
- **Track limits (B1.8.6):** a car has left the track if no part of it is touching the track; white lines count as track, **kerbs don't**. Leaving the track is allowed if you rejoin safely without a lasting advantage; lap times set while off are deleted (the "TIME … DELETED – TRACK LIMITS" messages).
- **Damaged or failing car (B1.8.7):** must leave the track as soon as it's safe. **Abandoned car (B1.8.9):** counts as withdrawn (except during a red flag).

## Pit lane (B1.6)

- **Speed limit 80 km/h** (the Race Director can change it). Speeding in a race: 5 s up to stop-and-go.
- **Unsafe release:** stop-and-go in a race.
- Cars may not reverse in the pit lane under their own power.
- Pit exit has a red/green light; a blue light/flag warns of traffic.

## Penalties (B1.9)

- **5-second / 10-second penalty:** stop in the pit box for 5/10 s at the next stop before work starts; if the driver never stops again, the time is added to their race time.
- **Drive-through:** drive down the pit lane without stopping, within two crossings of the Line after notification.
- **Stop-and-go:** stop 10 s, no work allowed, within two crossings of the Line.
- Drive-through / stop-and-go given in the **last three laps**, or any penalty **after the race**, becomes added time: 5 s, 10 s, **20 s** (drive-through), **30 s** (stop-and-go).
- Can't serve a drive-through or stop-and-go under SC/VSC (laps behind them don't count toward the two).
- Also: reprimands (five, four of them for driving, gives a 10-place grid penalty), grid drops, disqualification.
- Stewards only penalise a driver who was "wholly or predominantly to blame" (B1.9.3). "NOTED", "UNDER INVESTIGATION", "NO FURTHER INVESTIGATION" are the stages race control reports.

## Tyres (B6)

- Each weekend: three dry compounds (Soft, Medium, Hard), plus Intermediate and Wet (B6.1.1). Typical allocation per driver: 2 Hard, 3 Medium, 8 Soft, 5 Inter, 2 Wet (B6.2.4).
- **Race rule (B6.3.6):** unless a driver uses intermediates or wets during the race, they must use **at least two different dry compounds**, one of them a "mandatory" compound named before the weekend. *(Relevant to the Strategy tab: in a wet race like Sepang, the two-compound rule falls away.)*
- Formation laps or a resumption behind the Safety Car may be declared wet-tyres-only (B6.3.7).

## Overtake Mode (B7.2) — 2026's replacement for DRS

- **What it is:** extra electric deployment at high speed (and extra energy recovery) for a car close behind another. Not a rear-wing flap.
- **Eligibility (B7.2.3):** a car that crosses the **Detection Line** less than the **Detection Gap** behind another car gets Overtake activated at the **Activation Line**. The gap and line positions are set by the FIA per circuit (widely reported as one second).
- **When it's disabled (B7.2.2):** at the start and after a resumption, until the leader first crosses the Detection Line; **whenever the Safety Car is out**, until every car has crossed the Line after it comes in; in **Low Grip Conditions** (declared by the Race Director: "LOW GRIP CONDITIONS", B1.5.12); or whenever the Race Director disables it.
- **Sepang 2026:** race control posted "LOW GRIP CONDITIONS" and "OVERTAKE DISABLED" before the start, so Overtake was probably **off** for the laps we replay. *For the app:* the white "within 1.0 s" interval should only light up while Overtake is actually enabled.

## What this means for the app (running list)

- Pit-lane starters: no stop timer; they wait at the pit exit and are released after the field passes (done 2026-10-12).
- Lap counter counts formation laps behind the Safety Car (done: Sepang starts on lap 3).
- Overtake Mode highlight should follow the enabled/disabled state from race control messages (to do).
- Show "STANDING START" / "ROLLING START" / "SAFETY CAR IN THIS LAP" / "VSC ENDING" / "LAPPED CARS MAY NOW OVERTAKE" style messages in the status box or feed (to do).
- Strategy tab rules to model: two-compound rule (dry races only), pitting only for tyres under SC/VSC, penalty types and how they're served, red-flag free tyre changes (to do).
