package signaling

import (
	"encoding/json"
	"log"
	"net/http"
	"sync"

	"github.com/gorilla/websocket"
)

var upgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool {
		return true // Allow all cross-origin mobile clients
	},
}

type SignalMessage struct {
	Type           string          `json:"type"` // "offer", "answer", "candidate", "ping"
	SessionID      string          `json:"session_id"`
	SenderID       string          `json:"sender_id"`
	TargetID       string          `json:"target_id"`
	CircleID       string          `json:"circle_id"`
	SDP            string          `json:"sdp,omitempty"`
	Candidate      json.RawMessage `json:"candidate,omitempty"`
	TimestampEpoch int64           `json:"timestamp_epoch"`
}

type SignalingHub struct {
	mu      sync.RWMutex
	clients map[string]*websocket.Conn // deviceID -> connection
}

func NewSignalingHub() *SignalingHub {
	return &SignalingHub{
		clients: make(map[string]*websocket.Conn),
	}
}

func (h *SignalingHub) HandleSignalingWS(w http.ResponseWriter, r *http.Request) {
	deviceID := r.URL.Query().Get("device_id")
	if deviceID == "" {
		http.Error(w, "device_id query parameter required", http.StatusBadRequest)
		return
	}

	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Printf("[Signaling] Upgrade failed: %v", err)
		return
	}

	h.mu.Lock()
	h.clients[deviceID] = conn
	h.mu.Unlock()

	log.Printf("[Signaling] Client connected: %s", deviceID)

	defer func() {
		h.mu.Lock()
		delete(h.clients, deviceID)
		h.mu.Unlock()
		conn.Close()
		log.Printf("[Signaling] Client disconnected: %s", deviceID)
	}()

	for {
		_, msgBytes, err := conn.ReadMessage()
		if err != nil {
			break
		}

		var sigMsg SignalMessage
		if err := json.Unmarshal(msgBytes, &sigMsg); err != nil {
			log.Printf("[Signaling] Invalid JSON payload: %v", err)
			continue
		}

		// Relay to target peer
		if sigMsg.TargetID != "" {
			h.mu.RLock()
			targetConn, exists := h.clients[sigMsg.TargetID]
			h.mu.RUnlock()

			if exists {
				_ = targetConn.WriteMessage(websocket.TextMessage, msgBytes)
			} else {
				log.Printf("[Signaling] Target peer %s not connected", sigMsg.TargetID)
			}
		}
	}
}
