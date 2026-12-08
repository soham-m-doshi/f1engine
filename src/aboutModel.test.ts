import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CREDITS, ESTIMATE_NOTES, TAKEDOWN_URL } from "./aboutModel";

/** The data families named in docs/data-sources.md section 8 (the credit lines), plus Pirelli from section 1. */
function familiesInSection8(): string[] {
  const text = readFileSync("docs/data-sources.md", "utf8");
  const start = text.indexOf("## 8. Legal and credits");
  const end = text.indexOf("## 9. Rollout");
  const section = text.slice(start, end);
  const families = ["OpenF1", "Jolpica", "RaceData", "Open-Meteo", "FastF1", "TracingInsights", "MultiViewer", "bacinger"];
  return families.filter((family) => section.includes(family));
}

describe("credits", () => {
  it("name every data family in docs/data-sources.md section 8", () => {
    const families = familiesInSection8();
    expect(families.length).toBe(8);
    const listed = CREDITS.map((credit) => credit.family);
    for (const family of families) expect(listed).toContain(family);
    expect(listed).toContain("Pirelli");
  });

  it("give every credit an address, a licence and a note", () => {
    for (const credit of CREDITS) {
      expect(credit.address.trim(), credit.name).not.toBe("");
      expect(credit.licence.trim(), credit.name).not.toBe("");
      expect(credit.note.trim(), credit.name).not.toBe("");
    }
  });

  it("list each family once", () => {
    const families = CREDITS.map((credit) => credit.family);
    expect(new Set(families).size).toBe(families.length);
  });

  it("explain every kind of estimate", () => {
    expect(ESTIMATE_NOTES.length).toBe(6);
  });

  it("point takedown requests at the Issues page, not an email address", () => {
    expect(TAKEDOWN_URL).toBe("https://github.com/sohammd2/f1-race-companion/issues");
    expect(TAKEDOWN_URL).not.toContain("@");
  });
});
