// Shared by the pace study scripts (team_pace.ts, engine_aero.ts): engine groups and air density.

/** Engine maker of each 2026 team (an assumption stated in each report). */
export const ENGINE_GROUPS: Record<string, string> = {
  Mercedes: "Mercedes",
  McLaren: "Mercedes",
  Williams: "Mercedes",
  Alpine: "Mercedes",
  Ferrari: "Ferrari",
  "Haas F1 Team": "Ferrari",
  Cadillac: "Ferrari",
  "Red Bull Racing": "Red Bull Ford",
  "Racing Bulls": "Red Bull Ford",
  "Aston Martin": "Honda",
  Audi: "Audi",
};
export const GROUP_ORDER = ["Mercedes", "Ferrari", "Red Bull Ford", "Honda", "Audi"];

/** Gas constants of dry air and water vapour, J/(kg·K). */
export const R_DRY = 287.058;
export const R_VAPOUR = 461.495;

/** Saturation vapour pressure over water, hPa (Tetens/Magnus). */
function saturationPressure(celsius: number): number {
  return 6.1078 * 10 ** ((7.5 * celsius) / (celsius + 237.3));
}

/** Moist-air density, kg/m³: ρ = p_d/(R_d·T) + p_v/(R_v·T). */
export function airDensity(pressureHpa: number, celsius: number, humidityPercent: number): number {
  const kelvin = celsius + 273.15;
  const vapour = (humidityPercent / 100) * saturationPressure(celsius);
  const dry = pressureHpa - vapour;
  return (dry * 100) / (R_DRY * kelvin) + (vapour * 100) / (R_VAPOUR * kelvin);
}
