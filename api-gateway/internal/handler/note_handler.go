package handler

import (
	"encoding/json"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"

	"gnoril/api-gateway/internal/auth"
	"gnoril/api-gateway/internal/client"
	pb "gnoril/data-layer/pkg/api/v1"
)

type NoteHandler struct {
	dataLayer *client.DataLayerClient
}

func NewNoteHandler(dataLayer *client.DataLayerClient) *NoteHandler {
	return &NoteHandler{dataLayer: dataLayer}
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
		BookId:        bookID, // Optional for global notes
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
	// userID := auth.GetUserID(ctx) // Typically would verify ownership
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

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(note)
}

func (h *NoteHandler) DeleteNote(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	id := chi.URLParam(r, "id")

	dlClient := pb.NewDataLayerServiceClient(h.dataLayer.GetConnection())
	_, err := dlClient.DeleteNote(ctx, &pb.DeleteNoteRequest{Id: id})
	if err != nil {
		http.Error(w, `{"error": "failed to delete note"}`, http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

func (h *NoteHandler) RegisterRoutes(r chi.Router) {
	r.Post("/", h.CreateNote)
	r.Get("/", h.ListNotes)
	r.Patch("/{id}", h.UpdateNote)
	r.Delete("/{id}", h.DeleteNote)
}
