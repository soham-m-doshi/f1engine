# Design standards for web apps: systems, dataviz, illustration

## 1. How design-system docs are structured; tokens; what a one-person standards doc needs

### Takeaway
Mature systems split docs into foundations/styles, components, patterns, accessibility and community. Tokens are tiered with fixed semantic roles and per-theme values. A one-person doc needs only principles, tokens, a few component rules, chart/illustration rules, testable checks and a changelog.

### Cited Findings
- GOV.UK Design System has six top-level sections: Get started, Styles, Components, Patterns, Community, Accessibility. Each new style, component or pattern is published with details of how and when it was user-tested; discussion links sit under "Help improve this page" on every page. Release/versioning policy was not on the page fetched. — [GOV.UK Design System](https://design-system.service.gov.uk/get-started/)
- Carbon names tokens as element group + role (`$background`, `$text-secondary`, `$border-subtle`), with state suffixes `-hover`, `-active`, `-selected`, `-disabled`. — [Carbon colour](https://carbondesignsystem.com/elements/color/overview/)
- Carbon tiers: core tokens (ten groups: Background, Layer, Field, Border, Text, Link, Icon, Support, Focus, Skeleton) apply across components; component tokens (e.g. Button, Tag, Notification) are not to be used elsewhere. — [Carbon colour](https://carbondesignsystem.com/elements/color/overview/)
- Carbon principle: "roles stay fixed across themes, only the assigned values change" (`$text-secondary` maps to Gray 70 or Gray 30 depending on theme). Four themes: White `#ffffff`, Gray 10 `#f4f4f4`, Gray 90 `#262626`, Gray 100 `#161616`; dark layering makes each layer one step lighter. — [Carbon colour](https://carbondesignsystem.com/elements/color/overview/)
- Carbon: graphical elements such as data visualisations require 3:1 contrast. — [Carbon colour](https://carbondesignsystem.com/elements/color/overview/)
- W3C DTCG: latest published version 2025.10; a draft dated 08 Sept 2026 exists and warns not to implement it. Not a W3C Standard. Media type `application/design-tokens+json`; extensions `.tokens` / `.tokens.json`. — [DTCG draft](https://www.designtokens.org/tr/drafts/format/)
- DTCG token = object with `$value`; optional `$type`, `$description`, `$extensions`, `$deprecated`. If `$type` missing it comes from the referenced token or nearest parent group; tools must not guess from the value. — [DTCG draft](https://www.designtokens.org/tr/drafts/format/)
- DTCG types: `color`, `dimension` (px or rem), `fontFamily`, `fontWeight` (1-1000 or named), `duration` (ms or s), `cubicBezier`, `number`; composites: `strokeStyle`, `border`, `transition`, `shadow`, `gradient`, `typography`. — [DTCG draft](https://www.designtokens.org/tr/drafts/format/)
- DTCG aliases: `"{colors.blue}"` curly syntax or `{"$ref": "#/colors/blue"}`; chained aliases allowed, circular ones are errors. Groups: object without `$value`; reserved `$root`; `$extends` for deep-merge inheritance. — [DTCG draft](https://www.designtokens.org/tr/drafts/format/)
- WCAG 2.2 SC 2.5.8 Target Size (Minimum, AA): "at least 24 by 24 CSS pixels" unless an exception applies; 2.5.5 uses the 44 by 44 CSS px threshold. — [W3C Understanding 2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)

### Inferences
- Suggested minimal outline for a solo doc: (1) Principles (3-5, each with a testable consequence); (2) Tokens: primitive -> semantic -> component, DTCG-shaped JSON compiled to CSS custom properties; (3) Theming; (4) Type and spacing; (5) Components in use + do/don't; (6) Data-viz rules; (7) Illustration/icon rules; (8) Accessibility floor; (9) Checks (how each MUST is verified); (10) Changelog/decisions log.
- Suggested token naming: primitive `--color-blue-500`; semantic `--color-text-secondary`, `--color-surface-raised`, `--color-data-tyre-soft`; component `--button-bg-hover`. Components consume only semantic tokens; semantics are redefined under `:root[data-theme="dark"]` and `@media (prefers-color-scheme: dark)` (guarded by `:root:not([data-theme="light"])`). Follows Carbon's "fixed role, changing value" principle, but the CSS mechanism is my recommendation, not cited.
- Solo governance can be one file plus a dated changelog; use deprecation (`$deprecated`) rather than silent renames.

### Gaps
- Not fetched: Material, Atlassian, Polaris, Primer (token page lacked detail), shadcn/ui, Radix docs structure; their governance/versioning/changelog practice is unverified here.
- DTCG draft last ~15k characters unread.

## 2. Data-visualisation standards

### Takeaway
Consensus: pick chart by reader question, bars start at zero, label directly rather than via legends, titles state the finding, keep categories to roughly 4-7, highlight with one colour against grey, keep small-multiple scales identical, and meet 3:1 for graphics.

### Cited Findings
- FT Visual Vocabulary groups charts by question: deviation, correlation, ranking, distribution, change over time, magnitude, part-to-whole, spatial, flow. — [FT chart-doctor](https://github.com/ft-interactive/chart-doctor/tree/main/visual-vocabulary)
- Datawrapper colour: "avoid using more than seven" categorical colours; use different hues for categories (shades imply rank); sequential = light for low, dark for high, no more than two hues at the same lightness, should work in black-and-white, avoid rainbow; diverging centre ideally light grey, not white; vary lightness for colour-blind readers; text contrast "at least 2.5 for big text and at least 4 for small text" (Datawrapper's own measure); avoid complementary pairs such as red/green. Dark mode not covered in that article. — [Datawrapper colours](https://www.datawrapper.de/blog/colors)
- UK Analysis Function: charts need a headline title plus a subtitle (data, geography, time period); bars must not have a broken axis; line-chart y-axis break acceptable with clear break symbol; right-align y values; horizontal text only; avoid legends and label lines directly at the right line end; light grey gridlines, max ~10; avoid shaded backgrounds, patterns, 3D; focus series coloured, others light grey; pie <=5 categories (value labels only <=4); stacked bars <=4 categories per stack; clustered bars <=4 per cluster; line charts aim for <=4 lines; don't join points across missing values even dashed; dotted/dashed lines may read as forecast/provisional; text alternative under chart and data download; WCAG 2.2 A/AA. — [Analysis Function](https://analysisfunction.civilservice.gov.uk/government-analytical-functions/data-visualisation-charts/)
- Urban Institute: web title Lato Black 20px, subtitle 16px, axis/labels/data labels 12px, legend 14px, source/notes 11px; full-width chart 760px; Arial fallback. Value axis for bars starts at zero "with no exceptions"; area charts start at zero; line/scatter need not. Avoid dual axes. Direct labels preferred, drop legend; in directly-labelled bar charts remove horizontal gridlines and y-axis labels. Fewer than seven categories; stacked/area <=5-6 series; line <=5-6 unless most are grey; pie <5 slices; eight groups is too many. Titles short, left-aligned, active, draw a conclusion; subtitle for period/units/geography; mention units once. Highlight with pink/yellow vs grey/blue/black; avoid blue=men/pink=women. Small multiples: same chart type, size, scale and framing in every panel, meaningfully ordered. Time-axis intervals 1, 2, 5 or 10 years. — [Urban Institute](https://urbaninstitute.github.io/graphics-styleguide/)
- Carbon dataviz palette: 14-colour categorical sequence applied strictly in order; sequential palettes have 10 steps per hue; in light themes darkest = largest, in dark themes lightest = largest; diverging palettes (red-cyan, purple-teal, 8 steps each side) do not differ between light and dark themes; alert palette Red 60/Orange 40/Yellow 30/Green 60. — [Carbon dataviz colour](https://carbondesignsystem.com/data-visualization/color-palettes/)
- Dark mode: no single authoritative standard found. Vendor guidance: use separate tokens for chart furniture (gridlines, axes, labels) and data colours; thin lines need higher contrast than areas; Datawrapper's auto dark mode adjusts gridlines, titles, annotations, and brightens hues to keep contrast; naive "darken background only" gives poor contrast (Chameleon paper). Heuristic "~20 points lower saturation" is from a UI blog, not a standard; one system drops fill opacity to 0.6 and thickens strokes 0.5px. — [Datawrapper dark mode](https://www.datawrapper.de/dark-mode); [Chameleon paper](https://arxiv.org/html/2512.00516); [search summary](https://data.europa.eu/apps/data-visualisation-guide/dark-mode)
- Tyre colours: red soft, yellow medium, white hard, green intermediate, blue full wet; colour marks a compound's role that weekend (C0-C5 shift), not a fixed compound. — [Formula1.com guide](https://www.formula1.com/en/latest/article/the-beginners-guide-to-formula-1-tyres.61SvF0Kfg29UR2SPhakDqd); [Autosport](https://www.autosport.com/f1/news/f1-tyres-what-are-the-compoundsand-what-do-they-mean/10344284/)
- Purple (fastest overall) exists in Pirelli/F1 timing language: [Pirelli, The colour purple](https://www.pirelli.com/global/en-ww/race/the-colour-purple) (title only; content not read).

### Inferences
- Because the app shows tyre colours, F1 categorical data (tyres) uses conventional colours; do not reuse red/yellow/white/green/blue for unrelated categories. Team colours are a second fixed palette; limit simultaneous drivers or use small multiples/grey-plus-highlight (20 cars far exceeds every 4-7 limit cited).
- Timing conventions (purple = overall best, green = personal best, yellow = slower/flag) are widely known by viewers but I did not retrieve a citable primary source for green/yellow; verify before codifying.
- Uncertainty: sources here give no numeric rule; for a predictor, state probabilities/ranges with interval bands or per-driver dot-and-range, label the interval (e.g. 80%), and keep it in a distinct non-dashed style given the Analysis Function warning on dashes.

### Gaps
- Not retrieved: Tufte (data-ink, small multiples), Stephen Few, Tableau, Observable guidance, Cleveland-McGill ranking (Wikipedia URL 404; commonly cited order: position on common scale > position on non-aligned scale > length > angle/slope > area > volume/colour, unverified here), calibration/fan-chart guidance, Datawrapper direct-label rules.

## 3. Illustration and iconography

### Takeaway
Only thin icon evidence was retrieved; illustration/isometric guides were not reached.

### Cited Findings
- Material Symbols axes: weight 100-700 (default 400); grade default 0 (example range -50..200); optical size 20-48dp; fill 0-1; preferred display size 24px (page is inconsistent on default opsz 48 vs 24). — [Google Fonts Material Symbols](https://developers.google.com/fonts/docs/material_symbols)

### Inferences
- Pick one icon set and one weight/size; never mix filled and outline arbitrarily; ensure icons have text labels or accessible names. (Recommendation, not cited.)

### Gaps
- Carbon icon rules page 404; no retrieved material from Atlassian, Mailchimp, Slack, Shopify illustration guides. Isometric conventions (30 degrees true isometric vs 2:1 pixel isometric ~26.57 degrees, top-left light, 3 shading steps) are from background knowledge only and unverified.

## 4. Typography and layout

### Takeaway
Only target-size and contrast numbers were verified.

### Cited Findings
- WCAG 2.5.8 AA 24x24 CSS px minimum; 44x44 enhanced threshold. — [W3C](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)
- Urban Institute web type sizes (11/12/14/16/20 px) and 760px chart width as above. — [Urban Institute](https://urbaninstitute.github.io/graphics-styleguide/)
- Analysis Function: sans serif, commas for thousands, right-align y values. — [Analysis Function](https://analysisfunction.civilservice.gov.uk/government-analytical-functions/data-visualisation-charts/)

### Inferences
- Use `font-variant-numeric: tabular-nums` for all timing columns so digits align (CSS feature; not cited here).

### Gaps
- Material 48dp, Apple 44pt fetches returned only titles (the Apple 44x44 pt and 4.5:1 / 3:1 figures came from the fetch model's own memory, not the page). Type-scale ratios, line length (commonly 45-75 characters), 4/8-pt spacing and breakpoints unverified.

## 5. Document hygiene (enforceable standards)

### Takeaway
No sources retrieved on RFC 2119 or tooling; recommendations are mine.

### Cited Findings
- None retrieved.

### Inferences
- Write rules as MUST/SHOULD/MAY (RFC 2119), each with a measurable check (e.g. "bar value axis MUST start at 0", "text contrast >= 4.5:1", "graphics >= 3:1", "targets >= 24x24 CSS px, SHOULD be 44"), and map each to a tool: Stylelint (ban raw hex outside token files), ESLint, axe, Lighthouse CI, Playwright screenshot diffs in light and dark.

### Gaps
- Tool configuration details and RFC 2119 text not fetched.
