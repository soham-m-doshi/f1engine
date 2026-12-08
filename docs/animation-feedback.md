# Animation feedback log

Soham's feedback on `previews/animations.html`, with the plan for each item. Newest round first.
**Rule (Soham, 2026-11-17): record and plan only; no work on this feedback starts until `docs/design-standards.md` is approved.** Every fix below must then follow that document.

Status of the 2026-11-16 round: the edits were made by an agent that was stopped mid-way; they sit uncommitted in `previews/animations.html` and are unchecked. Review them first (see the first step below).

## Round tyres (2026-11-29), tried on demo 31 only

Soham (verbatim): "Animator, can we get some curves, like round tyres?"

Built in `previews/animations.html`, checked in the browser at desktop and phone width with no console errors. Soham still needs to look at it.

- **How it works:** a tyre stays a box for the draw order but is drawn as a solid cylinder inside it. A cylinder fits inside its box, so a box's place in front of or behind the body is also the cylinder's, from every angle. Checked by eye at 8 headings, including a dark car with the grey rim.
- **Look:** the tread is cut into 40 narrow strips, each shaded like a box face turned the same way and rounded to 5 light steps, so it keeps the flat voxel palette. The sidewall, rim, hub and five spokes are ellipses in the same projection. Only the parts facing the viewer are drawn; a cylinder is convex, so they never cover each other.
- **Spin:** the spokes turn smoothly by angle, so nothing jumps. On the dyno the rear spokes turn with the engine revs and the front ones stand still.
- **Demo 31:** the car has round tyres, and the striped roller blocks are now two round steel rollers whose grooves turn against the tyres. The painted spin marks are gone, because the spokes do that job now.
- **Other demos:** unchanged. Round tyres are opt-in: `hybridBoxes(livery, true)` (2008-2020 cars) swaps `axle` for `roundAxle`.
- **Switching it on for the rest:**
  - 26, 27 and 28: pass `true` (one line each).
  - 22 and 24, and the box car used in demos 8-18 and 30: the same one-line swap in `wedge70sBoxes`, `turbo80sBoxes` and `carBoxes`. Some of those cars have tyre boxes that are not square side-on: the cylinder takes the tyre's height, so a slightly long box draws a round tyre a little short.
  - Then recheck the draw-order loops (the check script in Round 4) and look at each car.

## New demo 31: Dyno run (2026-11-29)

Soham's request (verbatim): "make an animation of a car (22-28, any one) on a dyno with screens and data panels around it, see if it can blend the jetpack joyride style with the current art style the agent is using"

Built in `previews/animations.html` as demo 31 (29 stays retired) and checked in the browser at desktop and phone width with no console errors. Soham still needs to look at it.

- **Car:** the 2008 silver car (26), in the approved box look. It is bright and saturated against the dark blue lab, and its silhouette reads well from the rear three-quarter view. It does not turn; checked for draw-order loops at every frame of the loop: none.
- **Arcade feel, drawn from scratch:** a lab with panelled blue walls, hazard-stripe bands, orange and green pipes, and an amber beacon that swells and fades once a second (no hard flashing). Squash and stretch: the car squats as the throttle goes down and bobs when it lifts. Cartoon three-layer exhaust flame that stretches with the throttle, cel-shaded smoke puffs, and a backfire with a burst of sparks on the lift. Nothing taken from that game: no characters, assets, logos or names.
- **Dyno:** a deck with hazard-striped edges and a hole for the rollers. The striped rollers roll as the rear wheels turn (spin marks on the near rear wheel), paced to stay well under 3 changes a second. (Replaced by round rollers and round tyres, see "Round tyres" above.)
- **Screens:** chunky hanging screens: revs (number, segmented bar, throttle), temperatures (oil, water, tyres) and a power and torque curve that draws in during the pull. Labelled "All numbers are made-up demo values". Text is 11 px or larger. On a phone the screens sit in a column under the lab, so they stay readable.
- **Loop:** 7 s (idle, pull to the limiter, lift, idle). With reduced motion on, it holds one still frame mid-pull.
- **Shared code:** two opt-in additions that no other demo uses, so the others are unchanged: a height-only `squash` on a pose, and `fit(width)` for scenes drawn at the stage's real width.

## Round 4: 2026-11-28

