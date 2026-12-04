"""FastAPI app: REST mutations + WebSocket broadcast of board snapshots."""
from __future__ import annotations

import asyncio
import os
from typing import Optional

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .store import BadRequest, BoardStore, NotFound


class CardIn(BaseModel):
    id: Optional[str] = Field(default=None, max_length=32)  # client-generated for optimistic UI
    title: str = Field(max_length=200)
    description: str = Field(default="", max_length=2000)
    column_id: str = "todo"
    actor: str = Field(default="anonymous", max_length=40)


class CardPatch(BaseModel):
    title: Optional[str] = Field(default=None, max_length=200)
    description: Optional[str] = Field(default=None, max_length=2000)
    actor: str = Field(default="anonymous", max_length=40)


class MoveIn(BaseModel):
    column_id: str
    index: int = Field(ge=0)
    actor: str = Field(default="anonymous", max_length=40)


class Hub:
    def __init__(self) -> None:
        self.clients: set[WebSocket] = set()

    async def broadcast(self, message: dict) -> None:
        dead = []
        for ws in list(self.clients):
            try:
                await ws.send_json(message)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.clients.discard(ws)


def create_app(store: Optional[BoardStore] = None) -> FastAPI:
    store = store or BoardStore(os.getenv("KANBAN_DATA_FILE") or None)
    hub = Hub()
    app = FastAPI(title="Realtime Kanban")
    origins = os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",")
    app.add_middleware(CORSMiddleware, allow_origins=origins,
                       allow_methods=["*"], allow_headers=["*"])
    app.state.store, app.state.hub = store, hub
    lock = asyncio.Lock()

    async def mutate(fn, *args):
        async with lock:
            try:
                entry = fn(*args)
            except NotFound as e:
                raise HTTPException(404, str(e))
            except BadRequest as e:
                raise HTTPException(400, str(e))
            snap = store.snapshot()
        await hub.broadcast({"type": "snapshot", "entry": entry, "board": snap})
        return snap

    @app.get("/api/board")
    async def get_board():
        return store.snapshot()

    @app.post("/api/cards", status_code=201)
    async def create_card(b: CardIn):
        return await mutate(store.create_card, b.title, b.description, b.column_id, b.actor, b.id)

    @app.patch("/api/cards/{card_id}")
    async def update_card(card_id: str, b: CardPatch):
        return await mutate(store.update_card, card_id, b.title, b.description, b.actor)

    @app.post("/api/cards/{card_id}/move")
    async def move_card(card_id: str, b: MoveIn):
        return await mutate(store.move_card, card_id, b.column_id, b.index, b.actor)

    @app.delete("/api/cards/{card_id}")
    async def delete_card(card_id: str, actor: str = "anonymous"):
        return await mutate(store.delete_card, card_id, actor[:40])

    @app.websocket("/ws")
    async def ws_endpoint(ws: WebSocket):
        await ws.accept()
        hub.clients.add(ws)
        try:
            await ws.send_json({"type": "snapshot", "entry": None, "board": store.snapshot()})
            while True:
                await ws.receive_text()  # keep-alive; clients mutate via REST
        except WebSocketDisconnect:
            pass
        finally:
            hub.clients.discard(ws)

    return app


app = create_app()
