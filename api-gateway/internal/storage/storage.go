package storage

import (
	"context"
	"io"
)

// Provider defines the interface for file storage
type Provider interface {
	// UploadFile uploads a file and returns its public URL (or path)
	UploadFile(ctx context.Context, file io.Reader, filename string, userID string, contentType string) (string, error)

	// DownloadFile downloads a file and returns a reader and content type
	DownloadFile(ctx context.Context, path string) (io.ReadCloser, string, error)
}
