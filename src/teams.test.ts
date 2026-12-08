// Team badges: a short name in the team's colour, replaced by the logo when its file loads.
import { existsSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { teamBadge, teamLogoUrl, teamShortName } from "./teams";
import { listedRaceFiles, loadRace } from "./testRaces";

const teams = [...new Set(listedRaceFiles.flatMap((file) => loadRace(file).drivers.map((driver) => driver.team)))];

/** Stand-ins for the page elements a badge is built from (tests run without a browser). */
function fakeElement() {
  const element = {
    className: "",
    textContent: "",
    style: {} as Record<string, string>,
    children: [] as unknown[],
    append: (...added: unknown[]) => element.children.push(...added),
    replaceChildren: (...added: unknown[]) => (element.children = added),
  };
  return element;
}

class FakeImage {
  static last: FakeImage;
  className = "";
  alt = "";
  src = "";
  onload = () => {};
  onerror = () => {};
  constructor() {
    FakeImage.last = this;
  }
}

function buildBadge(team: string) {
  vi.stubGlobal("document", { createElement: fakeElement });
  vi.stubGlobal("Image", FakeImage);
  const holder = teamBadge(team, "#123456") as unknown as ReturnType<typeof fakeElement>;
  return { holder, logo: FakeImage.last };
}

afterEach(() => vi.unstubAllGlobals());

describe("team badges", () => {
  it("has a logo file for every team of the latest season", () => {
    const latest = [...new Set(listedRaceFiles.filter((file) => file.startsWith("2026")).flatMap((file) => loadRace(file).drivers))];
    expect(latest.length).toBeGreaterThan(0);
    for (const { team } of latest) {
      const path = teamLogoUrl(team).replace(import.meta.env.BASE_URL, "");
      expect(existsSync(`public/${path}`), `${team}: ${path}`).toBe(true);
    }
  });

  it("gives every current team a short name of two or three capitals", () => {
    for (const team of teams) expect(teamShortName(team), team).toMatch(/^[A-Z]{2,3}$/);
  });

  it("keeps Ferrari, McLaren, Mercedes and Red Bull apart by their usual short names", () => {
    expect(["Ferrari", "McLaren", "Mercedes", "Red Bull Racing"].map(teamShortName)).toEqual(["FER", "MCL", "MER", "RBR"]);
  });

  it("tells AlphaTauri and Alpine apart", () => {
    expect(teamShortName("AlphaTauri")).not.toBe(teamShortName("Alpine"));
  });

  it("shortens a team it doesn't know to its first three letters", () => {
    expect(teamShortName("Toro Rosso")).toBe("TOR");
  });

  it("shows RB under Racing Bulls' logo", () => {
    expect(teamLogoUrl("RB")).toBe(teamLogoUrl("Racing Bulls"));
  });

  it("shows the short name in the team's colour until the logo loads", () => {
    const { holder, logo } = buildBadge("Ferrari");
    expect(holder.children).toMatchObject([{ textContent: "FER", style: { borderLeftColor: "#123456" } }]);
    expect(logo.src).toBe(teamLogoUrl("Ferrari"));
    expect(logo.alt).toBe("Ferrari");
  });

  it("swaps the short name for the logo once it loads", () => {
    const { holder, logo } = buildBadge("Ferrari");
    logo.onload();
    expect(holder.children).toEqual([logo]);
  });

  it("tries other file types, then keeps the short name if there is no logo", () => {
    const { holder, logo } = buildBadge("Toro Rosso");
    const tried = [logo.src];
    for (let failure = 0; failure < 5; failure++) {
      logo.onerror();
      if (logo.src !== tried.at(-1)) tried.push(logo.src);
    }
    expect(tried.map((url) => url.split(".").at(-1))).toEqual(["webp", "svg", "png"]);
    expect(holder.children).toMatchObject([{ textContent: "TOR" }]);
  });
});
