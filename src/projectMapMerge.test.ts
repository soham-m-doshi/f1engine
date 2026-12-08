// The project map page lays docs from its database over the items built into it, so the map updates
// without a republish. The merge lives in the page's own script, between the <merge> markers.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

type Item = { id: string; parent: string | null; title: string; type: string; status: string; note?: string };
type Merge = (base: Item[], docs: [string, Record<string, unknown>][]) => Item[];

const source = readFileSync("docs/project-map.template.html", "utf8").split(/\/\/ <\/?merge>/)[1];
const mergeNodes = new Function(`${source}; return mergeNodes;`)() as Merge;

const base: Item[] = [
  { id: "root", parent: null, title: "Project", type: "root", status: "open" },
  { id: "area", parent: "root", title: "Replay", type: "mode", status: "open" },
  { id: "one", parent: "area", title: "One", type: "issue", status: "open", note: "kept" },
];
const ids = (list: Item[]) => list.map((item) => item.id);

describe("project map items from the database", () => {
  it("changes only the fields a doc carries and adds new items", () => {
    const merged = mergeNodes(base, [
      ["one", { status: "done" }],
      ["two", { parent: "area", title: "Two", type: "task" }],
    ]);
    expect(merged.find((item) => item.id === "one")).toMatchObject({ status: "done", title: "One", note: "kept" });
    expect(merged.find((item) => item.id === "two")).toMatchObject({ status: "open", parent: "area" });
  });

  it("removes an item and everything under it", () => {
    expect(ids(mergeNodes(base, [["area", { removed: true }]]))).toEqual(["root"]);
  });

  it("ignores bad fields, incomplete new items, loops and changes to the root", () => {
    const merged = mergeNodes(base, [
      ["root", { removed: true }],
      ["one", { status: "banana", title: 7 }],
      ["half", { title: "No parent" }],
      ["a", { parent: "b", title: "A", type: "task" }],
      ["b", { parent: "a", title: "B", type: "task" }],
    ]);
    expect(ids(merged)).toEqual(["root", "area", "one"]);
    expect(merged[2]).toMatchObject({ status: "open", title: "One" });
  });
});
