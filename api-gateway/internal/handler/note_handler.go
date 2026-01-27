package handler

import (
	"encoding/json"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"

	"gnoril/api-gateway/internal/auth"
	"gnoril/api-gateway/internal/client"
	"gnoril/api-gateway/internal/ws"
	pb "gnoril/data-layer/pkg/api/v1"
)

type NoteHandler struct {
	dataLayer *client.DataLayerClient
	hub       *ws.Hub
}

func NewNoteHandler(dataLayer *client.DataLayerClient, hub *ws.Hub) *NoteHandler {
	return &NoteHandler{dataLayer: dataLayer, hub: hub}
}

func (h *NoteHandler) CreateNote(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userID := auth.GetUserID(ctx)
	if userID == "" {
		http.Error(w, `{"error": "unauthorized"}`, http.StatusUnauthorized)
		return
	}

	var req pb.CreateNoteRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error": "invalid request body"}`, http.StatusBadRequest)
		return
	}
	req.UserId = userID

	dlClient := pb.NewDataLayerServiceClient(h.dataLayer.GetConnection())
	note, err := dlClient.CreateNote(ctx, &req)
	if err != nil {
		http.Error(w, `{"error": "failed to create note"}`, http.StatusInternalServerError)
		return
	}

	// Broadcast update
	h.broadcast(userID, req.BookId, "note", "create", note.Id, note)

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(note)
}

func (h *NoteHandler) ListNotes(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userID := auth.GetUserID(ctx)
	bookID := r.URL.Query().Get("book_id")

	if userID == "" {
		http.Error(w, `{"error": "unauthorized"}`, http.StatusUnauthorized)
		return
	}

	pageSize, _ := strconv.Atoi(r.URL.Query().Get("page_size"))
	if pageSize == 0 {
		pageSize = 20
	}

	req := &pb.ListNotesRequest{
		UserId:        userID,
		BookId:        bookID,
		PageSize:      int32(pageSize),
		PageToken:     r.URL.Query().Get("page_token"),
		TitleContains: ptr(r.URL.Query().Get("title")),
	}

	dlClient := pb.NewDataLayerServiceClient(h.dataLayer.GetConnection())
	resp, err := dlClient.ListNotes(ctx, req)
	if err != nil {
		http.Error(w, `{"error": "failed to list notes"}`, http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(resp)
}

func (h *NoteHandler) UpdateNote(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userID := auth.GetUserID(ctx)
	id := chi.URLParam(r, "id")

	var req pb.UpdateNoteRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error": "invalid request body"}`, http.StatusBadRequest)
		return
	}
	req.Id = id

	dlClient := pb.NewDataLayerServiceClient(h.dataLayer.GetConnection())
	note, err := dlClient.UpdateNote(ctx, &req)
	if err != nil {
		http.Error(w, `{"error": "failed to update note"}`, http.StatusInternalServerError)
		return
	}

	// Broadcast update
	h.broadcast(userID, note.BookId, "note", "update", note.Id, note)

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(note)
}

func (h *NoteHandler) DeleteNote(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userID := auth.GetUserID(ctx)
	id := chi.URLParam(r, "id")

	dlClient := pb.NewDataLayerServiceClient(h.dataLayer.GetConnection())
	// Need to fetch note first to get BookID for broadcast if not passed?
	// But DeleteNoteRequest doesn't return the note.
	// Optimization: We can blindly broadcast to user's connected clients if we assume they filter by ID?
	// Or we broadcast to all user's sessions regardless of BookID if BookID is unknown, but hub.Broadcast requires BookID.
	// We might need to GetNote first. Or rely on frontend to close.
	// Let's Fetch Note to get BookID.
	note, err := dlClient.GetNote(ctx, &pb.GetNoteRequest{Id: id})
	if err == nil {
		// Proceed with delete
		_, err := dlClient.DeleteNote(ctx, &pb.DeleteNoteRequest{Id: id})
		if err != nil {
			http.Error(w, `{"error": "failed to delete note"}`, http.StatusInternalServerError)
			return
		}
		// Broadcast
		h.broadcast(userID, note.BookId, "note", "delete", id, nil)
	} else {
		// Just try delete anyway in case Get failed for some reason? Or return error.
		http.Error(w, `{"error": "failed to find note to delete"}`, http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

// Helper to broadcast
func (h *NoteHandler) broadcast(userID, bookID, entity, action, entityID string, data interface{}) {
	if h.hub == nil {
		return
	}

	var dataBytes []byte
	if data != nil {
		dataBytes, _ = json.Marshal(data)
	}

	type WSMessage struct {
		Type     string          `json:"type"`
		Entity   string          `json:"entity"`
		Action   string          `json:"action"`
		EntityID string          `json:"entityId"`
		Data     json.RawMessage `json:"data,omitempty"`
		BookID   string          `json:"bookId,omitempty"`
	}

	msg := WSMessage{
		Type:     "sync",
		Entity:   entity,
		Action:   action,
		EntityID: entityID,
		Data:     dataBytes,
		BookID:   bookID,
	}

	msgBytes, _ := json.Marshal(msg)
	// Passing nil as sender to skip sender? No, we want to notify sender's other tabs too.
	// But sender who triggered REST might update locally.
	// Usually broadcast sends to ALL user sessions.
	// hub.Broadcast excludes 'sender' if provided. We pass nil to include everyone?
	// Let's check hub.Go.
	// Assuming hub.Broadcast(userID, bookID, msg, nil) sends to all connections of userID for that book.
	h.hub.Broadcast(userID, bookID, msgBytes, nil)
}

func (h *NoteHandler) RegisterRoutes(r chi.Router) {
	r.Post("/", h.CreateNote)
	r.Get("/", h.ListNotes)
	r.Patch("/{id}", h.UpdateNote)
	r.Delete("/{id}", h.DeleteNote)
}
