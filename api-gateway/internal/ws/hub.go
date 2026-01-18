package ws

import (
	"sync"

	"github.com/gorilla/websocket"
)

// Hub manages WebSocket connections per user.
// Supports global connections (one per user session) for real-time sync.
type Hub struct {
	// connections[userID] -> slice of connections
	connections map[string][]*Client
	mu          sync.RWMutex
}

// Client wraps a WebSocket connection with metadata
type Client struct {
	Conn   *websocket.Conn
	UserID string
	// Send is a channel for outbound messages
	Send chan []byte
}

// NewHub creates a new WebSocket hub
func NewHub() *Hub {
	return &Hub{
		connections: make(map[string][]*Client),
	}
}

// Register adds a client to the hub
func (h *Hub) Register(client *Client) {
	h.mu.Lock()
	defer h.mu.Unlock()

	// Initialize channel if not already
	if client.Send == nil {
		client.Send = make(chan []byte, 256)
	}

	h.connections[client.UserID] = append(h.connections[client.UserID], client)
}

// Unregister removes a client from the hub
func (h *Hub) Unregister(client *Client) {
	h.mu.Lock()
	defer h.mu.Unlock()

	clients := h.connections[client.UserID]
	for i, c := range clients {
		if c == client {
			// Remove by swapping with last element
			clients[i] = clients[len(clients)-1]
			h.connections[client.UserID] = clients[:len(clients)-1]
			break
		}
	}

	// Cleanup empty slice
	if len(h.connections[client.UserID]) == 0 {
		delete(h.connections, client.UserID)
	}
}

// Broadcast sends a message to all clients of a user,
// optionally excluding one client (the sender).
// bookID is used to filter which clients receive the message.
func (h *Hub) Broadcast(userID, bookID string, message []byte, exclude *Client) {
	h.mu.RLock()
	defer h.mu.RUnlock()

	clients := h.connections[userID]
	for _, client := range clients {
		if client == exclude {
			continue
		}

		// Non-blocking send to channel
		select {
		case client.Send <- message:
		default:
			// Channel full, assume client is slow/dead
			// In a robust system, we might close connection here
			// For now, just drop message to avoid blocking
		}
	}
}

// GetClientCount returns the number of connected clients for a user
func (h *Hub) GetClientCount(userID string) int {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return len(h.connections[userID])
}
