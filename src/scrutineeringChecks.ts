// Scrutineering: every kind of bug found so far, checked on every exported race (2024-2026), so a
// problem fixed at one track can't be quietly waiting at another. See docs/scrutineering.md for
// the bug catalogue each check comes from. Run with: npm run scrutineering (one test file per
// season, so the seasons run in parallel)
import { describe, expect, it, vi } from "vitest";
import { buildNotifications } from "./notifications";
import { lapFraction, nearestOnPolyline, positionAt, standingsAt, typicalLapSeconds, type Point, type Replay, type Standing } from "./replayData";
import { findRetirements } from "./retirements";
import { reportedRetirementCause } from "./retirementCauses";
import { listedRaceFiles, loadRace, prepareRace, raceFiles } from "./testRaces";
import { timingLineGaps } from "./timingGaps";
import { passByBox, passFault } from "./pitSpeedCheck";
import { pitSpeedLimit } from "./pitSpeedLimits";
import { smoothDisplayPositions } from "./smoothing";
import { TrackView, type CarStates } from "./trackView";

const listed = new Set(listedRaceFiles);
/** In a quarter second, a drawn car may move at most this much (m) further than its readings did. */
const MAX_EXTRA_STEP_METRES = 10;
/** A drawn car moving while its readings do (over 2 m a quarter second) keeps at least this share of their speed. */
const MIN_DRAWN_SPEED_SHARE = 0.5;
const MOVING_STEP_METRES = 2;
/**
 * A car can't move sideways without moving forward: over one second (four steps) a drawn car moves
 * at most this far (m) while the car itself moved under SLIDE_REAL_METRES (Sainz stopped before
 * sliding across lanes, Soham, 2026-11-10).
 */
const MAX_SLIDE_METRES = 3;
const SLIDE_REAL_METRES = 1;
const SLIDE_WINDOW_STEPS = 4;
/** Each stop is followed this long (seconds) either side of the timing's pit-lane spell. */
const AROUND_STOP_SECONDS = 15;

/** The map as the app draws it, on a stand-in canvas (only its size matters). */
function mapOf(replay: Replay): TrackView {
  const context = { setTransform() {}, measureText: (text: string) => ({ width: text.length * 6.5 }), font: "" };
  const canvas = { getContext: () => context, getBoundingClientRect: () => ({ width: 900, height: 600 }), width: 900, height: 600 };
  vi.stubGlobal("window", { devicePixelRatio: 1 });
  const view = new TrackView(canvas as unknown as HTMLCanvasElement, replay, []);
  view.resize();
  return view;
}
/** Retirements no source gives a reason for (none left: checked 2026-10-31). */
const NO_REPORTED_REASON = new Set<string>();

const lapLength = (replay: Replay) =>
  replay.track.outline.reduce((sum, [x, y], i, outline) => {
    const [nx, ny] = outline[(i + 1) % outline.length];
    return sum + Math.hypot(nx - x, ny - y);
  }, 0);

/** A grid car may read this far past the drawn line (feed noise); pole sits at most this far behind it. */
const GRID_PAST_LINE_METRES = 15;
/** Half a second after lights out, no car is further than this (seconds) behind the one ahead. */
const START_INTERVAL_SECONDS = 2;
const POLE_BEHIND_LINE_METRES = 30;
/** Pit-lane starters released within this long of lights out (seconds) are checked against the grid. */
const RELEASE_WITHIN_SECONDS = 60;
/** A pit lane may be this much shorter (share of a lap) than the same track's longest season. */
const PIT_LANE_END_TOLERANCE = 0.02;
/** A Safety Car this soon (seconds) after a red flag is the restart procedure. */
const RESTART_WINDOW_SECONDS = 45 * 60;
/** The tower's progress for a car stays within this share of a lap of where the map draws it, for all but PROGRESS_MAP_MISS_SHARE of samples. */
const PROGRESS_MAP_TOLERANCE = 0.05;
const PROGRESS_MAP_MISS_SHARE = 0.02;
/** Every exported race's pit lane, by track, to compare seasons (all seasons share coordinates). */
const pitLanes = new Map<string, { file: string; lane: Point[] }[]>();
/** Places named differently from one season to another. */
const SAME_TRACK: Record<string, string> = { "Miami Gardens": "Miami", "Monte Carlo": "Monaco" };
const trackName = (replay: Replay) => SAME_TRACK[replay.location] ?? replay.location;
const locations = new Map<string, string>();
for (const file of raceFiles) {
  const replay = loadRace(file);
  locations.set(file, replay.location);
  if (replay.track.pitLane.length < 2) continue; // no pit lane exported (Monaco 2026)
  const list = pitLanes.get(trackName(replay)) ?? [];
  list.push({ file, lane: replay.track.pitLane });
  pitLanes.set(trackName(replay), list);
}

