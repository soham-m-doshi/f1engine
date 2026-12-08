/// <reference types="vitest/config" />
import { resolve } from "node:path";
import { defineConfig } from "vite";

// Relative base so the built site works from any GitHub Pages sub-path.
export default defineConfig({
  base: "./",
  build: {
    rollupOptions: {
      // The app, plus the standalone preview pages the home strip's tour link and the docs point at.
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        walkthrough: resolve(import.meta.dirname, "previews/walkthrough.html"),
        animations: resolve(import.meta.dirname, "previews/animations.html"),
        icons: resolve(import.meta.dirname, "previews/icons.html"),
        panes: resolve(import.meta.dirname, "previews/panes.html"),
      },
    },
  },
  test: {
    // Many tests load a whole race and work out every car's progress and conditions; with three
    // seasons of races running side by side, a few seconds isn't enough.
    testTimeout: 60000,
  },
});
