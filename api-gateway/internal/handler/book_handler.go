package handler

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"

	"gnoril/api-gateway/internal/auth"
	"gnoril/api-gateway/internal/client"
	"gnoril/api-gateway/internal/job"
	pb "gnoril/data-layer/pkg/api/v1"
)

type BookHandler struct {
	dataLayer *client.DataLayerClient
	scheduler job.Scheduler
}

func NewBookHandler(dataLayer *client.DataLayerClient, scheduler job.Scheduler) *BookHandler {
	return &BookHandler{
		dataLayer: dataLayer,
		scheduler: scheduler,
	}
}

// CreateBook uploads a new book metadata and triggers processing
func (h *BookHandler) CreateBook(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userID := auth.GetUserID(ctx)
	if userID == "" {
		http.Error(w, `{"error": "unauthorized"}`, http.StatusUnauthorized)
		return
	}

	var req pb.CreateProcessingJobRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error": "invalid request body"}`, http.StatusBadRequest)
		return
	}
	req.UserId = userID

	dlClient := pb.NewDataLayerServiceClient(h.dataLayer.GetConnection())
	job, err := dlClient.CreateProcessingJob(ctx, &req)
	if err != nil {
		http.Error(w, `{"error": "failed to create processing job: `+err.Error()+`"}`, http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(job)

	// Trigger background processing
	go func() {
		if err := h.scheduler.TriggerJob(job.Id); err != nil {
			fmt.Printf("Failed to trigger processing for job %s: %v\n", job.Id, err)
		} else {
			fmt.Printf("Successfully triggered processing for job %s\n", job.Id)
		}
	}()
}

// ListBooks retrieves books for the user
func (h *BookHandler) ListBooks(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userID := auth.GetUserID(ctx)
	if userID == "" {
		http.Error(w, `{"error": "unauthorized"}`, http.StatusUnauthorized)
		return
	}

	pageSize, _ := strconv.Atoi(r.URL.Query().Get("page_size"))
	if pageSize == 0 {
		pageSize = 20
	}

	req := &pb.ListBooksRequest{
		UserId:    userID,
		PageSize:  int32(pageSize),
		PageToken: r.URL.Query().Get("page_token"),
		// Add filters if query params exist
		TitleContains:  ptr(r.URL.Query().Get("title")),
		AuthorContains: ptr(r.URL.Query().Get("author")),
		FileType:       ptr(r.URL.Query().Get("type")),
	}

	dlClient := pb.NewDataLayerServiceClient(h.dataLayer.GetConnection())
	resp, err := dlClient.ListBooks(ctx, req)
	if err != nil {
		http.Error(w, `{"error": "failed to list books"}`, http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(resp)
}

// GetBook retrieves a specific book
func (h *BookHandler) GetBook(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	id := chi.URLParam(r, "id")

	dlClient := pb.NewDataLayerServiceClient(h.dataLayer.GetConnection())
	book, err := dlClient.GetBook(ctx, &pb.GetBookRequest{Id: id})
	if err != nil {
		http.Error(w, `{"error": "book not found"}`, http.StatusNotFound)
		return
	}

	// Security check: ensure user owns book or has access (MVP: check owner)
	userID := auth.GetUserID(ctx)
	if book.UserId != userID {
		http.Error(w, `{"error": "forbidden"}`, http.StatusForbidden)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(book)
}

// UpdateReadingProgress updates the reading progress
func (h *BookHandler) UpdateReadingProgress(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userID := auth.GetUserID(ctx)
	bookID := chi.URLParam(r, "id")

	var req pb.UpdateReadingProgressRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error": "invalid request body"}`, http.StatusBadRequest)
		return
	}
	req.UserId = userID
	req.BookId = bookID

	dlClient := pb.NewDataLayerServiceClient(h.dataLayer.GetConnection())
	progress, err := dlClient.UpdateReadingProgress(ctx, &req)
	if err != nil {
		http.Error(w, `{"error": "failed to update progress"}`, http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(progress)
}

// GetReadingProgress retrieves reading progress
func (h *BookHandler) GetReadingProgress(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userID := auth.GetUserID(ctx)
	bookID := chi.URLParam(r, "id")

	dlClient := pb.NewDataLayerServiceClient(h.dataLayer.GetConnection())
	progress, err := dlClient.GetReadingProgress(ctx, &pb.GetReadingProgressRequest{
		BookId: bookID,
		UserId: userID,
	})
	if err != nil {
		// Return 200 with empty JSON if not found, to let frontend handle "no progress yet" gracefully without 404 error
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		w.Write([]byte("{}"))
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(progress)
}

// DeleteBook deletes a book
func (h *BookHandler) DeleteBook(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userID := auth.GetUserID(ctx)
	if userID == "" {
		http.Error(w, `{"error": "unauthorized"}`, http.StatusUnauthorized)
		return
	}
	id := chi.URLParam(r, "id")

	dlClient := pb.NewDataLayerServiceClient(h.dataLayer.GetConnection())
	// Pass UserID for potential future checks
	req := &pb.DeleteBookRequest{
		Id:     id,
		UserId: userID,
	}

	if _, err := dlClient.DeleteBook(ctx, req); err != nil {
		http.Error(w, `{"error": "failed to delete book"}`, http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

func ptr(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

// ListProcessingJobs lists all processing jobs for the authenticated user
func (h *BookHandler) ListProcessingJobs(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userID := auth.GetUserID(ctx)
	if userID == "" {
		http.Error(w, `{"error": "unauthorized"}`, http.StatusUnauthorized)
		return
	}

	dlClient := pb.NewDataLayerServiceClient(h.dataLayer.GetConnection())
	resp, err := dlClient.ListProcessingJobs(ctx, &pb.ListProcessingJobsRequest{
		UserId: userID,
	})
	if err != nil {
		http.Error(w, `{"error": "failed to list jobs"}`, http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(resp)
}

func (h *BookHandler) RegisterRoutes(r chi.Router) {
	r.Get("/", h.ListBooks)
	r.Post("/", h.CreateBook)
	r.Get("/jobs", h.ListProcessingJobs)
	r.Get("/{id}", h.GetBook)
	r.Get("/{id}/progress", h.GetReadingProgress)
	r.Put("/{id}/progress", h.UpdateReadingProgress)
	r.Delete("/{id}", h.DeleteBook)
}
