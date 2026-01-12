package client

import (
	"log"
	"os"

	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials/insecure"
)

// AIServiceClient manages the gRPC connection to the AI service
type AIServiceClient struct {
	conn *grpc.ClientConn
}

// NewAIServiceClient creates a new connection to the AI service
func NewAIServiceClient() (*AIServiceClient, error) {
	addr := os.Getenv("AI_SERVICE_ADDR")
	if addr == "" {
		addr = "localhost:50053"
	}

	// For now, always use insecure (local development)
	// TODO: Add TLS support for production
	opts := []grpc.DialOption{
		grpc.WithTransportCredentials(insecure.NewCredentials()),
	}

	conn, err := grpc.Dial(addr, opts...)
	if err != nil {
		return nil, err
	}

	log.Printf("Connected to ai-service at %s", addr)
	return &AIServiceClient{conn: conn}, nil
}

// GetConnection returns the underlying gRPC connection
func (c *AIServiceClient) GetConnection() *grpc.ClientConn {
	return c.conn
}

// Close closes the connection
func (c *AIServiceClient) Close() error {
	return c.conn.Close()
}
