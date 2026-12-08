export function compareFailures(
  known: { test: string; family: string }[],
  actual: string[],
): { newFailures: string[]; nowPassing: string[] };
