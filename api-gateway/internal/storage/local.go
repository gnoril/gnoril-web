package storage

import (
	"context"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"
)

type LocalStorage struct {
	BaseUploadPath string
	BaseURL        string
}

func NewLocalStorage(basePath, baseURL string) *LocalStorage {
	if err := os.MkdirAll(basePath, 0755); err != nil {
		fmt.Printf("Warning: Failed to create base upload directory: %v\n", err)
	}
	return &LocalStorage{
		BaseUploadPath: basePath,
		BaseURL:        baseURL,
	}
}

func (s *LocalStorage) UploadFile(ctx context.Context, file io.Reader, filename string, userID string, contentType string) (string, error) {
	// Create user-specific directory: imports/{userID}
	userDir := filepath.Join(s.BaseUploadPath, userID)
	if err := os.MkdirAll(userDir, 0755); err != nil {
		return "", fmt.Errorf("failed to create user directory: %w", err)
	}

	// Create unique filename
	ext := filepath.Ext(filename)
	cleanName := strings.TrimSuffix(filename, ext)
	cleanName = strings.ReplaceAll(cleanName, " ", "_")

	uniqueName := fmt.Sprintf("%d_%s%s", time.Now().UnixNano(), cleanName, ext)
	dstPath := filepath.Join(userDir, uniqueName)

	dst, err := os.Create(dstPath)
	if err != nil {
		return "", fmt.Errorf("failed to create destination file: %w", err)
	}
	defer dst.Close()

	if _, err := io.Copy(dst, file); err != nil {
		return "", fmt.Errorf("failed to write file content: %w", err)
	}

	// Return the relative URL: /uploads/{userID}/{filename}
	// Ensure BaseURL doesn't double slash
	url := fmt.Sprintf("%s/%s/%s", strings.TrimRight(s.BaseURL, "/"), userID, uniqueName)
	return url, nil
}

func (s *LocalStorage) DownloadFile(ctx context.Context, path string) (io.ReadCloser, string, error) {
	// Path is relative to BaseUploadPath, e.g. "user_id/filename.epub"
	fullPath := filepath.Join(s.BaseUploadPath, path)

	f, err := os.Open(fullPath)
	if err != nil {
		return nil, "", fmt.Errorf("failed to open file: %w", err)
	}

	// Determine content type (simple implementation)
	contentType := "application/octet-stream"
	if strings.HasSuffix(strings.ToLower(path), ".epub") {
		contentType = "application/epub+zip"
	} else if strings.HasSuffix(strings.ToLower(path), ".pdf") {
		contentType = "application/pdf"
	}

	return f, contentType, nil
}
