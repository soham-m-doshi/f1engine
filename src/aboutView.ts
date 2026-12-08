// The About screen: what the project is, how it was built, the credits and the "est." notes.
// Static text, so it has no loading, empty or error states. The list lives in src/aboutModel.ts.

import { CREDITS, ESTIMATE_NOTES, TAKEDOWN_URL, UNOFFICIAL_DISCLAIMER } from "./aboutModel";
import { COPYRIGHT_NOTICE } from "./homeModel";

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag);
  if (className !== "") made.className = className;
  if (text !== undefined) made.textContent = text;
  return made;
}

function section(title: string, ...content: HTMLElement[]): HTMLElement {
  const block = element("section", "about-section");
  block.append(element("h3", "about-subheading", title), ...content);
  return block;
}

function creditCard(credit: (typeof CREDITS)[number]): HTMLLIElement {
  const item = element("li", "about-credit");
  const name = element("h4", "about-credit-name", credit.name);
  const address = element("span", "about-credit-address", ` (${credit.address})`);
  name.append(address);
  const terms = element("p", "about-credit-line");
  terms.append(element("strong", "", "Licence: "), document.createTextNode(credit.licence));
  item.append(name, element("p", "about-credit-line", credit.use), terms, element("p", "about-credit-line about-credit-note", credit.note));
  return item;
}

/** Fills `host` with the About screen. */
export function renderAbout(host: HTMLElement): void {
  host.classList.add("about-screen");
  const page = element("article", "about");
  const heading = element("h2", "about-heading", "About this project");
  heading.tabIndex = -1;
  heading.dataset.screenHeading = "";

  const what = section(
    "What it is",
    element("p", "", "F1 Race Companion lets you replay a finished race, predict a result, and make pit-wall calls in a race simulation."),
    element("p", "", "It is an unofficial fan project, made for a university course. It is not affiliated with Formula 1."),
    element("p", "about-disclaimer", UNOFFICIAL_DISCLAIMER),
  );

  const rights = section(
    "Copyright",
    element("p", "", `${COPYRIGHT_NOTICE} The app's design and code may not be copied, changed or reused without permission.`),
    element("p", "", "The data, fonts, libraries and logos listed under Credits belong to their owners and keep their own licences."),
  );

  const how = section(
    "How it was built",
    element("p", "", "Python scripts using FastF1 read the timing data and export it as JSON files. A TypeScript and Vite front end draws the track and runs the screens in your browser. Soham decided what to build, and the code was written with Claude Code."),
  );

  const credits = element("ul", "about-credits");
  credits.append(...CREDITS.map(creditCard));
  const creditsSection = section(
    "Credits",
    element("p", "", "The data and tools below make the app possible. The data belongs to its owners; the app is non-commercial and has no ads."),
    credits,
  );

  const estimates = element("dl", "about-estimates");
  for (const note of ESTIMATE_NOTES) {
    estimates.append(element("dt", "", note.label), element("dd", "", note.meaning));
  }
  const estimatesSection = section(
    "What “est.” means",
    element("p", "", "A small “est.” next to a number means it is worked out or approximate, not read straight from a timing feed."),
    estimates,
  );

  const grading = section(
    "Published only for grading",
    element("p", "", "The data files on this site are published only so this course project can be graded. Some data, such as car positions, stays on the author's laptop for licence reasons."),
  );

  const contactLink = element("a", "about-link", "Open an issue on GitHub");
  contactLink.href = TAKEDOWN_URL;
  contactLink.rel = "noopener noreferrer";
  const contactLine = element("p", "");
  contactLine.append("To ask for something to be taken down, or to report a problem: ", contactLink, ".");
  const contact = section("Takedown and contact", contactLine);

  page.append(heading, what, rights, how, creditsSection, estimatesSection, grading, contact);
  host.replaceChildren(page);
}
