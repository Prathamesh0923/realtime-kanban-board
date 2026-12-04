"""In-memory board store with ordered columns, revision counter and activity feed."""
from __future__ import annotations

import json
import os
import time
import uuid
from typing import Optional

DEFAULT_COLUMNS = [("todo", "To Do"), ("doing", "In Progress"), ("done", "Done")]
MAX_ACTIVITY = 200


class NotFound(Exception):
    pass


class BadRequest(Exception):
    pass


class BoardStore:
    def __init__(self, path: Optional[str] = None):
        self.path = path
        self.reset()
        if path and os.path.exists(path):
            self._load()

    def reset(self) -> None:
        self.rev = 0
        self.columns = [{"id": i, "title": t, "card_ids": []} for i, t in DEFAULT_COLUMNS]
        self.cards: dict[str, dict] = {}
        self.activity: list[dict] = []

    # ---- persistence (optional JSON file) ----
    def _load(self) -> None:
        with open(self.path) as f:
            d = json.load(f)
        self.rev, self.columns = d["rev"], d["columns"]
        self.cards, self.activity = d["cards"], d["activity"]

    def _save(self) -> None:
        if self.path:
            with open(self.path, "w") as f:
                json.dump(self.snapshot(), f)

    # ---- helpers ----
    def snapshot(self) -> dict:
        return {
            "rev": self.rev,
            "columns": self.columns,
            "cards": self.cards,
            "activity": self.activity,
        }

    def _col(self, column_id: str) -> dict:
        for c in self.columns:
            if c["id"] == column_id:
                return c
        raise NotFound(f"column {column_id}")

    def _card(self, card_id: str) -> dict:
        if card_id not in self.cards:
            raise NotFound(f"card {card_id}")
        return self.cards[card_id]

    def _log(self, actor: str, action: str, text: str, card_id: Optional[str]) -> dict:
        self.rev += 1
        entry = {
            "id": uuid.uuid4().hex[:10],
            "ts": time.time(),
            "actor": actor or "anonymous",
            "action": action,
            "text": text,
            "card_id": card_id,
        }
        self.activity.insert(0, entry)
        del self.activity[MAX_ACTIVITY:]
        self._save()
        return entry

    # ---- mutations: each returns the activity entry ----
    def create_card(self, title: str, description: str, column_id: str, actor: str,
                    card_id: Optional[str] = None) -> dict:
        title = title.strip()
        if not title:
            raise BadRequest("title required")
        col = self._col(column_id)
        cid = card_id or uuid.uuid4().hex[:10]
        if cid in self.cards:
            raise BadRequest("card id exists")
        self.cards[cid] = {"id": cid, "title": title, "description": description}
        col["card_ids"].append(cid)
        return self._log(actor, "created", f'created "{title}" in {col["title"]}', cid)

    def update_card(self, card_id: str, title: Optional[str], description: Optional[str],
                    actor: str) -> dict:
        card = self._card(card_id)
        if title is not None:
            if not title.strip():
                raise BadRequest("title required")
            card["title"] = title.strip()
        if description is not None:
            card["description"] = description
        return self._log(actor, "updated", f'edited "{card["title"]}"', card_id)

    def move_card(self, card_id: str, column_id: str, index: int, actor: str) -> dict:
        card = self._card(card_id)
        dest = self._col(column_id)
        src = next(c for c in self.columns if card_id in c["card_ids"])
        src["card_ids"].remove(card_id)
        index = max(0, min(index, len(dest["card_ids"])))
        dest["card_ids"].insert(index, card_id)
        if src is dest:
            text = f'reordered "{card["title"]}" in {dest["title"]}'
        else:
            text = f'moved "{card["title"]}" from {src["title"]} to {dest["title"]}'
        return self._log(actor, "moved", text, card_id)

    def delete_card(self, card_id: str, actor: str) -> dict:
        card = self._card(card_id)
        for c in self.columns:
            if card_id in c["card_ids"]:
                c["card_ids"].remove(card_id)
        del self.cards[card_id]
        return self._log(actor, "deleted", f'deleted "{card["title"]}"', card_id)
