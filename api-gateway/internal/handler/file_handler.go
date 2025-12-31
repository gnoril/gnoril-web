package handler

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
)

type FileHandler struct {
	BaseUploadPath string
	BaseURL        string
}

func NewFileHandler() *FileHandler {
	// Ensure upload directory exists
	uploadPath := "./uploads"
	if err := os.MkdirAll(uploadPath, 0755); err != nil {
		fmt.Printf("Failed to create upload directory: %v\n", err)
	}

	return &FileHandler{
		BaseUploadPath: uploadPath,
		BaseURL:        "/uploads",
	}
}

func (h *FileHandler) UploadFile(w http.ResponseWriter, r *http.Request) {
	// Parse multipart form
	// Max upload size: 50MB
	r.ParseMultipartForm(50 << 20)

	file, header, err := r.FormFile("file")
	if err != nil {
		http.Error(w, `{"error": "failed to get file"}`, http.StatusBadRequest)
		return
	}
	defer file.Close()

	// Create unique filename
	ext := filepath.Ext(header.Filename)
	filename := fmt.Sprintf("%d_%s%s", time.Now().UnixNano(), strings.TrimSuffix(header.Filename, ext), ext)

	// Sanitize filename (basic)
	filename = strings.ReplaceAll(filename, " ", "_")

	dstPath := filepath.Join(h.BaseUploadPath, filename)
	dst, err := os.Create(dstPath)
	if err != nil {
		http.Error(w, `{"error": "failed to save file"}`, http.StatusInternalServerError)
		return
	}
	defer dst.Close()

	if _, err := io.Copy(dst, file); err != nil {
		http.Error(w, `{"error": "failed to write file content"}`, http.StatusInternalServerError)
		return
	}

	// Return the URL
	fileURL := fmt.Sprintf("%s/%s", h.BaseURL, filename)

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{
		"url":      fileURL,
		"filename": header.Filename,
	})
}

func (h *FileHandler) RegisterRoutes(r chi.Router) {
	r.Post("/", h.UploadFile)
}