Applied to `previews/animations.html` and checked in the browser (no console errors). Soham still needs to look at it. Soham's answers to the follow-up questions: 22, 24, 26, 27 and 28 as they look now (rims included) are the standard; bring 20, 21, 23 and 25 up to them; blend borders in every isometric scene.

| Id | Soham's feedback (verbatim) | What changed |
|---|---|---|
| 19 Four cars draw the mark | "While the larger cars are nice, the car features have become less detailed. Revert to higher car definitions. White and and teal cars phase through each other, make them not intersect. Make the right ends of the F cut at an angle parellel to the 1 tilt angle." | The cars are still the large size, now drawn with more detail: floor, suspension arms, tyres with tread, sidepods, nose, a centre stripe, mirrors, cockpit, halo, helmet, front and rear wings with elements and endplates. Only the timing changed (start times papaya 0, teal 0.6, white 1.5, blue 2.2 s; same paths, same mark). Across the loop the closest any two car outlines get is 107 px (white and teal); every pair is measured. Both right-hand ends of the F are now cut parallel to the 1's lean. |
| 20 Ferrari, 1957 | "Ferrari looks absolutely shite, make it look more accurate in its general shape" | Redrawn as a curved body instead of blocks, in the same lighting and colours: a long rounded nose with an oval mouth, a bulging middle, a rounded tail, a headrest fairing, the driver sitting mid-car behind a curved screen, tall thin wire wheels with spokes standing clear of the body, an exhaust along the side, and white roundels. Original drawing, no logos. |
| 22, 24, 26-28 | "Set this as the standard for looks, 24, 26, 27 and 28 too." | Their look is unchanged. 26-28 also had the draw-order fault found for 25 (below). The fix splits one block into pieces that join without seams, so they look the same, without parts jumping. |
| 21, 23 | (answer: bring up to the standard) | These cars are drawn by the same rules as the standard: no seams, and a grey rim because they are dark, as on 27 and 28. |
| 25 Ferrari F2004 | "voxels are moving while car is rotating" | Cause: at some headings the floor plate, sidepods and tub hid parts of each other in a loop, which no draw order can show, so pieces jumped in front of each other. The floor is now three strips. The same loop in the 2008-2020 cars' rear tub is split the same way. The check found no loops at any of 720 headings, for every classic car and for the standard car (before the fix: 25 had loops at 134 of 360 headings, 26-28 at 174 and the old 20 at 263). |
| 29 Parade | "drop it" | Deleted, with the code only it used. |
| All isometric scenes (8-18, 30) | "in general, look at the wall, so many unnecessary borders for the individual shapes, that can instead be blended together" | The black border round every block is gone everywhere: walls, garage, pit equipment, crew, gantries, track furniture and cars all blend like the standard cars. Dark cars (18 gunmetal, 30 green and navy) get the same grey rim. |

## Round 3: 2026-11-28

Applied to `previews/animations.html`; checked in the browser, waiting for Soham's look. Other demos draw as before.

