# Fix priority list (2026-11-24)

**2026-11-25 owner order:** preview page and animation work (tour skip, hero and pane graphics, animation rounds, race mark) moves later in the timeline, after the Replay, Predict and Strategy work.

Built from the project map and logs before any fix; nothing here is fixed yet.

Score = severity points + 5 per Soham row (+3 if still/twice) + 1 per test failure + 2 per linked cluster.

## Clusters ranked by score

| Rank | Cluster | Items | Sev pts | Soham | Tests | Links | Score |
|---|---|---|---|---|---|---|---|---|
| 1 | Replay position feed: pit lane and car display (frozen) | 11 | 23 | 23 | 26 | 0x2 | **72** | Not solved (Soham, 2026-11-28; was marked done 2026-11-24): solver step 1 built behind a switch, see `pit-solver-step1.md` |
| 2 | About, credits, disclaimer and licences | 9 | 15 | 8 | 0 | 0x2 | **23** | Done 2026-11-24 |
| 3 | Graphics: hero and pane graphics, animations, race mark | 20 | 20 | 0 | 0 | 1x2 | **22** | Partly 2026-11-24 (tower text and Results tabs remain) |
| 4 | Replay screen polish: rain, tower switch, session views | 7 | 10 | 10 | 0 | 1x2 | **22** | Partly 2026-11-24 (Results tabs, 24 px corner arrow, scrubber 24 px by design) |
| 5 | Accessibility: focus, hidden overlays, reduced motion, contrast | 6 | 14 | 0 | 0 | 0x2 | **14** | |
| 6 | Replay type size and control sizes (CSS tokens) | 5 | 12 | 0 | 0 | 1x2 | **14** | Done 2026-11-24 |
| 7 | Predict model quality | 3 | 6 | 5 | 0 | 1x2 | **13** | |
| 8 | Strategy sim fits and screen | 10 | 11 | 0 | 0 | 0x2 | **11** | Done 2026-11-24 |
| 9 | Design tokens, fonts and literals | 7 | 10 | 0 | 0 | 0x2 | **10** | Done 2026-11-24 |
| 10 | Fantasy data export (round 20) and accuracy | 3 | 5 | 5 | 0 | 0x2 | **10** | Done 2026-11-24 |
| 11 | Predict screen | 5 | 6 | 0 | 0 | 1x2 | **8** | Done 2026-11-24 |
| 12 | Home intro and tour | 4 | 6 | 0 | 0 | 1x2 | **8** | Tour link done 2026-11-24 (build proof; Soham checks live after deploy); skip control not done |
| 13 | Replay race-control explanations (frozen) | 1 | 2 | 0 | 6 | 0x2 | **8** | |
| 14 | Deploy and publishing | 5 | 6 | 0 | 0 | 0x2 | **6** | |
| 15 | Data sources and ingest | 5 | 5 | 0 | 0 | 0x2 | **5** | |
| 16 | Fuel and tyre model (shared by Predict and Strategy) | 3 | 5 | 0 | 0 | 0x2 | **5** | |
| 17 | Circle of Doom and pit strategy backtest | 2 | 3 | 0 | 2 | 0x2 | **5** | |
| 18 | Docs and process, dev tooling | 3 | 3 | 0 | 0 | 0x2 | **3** | |
| 19 | Battle forecast (Fight in x laps) | 2 | 3 | 0 | 0 | 0x2 | **3** | |

- Tests mapped: 34 of 34 (start 8, order 4, pit stall 3, pit length 10, starters 1 in rank-top cluster; race control 6; pit strategy 2)
- i-001 (baseline umbrella) and i-051 (info) are not scored.
- Pit and car-display cluster is rank 1: numbers support the owner's view

## Cluster details

