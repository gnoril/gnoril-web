package handler

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"

	"gnoril/api-gateway/internal/auth"
	"gnoril/api-gateway/internal/client"
	pb "gnoril/data-layer/pkg/api/v1"
)

type ChatHandler struct {
	dataLayer          *client.DataLayerClient
	orchestrationLayer *client.OrchestrationLayerClient
}

func NewChatHandler(dataLayer *client.DataLayerClient, orchestrationLayer *client.OrchestrationLayerClient) *ChatHandler {
	return &ChatHandler{dataLayer: dataLayer, orchestrationLayer: orchestrationLayer}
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

// StreamChat handles streaming RAG chat via SSE
func (h *ChatHandler) StreamChat(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()

	// Parse request
	var req struct {
		SessionID string `json:"session_id"`
		BookID    string `json:"book_id"`
		Query     string `json:"query"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error": "invalid request body"}`, http.StatusBadRequest)
		return
	}

	// Setup SSE headers
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")

	// Handle CORS for streaming with credentials
	origin := r.Header.Get("Origin")
	if origin != "" {
		w.Header().Set("Access-Control-Allow-Origin", origin)
		w.Header().Set("Access-Control-Allow-Credentials", "true")
	} else {
		w.Header().Set("Access-Control-Allow-Origin", "*")
	}

	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, `{"error": "streaming not supported"}`, http.StatusInternalServerError)
		return
	}

	// Get UserID from auth context
	userID := auth.GetUserID(ctx)

	// Call Orchestration Layer via gRPC stream
	orchestrationClient := pb.NewAIServiceClient(h.orchestrationLayer.GetConnection())
	stream, err := orchestrationClient.StreamChat(ctx, &pb.StreamChatRequest{
		SessionId: req.SessionID,
		UserQuery: req.Query,
		BookId:    req.BookID,
		UserId:    userID,
	})
	if err != nil {
		errBytes, _ := json.Marshal(map[string]string{"error": err.Error()})
		fmt.Fprintf(w, "data: %s\n\n", string(errBytes))
		flusher.Flush()
		return
	}

	// Stream responses
	for {
		resp, err := stream.Recv()
		if err == io.EOF {
			break
		}
		if err != nil {
			errBytes, _ := json.Marshal(map[string]string{"error": err.Error()})
			fmt.Fprintf(w, "data: %s\n\n", string(errBytes))
			flusher.Flush()
			break
		}

		// Send SSE event
		if resp.ContentDelta != "" {
			data, _ := json.Marshal(map[string]string{"delta": resp.ContentDelta})
			fmt.Fprintf(w, "data: %s\n\n", data)
			flusher.Flush()
		}

		// Send references if present
		if len(resp.References) > 0 {
			refs := make([]map[string]interface{}, len(resp.References))
			for i, ref := range resp.References {
				refs[i] = map[string]interface{}{
					"id":            ref.Id,
					"score":         ref.Score,
					"metadata_json": ref.MetadataJson,
				}
			}
			data, _ := json.Marshal(map[string]interface{}{"references": refs})
			fmt.Fprintf(w, "data: %s\n\n", data)
			flusher.Flush()
		}
	}

	// Send done event
	fmt.Fprintf(w, "data: {\"done\": true}\n\n")
	flusher.Flush()
}

func (h *ChatHandler) UpdateChatSession(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	sessionID := chi.URLParam(r, "session_id")
	userID := auth.GetUserID(ctx)

	if userID == "" {
		http.Error(w, `{"error": "unauthorized"}`, http.StatusUnauthorized)
		return
	}

	var req struct {
		Title string `json:"title"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error": "invalid request body"}`, http.StatusBadRequest)
		return
	}

	dlClient := pb.NewDataLayerServiceClient(h.dataLayer.GetConnection())
	session, err := dlClient.UpdateChatSession(ctx, &pb.UpdateChatSessionRequest{
		Id:    sessionID,
		Title: req.Title,
	})
	if err != nil {
		http.Error(w, `{"error": "failed to update chat session"}`, http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(session)
}

func (h *ChatHandler) RegisterRoutes(r chi.Router) {
	r.Post("/sessions", h.CreateChatSession)
	r.Get("/sessions", h.ListChatSessions)
	r.Patch("/sessions/{session_id}", h.UpdateChatSession)
	r.Post("/sessions/{session_id}/messages", h.CreateChatMessage)
	r.Get("/sessions/{session_id}/messages", h.ListChatMessages)
	r.Post("/stream", h.StreamChat)
}
