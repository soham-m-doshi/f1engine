# Session notes, newest first

The old "Start here next session" pile from `PLAN.md`, moved here unchanged on 2026-11-23. Blocks carry the date given in the text; the first block (2026-11-16 heading) was last updated 2026-11-16. Current status is at the top of [PLAN.md](../PLAN.md).

## Block updated 2026-11-16 (pile as it stood, verbatim)

Claude: remind Soham of this at the start of the session, before new work.

**Paused 2026-11-16 evening (Soham: "continue tomorrow morning").** Unfinished: an Opus agent was applying Soham's feedback to `previews/animations.html` (19 one-colour streaks and F stem parallel to the 1; new three-car "Season-ending donuts"; drop 10, 11's path and 13; fix pit crew moving with the car in 12, cars overlapping in 15, parts moving in turntable 16; more track and a pit wall with the team and board in 17; natural track and a darker car in 18). That file is NOT committed in its latest state: check `git status`, reload the page, check the console, and finish or redo the feedback list first. Then the planning day below.

**Must be done before the next publish (Soham, 2026-11-17):** the preview fixes (timeline covered, tags not moving, race control click differs from the app; details in `docs/home-and-modes-plan.md` Part 1). Work on them was stopped: Soham may change the whole interface first, so redo them against the final interface. The preview itself may be redesigned.

**Data sources (2026-11-17):** `reports/F1 session data APIs.md` (dense research summary) and `docs/data-sources.md` (how OpenF1, FastF1, TracingInsights, Jolpica, Open-Meteo, MultiViewer combine per activity, with rollout steps a-e and 8 open questions for Soham). Reminder set for 2026-11-18 09:00 to finish planning.
**Data-source answers 2026-11-18:** `docs/data-sources.md` section 11. No hosting request until the project is done; publishing is for grading only; credits and "est." go on a new About page; teams.json replaces teams.ts; keep F1TV login; possible later "fetch it yourself" mode. Q3, Q4, Q6 approved. Pirelli 2026 nominations extracted to `public/data/tyres/nominations-2026.json`. Briefs for A, B, E, G written in `docs/briefs.md` section 8.
**Cut order (Soham, 2026-11-18): none. Nothing is cut this week; build order stays shell and home, session dropdown, slim Predict, slim Strategy, publish. If time runs short, stop and ask Soham what to drop.**
**Takedown contact (Soham, 2026-11-18):** GitHub Issues link (not email) on the About page (design standards Q16). Planning is now finished; waiting for Soham to say start building.
**Built 2026-11-18 (autonomous run, nothing committed, Soham has not tried it yet):** session index and picker with timing views, slim Predict (qualifying beats last round, race does not beat the grid), slim Strategy (sim, 31+8 tests, Monza played in both difficulties), About page with credits and Issues-link contact, home icon placeholders. Open problems are in `docs/issue-log.md`; tests by feature in `docs/feature-tests.md`; graphics wanted in `docs/graphics-wanted.md`. Baseline: 34 known failures, none new. Not done: cut order is none, so fix issues I-010 to I-036 by priority, then Soham tries each screen, then "deploy".

**Design standards approved 2026-11-17** (all recommended answers). **Plan approved 2026-11-17: `docs/home-and-modes-plan.md`** (four-quarter home with Replay, Predict, Strategy, Data; session dropdown; encyclopedia; positions research; renderer fix `docs/renderer-fix-plan.md`; "i" help icons last). Order this week: shell and home, session dropdown with timing views, slim Predict and Strategy, then publish.

**Animation feedback is recorded in `docs/animation-feedback.md` (Soham, 2026-11-17): plan only; no work on it until `docs/design-standards.md` is approved.** Design standards document: being written from research (`reports/Design standards for web apps.md`).

**Next session is a planning day (Soham, 2026-11-16: "take another day to plan beyond the class requirement too, I have time"). No building.** On Fable: questions to Soham, then full briefs for the after-video phases (A move house, B data layer, C Predict complete, D Strategy complete, E Replay extras, F app shape, G Live), the phase order, and this week's cut order. The topic table and the expanded Predict and Strategy options (shared models, one race engine for both) are in `docs/roadmap.md`. Building starts the session after.

**Published 2026-11-16:** https://sohammd2.github.io/f1-race-companion/ (GitHub Pages turned on at Soham's request; 104 races; the three F1 TV races answer 404). Still needed: a classmate opens it on their own device.

The full roadmap is `docs/roadmap.md` (approved 2026-11-15). This week, in order:

1. **Slim Predict:** predicted finishing order for a 2026 race, scored against the real result and against qualifying order.
2. **Slim Strategy:** one pit call at a decision lap (pit now / later / stay out, compound), shown against what the team did.
3. **Polished finish:** starter menu and tour, chosen animations, small clipart and details moved into the app.
4. **Publish and video:** deploy on Soham's "deploy", a classmate opens the link, video outline.

Briefs for every piece are in `docs/briefs.md` (written 2026-11-15). Finish lines Soham set: Predict covers qualifying and race order; Strategy is called live with several decisions, in two difficulties (Beginner: rivals do what they really did; Reaction: nearby rivals answer your stops). Animations are not ready: this week only the insertion points are built (`src/animationSlots.ts`). Publish regularly.

The Replay data layer is frozen by default; Soham can unfreeze any item by asking. Work is routed by model (table in `CLAUDE.md`).
