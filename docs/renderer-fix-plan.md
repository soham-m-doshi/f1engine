# Plan: smooth, stable box models in `previews/animations.html`

Scope: only `previews/animations.html`, renderer section (`FACES` .. `drawIsoItems`, about lines 235-374). No commits. Keep `carBoxes`, classic shapes, `CREW`, `tyreBoxes`, scenery, `isoMount`, all demos and inputs (`{boxes, pose}` items, boxes `[x0,x1,y0,y1,z0,z1,colour]`) unchanged. Keep ART-1..ART-4 (projection, `LIGHT`, the `0.55 + 0.45 * light` shade ladder, box format).

## Findings so far (measured in the browser pane, page loads with no console errors)

Harness: `scratchpad/harness.js` (loaded into the page from a helper server on 127.0.0.1:5199), exact per-pixel ray-cast reference (`H.reference`) compared with the canvas on interior pixels (`H.compare`), heading sweep popping metric (`H.sweep`), 300-frame bench (`H.bench`).

| Cause in brief | Verdict | Evidence |
|---|---|---|
| (1) black 0.7 px stroke on every face of every piece, incl. cut seams and colour bands | **confirmed, main cause** | car 8: 1.91% of interior pixels wrong with strokes, 0.05% fill-only; Ferrari 1957 6.53% (max 8.45%), F2004 4.73%, 312T 4.91% |
| (2) anti-aliasing seams between abutting fills | **confirmed (hidden today under the strokes; appears as soon as strokes go)** | two abutting fills on black: seam 191/242 and 184/242; one path with both subpaths: 242 (seamless); same-colour 1 backing px stroke: 240/242 |
| (3) shade steps differ box to box on one surface | **ruled out** | shade depends only on the face normal and colour; all boxes of an item share the heading |
| (4) painter's sort wrong / cycles | **confirmed for classic cars** | Ferrari 1957 at 285.6 deg: 5 order violations from a cycle (side exhaust spans two body sections): exhaust band drawn too thick, slivers through the body side; Lotus 72 at 45.6 deg 33 px, 312T at 315.6 deg 51 px. These pop in and out as the heading changes. Car 8: no spikes |
| (5) interior faces drawn | confirmed but harmless alone (overdrawn); their strokes leak lines at contact edges | |

Before numbers (offscreen, 300 frames, frame incl. raster readback / drawIsoItems JS only, ms mean): parade 8.35 / 6.07 (p95 7.6), pit 9.21 / 2.99, finish 7.02 / 2.33, start 4.22 / 1.54, finale 4.88 / 0.73. Sweep car 8 (1200 steps): stroked median 214, max 425 changed px per step.

## Design (replace the per-frame box painter with cached models)

1. **`modelOf(boxes)`**: cache per model by array (WeakMap) and by content key (Map, cleared past ~600 entries, since `carBoxes()`, `JACK(lift)`, `teamMember()` make new arrays each frame). `buildModel`:
   - `separateBoxes` (existing later-wins cut, cache removed) then **`joinPieces`**: merge same-colour pieces that together form a box (undoes `wall()` cuts and needless seams).
   - **kd split** (`kdPieces`): recursive axis-aligned planes through piece faces, chosen to cut fewest pieces, then most balanced; cut pieces stay boxes. Gives an exact back-to-front order for any heading; precompute the **4 orders** (viewer toward +/-x, +/-y in model axes; viewer always above). Removes cycles inside a model.
   - **Visible face parts** per piece and face (up, +x, -x, +y, -y): the face as a 1e-3 slab outside the piece minus every other piece (`subtractBox`), giving rects; drawn as **one path per face** (no seam inside a face).
   - **Outline edges**: only on the face's own boundary; classify each sub-segment (split at nearby piece coordinates) by solid probes: across-and-in-front solid = concave (none); across-and-behind solid = flat/colour boundary (none); else convex with the other face's normal `m`, and a **drop** (distance along -n to the next solid, decals like pinlines 0.15, hubs 0.35-0.4, panels 0.2 fall below T = 0.45) - keep edge only if drop >= T.
   - `bounds` of the model.
2. **Per frame** (`drawIsoItems`, same signature):
   - per item: model, affine model->screen map (5 multiplies per vertex), front-facing flags (same 0.01 threshold as now), 5 shades via `shade()` (ART-3 ladder unchanged).
   - **Item-level order**: `placeBox(item, model.bounds)` units; pairs whose outlines overlap and `nearerBox` finds no separating plane (e.g. pit jacks under the nose, gantries the cars drive through) are marked loose and expanded into their kd pieces; `paintOrder` (kept) sorts the mix. Whole items draw their pieces in the precomputed kd order (no per-piece sorting: big speed win for Parade).
   - **Draw a piece**: each front face: fill rect path, then seal with a same-colour 0.5 css px (1 backing px) round-join stroke unless the face is nearly edge-on; then the piece's outline segments whose face is front and whose `m` is back-facing (silhouettes), black 0.7 px, round caps, one stroke per piece. No lines on creases, concave edges, flat seams or colour boundaries.
3. Remove dead code: `FACES`, `SEPARATED` cache, per-face stroke code. Keep `isoWorld`, `spanAlong`, `subtractBox`, `convexOutline`, `outlinesOverlap`, `placeBox`, `nearerBox`, `paintOrder`, `shade`, `LIGHT`.

Options to compare visually before settling (decide on screenshots, keep one): silhouette lines pure black vs darker same hue; soft crease line (0.5 px, ~35% black) on convex creases to stay closer to the inked look Soham liked in 8 and 14.

## Execution order

1. Write `modelOf`/`buildModel` (separate, join, kd, faces, edges) and the new `drawIsoItems`; delete `FACES`/`SEPARATED`.
2. Reload; console clean; check build cost per model (target < 5 ms for a classic car, < 0.2 ms for a 2-7 box crew/jack model rebuilt each frame).
3. Measure (wrong %, violations, sweep, bench), screenshot, compare line options, tune `T` and the edge-on seal cut-off.
4. Final screenshots and numbers; remove anything left unused.

## Risks and how they are handled

- Models rebuilt every frame (`teamMember` waving, `JACK(lift)`): small, so the build stays cheap; the content cache is capped.
- Seal stroke fattens sub-pixel decals (pinlines 0.15 units) by 0.25 css px a side: same order as today's black stroke; skip the seal on near edge-on faces so slivers do not flicker as a line.
- Silhouette line's outer half can lap 0.35 px over a nearer neighbour drawn earlier when their outlines only touch: sub-pixel, check on the sweep.
- Real interpenetration authored in the scenes (front jack passing through the front wing for about 0.1 s, front jack man 0.1 unit into the wing) stays approximate, as today.
- Looks: removing crease lines changes the inked style a little; compare with a soft crease line and report the choice so Soham can overrule.

## Verification

- Reload, console clean (`read_console_messages`), all 21 cards mount.
- Same harness: car 8 and one classic car at 8 headings, normal scale and 3x (k = 6), 2x backing, before/after screenshots; wrong-pixel % vs reference (expect fill-only-level ~0% plus nothing on flat seams); violations count 0 for all 10 models over 48 headings; sweep max/median ratio for car 8 and Ferrari 1957.
- Scene stills: pit stop crew (12), overtake (15), chequered flag (17), start (14), parade (29), a classic turntable.
- `H.bench` after: parade, pit, finish, start, finale; target parade drawIsoItems well under before (6 ms) and frame p95 < 16.7 ms.
- Stop helper server on 5199 at the end (leave the pre-existing Vite server on 5173 running: it was not started by me).
