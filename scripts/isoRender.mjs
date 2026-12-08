/**
 * The flat-shaded isometric box renderer shared by scripts/make_icons.mjs and scripts/make_panes.mjs: the same
 * projection, LIGHT and shade ladder as previews/animations.html, exact visibility (no painter's sort), coplanar faces
 * of one colour merged into one polygon, and outlines only on the silhouette. Also the reusable models (modern car,
 * discs, tyre stack, stopwatch, pit board, trophy). Plain Node, no dependencies.
 *
 * How a picture is made:
 * 1. Each picture is a list of boxes [x0, x1, y0, y1, z0, z1, colour] (x forward, y left, z up). Where boxes overlap,
 *    the later box keeps the space, as on the animations page.
 * 2. Exact visibility instead of a painter's sort: the viewer looks along -(1, 1, 1), so every box edge projects onto
 *    one of three families of screen lines (a = x - z, b = y - z, c = x - y constant). Those lines cut the screen into
 *    small cells on which the nearest face is the same everywhere; one ray per cell finds it. There is no draw order
 *    to get wrong, no cycles, and hidden and touching faces simply never win a cell.
 * 3. Cells of the same face plane and colour are joined into one polygon (shared cell edges cancel), so a surface
 *    built from many boxes has no seams. Faces are shaded by direction with the page's ladder (3 steps).
 * 4. Each region's edges that border a region drawn after it get a stroke in the region's own colour underneath the
 *    later fill, which closes anti-aliasing hairlines. A thin dark same-hue line is drawn only on the outer
 *    silhouette and where one surface passes in front of another surface of the same shade (so it does not vanish).
 */
/* ---------- colour ---------- */

const PANEL = "#0e0e0e"; // --panel in src/style.css
const PANEL_DEEP = "#0b0b0b";
const rgbOf = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
const hexOf = (rgb) => "#" + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
const shade = (hex, amount) => hexOf(rgbOf(hex).map((v) => v * amount));
const mix = (hex, other, t) => {
  const [from, to] = [rgbOf(hex), rgbOf(other)];
  return hexOf(from.map((v, i) => v + (to[i] - v) * t));
};
function luminance(hex) {
  const weights = [0.2126, 0.7152, 0.0722];
  return rgbOf(hex).reduce((sum, v, i) => {
    const s = v / 255;
    return sum + weights[i] * (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4);
  }, 0);
}
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (hi + 0.05) / (lo + 0.05);
};
/** The colour mixed towards white just enough that, darkened by `dim`, it reaches `target`:1 on both panels. */
function liftToContrast(hex, dim = 1, target = 3) {
  let lifted = hex;
  for (let t = 0; t <= 1 && [PANEL, PANEL_DEEP].some((bg) => contrast(shade(lifted, dim), bg) < target); t += 0.01) lifted = mix(hex, "#ffffff", t);
  return lifted;
}

/** Light and shade ladder from previews/animations.html: shade(base, 0.55 + 0.45 * max(0, n . LIGHT)). */
const LIGHT = [0.5, -0.3, 0.8];
const ladder = (normal) => 0.55 + 0.45 * Math.min(1, Math.max(0, normal[0] * LIGHT[0] + normal[1] * LIGHT[1] + normal[2] * LIGHT[2]));
const FACE_SHADE = { x: ladder([1, 0, 0]), y: ladder([0, 1, 0]), z: ladder([0, 0, 1]) };


const WHITE = "#f2f2f2";
const LIGHT_GREY = "#c4c8cc";
const MID_GREY = "#8a8f96";
const GRAPHITE = "#3c4249";
const TARMAC = "#2f3237";
const TYRE = "#1a1a1a"; // TYRE in the animations page
const SMOKED = "#6f8796";
const GOLD = "#c9a227";
const RAIN = "#8fb8ff"; // --status-rain
const AMBER = "#ffb000";
const COMPOUND = { soft: "#e8002d", medium: "#ffd12e", hard: "#f0f0ec" }; // src/colors.ts

/* ---------- boxes ---------- */

