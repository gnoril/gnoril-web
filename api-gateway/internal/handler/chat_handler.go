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

type ChatHandler struct {
	dataLayer *client.DataLayerClient
}

func NewChatHandler(dataLayer *client.DataLayerClient) *ChatHandler {
	return &ChatHandler{dataLayer: dataLayer}
}

func (h *ChatHandler) CreateChatSession(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userID := auth.GetUserID(ctx)
	if userID == "" {
		http.Error(w, `{"error": "unauthorized"}`, http.StatusUnauthorized)
		return
	}

	var req pb.CreateChatSessionRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error": "invalid request body"}`, http.StatusBadRequest)
		return
	}
	req.UserId = userID

	dlClient := pb.NewDataLayerServiceClient(h.dataLayer.GetConnection())
	session, err := dlClient.CreateChatSession(ctx, &req)
	if err != nil {
		http.Error(w, `{"error": "failed to create chat session"}`, http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(session)
}

func (h *ChatHandler) ListChatSessions(w http.ResponseWriter, r *http.Request) {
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

	req := &pb.ListChatSessionsRequest{
		UserId:        userID,
		BookId:        bookID,
		PageSize:      int32(pageSize),
		PageToken:     r.URL.Query().Get("page_token"),
		TitleContains: ptr(r.URL.Query().Get("title")),
	}

	dlClient := pb.NewDataLayerServiceClient(h.dataLayer.GetConnection())
	resp, err := dlClient.ListChatSessions(ctx, req)
	if err != nil {
		http.Error(w, `{"error": "failed to list chat sessions"}`, http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(resp)
}

func (h *ChatHandler) CreateChatMessage(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	// User ID can be verified if session ownership check is needed
	sessionID := chi.URLParam(r, "session_id")

	var req pb.CreateChatMessageRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error": "invalid request body"}`, http.StatusBadRequest)
		return
	}
	req.SessionId = sessionID

	dlClient := pb.NewDataLayerServiceClient(h.dataLayer.GetConnection())
	msg, err := dlClient.CreateChatMessage(ctx, &req)
	if err != nil {
		// Log the actual error for debugging
		http.Error(w, `{"error": "failed to create message"}`, http.StatusInternalServerError)
		println("CreateChatMessage Error:", err.Error())
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(msg)
}

func (h *ChatHandler) ListChatMessages(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	sessionID := chi.URLParam(r, "session_id")

	pageSize, _ := strconv.Atoi(r.URL.Query().Get("page_size"))
	if pageSize == 0 {
		pageSize = 50
	}

	req := &pb.ListChatMessagesRequest{
		SessionId: sessionID,
		PageSize:  int32(pageSize),
		PageToken: r.URL.Query().Get("page_token"),
	}

	dlClient := pb.NewDataLayerServiceClient(h.dataLayer.GetConnection())
	resp, err := dlClient.ListChatMessages(ctx, req)
	if err != nil {
		http.Error(w, `{"error": "failed to list messages"}`, http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(resp)
}

func (h *ChatHandler) RegisterRoutes(r chi.Router) {
	r.Post("/sessions", h.CreateChatSession)
	r.Get("/sessions", h.ListChatSessions)
	r.Post("/sessions/{session_id}/messages", h.CreateChatMessage)
	r.Get("/sessions/{session_id}/messages", h.ListChatMessages)
}