/**
 * Groups of checks, which a run can pick or skip (npm run scrutineering -- --only pitlane,start
 * --skip pace); scripts/scrutineering.mjs lists them.
 */
export const CHECK_GROUPS = ["pitlane", "start", "order", "gaps", "pace", "racecontrol", "retirements", "pitstops", "track", "flying"] as const;
type CheckGroup = (typeof CHECK_GROUPS)[number];
/** A check, titled with its group so a run can pick groups by name. */
const check = (group: CheckGroup, name: string, test: () => void) => it(`[${group}] ${name}`, test);

/** Runs every check on every exported race of one season. */
export function scrutinize(season: number): void {
  for (const file of raceFiles.filter((name) => name.startsWith(`${season}-`))) {
    // The track name is in the title so a run can pick tracks (npm run scrutineering -- --track budapest).
    describe(`Scrutineering ${file} (${locations.get(file)})`, () => {
      // Track and race-control checks read the race as exported; the rest need it prepared the way
      // the app prepares it, which is the slow part, so that's only done if one of them runs.
      const raw = loadRace(file);
      let prepared: ReturnType<typeof prepareRace> | undefined;
      const ready = () => (prepared ??= prepareRace(file));
      const race = `${raw.year} ${raw.location}`;

      check("pitlane", "has a pit lane that is a real path beside the track (not a frozen single point)", () => {
        const replay = raw;
        const lane = replay.track.pitLane;
        const distinct = new Set(lane.map((point) => point.join(","))).size;
        expect(distinct, race).toBeGreaterThanOrEqual(20);
        const xs = lane.map(([x]) => x);
        const ys = lane.map(([, y]) => y);
        expect(Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)), race).toBeGreaterThan(2000);
        for (const end of [lane[0], lane[lane.length - 1]]) {
          const { index } = nearestOnPolyline(replay.track.outline, end, true);
          const [x, y] = replay.track.outline[index];
          expect(Math.hypot(end[0] - x, end[1] - y), `${race} pit lane end`).toBeLessThan(800);
        }
      });

      check("start", "has its start line on the main straight, within 6% of a lap of the finish line", () => {
        const replay = raw;
        if (!replay.track.startLine) return;
        const fraction = lapFraction(replay.track.outline, replay.track.startLine);
        expect(Math.min(fraction, 1 - fraction), race).toBeLessThan(0.06);
      });

      check("start", "lines the grid up behind the drawn start / finish line (no car past it, pole right behind it)", () => {
        const { replay } = ready();
        const { outline, startLine } = replay.track;
        if (!startLine) return;
        const length = lapLength(replay);
        const lineAt = lapFraction(outline, startLine);
        const frame = Math.round(replay.lightsOut / replay.frameSeconds);
        // Metres from the drawn line, positive ahead of it, for each car on the grid at lights out.
        const ahead = replay.drivers
          .filter((driver) => !driver.pitLaneStart && driver.gridPosition !== null && driver.x[frame] !== null)
          .map((driver) => {
            const along = (((lapFraction(outline, [driver.x[frame]!, driver.y[frame]!]) - lineAt + 1.5) % 1) - 0.5) * length;
            return { driver, metres: along / 10 };
          });
        for (const { driver, metres } of ahead) expect(metres, `${race} ${driver.code} past the line`).toBeLessThan(GRID_PAST_LINE_METRES);
        const pole = ahead.find(({ driver }) => driver.gridPosition === 1);
        if (pole) expect(pole.metres, `${race} pole behind the line`).toBeGreaterThan(-POLE_BEHIND_LINE_METRES);
      });

      check("start", "releases pit-lane starters only once the whole grid has passed the pit exit (behind every grid car)", () => {
        const { replay, timeline, conditions } = ready();
        for (const starter of replay.drivers.filter((driver) => driver.pitLaneStart)) {
          const release = starter.pitStops.find((stop) => stop.entry < replay.lightsOut)?.exit;
          // A spell ending much later is a stop at the end of lap 1, after which cars can be behind
          // anyone (Gasly, Miami 2025, behind Lawson and Doohan's lap 1 crash).
          if (release === undefined || release > replay.lightsOut + RELEASE_WITHIN_SECONDS) continue;
          const standings = standingsAt(replay, timeline, conditions, release + 1);
          const place = standings.findIndex((standing) => standing.driver === starter);
          const started = (number: string) => replay.results.find((result) => result.number === number)?.status !== "Did not start";
          const gridBehind = standings
            .slice(place + 1)
            .filter(({ driver, condition }) => !driver.pitLaneStart && condition !== "RETIRED" && driver.gridPosition !== null && started(driver.number));
          expect(gridBehind.map((standing) => standing.driver.code), `${race} ${starter.code} released ahead of grid cars`).toEqual([]);
        }
      });

      check("pitlane", "has a pit lane as long as the same track's other seasons (not cut short by more than 2% of a lap)", () => {
        const replay = raw;
        const others = pitLanes.get(trackName(replay))?.filter((other) => other.file !== file) ?? [];
        if (others.length === 0 || replay.track.pitLane.length < 2) return;
        // Feeds cut pit lanes short (a trace that starts late or stops early), never longer, so the
        // earliest entry and latest exit of any season are the real ones. Every lane's ends are
        // measured on this race's track (seasons' timing lines differ), as shares of the lap from its
        // line, negative before it.
        const at = (point: Point) => {
          const share = lapFraction(replay.track.outline, point);
          return share > 0.5 ? share - 1 : share;
        };
        const mine = replay.track.pitLane;
        const earliestEntry = Math.min(...others.map(({ lane }) => at(lane[0])));
        const latestExit = Math.max(...others.map(({ lane }) => at(lane[lane.length - 1])));
        expect(at(mine[0]) - earliestEntry, `${race} pit entry`).toBeLessThan(PIT_LANE_END_TOLERANCE);
        expect(latestExit - at(mine[mine.length - 1]), `${race} pit exit`).toBeLessThan(PIT_LANE_END_TOLERANCE);
      });

      check("start", "starts every interval near zero at lights out (not the seconds since the replay began)", () => {
        const { replay, timeline, conditions } = ready();
        const standings = standingsAt(replay, timeline, conditions, replay.lightsOut + 0.5);
        const big = standings
          .filter(({ interval }) => interval && "seconds" in interval && interval.seconds > START_INTERVAL_SECONDS)
          .map(({ driver, interval }) => `${driver.code} +${(interval as { seconds: number }).seconds.toFixed(1)}`);
        expect(big, race).toEqual([]);
      });

      check("start", "has a front-runner leading and no back-of-grid car in the top five once the grid order is released", () => {
        const { replay, timeline, conditions } = ready();
        const standings = standingsAt(replay, timeline, conditions, replay.lightsOut + 16);
        const grid = (index: number) => standings[index].driver.gridPosition ?? 99;
        expect(grid(0), race).toBeLessThanOrEqual(5);
        for (let place = 0; place < 5; place++) expect(grid(place), `${race} P${place + 1}`).toBeLessThan(15);
      });

      check("gaps", "gives official gaps at the line in the official order, every lap (what modelling uses)", () => {
        const { replay } = ready();
        const lastLap = Math.max(...replay.drivers.flatMap((driver) => driver.laps.map((lap) => lap.lap)));
        const wrong: string[] = [];
        for (let lap = replay.firstLap; lap <= lastLap; lap++) {
          // Crossing order must follow the official positions recorded for that lap (crossings in the
          // pit lane, timed at its own line, aside).
          const gaps = timingLineGaps(replay, lap).filter(({ inPitLane }) => !inPitLane);
          const positions = gaps.map(({ driver }) => driver.laps.find((timed) => timed.lap === lap)?.position ?? null);
          positions.forEach((position, i) => {
            const before = positions.slice(0, i).filter((p): p is number => p !== null);
            if (position !== null && before.some((p) => p > position)) wrong.push(`lap ${lap} ${gaps[i].driver.code} P${position}`);
          });
          if (gaps.some(({ interval }) => interval < 0)) wrong.push(`lap ${lap}: a negative interval`);
        }
        expect(wrong, race).toEqual([]);
      });

      check("order", "keeps each car's tower progress where the map draws it (within 5% of a lap)", () => {
        const { replay, timeline, positions, conditions } = ready();
        let checked = 0;
        const off: string[] = [];
        // Retired cars and non-starters are drawn where they stopped but counted by official laps.
        const retiredAt = new Map(findRetirements(replay, conditions).map((r) => [r.code, r.label === "DNS" ? -Infinity : r.incidentTime]));
        const out = (driver: Replay["drivers"][number], index: number, frame: number) =>
          frame * replay.frameSeconds >= (retiredAt.get(driver.code) ?? Infinity) || conditions[index][frame] === "RETIRED";
        const from = Math.ceil((replay.lightsOut + 20) / replay.frameSeconds);
        const to = Math.floor(replay.raceFinish / replay.frameSeconds);
        const every = Math.round(5 / replay.frameSeconds);
        replay.drivers.forEach((driver, index) => {
          for (let frame = from; frame < to; frame += every) {
            const seconds = frame * replay.frameSeconds;
            const fraction = positions[index].fraction[frame];
            const pitting = driver.pitStops.some((stop) => stop.entry - 10 < seconds && seconds < stop.exit + 10);
            if (Number.isNaN(fraction) || pitting || driver.x[frame] === null || out(driver, index, frame)) continue;
            const progress = timeline[index][frame];
            const apart = Math.abs((((progress - fraction) % 1) + 1.5) % 1 - 0.5);
            checked++;
            if (apart > PROGRESS_MAP_TOLERANCE) off.push(`${driver.code} at ${Math.round(seconds - replay.lightsOut)} s (${apart.toFixed(2)} lap)`);
          }
        });
        expect(off.length / Math.max(checked, 1), `${race}: ${off.length}/${checked} off, e.g. ${off.slice(0, 4).join("; ")}`).toBeLessThan(PROGRESS_MAP_MISS_SHARE);
      });

      check("order", "keeps cars in timing order mid-lap when the timing has them 2 s apart at both ends of the lap", () => {
        const { replay, timeline } = ready();
        let checked = 0;
        let wrong = 0;
        const lapOf = (driver: Replay["drivers"][number], lap: number) => driver.laps.find((l) => l.lap === lap);
        const pitting = (driver: Replay["drivers"][number], from: number, to: number) =>
          driver.pitStops.some((stop) => stop.exit > from - 5 && stop.entry < to + 5);
        replay.drivers.forEach((ahead, a) => {
          replay.drivers.forEach((behind, b) => {
            if (a === b) return;
            for (const aheadLap of ahead.laps) {
              const [behindLap, aheadNext, behindNext] = [lapOf(behind, aheadLap.lap), lapOf(ahead, aheadLap.lap + 1), lapOf(behind, aheadLap.lap + 1)];
              if (aheadLap.end == null || behindLap?.end == null || aheadNext?.end == null || behindNext?.end == null) continue;
              if (behindLap.end - aheadLap.end <= 2 || behindNext.end - aheadNext.end <= 2) continue;
              if (pitting(ahead, aheadLap.end, behindNext.end) || pitting(behind, aheadLap.end, behindNext.end)) continue;
              const frame = Math.round((behindLap.end + aheadNext.end) / 2 / replay.frameSeconds);
              checked++;
              if (timeline[a][frame] < timeline[b][frame]) wrong++;
            }
          });
        });
        expect(wrong / Math.max(checked, 1), race).toBeLessThan(0.01);
      });

      check("pace", "never moves a car faster than is believable (frozen feeds catching up)", () => {
        const { replay, timeline } = ready();
        const red = replay.trackStatus.filter((change) => change.status === "RED").map((change) => change.start);
        replay.drivers.forEach((driver, index) => {
          const laps = driver.laps.filter((lap) => lap.end != null).map((lap) => lap.end! - lap.start).sort((a, b) => a - b);
          if (laps.length < 5) return;
          // The same typical lap the tower uses (stoppage and Safety Car laps left out).
          const fastestPerFrame = replay.frameSeconds / (typicalLapSeconds(replay, driver)! * 0.6);
          const from = Math.ceil(replay.lightsOut / replay.frameSeconds) + 1;
          // Up to just before the flag: finishers then step to "laps + half a lap" by design.
          const to = Math.min(Math.floor(replay.raceFinish / replay.frameSeconds) - 12, timeline[index].length - 1);
          // One assertion per car, on its biggest step: an assertion per frame took minutes.
          let worst = { step: -Infinity, seconds: 0 };
          for (let frame = from; frame <= to; frame++) {
            const seconds = frame * replay.frameSeconds;
            const step = timeline[index][frame] - timeline[index][frame - 1];
            if (step > worst.step && !red.some((start) => Math.abs(seconds - start) < 600)) worst = { step, seconds };
          }
          expect(worst.step, `${race} ${driver.code} at ${Math.round(worst.seconds - replay.lightsOut)} s`).toBeLessThanOrEqual(fastestPerFrame);
        });
      });

      check("racecontrol", "announces every Safety Car and VSC with race control's message", () => {
        const replay = raw;
        if (!replay.raceControl.some((message) => message.kind === "safetyCar")) return; // export predates SC messages
        const afterRedFlag = (seconds: number) =>
          replay.trackStatus.some((red) => red.status === "RED" && red.start < seconds && seconds - red.start < RESTART_WINDOW_SECONDS);
        replay.trackStatus.forEach((change, i) => {
          const starts = (change.status === "SC" || change.status === "VSC") && replay.trackStatus[i - 1]?.status !== change.status;
          // Within 45 min of a red flag the race resumes behind the Safety Car: part of the restart, with no
          // new deployment message (Monaco 2026: "SAFETY CAR LIGHTS ON", then "STANDING START").
          if (!starts || change.start < 0 || afterRedFlag(change.start)) return;
          const said = replay.raceControl.some((message) => message.kind === "safetyCar" && Math.abs(message.time - change.start) < 30);
          expect(said, `${race} ${change.status} at ${Math.round(change.start - replay.lightsOut)} s`).toBe(true);
        });
      });

      check("racecontrol", "explains every red flag with the incident that caused it", () => {
        const { replay, conditions } = ready();
        for (const notice of buildNotifications(replay, conditions).filter((n) => n.kind === "redFlag")) {
          expect(notice.text, race).toMatch(/after/);
        }
      });

      check("retirements", "keeps every retired car somewhere sensible, with a reason", () => {
        const { replay, conditions } = ready();
        for (const retirement of findRetirements(replay, conditions)) {
          if (retirement.label === "DNS") continue; // never on track, never in a pit box
          const name = `${race} ${retirement.code}`;
          expect(retirement.inGarageFrom, name).toBeGreaterThanOrEqual(retirement.incidentTime - 1);
          if (retirement.parkedAt) {
            const { index } = nearestOnPolyline(replay.track.outline, retirement.parkedAt, true);
            const [x, y] = replay.track.outline[index];
            expect(Math.hypot(retirement.parkedAt[0] - x, retirement.parkedAt[1] - y), `${name} parked spot`).toBeLessThan(1000);
          }
          const key = `${replay.year}-${replay.round}-${retirement.code}`;
          // DSQ and NC cars finished on track: there is no retirement to explain.
          if (listed.has(file) && retirement.label !== "DSQ" && retirement.label !== "NC" && !NO_REPORTED_REASON.has(key)) {
            expect(reportedRetirementCause(replay.year, replay.round, retirement.code), `${name} reason`).not.toBeNull();
          }
        }
      });

      check("pitstops", "has believable pit stops (inside the pit-lane spell, at most 30 minutes in the garage, never shown under 1.5 s)", () => {
        const replay = raw;
        for (const driver of replay.drivers) {
          for (const stop of driver.pitStops) {
            expect(stop.exit, `${race} ${driver.code}`).toBeGreaterThan(stop.entry);
            if (stop.boxIn === null || stop.boxOut === null) continue;
            // Shorter stops are under-measured: shown without a time (MIN_REAL_STOP_SECONDS).
            expect(stop.boxOut - stop.boxIn, `${race} ${driver.code} stationary`).toBeLessThanOrEqual(1800); // garage repairs can take minutes (Stroll, Melbourne 2026: 17)
            expect(stop.boxIn, `${race} ${driver.code}`).toBeGreaterThanOrEqual(stop.entry - 1);
            expect(stop.boxOut, `${race} ${driver.code}`).toBeLessThanOrEqual(stop.exit + 1);
          }
        }
      });

      check("flying", "draws no car over the pit lane speed limit near its box", () => {
        // Prepared afresh and smoothed as the app does before drawing, which changes the readings.
        const { replay, positions, timeline, conditions } = prepareRace(file);
        const map = mapOf(replay) as unknown as { cars: CarStates; scale: number; carPosition(standing: Standing): Point | null };
        smoothDisplayPositions(replay, positions, timeline);
        const limit = pitSpeedLimit(replay.year, raw.location);
        const faults: string[] = [];
        for (const driver of replay.drivers) {
          const lastSeen = driver.laps.at(-1)?.end ?? 0;
          const spotAt = (seconds: number): Point | null => {
            map.cars = { focused: [], inGarage: new Set(), parked: new Map(), seconds, didNotStart: new Set() };
            const standing = standingsAt(replay, timeline, conditions, seconds).find((s) => s.driver === driver)!;
            const spot = map.carPosition(standing);
            // Canvas pixels to metres.
            return spot && [spot[0] / map.scale / 10, spot[1] / map.scale / 10];
          };
          for (const stop of driver.pitStops) {
            // Pit-lane starts and cars that retire in the pits have their own checks.
            if (stop.entry < replay.lightsOut || stop.exit + AROUND_STOP_SECONDS > lastSeen) continue;
            const pass = passByBox(spotAt, stop);
            const fault = pass && passFault(pass, limit);
            if (fault) faults.push(`${driver.code} ${fault}`);
          }
        }
        expect(faults, race).toEqual([]);
      });

      check("pitlane", "draws every pit stop into, along and out of the pit lane without a jump or a stall (Hamilton, Albon, Sao Paulo 2026)", () => {
        const { replay, timeline, conditions } = ready();
        const map = mapOf(replay) as unknown as { cars: CarStates; scale: number; carPosition(standing: Standing): Point | null };
        const jumps: string[] = [];
        for (const driver of replay.drivers) {
          const lastSeen = driver.laps.at(-1)?.end ?? 0;
          for (const stop of driver.pitStops) {
            // Pit-lane starts have their own check; a car that retires in the pits is parked instead.
            if (stop.entry < replay.lightsOut || stop.exit + AROUND_STOP_SECONDS > lastSeen) continue;
            let previous: Point | null = null;
            let worst = { metres: 0, at: 0 };
            let stall = { share: 1, at: 0 };
            let slide = { metres: 0, at: 0 };
            const recent: { drawn: number; real: number }[] = [];
            for (let seconds = stop.entry - AROUND_STOP_SECONDS; seconds <= stop.exit + AROUND_STOP_SECONDS; seconds += 0.25) {
              map.cars = { focused: [], inGarage: new Set(), parked: new Map(), seconds, didNotStart: new Set() };
              const standing = standingsAt(replay, timeline, conditions, seconds).find((s) => s.driver === driver)!;
              const spot = map.carPosition(standing);
              const [now, before] = [positionAt(replay, driver, seconds), positionAt(replay, driver, seconds - 0.25)];
              if (spot && previous && now && before) {
                // A teleport is the drawn car moving further than the car itself did.
                const drawn = Math.hypot(spot[0] - previous[0], spot[1] - previous[1]) / map.scale / 10;
                const real = Math.hypot(now[0] - before[0], now[1] - before[1]) / 10;
                const extra = drawn - real;
                if (extra > worst.metres) worst = { metres: extra, at: seconds };
                // A stall is the drawn car held back while the car itself really moved, in any one step.
                if (real > MOVING_STEP_METRES && drawn / real < stall.share) stall = { share: drawn / real, at: seconds };
                recent.push({ drawn, real });
                const lastSecond = recent.slice(-SLIDE_WINDOW_STEPS);
                const [drawnSecond, realSecond] = [lastSecond.reduce((a, b) => a + b.drawn, 0), lastSecond.reduce((a, b) => a + b.real, 0)];
                if (lastSecond.length === SLIDE_WINDOW_STEPS && realSecond < SLIDE_REAL_METRES && drawnSecond > slide.metres) slide = { metres: drawnSecond, at: seconds };
              }
              previous = spot;
            }
            if (worst.metres > MAX_EXTRA_STEP_METRES) jumps.push(`${driver.code} +${Math.round(worst.metres)} m at ${Math.round(worst.at)} s`);
            if (slide.metres > MAX_SLIDE_METRES) jumps.push(`${driver.code} slides ${slide.metres.toFixed(1)} m while stopped at ${Math.round(slide.at)} s`);
            if (stall.share < MIN_DRAWN_SPEED_SHARE) jumps.push(`${driver.code} stalls to ${Math.round(stall.share * 100)}% at ${Math.round(stall.at)} s`);
          }
        }
        expect(jumps, race).toEqual([]);
      });

      check("pitstops", "labels a pit visit a drive-through only when race control gave one", () => {
        const { replay, conditions } = ready();
        const notes = buildNotifications(replay, conditions);
        for (const note of notes.filter((n) => n.text === "Drive-through" || n.text === "Stop-go")) {
          const given = replay.raceControl.some(
            (m) => m.kind === "penalty" && m.time < note.time && m.message.includes(`(${note.code})`) && /DRIVE.?THROUGH|STOP.?(AND|&|\/).?GO/.test(m.message),
          );
          expect(given, `${race} ${note.code}`).toBe(true);
        }
      });

      check("track", "has a lap long enough to be the real circuit (3-7.5 km)", () => {
        const { replay } = ready(); // the outline with its tiny loops removed, as drawn
        expect(lapLength(replay) / 10, race).toBeGreaterThan(3000);
        expect(lapLength(replay) / 10, race).toBeLessThan(7500);
      });
    });
  }
}