const EPS = 1e-6;
/** Box a with box b cut out of it, as up to six boxes (none if b covers it). Same as the animations page. */
function subtractBox(a, b) {
  if (![0, 2, 4].every((i) => a[i] < b[i + 1] - EPS && b[i] < a[i + 1] - EPS)) return [a];
  const pieces = [], rest = [...a];
  [0, 2, 4].forEach((i) => {
    if (rest[i] < b[i]) { const piece = [...rest]; piece[i + 1] = b[i]; pieces.push(piece); rest[i] = b[i]; }
    if (rest[i + 1] > b[i + 1]) { const piece = [...rest]; piece[i] = b[i + 1]; pieces.push(piece); rest[i + 1] = b[i + 1]; }
  });
  return pieces;
}
/** Boxes cut so none overlap; the later box keeps shared space (it is a detail on top). */
function separateBoxes(boxes) {
  let pieces = [];
  boxes.forEach((box) => {
    if (box[1] - box[0] < EPS || box[3] - box[2] < EPS || box[5] - box[4] < EPS) return;
    pieces = pieces.flatMap((piece) => subtractBox(piece, box));
    pieces.push(box);
  });
  return pieces;
}
/** The boxes with the part inside `region` [x0, x1, y0, y1, z0, z1] recoloured. */
function paint(boxes, region, colour) {
  return boxes.flatMap((box) => {
    const inside = [0, 2, 4].every((i) => box[i] < region[i + 1] - EPS && region[i] < box[i + 1] - EPS);
    if (!inside) return [box];
    const overlap = [0, 2, 4].flatMap((i) => [Math.max(box[i], region[i]), Math.min(box[i + 1], region[i + 1])]);
    return [...subtractBox(box, [...overlap, box[6]]), [...overlap, colour]];
  });
}
const move = (boxes, dx, dy, dz = 0) => boxes.map(([x0, x1, y0, y1, z0, z1, c]) => [x0 + dx, x1 + dx, y0 + dy, y1 + dy, z0 + dz, z1 + dz, c]);
const scaleBoxes = (boxes, s) => boxes.map((box) => [...box.slice(0, 6).map((v) => v * s), box[6]]);
/** Turned a quarter turn anticlockwise (seen from above) about the z axis, `turns` times. */
function turn(boxes, turns) {
  let out = boxes;
  for (let k = 0; k < ((turns % 4) + 4) % 4; k++) out = out.map(([x0, x1, y0, y1, z0, z1, c]) => [-y1, -y0, x0, x1, z0, z1, c]);
  return out;
}

/**
 * Boxes from a mask on a grid of square cells in one plane; runs of equal colour along a row become one box.
 * plane 'xy' lies flat (u = x, v = y); 'yz' stands up facing +x (u runs to -y, so it reads left to right on
 * screen; v = z); 'xz' stands up facing +y (u = x, v = z). `depth` is the range along the plane's normal.
 */
function maskBoxes(plane, [ox, oy, oz], cell, [u0, u1, v0, v1], colourAt, [d0, d1]) {
  const boxes = [];
  const toBox = (ua, ub, va, vb, colour) => {
    if (plane === "xy") return [ox + ua, ox + ub, oy + va, oy + vb, oz + d0, oz + d1, colour];
    if (plane === "yz") return [ox + d0, ox + d1, oy - ub, oy - ua, oz + va, oz + vb, colour];
    return [ox + ua, ox + ub, oy + d0, oy + d1, oz + va, oz + vb, colour];
  };
  for (let v = v0; v < v1 - EPS; v += cell) {
    let run = null;
    for (let u = u0; u < u1 + cell - EPS; u += cell) {
      const colour = u < u1 - EPS ? colourAt(u + cell / 2, v + cell / 2) : null;
      if (run && run.colour !== colour) { boxes.push(toBox(run.start, u, v, v + cell, run.colour)); run = null; }
      if (!run && colour) run = { start: u, colour };
    }
  }
  return boxes;
}
/** A flat round disc (stepped) of radius r round (cx, cy). */
const disc = (cx, cy, r, z0, z1, colour, cell) =>
  maskBoxes("xy", [cx, cy, 0], cell, [-r, r, -r, r], (u, v) => (u * u + v * v <= r * r ? colour : null), [z0, z1]);