| Id | Soham's feedback (verbatim) | What changed |
|---|---|---|
| 19 Four cars draw the mark | "Make the cars larger, therefore the segments of the F and 1 are thicker. Remove the overlapping components (the colouring, not the car paths)" | Strokes a third thicker, the leaning ones widened so all strokes are equally thick; cars scaled up to the streak width. Streaks are one shape filled once in flat red: no brightening or build-up where they cross, even during the fade. Same four paths (the top bar moved down by the extra thickness so the F's top stays flush). Square ends, F stem parallel to the 1 kept. The font change from Round 2 is still open. |
| 17 Chequered flag | "Simplify, zoom in a little" | Zoomed in (2.0 to 2.5). Removed the grandstand, tyre barrier and fences, gravel, pit entry line and hatching, and the pit box outline. Kept the gantry, kerb, grass, track and line, pit wall with the team and board, pit lane, confetti. |
| 20-28 Classic cars | "remove shared block borders where possible to make the cars look a little better" | The black outline round every block face is gone for these cars: faces are edged in their own colour, so blocks join into one body and only shading shows the shape. Dark cars (21 Lotus 72, 23 Lotus 97T, 27 Red Bull, 28 Mercedes) get a thin grey rim round the whole car and the tyres so they stand off the dark platform. |

| Id | Soham's feedback | Plan |
|---|---|---|
| 19 Four cars draw the mark | The overlap of the lines is pronounced: undo it. Choose a different font. | Remove the brightening where lines cross (no additive blend; lines sit flat, one colour). Replace the lettering with a typeface from the approved font pairing in `docs/design-standards.md` (candidates Barlow Condensed, Chakra Petch); show 2-3 options side by side for Soham to pick. |
| 30 Season-ending donuts | References attached: F1 2018 Abu Dhabi GP, the legends' donuts (Alonso, Vettel, Hamilton) | See "Reference for 30" below. |
| 14 Start: lights and launch | Plan features that may enhance the visual. | See "Enhancement ideas" below. |
| 15 Overtake | Plan features that may enhance the visual. | See "Enhancement ideas" below. |
| 16 Showcase turntable | Unimportant details were added on the left side; the crowd looks out of place and artificial. | Remove the crowd and the left-side clutter. Keep only the lit platform, soft floor shadow/reflection and the car; add nothing that does not frame the car. Check against the "calm" principle. |
| 18 Rain donuts | Eliminate the 2 defined circles and the puddles. | Remove both drawn circles and all puddle sheen. Leave the rain streaks, spray and the tyre marks the car itself makes on plain wet tarmac. |
| 29 Parade | Not required. | Delete the demo and any code only it used. |

### Reference for 30 (four photos: 2018 Abu Dhabi finale)

Original drawings only: use the references for composition, not for any logos, text or sponsor boards.

- **Composition:** three cars stacked in depth on the finish straight, each at a different spin angle, overlapping in the frame but never touching; a front car (red), a middle car (orange with a blue rear), a rear car (silver-black).
- **Smoke:** one big shared white-grey cloud that builds behind and around all three and drifts, thicker low down, lit from the cars' rear lights (red glow at the rear of the front car).
- **Track:** dark tarmac with many tyre-mark arcs from earlier spins, white painted grid slot boxes across the straight, distance boards (plain orange boards with numbers 50, 100, 150 are generic and allowed), teal-and-white kerbs and run-off, a generic light gantry. No Etihad, DHL, Petronas or other sponsor lettering.
- **Liveries (colour only, no lettering):** red with white stripe; orange with blue rear and a white number panel; silver-black with teal accents.
- **Camera:** a fixed, slightly high side view as in the photos, rather than a top-down circle, so the three read as a group.
- **Motion:** each car spins on its own tight arc (different phase and radius), min distance between car centres stays above a car length, smoke and tyre marks accumulate over the loop then fade so it can loop.
- **Check:** measure minimum car-to-car gap per frame; respect reduced-motion and flash limits.

### Enhancement ideas (14 and 15), to be chosen by Soham after the standards are approved

Each idea must stay inside the standards: flashes at most 3 per second, motion paused or simplified under reduced-motion, nothing branded.

- **14 Start: lights and launch**
  - Light bloom on each light as it comes on (soft glow, no strobing).
  - Heat haze and tyre smoke at the launch; wheelspin streaks on the grid slot boxes.
  - A short, subtle camera push-in as the lights go out; limited shake, off under reduced motion.
  - Grid details: painted slot boxes, pole position marking, gantry shadow on the cars.
  - Optional HUD: a small "lights" counter and a launch reaction time readout.
  - Optional sound (default off, CC0 only).
- **15 Overtake**
  - Slipstream lines streaming off the leader, tow effect behind the chaser.
  - Overtake-mode glow on the chaser's rear and an extended-wing flash within flash limits.
  - Speed lines and subtle parallax in the verge.
  - Position labels P2 to P1 swap with a small tick, and a gap counter closing to zero.
  - Brake-light flare on the passed car, tyre marks where the line changes.
  - A gentle camera pan that follows the pair.

## Round 1: 2026-11-16 (applied by an agent, unchecked)

- 19 one-colour streaks and the F stem parallel to the 1; new three-car donuts (id 30); delete 10, 13 and 11's path (keep the blue car and livery); 12 crew must not move with the car; 15 cars must not overlap; 16 parts moving during rotation; 17 more track detail and a pit wall with the team holding the board; 18 natural track and a darker car.
- Kept: 8 and 14.

## Order of work once the standards are approved

1. Check the Round 1 edits on disk: reload, console clean, each point tested, then commit what holds.
2. Apply Round 2 in this order: 29 (delete), 18, 16, 19 (font options), 30 (rebuild from the references), then the chosen enhancements for 14 and 15.
3. Run the standards review checklist (`docs/design-standards.md`, section 12) on every changed demo; Soham looks and says what is wrong; then commit.
