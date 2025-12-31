package auth

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"os"

	"github.com/zitadel/zitadel-go/v3/pkg/client"
	zitadelmw "github.com/zitadel/zitadel-go/v3/pkg/client/middleware"
	"github.com/zitadel/zitadel-go/v3/pkg/zitadel"
)

// UserContextKey is the key for storing user info in context
type contextKey string

const UserContextKey contextKey = "user"

// UserInfo contains the authenticated user's information
type UserInfo struct {
	UserID string
	Email  string
	Sub    string
}

// Middleware provides authentication middleware
type Middleware struct {
	check *zitadelmw.Interceptor
}

// NewMiddleware creates a new auth middleware with Zitadel configuration
func NewMiddleware() (*Middleware, error) {
	keyPath := os.Getenv("ZITADEL_KEY_PATH")
	issuer := os.Getenv("ZITADEL_ISSUER") // e.g., http://zitadel:8080

	if keyPath == "" {
		return nil, fmt.Errorf("ZITADEL_KEY_PATH is not set")
	}

	// Initialize Zitadel Client
	// We point to the internal Docker address for Zitadel using WithIssuer if provided
	options := []zitadel.Option{
		zitadel.WithKeyPath(keyPath),
	}

	if issuer != "" {
		options = append(options, zitadel.WithIssuer(issuer))
	}

	// Create client
	// Note: We use context.Background() as this is a long-lived client
	c, err := client.New(context.Background(), options...)
	if err != nil {
		return nil, fmt.Errorf("failed to create zitadel client: %w", err)
	}

	// Create the middleware interceptor
	mw := zitadelmw.New(c)

	slog.Info("Zitadel Auth Middleware initialized", "keyPath", keyPath, "issuer", issuer)

	return &Middleware{
		check: mw,
	}, nil
}

// Authenticate is HTTP middleware that validates the Authorization header using Zitadel
func (m *Middleware) Authenticate(next http.Handler) http.Handler {
	// The Zitadel middleware handles token validation, expiry checks, and context injection
	return m.check.CheckAuthentication()(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// If we reach here, the request is authenticated
		authCtx := zitadelmw.Context(r.Context())

		if authCtx != nil {
			// Extract user info
			// authCtx.UserID() returns the Subject (sub) claim
			userID := authCtx.UserID()

			// Try to get email from claims if available
			// Note: This depends on the requested scopes (e.g. "email", "profile")
			// and whether introspect returns it.
			email := ""
			claims := authCtx.Claims()
			if e, ok := claims["email"].(string); ok {
				email = e
			}

			userInfo := &UserInfo{
				UserID: userID,
				Sub:    userID,
				Email:  email,
			}

			// Store in our context key for backward compatibility with existing handlers
			ctx := context.WithValue(r.Context(), UserContextKey, userInfo)
			next.ServeHTTP(w, r.WithContext(ctx))
			return
		}

		// Fallback (should not happen if CheckAuthentication succeeds)
		next.ServeHTTP(w, r)
	}))
}

// GetUser retrieves the user info from context
func GetUser(ctx context.Context) *UserInfo {
	user, ok := ctx.Value(UserContextKey).(*UserInfo)
	if !ok {
		return nil
	}
	return user
}

// GetUserID is a helper to get just the user ID from context
func GetUserID(ctx context.Context) string {
	user := GetUser(ctx)
	if user == nil {
		return ""
	}
	return user.UserID
}
