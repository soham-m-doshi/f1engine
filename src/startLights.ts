const LIGHT_COUNT = 5;
/** How long "LIGHTS OUT" stays up after the start. */
const LIGHTS_OUT_MESSAGE_SECONDS = 2;

/**
 * How many of the five red lights are on, `raceSeconds` from lights out (negative = before).
 * They come on one a second over the last five seconds and all go out at the start.
 */
export function lightsOn(raceSeconds: number): number {
  if (raceSeconds >= 0) return 0;
  return Math.max(0, Math.min(LIGHT_COUNT, Math.floor(raceSeconds + LIGHT_COUNT) + 1));
}

/** The starting lights gantry shown over the top of the map during the start. */
export class StartLights {
  private readonly element: HTMLDivElement;
  private readonly lights: HTMLSpanElement[];
  private readonly message: HTMLSpanElement;

  constructor(container: HTMLElement) {
    this.element = document.createElement("div");
    this.element.className = "start-lights";
    this.element.setAttribute("aria-label", "Starting lights");
    this.lights = Array.from({ length: LIGHT_COUNT }, () => {
      const light = document.createElement("span");
      light.className = "start-light";
      return light;
    });
    this.message = document.createElement("span");
    this.message.className = "start-lights-message";
    this.message.textContent = "Lights out";
    this.element.append(...this.lights, this.message);
    container.append(this.element);
  }

  update(raceSeconds: number): void {
    const visible = raceSeconds < LIGHTS_OUT_MESSAGE_SECONDS;
    this.element.classList.toggle("hidden", !visible);
    if (!visible) return;
    const on = lightsOn(raceSeconds);
    this.lights.forEach((light, index) => light.classList.toggle("on", index < on));
    this.element.classList.toggle("out", raceSeconds >= 0);
  }
}
