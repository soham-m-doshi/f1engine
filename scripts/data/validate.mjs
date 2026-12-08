// Cross-checks of imported session timing against Jolpica's official classification
// (docs/data-sources.md, "Cross-check tests"). Conflicts are logged, never averaged away.
const TOLERANCE = 0.005;

/** An official time such as "1:43.615" in seconds, or null. */
export function officialSeconds(text) {
  const match = /^(?:(\d+):)?(\d{1,2}\.\d{1,3})$/.exec(text ?? "");
  return match ? Math.round((Number(match[1] ?? 0) * 60 + Number(match[2])) * 1000) / 1000 : null;
}

/** Each official qualifying time must be a lap that driver set in the imported timing. */
export function checkQualifying(session, officialRows) {
  const conflicts = [];
  const times = new Map(session.results.map((row) => [row.code, row]));
  for (const row of officialRows) {
    const code = row.Driver.code;
    const laps = session.drivers[code]?.time.filter((time) => time !== null) ?? [];
    for (const segment of ["Q1", "Q2", "Q3"]) {
      const official = officialSeconds(row[segment]);
      if (official === null || laps.some((time) => Math.abs(time - official) <= TOLERANCE)) continue;
      const nearest = laps.reduce((best, time) => (best === null || Math.abs(time - official) < Math.abs(best - official) ? time : best), null);
      conflicts.push({ code, check: `${segment} best lap`, official, imported: nearest });
    }
    if (!times.has(code)) conflicts.push({ code, check: "entry list", official: row.position, imported: null });
  }
  return conflicts;
}

/** Each driver's lap count in a sprint must be within one of the official count. */
export function checkSprint(session, officialRows) {
  const conflicts = [];
  for (const row of officialRows) {
    const code = row.Driver.code;
    const imported = session.drivers[code]?.lap.at(-1) ?? 0;
    const official = Number(row.laps);
    if (Math.abs(imported - official) > 1) conflicts.push({ code, check: "lap count", official, imported });
  }
  return conflicts;
}
