package client

import (
	"context"
	"log"
	"os"
	"time"

	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials/insecure"
)

// DataLayerClient manages the gRPC connection to the data layer
type DataLayerClient struct {
	conn *grpc.ClientConn
}

// NewDataLayerClient creates a new connection to the data layer
func NewDataLayerClient() (*DataLayerClient, error) {
	addr := os.Getenv("DATA_LAYER_ADDR")
	if addr == "" {
		addr = "localhost:50051"
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	conn, err := grpc.DialContext(ctx, addr,
		grpc.WithTransportCredentials(insecure.NewCredentials()),
		grpc.WithBlock(),
	)
	if err != nil {
		return nil, err
	}

	log.Printf("Connected to data-layer at %s", addr)
	return &DataLayerClient{conn: conn}, nil
}

// GetConnection returns the underlying gRPC connection
func (c *DataLayerClient) GetConnection() *grpc.ClientConn {
	return c.conn
}

// Close closes the connection
func (c *DataLayerClient) Close() error {
	return c.conn.Close()
}