| Rank | Items | Root cause | Fix path | Effort | Model | Risk | Blocked by | Proof |
|---|---|---|---|---|---|---|---|---|
| 1 | i-041, i-042, i-043, i-045, act-4, act-6, kf-start, kf-order, kf-pit-stall, kf-pit-length, kf-pit-starters | Gappy, jumping position feed patched by ~13 chained fixes; no single estimator | Phase B: fault harness, one position estimator, lane logic out of trackView | L | Opus max (nasty bug); Sonnet low tests | High: touches every race; patch layers interact | frozen: needs Soham's unfreeze | npm test: 26 scrutineering failures reach 0; Soham views Hamilton pit, Shanghai start |
| 2 | i-049, i-003, i-035, i-036, impl-q15-open-meteo, gap-credits-file, gap-disclaimer, audit-disclaimer-canvas, gap-team-logos | About link lives only on home; credits, disclaimer, licences incomplete | Shared footer with disclaimer and About link; CREDITS.md; verify wording | M | Sonnet medium; Haiku low for CREDITS.md | Low (legal wording needs checking) | i-049, gap-team-logos: needs Soham's decision | About reachable from all four screens; footer on each; CREDITS.md exists |
| 3 | gw-* (8), af-* (7), i-002, act-c, act-11, impl-q9, impl-q10 | Slots hold dashed placeholders; Soham rejected first hero set | Draw original SVG and canvas art slot by slot; Soham approves each | L | Opus medium (front-end UI) | Low: isolated slots | needs Soham's approval of each art item | Soham approves each art item in the running app |
| 4 | i-046, i-052, i-010, i-012, i-014, act-0, part-1-preview-fixes | Several small Replay UI gaps; rain follows a coarse yes/no weather flag | Split rain from slippery patches; align switch arrow; fit practice table | M | Sonnet medium | Low to medium | i-046: needs Soham's decision (rediscuss rain) | Soham views Sepang rain and tower switch; 375 px practice table fits |
| 5 | audit-hidden-overlays, gap-contrast, audit-contrast, gap-reduced-motion, audit-reduced-motion, audit-slot-border | Overlays hidden by opacity only; no reduced-motion rule; low-contrast literals | visibility hidden on overlays; reduced-motion block; lighter status text token | S | Opus medium (front-end UI) | Low | none | Tab skips hidden overlays; contrast 4.5:1 passes; reduced-motion shows no fades |
| 6 | gap-small-text-targets, audit-small-text, audit-control-sizes, i-013, audit-speed-select | Replay CSS predates the 14 px text and 40 px target rules | Text to 14 px; min-height 40 px; style Speed select like pickers | M | Opus medium (front-end UI) | Medium: tower width and map size shift | needs Soham's decision (header pickers kept slim, I-037) | Audit script: no text under 14 px, no control under 40 px at three widths |
| 7 | i-015, i-017, i-050 | Race model does not beat grid order; only 2026 weekend files exist | Add history seasons; fuel-corrected pace; refit weights on 2023-26 | L | Opus high (hard design) | Medium: accuracy may stay flat | needs Soham's decision (reference exploration upload) | Backtest rounds 9-17: race error below grid baseline 3.08 places |
| 8 | i-026, i-027, i-028, i-029, i-030, i-031, i-032, i-033, i-034, act-b | Sim edge cases untested; red flag labelled as safety car | Add red-flag type and tests; fix rival-pitted and leader-penalty gaps | M | Sonnet medium; Sonnet low tests | Low | none (I-051: Soham accepted the slim version) | New red-flag and green pit-cost tests; Monza replay stays within 1 place |
| 9 | gap-fonts, audit-fonts, gap-durations, gap-canvas-tokens, audit-token-literals, audit-type-scale, impl-q18-timing-colours | Tokens exist but Replay CSS and canvas use literals; Geist never loaded | Load fonts; add radius, space, z, motion tokens; build tokens.ts; migrate | M | Opus medium (front-end UI) | Medium: wide CSS edit, visual drift | needs Soham's decision (hero type step) | Literal counts (35 colours, 41 spacings, 66 canvas hex) reach 0; theme test passes |
| 10 | i-053, act-7, act-8 | Exporter sets qualifying time from Q1 only; round 20 has positions, no times | Treat positions as valid when no car has times; mark Quali est. | M | Sonnet medium; Sonnet low tests | Low | i-053: needs Soham's go; act-8 needs real points | Round 20 shows no -5; Melbourne, Suzuka, Monza within 3 points |
| 11 | act-a, i-019, i-020, i-022, i-023 | Slim screen lacks colours, history handling and a phone layout | Team bar; re-render on popstate; compact phone score card | S | Opus medium (front-end UI) | Low | none | Back and Forward re-render; 375 px shows about 8 rows |
| 12 | audit-tour-link, gap-tour-skip, act-12, impl-q12-tour-length | Tour link targets a page missing from the build; no skip control | Add previews as build inputs; skip and replay controls; time-box intro | M | Sonnet medium | Low | none | Tour link opens in built site; skip works; intro under 3 s |
| 13 | kf-race-control | Red flags lack a matching incident in the race-control feed | Link red flags to incidents from stopped-car and collision data | M | Opus high | Medium | frozen: needs Soham's unfreeze | 6 race control tests pass (Imola, Baku, Budapest, Zandvoort) |
| 14 | i-008, i-018, act-2, impl-q3-rename-repo, act-d | Deploy script never run for real; year hard-coded | Run deploy to Pages; read year from data; rename repo | S | Sonnet medium; Haiku low for rename | Medium: first real deploy | needs Soham's decision (repo name, publish go) | A classmate opens the link and a race plays |
| 15 | i-006, i-007, i-009, i-004, act-5 | Index and exports skip some seasons and lack per-session flags | Gap-fill ingest; add flags; cross-check nominations | M | Sonnet medium | Low | none | Index gaps filled; Soham picks a 2025 race and it plays |
| 16 | i-016, i-024, i-025 | Practice fuel loads unknown; drying track pollutes the Sepang wear fit | Fit fuel burn and wear per compound, excluding wet laps | L | Opus high (hard design) | Medium | needs Soham's decision (reference exploration not uploaded) | Sepang soft and medium wear above 0; practice pace error under 3 places |
| 17 | kf-pit-strategy, act-3 | Safety Car and undercut shares miss believable race values | Re-measure shares over all races; derive them from data | M | Opus high (hard design) | Medium | frozen: kf-pit-strategy needs Soham's unfreeze | 2 pit strategy backtest tests pass; Sepang lap 45 SC ghost closer |
| 18 | i-005, i-011, i-021 | Dev server leftovers; Vite answers missing files with a page | Close stray server; return 404 for missing data in dev | S | Haiku low | Low | none | Missing session shows the empty state in dev |
| 19 | i-047, i-048 | Forecast is loose; spec disagrees on the Level threshold | Show a range; set spec to 0.05 s; define caught | S | Sonnet medium | Low | needs Soham's decision (range or softer wording) | Backtest closing 67 percent kept; doc and code agree |

