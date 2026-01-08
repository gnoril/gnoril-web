package storage

import (
	"context"
	"io"
)

// Provider defines the interface for file storage
type Provider interface {
	// UploadFile uploads a file and returns its public URL (or path)
	UploadFile(ctx context.Context, file io.Reader, filename string, userID string, contentType string) (string, error)
}
