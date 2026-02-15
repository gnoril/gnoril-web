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
	// (Check for specific address or env var to determine mode)
	insecureEnv := os.Getenv("DATA_LAYER_INSECURE")
	isRemote := addr != "" &&
		!strings.Contains(addr, "localhost") &&
		insecureEnv != "true"

	if isRemote {
		// Use TLS for remote connections
		opts = append(opts, grpc.WithTransportCredentials(credentials.NewTLS(nil)))

		// Create an ID token source for the target audience
		audience := os.Getenv("DATA_LAYER_AUDIENCE")
		if audience == "" {
			// Audience must be the full URL (https://service-url)
			if strings.HasPrefix(addr, "https://") {
				audience = addr
			} else {
				audience = "https://" + strings.TrimSuffix(cleanAddr, ":443")
			}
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

	log.Printf("DataLayerClient Config: Addr='%s', CleanAddr='%s', Remote=%v, Audience='%s'",
		addr, cleanAddr, isRemote, os.Getenv("DATA_LAYER_AUDIENCE"))

	// Remove WithBlock to allow startup even if data layer is not yet ready.
	// Cloud Run requires the service to listen on PORT quickly.
	// opts = append(opts, grpc.WithBlock())

	// Use background context for Dial to avoid timeout during startup
	// Use background context for Dial to avoid timeout during startup
	conn, err := grpc.Dial(cleanAddr, opts...)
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
