"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  acceptSnapshot, addCard, Board, editCard, emptyBoard, moveCard, newId, removeCard,
} from "../lib/board";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
const WS = process.env.NEXT_PUBLIC_WS_URL || "ws://localhost:8000/ws";

export default function Page() {
  const [board, setBoard] = useState<Board>(emptyBoard);
  const [online, setOnline] = useState(false);
  const [error, setError] = useState("");
  const [actor, setActor] = useState("");
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<{ col: string; idx: number } | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const pending = useRef(0);
  const latest = useRef<Board | null>(null); // snapshot received during in-flight ops
  const boardRef = useRef(board);
  boardRef.current = board;

  useEffect(() => {
    const saved = localStorage.getItem("kanban-actor") || `user-${newId().slice(0, 4)}`;
    localStorage.setItem("kanban-actor", saved);
    setActor(saved);
  }, []);

  // WebSocket with auto-reconnect
  useEffect(() => {
    let ws: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout>;
    let closed = false;
    const connect = () => {
      ws = new WebSocket(WS);
      ws.onopen = () => setOnline(true);
      ws.onmessage = (e) => {
        const msg = JSON.parse(e.data);
        if (pending.current > 0) latest.current = msg.board; // apply after our own ops settle
        else setBoard((b) => acceptSnapshot(b, msg.board));
      };
      ws.onclose = () => {
        setOnline(false);
        if (!closed) timer = setTimeout(connect, 1500);
      };
    };
    connect();
    return () => { closed = true; clearTimeout(timer); ws?.close(); };
  }, []);

  // Optimistic mutation: apply locally, send, roll back on failure.
  const mutate = useCallback(async (optimistic: (b: Board) => Board, req: () => Promise<Response>) => {
    const before = boardRef.current;
    setBoard(optimistic);
    pending.current++;
    try {
      const r = await req();
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || r.statusText);
      setError("");
    } catch (e) {
      setBoard(before);
      setError(`Action failed, reverted: ${(e as Error).message}`);
    } finally {
      pending.current--;
      if (pending.current === 0 && latest.current) {
        const s = latest.current;
        latest.current = null;
        setBoard((b) => (b.rev > s.rev ? b : s));
      }
    }
  }, []);

  const json = (method: string, path: string, body?: unknown) => () =>
    fetch(`${API}${path}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });

  const add = (col: string) => {
    const title = (drafts[col] || "").trim();
    if (!title) return;
    const card = { id: newId(), title, description: "" };
    setDrafts((d) => ({ ...d, [col]: "" }));
    mutate((b) => addCard(b, card, col),
      json("POST", "/api/cards", { ...card, column_id: col, actor }));
  };
  const remove = (id: string) =>
    mutate((b) => removeCard(b, id), json("DELETE", `/api/cards/${id}?actor=${encodeURIComponent(actor)}`));
  const rename = (id: string, old: string) => {
    const title = prompt("Edit card title", old)?.trim();
    if (title && title !== old)
      mutate((b) => editCard(b, id, { title }), json("PATCH", `/api/cards/${id}`, { title, actor }));
  };
  const drop = (col: string, idx: number) => {
    if (!drag) return;
    const id = drag;
    setDrag(null); setOver(null);
    // Account for removal of the dragged card when dropping lower in the same column
    const column = board.columns.find((c) => c.id === col)!;
    const from = column.card_ids.indexOf(id);
    const index = from !== -1 && from < idx ? idx - 1 : idx;
    mutate((b) => moveCard(b, id, col, index),
      json("POST", `/api/cards/${id}/move`, { column_id: col, index, actor }));
  };

  return (
    <main>
      <header>
        <h1>Realtime Kanban</h1>
        <span className={online ? "dot on" : "dot"} title={online ? "Live" : "Reconnecting..."} />
        <span className="muted">{online ? "live" : "offline"}</span>
        <label className="muted who">
          you:{" "}
          <input value={actor} maxLength={40} onChange={(e) => {
            setActor(e.target.value); localStorage.setItem("kanban-actor", e.target.value);
          }} />
        </label>
      </header>
      {error && <div className="error" onClick={() => setError("")}>{error}</div>}
      <div className="layout">
        <section className="columns">
          {board.columns.map((col) => (
            <div key={col.id} className="column"
              onDragOver={(e) => { e.preventDefault(); if (drag && over?.col !== col.id) setOver({ col: col.id, idx: col.card_ids.length }); }}
              onDrop={(e) => { e.preventDefault(); drop(col.id, over?.col === col.id ? over.idx : col.card_ids.length); }}>
              <h2>{col.title} <small>{col.card_ids.length}</small></h2>
              <div className="cards">
                {col.card_ids.map((id, i) => {
                  const c = board.cards[id];
                  if (!c) return null;
                  const marker = drag && over?.col === col.id && over.idx === i;
                  return (
                    <div key={id}>
                      {marker && <div className="marker" />}
                      <div className={`card ${drag === id ? "dragging" : ""}`} draggable
                        onDragStart={() => setDrag(id)}
                        onDragEnd={() => { setDrag(null); setOver(null); }}
                        onDragOver={(e) => {
                          e.preventDefault(); e.stopPropagation();
                          const r = e.currentTarget.getBoundingClientRect();
                          setOver({ col: col.id, idx: e.clientY < r.top + r.height / 2 ? i : i + 1 });
                        }}>
                        <span>{c.title}</span>
                        <span className="actions">
                          <button aria-label="edit" onClick={() => rename(id, c.title)}>✎</button>
                          <button aria-label="delete" onClick={() => remove(id)}>×</button>
                        </span>
                      </div>
                    </div>
                  );
                })}
                {drag && over?.col === col.id && over.idx >= col.card_ids.length && <div className="marker" />}
              </div>
              <form onSubmit={(e) => { e.preventDefault(); add(col.id); }}>
                <input placeholder="Add a card..." maxLength={200} value={drafts[col.id] || ""}
                  onChange={(e) => setDrafts((d) => ({ ...d, [col.id]: e.target.value }))} />
              </form>
            </div>
          ))}
        </section>
        <aside className="feed">
          <h2>Activity</h2>
          {board.activity.length === 0 && <p className="muted">No activity yet.</p>}
          <ul>
            {board.activity.map((a) => (
              <li key={a.id}>
                <b>{a.actor}</b> {a.text}
                <div className="muted">{new Date(a.ts * 1000).toLocaleTimeString()}</div>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </main>
  );
}
