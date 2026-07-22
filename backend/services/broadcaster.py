import asyncio
from typing import Dict, Set
from fastapi import WebSocket

class WebSocketBroadcaster:
    def __init__(self):
        # Maps session_id to a set of active WebSocket connections
        self.connections: Dict[str, Set[WebSocket]] = {}

    async def connect(self, session_id: str, websocket: WebSocket):
        """
        Accepts the WebSocket connection and subscribes it to session updates.
        """
        await websocket.accept()
        if session_id not in self.connections:
            self.connections[session_id] = set()
        self.connections[session_id].add(websocket)

    async def disconnect(self, session_id: str, websocket: WebSocket):
        """
        Removes the WebSocket connection from the subscriber list.
        """
        if session_id in self.connections:
            self.connections[session_id].discard(websocket)
            if not self.connections[session_id]:
                del self.connections[session_id]

    async def broadcast(self, session_id: str, message: dict):
        """
        Broadcasts a message to all active subscribers for the given session_id.
        """
        if session_id in self.connections:
            # Create a copy of the connection set to avoid mutation issues during iteration
            for ws in list(self.connections[session_id]):
                try:
                    await ws.send_json(message)
                except Exception:
                    # Clean up stale/disconnected sockets automatically
                    self.connections[session_id].discard(ws)
                    if not self.connections[session_id]:
                        del self.connections[session_id]

# Singleton broadcaster instance
broadcaster = WebSocketBroadcaster()
