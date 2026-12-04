// Pure board state helpers, used for optimistic updates (and unit tested).
export type Card = { id: string; title: string; description: string };
export type Column = { id: string; title: string; card_ids: string[] };
export type Activity = {
  id: string; ts: number; actor: string; action: string; text: string; card_id: string | null;
};
export type Board = {
  rev: number; columns: Column[]; cards: Record<string, Card>; activity: Activity[];
};

export const emptyBoard: Board = { rev: 0, columns: [], cards: {}, activity: [] };

export function moveCard(b: Board, cardId: string, columnId: string, index: number): Board {
  if (!b.cards[cardId] || !b.columns.some((c) => c.id === columnId)) return b;
  const columns = b.columns.map((c) => ({ ...c, card_ids: c.card_ids.filter((i) => i !== cardId) }));
  const dest = columns.find((c) => c.id === columnId)!;
  dest.card_ids.splice(Math.max(0, Math.min(index, dest.card_ids.length)), 0, cardId);
  return { ...b, columns };
}

export function addCard(b: Board, card: Card, columnId: string): Board {
  if (b.cards[card.id]) return b;
  return {
    ...b,
    cards: { ...b.cards, [card.id]: card },
    columns: b.columns.map((c) =>
      c.id === columnId ? { ...c, card_ids: [...c.card_ids, card.id] } : c),
  };
}

export function removeCard(b: Board, cardId: string): Board {
  const { [cardId]: _gone, ...cards } = b.cards;
  return {
    ...b,
    cards,
    columns: b.columns.map((c) => ({ ...c, card_ids: c.card_ids.filter((i) => i !== cardId) })),
  };
}

export function editCard(b: Board, cardId: string, patch: Partial<Card>): Board {
  if (!b.cards[cardId]) return b;
  return { ...b, cards: { ...b.cards, [cardId]: { ...b.cards[cardId], ...patch } } };
}

/** Accept a server snapshot only if it is newer than what we have. */
export function acceptSnapshot(current: Board, incoming: Board): Board {
  return incoming.rev > current.rev || current.columns.length === 0 ? incoming : current;
}

export function newId(): string {
  return Math.random().toString(36).slice(2, 12);
}
