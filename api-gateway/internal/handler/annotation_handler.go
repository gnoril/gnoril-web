package handler

import (
	"encoding/json"
	"io"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"google.golang.org/protobuf/encoding/protojson"

	"gnoril/api-gateway/internal/auth"
	"gnoril/api-gateway/internal/client"
	pb "gnoril/data-layer/pkg/api/v1"
)

type AnnotationHandler struct {
	dataLayer *client.DataLayerClient
}

func NewAnnotationHandler(dataLayer *client.DataLayerClient) *AnnotationHandler {
	return &AnnotationHandler{dataLayer: dataLayer}
}

func (h *AnnotationHandler) CreateAnnotation(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userID := auth.GetUserID(ctx)
	if userID == "" {
		http.Error(w, `{"error": "unauthorized"}`, http.StatusUnauthorized)
		return
	}

	body, err := io.ReadAll(r.Body)
	if err != nil {
		http.Error(w, `{"error": "failed to read request body"}`, http.StatusBadRequest)
		return
	}

	var req pb.CreateAnnotationRequest
	if err := protojson.Unmarshal(body, &req); err != nil {
		http.Error(w, `{"error": "invalid request body"}`, http.StatusBadRequest)
		return
	}
	req.UserId = userID

	dlClient := pb.NewDataLayerServiceClient(h.dataLayer.GetConnection())
	annotation, err := dlClient.CreateAnnotation(ctx, &req)
	if err != nil {
		http.Error(w, `{"error": "failed to create annotation"}`, http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(annotation)
}

func (h *AnnotationHandler) ListAnnotations(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userID := auth.GetUserID(ctx)
	bookID := r.URL.Query().Get("book_id")

	if userID == "" {
		http.Error(w, `{"error": "unauthorized"}`, http.StatusUnauthorized)
		return
	}

	if bookID == "" {
		http.Error(w, `{"error": "book_id is required"}`, http.StatusBadRequest)
		return
	}

	pageSize, _ := strconv.Atoi(r.URL.Query().Get("page_size"))
	if pageSize == 0 {
		pageSize = 50
	}

	req := &pb.ListAnnotationsRequest{
		UserId:    userID,
		BookId:    bookID,
		PageSize:  int32(pageSize),
		PageToken: r.URL.Query().Get("page_token"),
		Type:      ptr(r.URL.Query().Get("type")),
		Color:     ptr(r.URL.Query().Get("color")),
	}

	dlClient := pb.NewDataLayerServiceClient(h.dataLayer.GetConnection())
	resp, err := dlClient.ListAnnotations(ctx, req)
	if err != nil {
		http.Error(w, `{"error": "failed to list annotations"}`, http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(resp)
}

func (h *AnnotationHandler) RegisterRoutes(r chi.Router) {
	r.Post("/", h.CreateAnnotation)
	r.Get("/", h.ListAnnotations)
}
