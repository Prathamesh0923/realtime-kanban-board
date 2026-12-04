Optimistic updates get awkward the moment a WebSocket pushes state at you too.

I built a small realtime kanban board: FastAPI on the backend, Next.js 15 and React 19 on the front. Cards drag between To Do, In Progress and Done, and open tabs stay in sync. There's also an activity feed showing who created, edited, moved or deleted what.

The part I found interesting is the ordering problem. Mutations go through REST (`POST /api/cards/{id}/move` and friends). The server applies each one under an asyncio lock, bumps a revision number, and broadcasts the full board snapshot over `/ws`.

On the client, the UI changes immediately, before the server answers. If the server rejects the change, it rolls back and shows an error. The risk is a broadcast arriving mid-request and flickering the card back. So the client ignores any snapshot whose `rev` isn't newer than what it holds, and holds incoming snapshots until its own in-flight requests finish.

Sending full snapshots instead of diffs costs some bandwidth. In return, there's no patch logic to get wrong.

It has 7 pytest API tests and 5 vitest tests for the pure board helpers. Persistence is an optional JSON file, so there's no database to set up.

#FastAPI #NextJS #WebSockets #TypeScript #SoftwareEngineering
