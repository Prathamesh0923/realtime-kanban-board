from fastapi.testclient import TestClient

from app.main import create_app
from app.store import BoardStore


def make():
    return TestClient(create_app(BoardStore()))


def test_create_and_get():
    c = make()
    r = c.post("/api/cards", json={"title": "Write docs", "actor": "ann"})
    assert r.status_code == 201
    b = c.get("/api/board").json()
    cid = b["columns"][0]["card_ids"][0]
    assert b["cards"][cid]["title"] == "Write docs"
    assert b["activity"][0]["actor"] == "ann" and b["activity"][0]["action"] == "created"


def test_client_supplied_id_and_validation():
    c = make()
    assert c.post("/api/cards", json={"id": "abc", "title": "x"}).status_code == 201
    assert c.post("/api/cards", json={"id": "abc", "title": "y"}).status_code == 400
    assert c.post("/api/cards", json={"title": "  "}).status_code == 400
    assert c.post("/api/cards", json={"title": "z", "column_id": "nope"}).status_code == 404


def test_move_between_columns_and_reorder():
    c = make()
    for n in "abc":
        c.post("/api/cards", json={"id": n, "title": n})
    b = c.post("/api/cards/a/move", json={"column_id": "doing", "index": 0}).json()
    assert b["columns"][0]["card_ids"] == ["b", "c"]
    assert b["columns"][1]["card_ids"] == ["a"]
    b = c.post("/api/cards/c/move", json={"column_id": "todo", "index": 0}).json()
    assert b["columns"][0]["card_ids"] == ["c", "b"]
    assert "moved" in b["activity"][1]["text"] or "reordered" in b["activity"][0]["text"]


def test_update_delete_and_404():
    c = make()
    c.post("/api/cards", json={"id": "a", "title": "old"})
    b = c.patch("/api/cards/a", json={"title": "new"}).json()
    assert b["cards"]["a"]["title"] == "new"
    b = c.delete("/api/cards/a").json()
    assert "a" not in b["cards"] and b["columns"][0]["card_ids"] == []
    assert c.delete("/api/cards/a").status_code == 404


def test_rev_increases_and_activity_order():
    c = make()
    c.post("/api/cards", json={"id": "a", "title": "a"})
    r1 = c.get("/api/board").json()["rev"]
    c.post("/api/cards/a/move", json={"column_id": "done", "index": 0})
    b = c.get("/api/board").json()
    assert b["rev"] == r1 + 1 and b["activity"][0]["action"] == "moved"


def test_websocket_sync_between_clients():
    c = make()
    with c.websocket_connect("/ws") as w1, c.websocket_connect("/ws") as w2:
        assert w1.receive_json()["board"]["rev"] == 0
        assert w2.receive_json()["board"]["rev"] == 0
        c.post("/api/cards", json={"id": "a", "title": "Live", "actor": "bob"})
        m1, m2 = w1.receive_json(), w2.receive_json()
        assert m1["board"]["cards"]["a"]["title"] == "Live"
        assert m2["entry"]["actor"] == "bob"


def test_persistence(tmp_path):
    p = str(tmp_path / "d.json")
    s = BoardStore(p)
    s.create_card("keep", "", "todo", "me", "k")
    assert BoardStore(p).cards["k"]["title"] == "keep"