/** An upright round disc facing +x, centred on (y, z) = (cy, cz). */
const uprightDisc = (x0, x1, cy, cz, r, colour, cell) =>
  maskBoxes("yz", [0, cy, cz], cell, [-r, r, -r, r], (u, v) => (u * u + v * v <= r * r ? colour : null), [x0, x1]);

/** The modern car from carBoxes() on the animations page, in neutral colours with one accent. */
function car(accent, body = WHITE) {
  const l = { body, accent, helmet: WHITE, stripe: accent };
  const hub = MID_GREY;
  return [
    [-13, -4, -11.5, -7, 0, 8, TYRE], [-13, -4, 7, 11.5, 0, 8, TYRE], [12, 19, -10, -6, 0, 7, TYRE], [12, 19, 6, 10, 0, 7, TYRE],
    [-11, -6, -11.9, -11.5, 2.5, 5.5, hub], [-11, -6, 11.5, 11.9, 2.5, 5.5, hub], [14, 17, -10.4, -10, 2, 5, hub], [14, 17, 10, 10.4, 2, 5, hub],
    [-16, 17, -4.2, 4.2, 2, 6, l.body], [-8, 7, -8, -4.2, 2, 5.5, l.accent], [-8, 7, 4.2, 8, 2, 5.5, l.accent],
    [17, 32, -2.2, 2.2, 2, 4.2, l.body], [-14, -3, -2.4, 2.4, 6, 8.6, l.body], [-6, 0, -1.4, 1.4, 8.6, 10.6, l.body],
    [3, 7.5, -1.7, 1.7, 6, 9.6, l.helmet], [3, 7.5, -0.5, 0.5, 9.6, 9.9, l.stripe],
    [-23, -17, -9, 9, 9.5, 11, l.accent], [-23, -17, -9.4, -8.6, 6, 13, l.body], [-23, -17, 8.6, 9.4, 6, 13, l.body], [-19, -18, -1, 1, 4, 9.5, GRAPHITE],
    [30, 35, -10, 10, 1, 2.2, l.body], [30, 35, -10.4, -9.6, 0.6, 4, l.accent], [30, 35, 9.6, 10.4, 0.6, 4, l.accent],
  ];
}

/* ---------- exact visibility and region tracing ---------- */

const snap = (v) => Math.round(v * 1e6) / 1e6;
const uniqueSorted = (values) => [...new Set(values.map(snap))].sort((p, q) => p - q);
const pointKey = (p) => Math.round(p[0] * 1e5) + "," + Math.round(p[1] * 1e5);

