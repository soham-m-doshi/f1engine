import { modeFromUrl } from "./modes";

/** Session-storage key that remembers the intro has been seen in this browser session. */
export const INTRO_SEEN_KEY = "f1-intro-seen";

/** When each part of the intro appears, in seconds after it starts. */
export const INTRO_TIMING = {
  /** The last car has left the screen and the mark is complete. */
  markDone: 5.6,
  /** The name starts to fade in only once the whole mark is drawn and the last car has gone. */
  nameStart: 5.6,
  /** How long the name takes to fade in. */
  nameFade: 0.6,
  /** Next starts to fade in once the name is fully visible. */
  nextAt: 6.2,
  /** How long Next takes to fade in. */
  nextFade: 0.4,
  /** How long the fade out into the home panes takes. */
  exitSeconds: 0.45,
} as const;

/** What is visible at `seconds` into the intro (everything at once when motion is reduced). */
export function introStateAt(seconds: number, reducedMotion: boolean): { drawTime: number; nameOpacity: number; nextOpacity: number; nextEnabled: boolean } {
  if (reducedMotion) return { drawTime: INTRO_TIMING.markDone, nameOpacity: 1, nextOpacity: 1, nextEnabled: true };
  const t = Math.max(seconds, 0);
  return {
    drawTime: Math.min(t, INTRO_TIMING.markDone),
    nameOpacity: Math.min(Math.max((t - INTRO_TIMING.nameStart) / INTRO_TIMING.nameFade, 0), 1),
    nextOpacity: Math.min(Math.max((t - INTRO_TIMING.nextAt) / INTRO_TIMING.nextFade, 0), 1),
    nextEnabled: t >= INTRO_TIMING.nextAt,
  };
}

/** The intro opens only at the plain home address (deep links go straight to their screen), once per browser session. */
export function shouldShowIntro(search: string, storage: () => Storage): boolean {
  if (modeFromUrl(search) !== "home") return false;
  const params = new URLSearchParams(search);
  if (params.has("mode")) return false;
  try {
    return storage().getItem(INTRO_SEEN_KEY) === null;
  } catch {
    return true;
  }
}

/** Remember the intro was seen; a failing storage just means it shows again next load. */
export function markIntroSeen(storage: () => Storage): void {
  try {
    storage().setItem(INTRO_SEEN_KEY, "1");
  } catch {
    // Storage blocked: the intro will show on every load, which is the intended fallback.
  }
}
