// The app's track map without a screen, to measure where cars are really drawn.
import type { Point, Replay, Standing } from "../src/replayData";
import { type CarStates, TrackView } from "../src/trackView";

export interface HeadlessMap {
  view: TrackView;
  /** Where the map draws a car at a replay time, in metres; null if it isn't drawn. */
  drawnAt(standing: Standing, seconds: number): Point | null;
}

export function headlessMap(replay: Replay): HeadlessMap {
  // The map needs only a canvas size and text widths.
  Object.assign(globalThis, { window: { devicePixelRatio: 1 } });
  const context = { setTransform() {}, measureText: (text: string) => ({ width: text.length * 6.5 }), font: "" };
  const canvas = { getContext: () => context, getBoundingClientRect: () => ({ width: 900, height: 600 }), width: 900, height: 600 };
  const view = new TrackView(canvas as unknown as HTMLCanvasElement, replay, []);
  view.resize();
  const inside = view as unknown as { cars: CarStates; scale: number; carPosition(standing: Standing): Point | null };
  return {
    view,
    drawnAt(standing, seconds) {
      inside.cars = { focused: [], inGarage: new Set(), parked: new Map(), seconds, didNotStart: new Set() };
      const spot = inside.carPosition(standing);
      return spot && [spot[0] / inside.scale / 10, spot[1] / inside.scale / 10];
    },
  };
}
