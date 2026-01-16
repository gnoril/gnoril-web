package storage

import (
	"context"
	"fmt"
	"io"
	"path/filepath"
	"strings"
	"time"

	"cloud.google.com/go/storage"
)

type GCSStorage struct {
	BucketName string
	client     *storage.Client
}

func NewGCSStorage(ctx context.Context, bucketName string) (*GCSStorage, error) {
	client, err := storage.NewClient(ctx)
	if err != nil {
		return nil, fmt.Errorf("failed to create storage client: %w", err)
	}

	return &GCSStorage{
		BucketName: bucketName,
		client:     client,
	}, nil
}

func (s *GCSStorage) UploadFile(ctx context.Context, file io.Reader, filename string, userID string, contentType string) (string, error) {
	bucket := s.client.Bucket(s.BucketName)

	// Create unique filename
	ext := filepath.Ext(filename)
	cleanName := strings.TrimSuffix(filename, ext)
	cleanName = strings.ReplaceAll(cleanName, " ", "_")
	uniqueName := fmt.Sprintf("%d_%s%s", time.Now().UnixNano(), cleanName, ext)

	// Object name: uploads/{userID}/{filename}
	objectName := fmt.Sprintf("uploads/%s/%s", userID, uniqueName)

	wc := bucket.Object(objectName).NewWriter(ctx)
	wc.ContentType = contentType

	if _, err := io.Copy(wc, file); err != nil {
		return "", fmt.Errorf("failed to write object to GCS: %w", err)
	}

	if err := wc.Close(); err != nil {
		return "", fmt.Errorf("failed to close GCS writer: %w", err)
	}

	// Return the GCS URL (authenticated access might be needed, but usually we store the gs:// or signed URL)
	// For now, returning the authenticated URL format or public one if bucket is public
	// Or we can return the path and let the frontend handle it.
	// As per "works locally for dev", local returns HTTP URL.
	// Cloud usually returns a signed URL or just the path for internal processing.
	// We'll return the GCS path (gs://) or https link.
	// Let's assume we return the accessible URL.

	// return fmt.Sprintf("gs://%s/%s", s.BucketName, objectName), nil
	return fmt.Sprintf("https://storage.googleapis.com/%s/%s", s.BucketName, objectName), nil
}

// DownloadFile downloads a file from GCS and returns a reader
func (s *GCSStorage) DownloadFile(ctx context.Context, objectPath string) (io.ReadCloser, string, error) {
	bucket := s.client.Bucket(s.BucketName)
	obj := bucket.Object(objectPath)

	// Get object attributes for content type
	attrs, err := obj.Attrs(ctx)
	if err != nil {
		return nil, "", fmt.Errorf("failed to get object attributes: %w", err)
	}

	// Create reader
	reader, err := obj.NewReader(ctx)
	if err != nil {
		return nil, "", fmt.Errorf("failed to create reader: %w", err)
	}

	return reader, attrs.ContentType, nil
}
