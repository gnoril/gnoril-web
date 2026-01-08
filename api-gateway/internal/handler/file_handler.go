package handler

import (
	"encoding/json"
	"fmt"
	"net/http"

	"github.com/go-chi/chi/v5"

	"gnoril/api-gateway/internal/auth"
	"gnoril/api-gateway/internal/storage"
)

type FileHandler struct {
	storage storage.Provider
}

func NewFileHandler(storage storage.Provider) *FileHandler {
	return &FileHandler{
		storage: storage,
	}
}

func (h *FileHandler) UploadFile(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userID := auth.GetUserID(ctx)
	if userID == "" {
		http.Error(w, `{"error": "unauthorized"}`, http.StatusUnauthorized)
		return
	}

	// Parse multipart form
	// Max upload size: 50MB
	r.ParseMultipartForm(50 << 20)

	file, header, err := r.FormFile("file")
	if err != nil {
		http.Error(w, `{"error": "failed to get file"}`, http.StatusBadRequest)
		return
	}
	defer file.Close()

	// Upload using provider
	contentType := header.Header.Get("Content-Type")
	fileURL, err := h.storage.UploadFile(ctx, file, header.Filename, userID, contentType)
	if err != nil {
		fmt.Printf("Upload failed: %v\n", err)
		http.Error(w, `{"error": "failed to save file"}`, http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{
		"url":      fileURL,
		"filename": header.Filename,
	})
}

func (h *FileHandler) RegisterRoutes(r chi.Router) {
	r.Post("/", h.UploadFile)
}
