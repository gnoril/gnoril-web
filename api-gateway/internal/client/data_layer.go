package client

import (
	"context"
	"log"
	"os"
	"strings"

	"golang.org/x/oauth2"
	"google.golang.org/api/idtoken"
	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials"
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

	var opts []grpc.DialOption

	// If connecting to a remote Cloud Run service AND not explicitly insecure
	// (Check for specific address or env var to determine mode)
	insecureEnv := os.Getenv("DATA_LAYER_INSECURE")
	isRemote := os.Getenv("DATA_LAYER_ADDR") != "" &&
		os.Getenv("DATA_LAYER_ADDR") != "localhost:50051" &&
		insecureEnv != "true"

	if isRemote {
		// Use TLS for remote connections
		opts = append(opts, grpc.WithTransportCredentials(credentials.NewTLS(nil)))

		// Add authority header for Cloud Run routing
		authority := addr
		if idx := strings.Index(addr, ":"); idx > 0 {
			authority = addr[:idx]
		}
		opts = append(opts, grpc.WithAuthority(authority))

		// Create an ID token source for the target audience
		audience := os.Getenv("DATA_LAYER_AUDIENCE")
		if audience == "" {
			audience = "https://" + addr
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

	// Remove WithBlock to allow startup even if data layer is not yet ready.
	// Cloud Run requires the service to listen on PORT quickly.
	// opts = append(opts, grpc.WithBlock())

	// Use background context for Dial to avoid timeout during startup
	conn, err := grpc.Dial(addr, opts...)
	if err != nil {
		return nil, err
	}

	log.Printf("Connected to data-layer at %s", addr)
	return &DataLayerClient{conn: conn}, nil
}

type idTokenCreds struct {
	tokenSource oauth2.TokenSource
}

func (c *idTokenCreds) GetRequestMetadata(ctx context.Context, uri ...string) (map[string]string, error) {
	token, err := c.tokenSource.Token()
	// ...
	if err != nil {
		return nil, err
	}
	return map[string]string{
		"authorization": "Bearer " + token.AccessToken,
	}, nil
}

func (c *idTokenCreds) RequireTransportSecurity() bool {
	return true
}

// GetConnection returns the underlying gRPC connection
func (c *DataLayerClient) GetConnection() *grpc.ClientConn {
	return c.conn
}

// Close closes the connection
func (c *DataLayerClient) Close() error {
	return c.conn.Close()
}
