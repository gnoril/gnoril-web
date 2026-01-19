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

	var opts []grpc.DialOption

	// If connecting to a remote Cloud Run service AND not explicitly insecure
	insecureEnv := os.Getenv("ORCHESTRATION_LAYER_INSECURE")
	// If address doesn't look like localhost and insecure is not set, default to TLS
	isRemote := addr != "" && !strings.HasPrefix(addr, "localhost") && insecureEnv != "true"

	if isRemote {
		// Use TLS for remote connections
		opts = append(opts, grpc.WithTransportCredentials(credentials.NewTLS(nil)))

		// Add authority header for Cloud Run routing
		authority := addr
		if idx := strings.Index(addr, ":"); idx > 0 {
			authority = addr[:idx]
		}
		// If port 443 is implied but not present, Cloud Run usually handles it, but for Authority it's safer to strip port if standard?
		// Actually Cloud Run usually expects the domain name.
		// Let's stick to the pattern used in DataLayer: authority = addr (maybe with port stripped if it was added)
		// But usually addr for Cloud Run is "service-url:443" or just "service-url" (gRPC default port).
		// For now, using the same logic as DataLayer.
		opts = append(opts, grpc.WithAuthority(authority))

		// Create an ID token source for the target audience
		audience := os.Getenv("ORCHESTRATION_LAYER_AUDIENCE")
		if audience == "" {
			// Cloud Run audience is typically the service URL
			audience = "https://" + authority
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

	conn, err := grpc.Dial(addr, opts...)
	if err != nil {
		return nil, err
	}

	log.Printf("Connected to orchestration-layer at %s (TLS: %v)", addr, isRemote)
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
