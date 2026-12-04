![Realtime Kanban Board](docs/ui.png)

![Realtime Kanban Board](docs/card.png)

# Realtime Kanban Board

A collaborative kanban board. Open it in several browser tabs and changes appear everywhere instantly.

## Features
- Drag-and-drop cards between columns (To Do / In Progress / Done) and reorder within a column
- WebSocket sync across all connected clients, with auto-reconnect
- Optimistic updates: the UI changes immediately and rolls back with an error message if the server rejects the change
- Live activity feed (who created, edited, moved or deleted what)
- Add, edit (✎) and delete (×) cards; editable display name per browser
- Optional JSON-file persistence; no database or paid service needed

## Tech stack
- Backend: FastAPI, Uvicorn, WebSockets, Pydantic (Python 3.10+)
- Frontend: Next.js 15 (App Router), React 19, TypeScript, native HTML5 drag-and-drop
- Tests: pytest (backend), vitest (frontend)

## How it works
Mutations go through REST (`/api/...`). After each change the server bumps a revision number and broadcasts the full board snapshot plus the activity entry over `/ws`. Clients ignore snapshots older than their current revision, and hold incoming snapshots until their own in-flight optimistic requests finish, so the UI does not flicker.

## Setup
```bash
# backend
cd backend
python3 -m venv venv
./venv/bin/pip install -r requirements.txt
cp .env.example .env        # optional

# frontend
cd ../frontend
npm install
cp .env.example .env.local  # optional, defaults already point at localhost:8000
```

## Run
```bash
# terminal 1
cd backend && ./venv/bin/uvicorn app.main:app --port 8000
# terminal 2
cd frontend && npm run dev
```
Open http://localhost:3000 in two tabs and drag a card in one.

To persist data: `KANBAN_DATA_FILE=data.json ./venv/bin/uvicorn app.main:app --port 8000`.

## Tests
```bash
cd backend && ./venv/bin/pytest
cd frontend && npm test
```

## API example
```bash
curl -X POST localhost:8000/api/cards -H 'Content-Type: application/json' \
  -d '{"title":"Ship it","column_id":"todo","actor":"ann"}'
curl -X POST localhost:8000/api/cards/<id>/move -H 'Content-Type: application/json' \
  -d '{"column_id":"doing","index":0,"actor":"ann"}'
curl localhost:8000/api/board
```
| Method | Path | Purpose |
|---|---|---|
| GET | `/api/board` | Full snapshot (columns, cards, activity, rev) |
| POST | `/api/cards` | Create card (`title`, `column_id`, optional `id`, `description`, `actor`) |
| PATCH | `/api/cards/{id}` | Edit title/description |
| POST | `/api/cards/{id}/move` | Move to `column_id` at `index` |
| DELETE | `/api/cards/{id}` | Delete card |
| WS | `/ws` | Receives `{type:"snapshot", entry, board}` on every change |