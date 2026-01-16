package client

import (
	"context"
	"fmt"

	"golang.org/x/oauth2"
)

type idTokenCreds struct {
	tokenSource oauth2.TokenSource
}

func (c *idTokenCreds) GetRequestMetadata(ctx context.Context, uri ...string) (map[string]string, error) {
	token, err := c.tokenSource.Token()
	if err != nil {
		return nil, fmt.Errorf("failed to get token: %w", err)
	}
	return map[string]string{
		"authorization": "Bearer " + token.AccessToken,
	}, nil
}

func (c *idTokenCreds) RequireTransportSecurity() bool {
	return true
}
