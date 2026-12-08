/** The parts of a DOM child node the keyed list uses, so it can be tested without a browser. */
export interface KeyedNode<Child> {
  readonly nextSibling: Child | null;
  remove(): void;
}

/** The parts of the list element the keyed list uses. */
export interface KeyedParent<Node, Child> {
  readonly firstChild: Child | null;
  insertBefore(node: Node, child: Child | null): unknown;
}

/** What one update changed: items built, items taken out, and existing items moved. */
export interface KeyedListChanges {
  added: number;
  removed: number;
  moved: number;
}

/**
 * A list that is updated in place: each item keeps its element for as long as it is shown, so the
 * list's scroll position and a click on an item survive updates (I-055: rebuilding every item
 * dropped clicks). Only new items are built, and only items no longer wanted are removed.
 * In the browser, `Node` is the item element (an `li`) and `Child` is `ChildNode`.
 */
export class KeyedList<Item, Node extends Child, Child extends KeyedNode<Child>> {
  private readonly nodes = new Map<string, Node>();
  private shownKeys: string[] = [];

  constructor(
    private readonly parent: KeyedParent<Node, Child>,
    /** One unique key per item, in the same order. */
    private readonly keysOf: (items: Item[]) => string[],
    private readonly build: (item: Item) => Node,
  ) {}

  /** Shows `items` in this order. */
  update(items: Item[]): KeyedListChanges {
    const keys = this.keysOf(items);
    const changes = { added: 0, removed: 0, moved: 0 };
    if (keys.length === this.shownKeys.length && keys.every((key, index) => key === this.shownKeys[index])) return changes;
    const wanted = new Set(keys);
    for (const [key, node] of this.nodes) {
      if (wanted.has(key)) continue;
      node.remove();
      this.nodes.delete(key);
      changes.removed++;
    }
    let cursor = this.parent.firstChild;
    keys.forEach((key, index) => {
      let node = this.nodes.get(key);
      if (node !== undefined && node === cursor) {
        cursor = node.nextSibling;
        return;
      }
      if (node === undefined) {
        node = this.build(items[index]);
        this.nodes.set(key, node);
        changes.added++;
      } else {
        changes.moved++;
      }
      this.parent.insertBefore(node, cursor);
    });
    this.shownKeys = keys;
    return changes;
  }
}
