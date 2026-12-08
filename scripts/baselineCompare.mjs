/**
 * Compares the failing tests of a run with the recorded known failures.
 * known: [{ test, family }], actual: array of failing test names.
 */
export function compareFailures(known, actual) {
  const knownNames = new Set(known.map((entry) => entry.test));
  const actualNames = new Set(actual);
  return {
    newFailures: [...actualNames].filter((name) => !knownNames.has(name)).sort(),
    nowPassing: [...knownNames].filter((name) => !actualNames.has(name)).sort(),
  };
}