/** The rectangle [a0, a1] x [b0, b1] cut by the lines a - b = c into convex cells, anticlockwise, in (a, b). */
function cutRect(a0, a1, b0, b1, cLines) {
  const inside = cLines.filter((c) => c > a0 - b1 + EPS && c < a1 - b0 - EPS);
  const bounds = [a0 - b1, ...inside, a1 - b0];
  const rect = [[a0, b0], [a1, b0], [a1, b1], [a0, b1]];
  const cells = [];
  for (let k = 0; k + 1 < bounds.length; k++) {
    let poly = clipHalf(rect, bounds[k], 1);
    poly = clipHalf(poly, bounds[k + 1], -1);
    const clean = poly.filter((p, i) => pointKey(p) !== pointKey(poly[(i + 1) % poly.length]));
    const area = clean.reduce((s, p, i) => { const q = clean[(i + 1) % clean.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
    if (clean.length >= 3 && area > 1e-9) cells.push(clean);
  }
  return cells;
}
/** Keep the part where sign * (a - b - c) >= 0; crossings are worked out exactly on horizontal or vertical edges. */
function clipHalf(poly, c, sign) {
  const out = [], side = (p) => sign * (p[0] - p[1] - c);
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], sp = side(p), sq = side(q);
    if (sp >= -1e-9) out.push(p);
    if ((sp > 1e-9 && sq < -1e-9) || (sp < -1e-9 && sq > 1e-9)) {
      if (p[0] === q[0]) out.push([p[0], p[0] - c]);
      else if (p[1] === q[1]) out.push([p[1] + c, p[1]]);
      else { const t = sp / (sp - sq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
    }
  }
  return out;
}
/** The nearest face on the ray through screen point (a, b): points (a + t, b + t, t), larger t nearer the viewer. */
function castRay(pieces, a, b) {
  let best = null;
  for (let i = 0; i < pieces.length; i++) {
    const [x0, x1, y0, y1, z0, z1] = pieces[i];
    const tx = x1 - a, ty = y1 - b, high = Math.min(tx, ty, z1);
    const low = Math.max(x0 - a, y0 - b, z0);
    if (low >= high - 1e-9 || (best && high <= best.t)) continue;
    best = { t: high, piece: i, dir: high === z1 ? "z" : high === tx ? "x" : "y" };
  }
  return best;
}

/** Visible regions of a box model: one per (face direction, plane, colour), each with its boundary edges. */
function traceModel(boxes) {
  const pieces = separateBoxes(boxes);
  const aLines = uniqueSorted(pieces.flatMap(([x0, x1, , , z0, z1]) => [x0 - z0, x0 - z1, x1 - z0, x1 - z1]));
  const bLines = uniqueSorted(pieces.flatMap(([, , y0, y1, z0, z1]) => [y0 - z0, y0 - z1, y1 - z0, y1 - z1]));
  const cLines = uniqueSorted(pieces.flatMap(([x0, x1, y0, y1]) => [x0 - y0, x0 - y1, x1 - y0, x1 - y1]));
  const regions = new Map(), owner = new Map();
  for (let i = 0; i + 1 < aLines.length; i++) {
    for (let j = 0; j + 1 < bLines.length; j++) {
      for (const cell of cutRect(aLines[i], aLines[i + 1], bLines[j], bLines[j + 1], cLines)) {
        const ca = cell.reduce((s, p) => s + p[0], 0) / cell.length, cb = cell.reduce((s, p) => s + p[1], 0) / cell.length;
        const hit = castRay(pieces, ca, cb);
        if (!hit) continue;
        const piece = pieces[hit.piece];
        const plane = hit.dir === "z" ? piece[5] : hit.dir === "x" ? piece[1] : piece[3];
        const key = hit.dir + ":" + snap(plane) + ":" + piece[6];
        let region = regions.get(key);
        if (!region) {
          region = { key, id: regions.size, colour: piece[6], fill: shade(piece[6], FACE_SHADE[hit.dir]), edges: [], depth: 0, area: 0 };
          regions.set(key, region);
        }
        const area = Math.abs(cell.reduce((s, p, k) => { const q = cell[(k + 1) % cell.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
        region.depth += hit.t * area; region.area += area;
        cell.forEach((p, k) => {
          const q = cell[(k + 1) % cell.length];
          region.edges.push([p, q]);
          owner.set(pointKey(p) + "|" + pointKey(q), region);
        });
      }
    }
  }
  const list = [...regions.values()];
  list.forEach((region) => {
    region.depth /= region.area || 1;
    region.boundary = region.edges
      .map(([p, q]) => ({ p, q, other: owner.get(pointKey(q) + "|" + pointKey(p)) }))
      .filter((edge) => edge.other !== region);
    delete region.edges;
  });
  list.sort((r, s) => r.depth - s.depth || r.id - s.id);
  list.forEach((region, order) => { region.order = order; });
  return list;
}

/** Segments joined end to end into polylines (closed ones repeat their first point). */
function chain(segments) {
  const starts = new Map();
  segments.forEach((seg, i) => {
    const k = pointKey(seg[0]);
    if (!starts.has(k)) starts.set(k, []);
    starts.get(k).push(i);
  });
  const used = new Uint8Array(segments.length), lines = [];
  for (let i = 0; i < segments.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const line = [segments[i][0], segments[i][1]];
    for (;;) {
      const next = (starts.get(pointKey(line[line.length - 1])) || []).find((j) => !used[j]);
      if (next === undefined) break;
      used[next] = 1;
      line.push(segments[next][1]);
    }
    lines.push(line);
  }
  // Join lines whose end meets another line's start (left over from walking a branch first).
  for (let merged = true; merged;) {
    merged = false;
    for (let i = 0; i < lines.length && !merged; i++) {
      for (let j = 0; j < lines.length && !merged; j++) {
        if (i !== j && pointKey(lines[i][lines[i].length - 1]) === pointKey(lines[j][0])) {
          lines[i] = lines[i].concat(lines[j].slice(1));
          lines.splice(j, 1);
          merged = true;
        }
      }
    }
  }
  return lines;
}
/** A polyline without points that lie on a straight run (closed lines keep their closing point). */
function straighten(line) {
  const closed = line.length > 3 && pointKey(line[0]) === pointKey(line[line.length - 1]);
  const pts = closed ? line.slice(0, -1) : line;
  const keep = pts.filter((p, i) => {
    if (!closed && (i === 0 || i === pts.length - 1)) return true;
    const a = pts[(i - 1 + pts.length) % pts.length], b = pts[(i + 1) % pts.length];
    return Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) > 1e-7;
  });
  if (keep.length < 2) return [];
  return closed ? [...keep, keep[0]] : keep;
}

/* ---------- SVG output ---------- */

const toScreen = ([a, b]) => [0.866 * (a - b), (a + b) / 2];
const num = (v) => {
  const s = (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, "");
  return s === "-0" ? "0" : s.replace(/^(-?)0\./, "$1.");
};
/**
 * Path data: each line starts absolute, then relative steps between the rounded points (so no drift). Points snap to
 * a grid of 1 / `grid` px (tenths by default).
 */
function pathData(lines, fit, close, grid = 10) {
  const tenth = (v) => Math.round(v * grid);
  const pair = (x, y) => (num(x / grid) + (y < 0 ? "" : " ") + num(y / grid)).replace(/ -/g, "-");
  return lines.map((line) => {
    const pts = line.map((p) => fit(toScreen(p))).map(([x, y]) => [tenth(x), tenth(y)]);
    const kept = pts.filter((p, i) => i === 0 || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]);
    if (close && kept.length > 1 && kept[kept.length - 1][0] === kept[0][0] && kept[kept.length - 1][1] === kept[0][1]) kept.pop();
    if (kept.length < 2) return "";
    const steps = kept.slice(1).map((p, i) => pair(p[0] - kept[i][0], p[1] - kept[i][1]));
    const joined = steps.reduce((text, step) => text + (step.startsWith("-") ? "" : " ") + step, "");
    return "M" + pair(kept[0][0], kept[0][1]) + "l" + joined.trimStart() + (close ? "z" : "");
  }).join("");
}
/** Outline colour: the face colour darkened, or lightened if the colour itself is too dark to see on the panel. */
const outlineOf = (colour) => (contrast(colour, PANEL) < 3 ? mix(colour, "#ffffff", 0.42) : shade(colour, 0.42));

/**
 * `picture` is a list of boxes, or { boxes, shadowUnder } where shadowUnder lists the boxes to cast the shadow.
 * `grid`: path points snap to 1 / grid px (10 = tenths; 2 = half pixels, for smaller files of big detailed pictures).
 */
function renderSvg(name, picture, size, { grid = 10 } = {}) {
  const boxes = Array.isArray(picture) ? picture : picture.boxes;
  const regions = traceModel(boxes);
  // Fit: the screen box of every region plus the ground shadow, centred with a margin.
  const pts = regions.flatMap((r) => r.boundary.map((e) => toScreen(e.p)));
  const ground = Math.min(...boxes.map((b) => b[4]));
  const feet = Array.isArray(picture) ? boxes.filter((b) => b[4] <= ground + 0.5) : picture.shadowUnder;
  // One soft shadow: an ellipse round the screen footprint of everything standing on the ground, nudged down-left
  // (away from the light, which comes from the upper right).
  const foot = feet.flatMap((b) => [[b[0], b[2]], [b[1], b[2]], [b[1], b[3]], [b[0], b[3]]].map(([x, y]) => toScreen([x - ground, y - ground])));
  const [sx0, sx1, sy0, sy1] = [Math.min(...foot.map((p) => p[0])), Math.max(...foot.map((p) => p[0])), Math.min(...foot.map((p) => p[1])), Math.max(...foot.map((p) => p[1]))];
  const shadow = { cx: (sx0 + sx1) / 2 - (sx1 - sx0) * 0.03, cy: (sy0 + sy1) / 2 + (sy1 - sy0) * 0.08, rx: (sx1 - sx0) * 0.52, ry: (sy1 - sy0) * 0.56 };
  const xs = [...pts.map((p) => p[0]), shadow.cx - shadow.rx, shadow.cx + shadow.rx];
  const ys = [...pts.map((p) => p[1]), shadow.cy - shadow.ry, shadow.cy + shadow.ry];
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const margin = size * 0.04;
  const k = Math.min((size - 2 * margin) / (maxX - minX), (size - 2 * margin) / (maxY - minY));
  const [offX, offY] = [(size - (maxX - minX) * k) / 2 - minX * k, (size - (maxY - minY) * k) / 2 - minY * k];
  const fit = ([x, y]) => [x * k + offX, y * k + offY];
  const outlineWidth = size >= 128 ? 2.2 : 1.3, seamWidth = size >= 128 ? 1.6 : 1.1;

  const parts = [];
  const gradient = "s-" + name;
  parts.push(`<defs><radialGradient id="${gradient}"><stop offset="0" stop-opacity=".55"/><stop offset=".6" stop-opacity=".3"/><stop offset="1" stop-opacity="0"/></radialGradient></defs>`);
  parts.push(`<ellipse cx="${num(shadow.cx * k + offX)}" cy="${num(shadow.cy * k + offY)}" rx="${num(shadow.rx * k)}" ry="${num(shadow.ry * k)}" fill="url(#${gradient})"/>`);
  // Regions never overlap, so every seam stroke can go first (each lies half under its own region and half under
  // the neighbour drawn after it, both opaque), and fills of one colour share a path.
  const outlines = new Map(), creases = new Map(), seams = new Map(), fills = new Map();
  const add = (map, colour, items) => { if (!map.has(colour)) map.set(colour, []); map.get(colour).push(...items); };
  regions.forEach((region) => {
    add(fills, region.fill, chain(region.boundary.map((e) => [e.p, e.q])).map(straighten));
    add(seams, region.fill, region.boundary.filter((e) => e.other && e.other.order > region.order).map((e) => [e.p, e.q]));
    region.boundary.forEach((e) => {
      if (!e.other) {
        const colour = outlineOf(region.colour);
        if (!outlines.has(colour)) outlines.set(colour, []);
        outlines.get(colour).push([e.p, e.q]);
      } else if (e.other.fill === region.fill && e.other.order < region.order) {
        // A nearer surface over a farther one of the same shade: draw the nearer one's edge so it stays visible.
        const colour = shade(region.colour, 0.6);
        if (!creases.has(colour)) creases.set(colour, []);
        creases.get(colour).push([e.p, e.q]);
      }
    });
  });
  seams.forEach((segs, colour) => { if (segs.length) parts.push(`<path fill="none" stroke="${colour}" stroke-width="${seamWidth}" d="${pathData(chain(segs).map(straighten), fit, false, grid)}"/>`); });
  fills.forEach((loops, colour) => parts.push(`<path fill="${colour}" d="${pathData(loops, fit, true, grid)}"/>`));
  creases.forEach((segs, colour) => parts.push(`<path fill="none" stroke="${colour}" stroke-width="${num(outlineWidth * 0.6)}" d="${pathData(chain(segs).map(straighten), fit, false, grid)}"/>`));
  outlines.forEach((segs, colour) => parts.push(`<path fill="none" stroke="${colour}" stroke-width="${outlineWidth}" d="${pathData(chain(segs).map(straighten), fit, false, grid)}"/>`));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" stroke-linejoin="round" stroke-linecap="round">${parts.join("")}</svg>\n`;
}

/**
 * A mask on an upright plane facing +x, drawn in screen terms: `shapeAt(sx, up)` gets the cell's position as it
 * appears on screen (right, up), so a triangle or circle looks upright and round there instead of sheared.
 */
const screenMaskYZ = (origin, cell, range, shapeAt, depth) =>
  maskBoxes("yz", origin, cell, range, (u, v) => shapeAt(0.866 * u, v + 0.5 * u), depth);

function tyreStack(x, y, compounds, radius, cell) {
  return compounds.flatMap((compound, i) => {
    const z = i * 6;
    return [
      ...disc(x, y, radius, z, z + 6, TYRE, cell),
      ...disc(x, y, radius * 0.75, z + 6, z + 6.3, COMPOUND[compound], cell),
      ...disc(x, y, radius * 0.6, z + 6, z + 6.4, TYRE, cell),
      ...disc(x, y, radius * 0.4, z + 5, z + 6.2, MID_GREY, cell),
      ...maskBoxes("xy", [x, y, 0], cell, [-radius, radius, -radius, radius], (u, v) => (u * u + v * v <= radius * radius && u * u + v * v > (radius - cell) ** 2 ? COMPOUND[compound] : null), [z + 2.3, z + 3.7]),
    ];
  });
}
function stopwatch(x, y, z, r, accent, cell) {
  return [
    ...uprightDisc(x, x + 4, y, z, r, accent, cell),
    ...uprightDisc(x, x + 4.6, y, z, r - cell * 1.5, WHITE, cell),
    [x + 4.6, x + 5.2, y - 0.8, y + 0.8, z - 0.8, z + r * 0.6, GRAPHITE],
    [x + 4.6, x + 5.2, y - r * 0.5, y - 0.8, z - 0.8, z + 0.8, GRAPHITE],
    [x + 1, x + 3, y - 1.5, y + 1.5, z + r, z + r + 2, GRAPHITE],
    [x + 0.5, x + 3.5, y - 3, y + 3, z + r + 2, z + r + 3.5, accent],
  ];
}
function pitBoard(x, y, z, width, height, accent) {
  const rows = [accent, WHITE, WHITE, WHITE], lengths = [1, 0.8, 0.6, 0.9];
  const board = [[x, x + 2, y - width, y, z, z + height, GRAPHITE]];
  const rowHeight = height / (rows.length * 1.5 + 0.5);
  rows.forEach((colour, i) => {
    const top = z + height - rowHeight * (0.5 + i * 1.5);
    board.push([x + 2, x + 2.6, y - rowHeight * 0.5 - (width - rowHeight) * lengths[i], y - rowHeight * 0.5, top - rowHeight, top, colour]);
  });
  return board;
}
/** A trophy cup on a dark base (18 x 18 base, 30 tall), in `metal` (gold by default), stepped in `cell` units. */
function trophy(metal = GOLD, cell = 1.5) {
  const cup = [];
  for (let z = 14; z < 30; z += 2) cup.push(...disc(0, 0, 4 + (z - 14) * 0.45, z, z + 2, metal, cell));
  const handles = maskBoxes("yz", [-1, 0, 22], cell, [-15, 15, -6, 6], (u, v) => { const d = Math.abs(u) - 11.5; return Math.hypot(d, v) <= 4.5 && Math.hypot(d, v) >= 2.2 && Math.abs(u) > 9 ? metal : null; }, [0, 2.4]);
  return [
    [-9, 9, -9, 9, 0, 5, GRAPHITE], [-6, 6, -6, 6, 5, 7, metal],
    ...disc(0, 0, 2, 7, 14, metal, 1),
    ...cup, ...handles,
  ];
}

export {
  PANEL, PANEL_DEEP, rgbOf, hexOf, shade, mix, luminance, contrast, liftToContrast, LIGHT, ladder, FACE_SHADE,
  WHITE, LIGHT_GREY, MID_GREY, GRAPHITE, TARMAC, TYRE, SMOKED, GOLD, RAIN, AMBER, COMPOUND,
  EPS, subtractBox, separateBoxes, paint, move, scaleBoxes, turn, maskBoxes, disc, uprightDisc, car, screenMaskYZ,
  traceModel, renderSvg, num, toScreen, tyreStack, stopwatch, pitBoard, trophy,
};
