import { describe, expect, it } from "vitest";
import { acceptSnapshot, addCard, Board, editCard, moveCard, removeCard } from "../lib/board";

const base: Board = {
  rev: 1,
  columns: [
    { id: "todo", title: "To Do", card_ids: ["a", "b"] },
    { id: "done", title: "Done", card_ids: [] },
  ],
  cards: { a: { id: "a", title: "A", description: "" }, b: { id: "b", title: "B", description: "" } },
  activity: [],
};

describe("board helpers", () => {
  it("moves across columns without mutating input", () => {
    const n = moveCard(base, "a", "done", 0);
    expect(n.columns[0].card_ids).toEqual(["b"]);
    expect(n.columns[1].card_ids).toEqual(["a"]);
    expect(base.columns[0].card_ids).toEqual(["a", "b"]);
  });
  it("reorders within a column and clamps index", () => {
    expect(moveCard(base, "a", "todo", 99).columns[0].card_ids).toEqual(["b", "a"]);
  });
  it("ignores unknown ids", () => {
    expect(moveCard(base, "zzz", "done", 0)).toBe(base);
    expect(moveCard(base, "a", "nope", 0)).toBe(base);
  });
  it("adds idempotently, edits and removes", () => {
    const c = { id: "c", title: "C", description: "" };
    const n = addCard(base, c, "todo");
    expect(addCard(n, c, "todo")).toBe(n);
    expect(editCard(n, "c", { title: "CC" }).cards.c.title).toBe("CC");
    const r = removeCard(n, "c");
    expect(r.cards.c).toBeUndefined();
    expect(r.columns[0].card_ids).toEqual(["a", "b"]);
  });
  it("only accepts newer snapshots", () => {
    expect(acceptSnapshot(base, { ...base, rev: 0 })).toBe(base);
    const newer = { ...base, rev: 2 };
    expect(acceptSnapshot(base, newer)).toBe(newer);
  });
});
