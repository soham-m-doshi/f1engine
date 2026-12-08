const TEAM_SHORT_NAMES: Record<string, string> = {
  "Red Bull Racing": "RBR",
  Mercedes: "MER",
  Ferrari: "FER",
  McLaren: "MCL",
  "Aston Martin": "AMR",
  Alpine: "ALP",
  AlphaTauri: "AT",
  Williams: "WIL",
  "Racing Bulls": "RB",
  "Haas F1 Team": "HAA",
  Audi: "AUD",
  Cadillac: "CAD",
  "Kick Sauber": "SAU",
  RB: "RB",
};

export function teamShortName(team: string): string {
  return TEAM_SHORT_NAMES[team] ?? team.slice(0, 3).toUpperCase();
}

/** Logo files go in public/teams/, named like "red-bull-racing.webp" (or .svg / .png). */
const LOGO_EXTENSIONS = ["webp", "svg", "png"];

/** Teams whose logo is an .svg rather than a .webp (Kick Sauber's is redrawn from its badge). */
const SVG_LOGOS = new Set(["Kick Sauber"]);
/** Earlier names that use a current team's logo (RB became Racing Bulls in 2025). */
const SAME_TEAM: Record<string, string> = { RB: "Racing Bulls" };

function teamLogoUrls(team: string): string[] {
  const name = SAME_TEAM[team] ?? team;
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const extensions = SVG_LOGOS.has(name) ? ["svg", ...LOGO_EXTENSIONS.filter((e) => e !== "svg")] : LOGO_EXTENSIONS;
  return extensions.map((extension) => `${import.meta.env.BASE_URL}teams/${slug}.${extension}`);
}

/** The team's logo file (a .webp for every team in public/teams/, except the SVG_LOGOS). */
export function teamLogoUrl(team: string): string {
  return teamLogoUrls(team)[0];
}

/** A quiet team badge (a bar of team colour and a short name); swapped for the team's logo if a logo file exists. */
export function teamBadge(team: string, color: string): HTMLElement {
  const holder = document.createElement("span");
  holder.className = "team-mark";
  const badge = document.createElement("span");
  badge.className = "team-badge";
  badge.style.borderLeftColor = color;
  badge.textContent = teamShortName(team);
  holder.append(badge);

  const [firstChoice, ...fallbacks] = teamLogoUrls(team);
  const logo = new Image();
  logo.className = "team-logo";
  logo.alt = team;
  logo.onload = () => holder.replaceChildren(logo);
  logo.onerror = () => {
    const next = fallbacks.shift();
    if (next) logo.src = next;
  };
  logo.src = firstChoice;
  return holder;
}