## Design and graphics run order, high to low severity

Rows touching `src/style.css` run one after another; others can run in parallel.

| # | Ids | Sev | Cluster | Task | Model | style.css | Check | Status 2026-11-24 |
|---|---|---|---|---|---|---|---|---|
| 1 | audit-hidden-overlays | high | a11y | visibility hidden on hidden Replay overlays | Opus medium | yes | Tab skips overlays | Done 2026-11-24 |
| 2 | gap-contrast, audit-contrast | high | a11y | Lift grid position, lost-place and accent text contrast | Opus medium | yes | Contrast 4.5:1 | Done 2026-11-24 |
| 3 | gap-small-text-targets, audit-small-text | high | design-sizes | All Replay text to 14 px minimum | Opus medium | yes | No text under 14 px | Partly 2026-11-24 (tower text and Results tabs remain) |
| 4 | audit-control-sizes | high | design-sizes | Controls 40 px; scrubber track 24 px | Opus medium | yes | No control under 40 px | Partly 2026-11-24 (Results tabs, 24 px corner arrow, scrubber 24 px by design) |
| 5 | gap-disclaimer, audit-disclaimer-canvas | medium | about | Shared footer disclaimer; role img on canvas | Opus medium | yes | Footer on all screens | |
| 6 | gap-credits-file | medium | about | Write CREDITS.md | Haiku low | no | File exists | Done 2026-11-24 |
| 7 | gap-team-logos | medium | about | Untrack team logos in public/teams | Sonnet medium | no | No logo files in git | Dropped 2026-11-25: logos stay as they are |
| 8 | gap-reduced-motion, audit-reduced-motion | medium | a11y | Reduced-motion block for overlay fades | Opus medium | yes | Emulated reduced motion: no fades | Done 2026-11-24 |
| 9 | audit-speed-select | medium | design-sizes | Style Speed select like the pickers | Opus medium | yes | Matches picker rule | Done 2026-11-24 |
| 10 | gap-fonts, audit-fonts | medium | design-tokens | Load Geist; heading font on overlay h2 | Opus medium | yes | Computed fonts match tokens | Done 2026-11-24 |
| 11 | audit-type-scale | medium | design-tokens | Add Hero type step; drop repeated mode names | Opus medium | yes | Hero step used on home | Done 2026-11-24 |
| 12 | audit-tour-link, gap-tour-skip | medium | tour | Tour link in build; add skip control | Sonnet medium | no | Link opens; skip works | Tour link done 2026-11-24 (build proof; Soham checks live after deploy); skip control not done |
| 13 | audit-slot-border | low | a11y | Placeholder border contrast (decorative; may skip) | Haiku low | yes | 3:1 or accepted | |
| 14 | i-013 | low | design-sizes | Pickers 44 px (Soham kept slim; ask first) | Haiku low | yes | Soham agrees size | |
| 15 | gap-durations, gap-canvas-tokens, audit-token-literals | low | design-tokens | Migrate literals to tokens; build tokens.ts | Opus medium | yes | Literal counts reach 0 | |
| 16 | i-002, gw-home-hero | none | graphics | Original hero icon per mode card | Opus medium | yes | Soham approves | |
| 17 | gw-predict-arrows, gw-predict-anim | none | graphics | Predict arrows; loading and empty animations | Opus medium | yes | Soham approves | |
| 18 | gw-strategy-decision-anim, gw-strategy-race-anim | none | graphics | Strategy decision, race, loading animations | Opus medium | yes | Soham approves | |
| 19 | gw-strategy-driver-mark, gw-play-pause-icons | none | graphics | Driver mark; Play and Pause icons | Opus medium | yes | Soham approves | |
| 20 | gw-about-mark | none | graphics | Original About page mark | Opus medium | yes | Soham approves | |
| 21 | af-19-race-mark, impl-q9-race-mark-check | none | graphics | Race mark: fix overlap, font; check vs F1 logo | Opus medium | no | Soham approves | |
| 22 | af-14-start, af-15-overtake | none | graphics | Start lights and overtake enhancements | Opus medium | no | Soham approves | |
| 23 | af-16-turntable, af-18-rain-donuts, af-30-donuts, af-29-parade | none | graphics | Clean turntable and rain donuts; add donuts; delete parade | Opus medium | no | Soham approves | |
| 24 | act-c, act-11, impl-q10-helmets | none | graphics | Starter menu polish, loading cars, helmet colours | Opus medium | yes | Soham approves | |
| 25 | impl-q18-timing-colours, impl-q12-tour-length | none | design-tokens | Confirm timing colours; time-box intro and tour | Sonnet medium | no | Source cited; intro under 3 s | |


## Status (2026-11-25)

- Done 2026-11-24: shared footer disclaimer and canvas role (row 5), tokens module, slot border.
- Done 2026-11-25: design standards rebuilt; tokens module (`src/tokens.ts`) built.

## Not ranked

- Ideas (48 open, 4 later) in IDEAS.md; later tasks and features (79) deferred
- Fight in x laps tasks: fight-2 (blocked), fight-3, fight-4; idea cards
- Checklist items cl-* (Sepang to any-race) and act-1: checks, not fixes
- Open questions q-* and Soham's decisions; i-051 (info), i-001 (umbrella)
