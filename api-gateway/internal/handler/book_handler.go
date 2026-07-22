package handler

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"

	"gnoril/api-gateway/internal/auth"
	"gnoril/api-gateway/internal/client"
	"gnoril/api-gateway/internal/job"
	"gnoril/api-gateway/internal/storage"
	pb "gnoril/data-layer/pkg/api/v1"
)

type BookHandler struct {
	dataLayer       *client.DataLayerClient
	scheduler       job.Scheduler
	storage         storage.Provider
	progressTracker *JobProgressTracker
}

func NewBookHandler(dataLayer *client.DataLayerClient, scheduler job.Scheduler, storageProvider storage.Provider, progressTracker *JobProgressTracker) *BookHandler {
	return &BookHandler{
		dataLayer:       dataLayer,
		scheduler:       scheduler,
		storage:         storageProvider,
		progressTracker: progressTracker,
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

	// Read body for debug logging
	bodyBytes, _ := io.ReadAll(r.Body)
	r.Body = io.NopCloser(bytes.NewBuffer(bodyBytes))
	fmt.Printf("CreateBook Request Body: %s\n", string(bodyBytes))

	var req pb.CreateProcessingJobRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		fmt.Printf("Error decoding request body: %v\n", err)
		http.Error(w, `{"error": "invalid request body"}`, http.StatusBadRequest)
		return
	}
	req.UserId = userID
	fmt.Printf("Decoded Request: %+v\n", req)

	dlClient := pb.NewDataLayerServiceClient(h.dataLayer.GetConnection())
	job, err := dlClient.CreateProcessingJob(ctx, &req)
	if err != nil {
		fmt.Printf("Error creating processing job in data-layer: %v\n", err)
		http.Error(w, `{"error": "failed to create processing job: `+err.Error()+`"}`, http.StatusInternalServerError)
		return
	}
	fmt.Printf("Processing Job created: %s\n", job.Id)

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(job)

	// Trigger background processing and start tracking progress
	go func() {
		fmt.Printf("Triggering job %s at scheduler...\n", job.Id)
		if err := h.scheduler.TriggerJob(job.Id); err != nil {
			fmt.Printf("Failed to trigger processing for job %s: %v\n", job.Id, err)
		} else {
			fmt.Printf("Successfully triggered processing for job %s\n", job.Id)
		}
	}()

	// Start tracking job progress for WebSocket broadcasts
	if h.progressTracker != nil {
		h.progressTracker.TrackJob(job.Id, userID)
	}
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

// DownloadBook securely proxies book file from GCS
func (h *BookHandler) DownloadBook(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userID := auth.GetUserID(ctx)
	if userID == "" {
		http.Error(w, `{"error": "unauthorized"}`, http.StatusUnauthorized)
		return
	}
	id := chi.URLParam(r, "id")

	// Get book metadata to verify ownership and get file_url
	dlClient := pb.NewDataLayerServiceClient(h.dataLayer.GetConnection())
	book, err := dlClient.GetBook(ctx, &pb.GetBookRequest{Id: id})
	if err != nil {
		http.Error(w, `{"error": "book not found"}`, http.StatusNotFound)
		return
	}

	// Security check: ensure user owns book
	if book.UserId != userID {
		http.Error(w, `{"error": "forbidden"}`, http.StatusForbidden)
		return
	}

	// Parse file_url to get GCS object path
	// Expected format: https://storage.googleapis.com/bucket/uploads/user_id/filename
	fileURL := book.FileUrl
	if fileURL == "" {
		http.Error(w, `{"error": "book file not available"}`, http.StatusNotFound)
		return
	}

	// Extract object path from URL
	// Extract object path from URL
	var objectPath string
	if strings.HasPrefix(fileURL, "https://storage.googleapis.com/") {
		// Parse URL to get path
		u, err := url.Parse(fileURL)
		if err != nil {
			http.Error(w, `{"error": "invalid file URL"}`, http.StatusInternalServerError)
			return
		}
		// Path format: /bucket/uploads/user_id/filename
		parts := strings.SplitN(strings.TrimPrefix(u.Path, "/"), "/", 2)
		if len(parts) < 2 {
			http.Error(w, `{"error": "invalid file path"}`, http.StatusInternalServerError)
			return
		}
		objectPath = parts[1] // uploads/user_id/filename
	} else if strings.HasPrefix(fileURL, "gs://") {
		// gs://bucket/uploads/user_id/filename
		parts := strings.SplitN(strings.TrimPrefix(fileURL, "gs://"), "/", 2)
		if len(parts) < 2 {
			http.Error(w, `{"error": "invalid GCS path"}`, http.StatusInternalServerError)
			return
		}
		objectPath = parts[1]
	} else if strings.HasPrefix(fileURL, "/uploads/") {
		// Local storage: /uploads/user_id/filename
		objectPath = strings.TrimPrefix(fileURL, "/uploads/")
	} else {
		http.Error(w, `{"error": "unsupported file URL format: `+fileURL+`"}`, http.StatusBadRequest)
		return
	}

	// Download from Storage Provider (works for both GCS and Local)
	reader, contentType, err := h.storage.DownloadFile(ctx, objectPath)
	if err != nil {
		http.Error(w, fmt.Sprintf(`{"error": "failed to download file: %s"}`, err.Error()), http.StatusInternalServerError)
		return
	}
	defer reader.Close()

	// Set response headers for caching
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=\"%s\"", book.Title+".epub"))
	// Enable browser caching (1 year, private to user)
	w.Header().Set("Cache-Control", "private, max-age=31536000, immutable")
	w.Header().Set("ETag", fmt.Sprintf("\"%s\"", book.Id))

	// Stream file to client
	if _, err := io.Copy(w, reader); err != nil {
		fmt.Printf("Error streaming file: %v\n", err)
	}
}

func (h *BookHandler) RegisterRoutes(r chi.Router) {
	r.Get("/", h.ListBooks)
	r.Post("/", h.CreateBook)
	r.Get("/jobs", h.ListProcessingJobs)
	if h.progressTracker != nil {
		r.Get("/jobs/stream", h.progressTracker.StreamProgress)
	}
	r.Get("/{id}", h.GetBook)
	r.Get("/{id}/download", h.DownloadBook)
	r.Get("/{id}/progress", h.GetReadingProgress)
	r.Put("/{id}/progress", h.UpdateReadingProgress)
	r.Delete("/{id}", h.DeleteBook)
}
