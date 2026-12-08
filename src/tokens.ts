/**
 * The colour tokens the canvas drawing code uses (TOK-12). A canvas can't use `var(--...)`, so the
 * values are copied from `:root` in `src/style.css`; `src/tokens.test.ts` fails if the two drift.
 * Each key is the CSS name in camel case (`textFaint` is `--text-faint`).
 */
export const COLOR_TOKENS = {
  text: "#ffffff",
  textFaint: "#8c8c8c",
  border: "#2a2a2a",
  accent: "#e8002d",
  statusWarn: "#ffd12e",
  ink: "#111111",
  trackPaint: "#e8e8e8",
  trackEdge: "#4a4a4a",
} as const;
