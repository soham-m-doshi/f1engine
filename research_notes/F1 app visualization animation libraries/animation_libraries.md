# Animation libraries and native features for an F1 race-companion web app (Nov 2026)

Method note: versions and licences come from the npm registry (`registry.npmjs.org/<pkg>/latest`, fetched 2026-11-16). Sizes come from the Bundlephobia API (whole-package minified+gzip, which overstates tree-shaken use) or the vendor's docs. Items I could only verify from vendor claims or search snippets are flagged.

## 1. Per-library version, size, licence, tree-shaking, best use

### Takeaway
All the main libraries are free for a public student site. GSAP is now free ("no charge" licence, plugins included) at about 27 KB gz for the core. Motion has the smallest useful footprint (animate mini 3.2 KB, hybrid 22 KB). anime.js v4 is MIT at about 40 KB gz for the whole bundle. Lottie and Rive runtimes are heavy (31-87 KB gz) and should be lazy-loaded.

### Cited Findings
- GSAP is at 3.15.1. Its licence is the "Standard 'no charge' license" — [npm registry](https://registry.npmjs.org/gsap/latest)
- The GSAP 3.15.1 core is 70.6 KB minified and 27.4 KB gzipped (whole `gsap` package entry) — [Bundlephobia API](https://bundlephobia.com/api/size?package=gsap@3.15.1)
- The Standard licence allows commercial use on any website or web app. The formerly paid plugins are included at no charge: ScrollTrigger, ScrollSmoother, DrawSVG, MorphSVG, MotionPath, Flip, Draggable, Inertia, Observer, SplitText, ScrambleText, Physics2D and GSDevTools — [GSAP Standard License](https://gsap.com/community/standard-license/)
- The only prohibited use is building a no-code visual animation builder that competes with Webflow. Webflow owns the IP and may update the licence, and versions released after a change fall under the new terms — [GSAP Standard License](https://gsap.com/community/standard-license/)
- Motion (vanilla `motion` package) is at 14.14.0, MIT, with `sideEffects: false`, so it tree-shakes — [npm registry](https://registry.npmjs.org/motion/latest)
- Motion's `animate()` comes in two sizes: mini (3.2 KB) and hybrid (22 KB). The whole `motion` package is 64.3 KB gzipped if you import everything — [Motion docs](https://motion.dev/docs/animate); [Bundlephobia API](https://bundlephobia.com/api/size?package=motion@14.14.0)
- anime.js is at 4.5.0, MIT. The main bundle is 117 KB minified and 40.5 KB gzipped. Its docs list Timeline, SVG (`morphTo`, `createDrawable`, `createMotionPath`), Draggable and ScrollObserver — [npm registry](https://registry.npmjs.org/animejs/latest); [Bundlephobia API](https://bundlephobia.com/api/size?package=animejs@4.5.0); [anime.js docs](https://animejs.com/documentation/getting-started/)
- lottie-web is at 5.13.0, MIT, 305.9 KB minified and 76.8 KB gzipped (full package; the player build is larger than the light build) — [npm registry](https://registry.npmjs.org/lottie-web/latest); [Bundlephobia API](https://bundlephobia.com/api/size?package=lottie-web@5.13.0)
- `@lottiefiles/dotlottie-web` is at 0.83.2, MIT, 160.7 KB minified and 31.4 KB gzipped in the JS package — [npm registry](https://registry.npmjs.org/@lottiefiles/dotlottie-web/latest); [Bundlephobia API](https://bundlephobia.com/api/size?package=@lottiefiles/dotlottie-web@0.83.2)
- `@rive-app/canvas` is at 2.50.0, MIT, 345 KB minified and 86.6 KB gzipped (JS only) — [npm registry](https://registry.npmjs.org/@rive-app/canvas/latest); [Bundlephobia API](https://bundlephobia.com/api/size?package=@rive-app/canvas@2.50.0)
- `@formkit/auto-animate` is at 0.10.2, MIT, 8.8 KB minified and 3.5 KB gzipped — [npm registry](https://registry.npmjs.org/@formkit/auto-animate/latest); [Bundlephobia API](https://bundlephobia.com/api/size?package=@formkit/auto-animate@0.10.2)
- canvas-confetti is at 1.9.4, ISC, 10.5 KB minified and 4.3 KB gzipped — [npm registry](https://registry.npmjs.org/canvas-confetti/latest); [Bundlephobia API](https://bundlephobia.com/api/size?package=canvas-confetti@1.9.4)
- Theatre.js `@theatre/core` is at 0.7.2, Apache-2.0 — [npm registry](https://registry.npmjs.org/@theatre/core/latest)
- Popmotion is at 11.0.5, MIT. Its npm metadata timestamp suggests a last publish around August 2022 (inferred from an internal field, not labelled) — [npm registry](https://registry.npmjs.org/popmotion/latest)
- driver.js (tour/highlight library) is at 1.14.0, MIT — [npm registry](https://registry.npmjs.org/driver.js/latest)
- driver.js claims about 5 KB gzipped. This is the maintainer's own figure with no independent measurement found (Bundlephobia returned HTTP 429) — [search summary of maintainer announcement](https://www.besthub.dev/articles/driver-js-lightweight-js-library-for-product-tours-feature-highlighting-hits-1m-weekly-downloads-f156a561ed57)

### Inferences
- GSAP's 27 KB figure is the core only. Plugins such as MotionPath, DrawSVG, Flip and SplitText add more per plugin. I did not measure them, so check them in a real Vite build.
- Rive and Lottie sizes are runtime only. Each animation file adds more, and Rive's runtime loads a WASM binary on top of the JS.
- Theatre.js is a visual editor-driven sequencing tool. It is aimed at authored scenes, so it is overkill for this app.
- Popmotion looks unmaintained since about 2022, and its core ideas were folded into Motion, so skip it.
- The "one-line best use" for each option:
  - GSAP: powerful timelines, SVG path motion and Flip layout transitions.
  - Motion: tiny spring and WAAPI-backed UI animation.
  - anime.js v4: timelines plus SVG draw and motion-path in one MIT package.
  - Lottie/dotLottie: playing designer-made After Effects art.
  - Rive: interactive state-machine vector art.
  - Theatre.js: visual keyframe authoring (overkill).
  - Popmotion: legacy.
  - Auto-Animate: zero-config list add/remove/reorder animation.
  - canvas-confetti: a one-call chequered-flag or celebration burst.
  - driver.js: tour overlay with highlight and popover.

### Gaps
- Tree-shaken per-feature sizes for GSAP plugins, anime.js v4 modular imports and Motion `scroll` were not found. The anime.js docs page did not state sizes. Measure in the actual build.
- I did not confirm the Popmotion last-release date or any deprecation notice beyond the metadata timestamp.
- I did not confirm the driver.js size independently.

## 2. Best choice per use case

### Takeaway
(a) Timeline intro: GSAP or anime.js. (b) Tab transitions: View Transitions API plus CSS, with Motion or WAAPI as a fallback. (c) SVG path: anime.js `createMotionPath` or GSAP MotionPath. (d) Tour with mock cursor: driver.js for the highlight, plus a cursor `<div>` moved with Motion/GSAP. (e) Count-ups and micro-interactions: Motion (`animate` on a number, springs) or plain CSS and WAAPI.

### Cited Findings
- anime.js v4 offers Timeline (add, sync, call functions, playback controls), SVG helpers (`morphTo`, `createDrawable`, `createMotionPath`) and ScrollObserver — [anime.js docs](https://animejs.com/documentation/getting-started/)
- GSAP's free plugins include MotionPath, MotionPathHelper, DrawSVG, MorphSVG, Flip, SplitText and ScrambleText. Together these cover the intro timeline, path animation, text effects and count-up-style scramble — [GSAP Standard License](https://gsap.com/community/standard-license/)
- Motion `animate()` mini is 3.2 KB and hybrid is 22 KB, so small UI animation is cheap — [Motion docs](https://motion.dev/docs/animate)
- driver.js is described as a vanilla, zero-dependency, MIT-licensed engine for tours and feature highlighting — [search summary](https://www.besthub.dev/articles/driver-js-lightweight-js-library-for-product-tours-feature-highlighting-hits-1m-weekly-downloads-f156a561ed57)
- canvas-confetti (4.3 KB gz) is a canvas helper that suits a chequered-flag or finish celebration — [Bundlephobia API](https://bundlephobia.com/api/size?package=canvas-confetti@1.9.4)

### Inferences
- Ranking for this app, by value per KB:
  1. Native CSS, View Transitions and WAAPI for transitions and hover effects (0 KB).
  2. Motion hybrid `animate` (about 22 KB) or mini (3.2 KB) for springs, count-ups and the mock cursor.
  3. anime.js v4 (about 40 KB if not tree-shaken, MIT, no Webflow-style licence terms) or GSAP core+MotionPath for the timeline intro and path animation. Pick one, not both.
  4. driver.js (about 5 KB claimed) for the tour highlight.
  5. canvas-confetti (4 KB) for chequered-flag effects, lazy-loaded.
  6. Auto-Animate (3.5 KB) only if lists need add/remove animation.
  7. dotLottie or Rive, lazy-loaded and only if designer assets are wanted.
- The mock cursor is just an absolutely positioned SVG pointer that animates between `getBoundingClientRect()` targets. Any tweening library does this, and driver.js can supply the highlight and popover.
- A chequered-flag wipe can be done as a CSS `clip-path` or mask animation, or as a canvas pattern. No dedicated library is needed.
- GSAP's licence is free, but Webflow can change the terms and the licence forbids a competing visual animation builder. That is fine here, but anime.js (MIT) or Motion (MIT) have no such caveat.

### Gaps
- I did not benchmark SVG path-following performance or compare libraries on the app's canvas track map. The track map is canvas-drawn, so path animation of the cars is done in the app's own draw loop, not by a DOM tweening library.
- I did not evaluate other tour libraries (Shepherd.js, Intro.js) for licence or size. Intro.js is commonly cited as AGPL, but I did not verify that this session.

## 3. Free Lottie and Rive assets and their licences

### Takeaway
LottieFiles free animations use the Lottie Simple License (commercial use allowed, no attribution required, no compiling into a competing service). Rive Community files are shared under CC BY, which needs attribution. Always check the licence on each individual file.

### Cited Findings
- The LottieFiles Simple License allows downloading, modifying, publishing and publicly displaying the public animation files, including commercially. Attribution is not required but encouraged. Derivatives must carry the same licence terms, and you may not collect LottieFiles files to build a competing service — [LottieFiles licence](https://lottiefiles.com/page/license)
- The same licence does not specifically address websites, though it grants public display rights — [LottieFiles licence](https://lottiefiles.com/page/license)
- Rive's docs state Marketplace/Community files are all shared under CC BY and can be remixed, with a remix button that copies a file to your account. CC BY requires attribution — [Rive marketplace overview](https://www.rive.app/docs/community/marketplace-overview)
- Lordicon's licence terms conflict across third-party sources. Some say MIT, others say the free tier needs a visible credit, and the official page was not checked — [search results summary](https://www.moonb.io/blog/free-animated-icons)
- Icons8 and IconScout also offer Lottie files, but only partial licence detail was found — [search results summary](https://www.moonb.io/blog/free-lottie-animations)

### Inferences
- For a public site, safest is LottieFiles items marked under the Simple License. Add a credits line anyway (cheap and respects the encouraged-attribution norm). For Rive, include a visible CC BY credit (author, title, link) in an About/Credits section.
- For F1 content specifically, avoid assets that depict real team logos, cars or drivers. Third-party trademark issues are separate from these licences, and I did not research them.
- Original or hand-drawn SVG animated with anime.js, Motion or GSAP avoids asset-licence questions entirely and costs less than shipping a Lottie/Rive runtime.

### Gaps
- I did not find CC0 or MIT-licensed Lottie/Rive collections beyond the unverified Lordicon claim. The LottieFiles "open" filter page was found but not read.
- I did not check Rive's own CC BY licence page for exact attribution wording or whether the Rive runtime's MIT licence has extra conditions on the editor-exported files.

## 4. What native browser features can replace

### Takeaway
In late 2026, same-document View Transitions are supported in Chrome/Edge 111+, Safari 18+ and Firefox 144+ (about 93% global). Scroll-driven animations are newly Baseline with Firefox 159. `@starting-style` is Baseline 2024. WAAPI is a long-established baseline. Together these replace most tab-transition, enter animation and scroll effect code.

### Cited Findings
- Same-document View Transitions: Chrome 111+, Edge 111+, Safari 18.0+, Firefox 144+ (143 disabled by default), Samsung Internet 23+. Global support is 93.17% (caniuse, usage data from StatCounter for October 2026) — [caniuse](https://caniuse.com/view-transitions)
- The caniuse page covers same-document only, with no data on cross-document transitions — [caniuse](https://caniuse.com/view-transitions)
- MDN documents `document.startViewTransition()` for same-document use, `@view-transition { navigation: auto }` for cross-document use, `view-transition-class` for styling groups, and `view-transition-scope` for isolated subtrees. MDN's compatibility tables did not load, so the support of the last two is unverified — [MDN View Transition API](https://developer.mozilla.org/en-US/docs/Web/API/View_Transition_API)
- The standard feature-detect pattern is `if (!document.startViewTransition) update(); else document.startViewTransition(update)` — [MDN View Transition API](https://developer.mozilla.org/en-US/docs/Web/API/View_Transition_API)
- Scroll-driven animations: web.dev's October 2026 post reports Firefox 159 enabling them by default, making the feature Baseline "Newly available" with Chrome 115, Edge 146 (as listed by the search summary), Firefox 159 and Safari 26. This comes from a search-result summary, not a full read of the post — [web.dev, October 2026](https://web.dev/blog/web-platform-10-2026)
- Earlier sources said Firefox was still flag-only as of Firefox 152 (June 2026) — [search results](https://web.dev/blog/web-platform-10-2026)
- `@starting-style` is Baseline 2024, "Newly available" (since August 2024). MDN's page did not give browser version numbers or `allow-discrete` status — [MDN @starting-style](https://developer.mozilla.org/en-US/docs/Web/CSS/@starting-style)
- MDN describes scroll-driven animations as an extension of CSS animations and the Web Animations API, using `animation-timeline: scroll()` or `view()` — [MDN scroll-driven animations](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_scroll-driven_animations)

### Inferences
- Tab transitions can be a short `document.startViewTransition` with a cross-fade or slide in CSS, with a no-op fallback that just swaps the content. This costs 0 KB.
- Card entrances, dialogs and tooltips can use `@starting-style` plus CSS transitions, and hover/press effects can use CSS transitions or `linear()` easing for spring-like curves. I did not verify `linear()` support this session.
- Scroll-driven animations matter little here, because the app is a tabbed single-screen UI rather than a long scrolling page. Use them only for a landing/about section.
- WAAPI (`element.animate()`) covers timeline-like sequencing using `finished` promises, and count-ups via `requestAnimationFrame`. Both need 0 KB.
- Libraries still help for: animating along an SVG path, springs with velocity, complex sequenced timelines, and the mock-cursor choreography.

### Gaps
- I could not read the caniuse or MDN support tables for cross-document view transitions, `view-transition-class`, `view-transition-scope`, `allow-discrete` or WAAPI. Treat those as unverified.
- Scroll-driven animations support in Firefox 159 rests on one search-summary of a web.dev post. Confirm on caniuse before depending on it.

## 5. Recommended minimal set under 200 KB gz before first paint

### Takeaway
Ship zero animation libraries before first paint: use CSS, View Transitions and WAAPI. Lazy-load Motion (about 22 KB gz) for springs, count-ups and the tour cursor, and one timeline/path library (anime.js about 40 KB, or GSAP about 27 KB) for the intro, then driver.js and canvas-confetti on demand.

### Cited Findings
- Sizes (gzipped): GSAP core 27.4 KB, anime.js 40.5 KB, Motion hybrid animate 22 KB (mini 3.2 KB), Auto-Animate 3.5 KB, canvas-confetti 4.3 KB, driver.js about 5 KB (claimed), dotLottie 31.4 KB, lottie-web 76.8 KB, Rive canvas 86.6 KB — [Bundlephobia API](https://bundlephobia.com/api/size?package=gsap@3.15.1); [Motion docs](https://motion.dev/docs/animate); [Bundlephobia API](https://bundlephobia.com/api/size?package=animejs@4.5.0); [Bundlephobia API](https://bundlephobia.com/api/size?package=@rive-app/canvas@2.50.0)
- Motion declares `sideEffects: false`, so unused exports are dropped by the bundler — [npm registry](https://registry.npmjs.org/motion/latest)

### Inferences
- Suggested layers:
  1. Before first paint (0 KB of animation libraries): CSS transitions and keyframes, `@starting-style`, View Transitions for tab switches (feature-detected), WAAPI for the intro, and a hand-written canvas loop for the cars.
  2. Lazy, after first paint (about 22-27 KB gz): either Motion hybrid `animate`, or GSAP core with MotionPath if a rich timeline is wanted. Use `import()` so Vite code-splits it.
  3. Lazy, on demand (about 4-5 KB each): canvas-confetti for the chequered-flag finish, and driver.js for the guided tour.
  4. Skip unless assets demand them: dotLottie or Rive (31-87 KB plus assets and WASM), and Theatre.js.
- Even loading all of Motion, anime.js, canvas-confetti and driver.js together is about 72 KB gz, well inside 200 KB. The real risk to the budget is the app's own code and the JSON race data, not these libraries.
- Use one tweening library (anime.js or Motion or GSAP), not three. Overlapping libraries are the main way to waste the budget.
- My pick if forced to choose one: Motion for UI and cursor work, with anime.js only if SVG path-following in the DOM becomes necessary. This is a judgement call, not a sourced fact.

### Gaps
- No measured Vite build of this app, so real tree-shaken sizes are unknown. Run `vite build` with a visualizer after adding each library.
- Bundlephobia figures were for the whole package entry, not the imports actually used.
