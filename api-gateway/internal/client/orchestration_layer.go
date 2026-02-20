package client

import (
	"context"
	"log"
	"os"
	"strings"

	"google.golang.org/api/idtoken"
	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials"
	"google.golang.org/grpc/credentials/insecure"
)

// OrchestrationLayerClient manages the gRPC connection to the Orchestration Layer
type OrchestrationLayerClient struct {
	conn *grpc.ClientConn
}

// NewOrchestrationLayerClient creates a new connection to the Orchestration Layer
func NewOrchestrationLayerClient() (*OrchestrationLayerClient, error) {
	addr := os.Getenv("ORCHESTRATION_LAYER_ADDR")
	if addr == "" {
		addr = "localhost:50053"
	}

	// Clean up address (strip scheme if present)
	cleanAddr := addr
	if strings.HasPrefix(addr, "https://") {
		cleanAddr = strings.TrimPrefix(addr, "https://")
		if !strings.Contains(cleanAddr, ":") {
			cleanAddr = cleanAddr + ":443"
		}
	} else if strings.HasPrefix(addr, "http://") {
		cleanAddr = strings.TrimPrefix(addr, "http://")
		if !strings.Contains(cleanAddr, ":") {
			cleanAddr = cleanAddr + ":80"
		}
	}

	var opts []grpc.DialOption

	// If connecting to a remote Cloud Run service AND not explicitly insecure
	insecureEnv := os.Getenv("ORCHESTRATION_LAYER_INSECURE")
	// If address doesn't look like localhost and insecure is not set, default to TLS
	isRemote := addr != "" && !strings.HasPrefix(addr, "localhost") && insecureEnv != "true"

	if isRemote {
		// Use TLS for remote connections
		opts = append(opts, grpc.WithTransportCredentials(credentials.NewTLS(nil)))

		// Create an ID token source for the target audience
		audience := os.Getenv("ORCHESTRATION_LAYER_AUDIENCE")
		if audience == "" {
			// Cloud Run audience is typically the service URL
			audience = "https://" + strings.TrimSuffix(cleanAddr, ":443")
		}

		tokenSource, err := idtoken.NewTokenSource(context.Background(), audience)
		if err != nil {
			return nil, err
		}

		opts = append(opts, grpc.WithPerRPCCredentials(&idTokenCreds{tokenSource: tokenSource}))
	} else {
		// Local development: insecure
		opts = append(opts, grpc.WithTransportCredentials(insecure.NewCredentials()))
	}

	conn, err := grpc.Dial(cleanAddr, opts...)
	if err != nil {
		return nil, err
	}

	log.Printf("OrchestrationLayerClient Config: Addr='%s', CleanAddr='%s', Remote=%v, Audience='%s'",
		addr, cleanAddr, isRemote, os.Getenv("ORCHESTRATION_LAYER_AUDIENCE"))

	log.Printf("Connected to orchestration-layer at %s (TLS: %v)", cleanAddr, isRemote)
	return &OrchestrationLayerClient{conn: conn}, nil
}

// GetConnection returns the underlying gRPC connection
func (c *OrchestrationLayerClient) GetConnection() *grpc.ClientConn {
	return c.conn
}

// Close closes the connection
func (c *OrchestrationLayerClient) Close() error {
	return c.conn.Close()
}
