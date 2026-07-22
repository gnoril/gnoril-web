package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path"
	"strings"
	"time"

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

func (h *FileHandler) extractMetadata(ctx context.Context, fileURL, userID string) (string, string, string) {
	ingestionURL := os.Getenv("INGESTION_LAYER_URL")
	if ingestionURL == "" {
		ingestionURL = "http://ingestion-layer:8080"
	}

	payload, _ := json.Marshal(map[string]string{
		"file_url": fileURL,
		"user_id":  userID,
	})

	client := &http.Client{Timeout: 15 * time.Second}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimRight(ingestionURL, "/")+"/extract-metadata", bytes.NewReader(payload))
	if err != nil {
		return "", "", ""
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := client.Do(req)
	if err != nil {
		return "", "", ""
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return "", "", ""
	}

	var meta struct {
		Title    string `json:"title"`
		Author   string `json:"author"`
		CoverURL string `json:"cover_url"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&meta); err != nil {
		return "", "", ""
	}
	return meta.Title, meta.Author, meta.CoverURL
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

	title, author, coverURL := h.extractMetadata(ctx, fileURL, userID)

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{
		"url":       fileURL,
		"filename":  header.Filename,
		"title":     title,
		"author":    author,
		"cover_url": coverURL,
	})
}

// ImportFromURL downloads a PDF or EPUB from an HTTP/HTTPS URL and stores it.
func (h *FileHandler) ImportFromURL(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userID := auth.GetUserID(ctx)
	if userID == "" {
		http.Error(w, `{"error": "unauthorized"}`, http.StatusUnauthorized)
		return
	}

	var req struct {
		URL string `json:"url"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.URL == "" {
		http.Error(w, `{"error": "url is required"}`, http.StatusBadRequest)
		return
	}

	parsed, err := url.ParseRequestURI(req.URL)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") {
		http.Error(w, `{"error": "invalid http/https url"}`, http.StatusBadRequest)
		return
	}

	httpClient := &http.Client{Timeout: 60 * time.Second}
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodGet, req.URL, nil)
	if err != nil {
		http.Error(w, `{"error": "failed to build request"}`, http.StatusBadRequest)
		return
	}
	resp, err := httpClient.Do(httpReq)
	if err != nil {
		http.Error(w, fmt.Sprintf(`{"error": "failed to fetch url: %v"}`, err), http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		http.Error(w, fmt.Sprintf(`{"error": "upstream returned status %d"}`, resp.StatusCode), http.StatusBadGateway)
		return
	}

	filename := path.Base(parsed.Path)
	if filename == "" || filename == "/" || filename == "." {
		filename = "book"
	}
	contentType := resp.Header.Get("Content-Type")
	lowerName := strings.ToLower(filename)
	if !strings.HasSuffix(lowerName, ".pdf") && !strings.HasSuffix(lowerName, ".epub") {
		if strings.Contains(contentType, "epub") {
			filename += ".epub"
		} else {
			filename += ".pdf"
		}
	}

	limitedReader := io.LimitReader(resp.Body, 50<<20)
	fileURL, err := h.storage.UploadFile(ctx, limitedReader, filename, userID, contentType)
	if err != nil {
		fmt.Printf("ImportFromURL failed: %v\n", err)
		http.Error(w, `{"error": "failed to save file"}`, http.StatusInternalServerError)
		return
	}

	title, author, coverURL := h.extractMetadata(ctx, fileURL, userID)

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{
		"url":       fileURL,
		"filename":  filename,
		"title":     title,
		"author":    author,
		"cover_url": coverURL,
	})
}

func (h *FileHandler) RegisterRoutes(r chi.Router) {
	r.Post("/", h.UploadFile)
	r.Post("/from-url", h.ImportFromURL)
}
