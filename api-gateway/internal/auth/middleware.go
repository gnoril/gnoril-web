package auth

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"os"

	"github.com/zitadel/zitadel-go/v3/pkg/authorization"
	"github.com/zitadel/zitadel-go/v3/pkg/authorization/oauth"
	http_mw "github.com/zitadel/zitadel-go/v3/pkg/http/middleware"
	"github.com/zitadel/zitadel-go/v3/pkg/zitadel"
)

// UserContextKey is the key for storing user info in context
type contextKey string

const UserContextKey contextKey = "user"

// UserInfo contains the authenticated user's information
type UserInfo struct {
	UserID string
	Email  string
	Name   string
	Sub    string
}

// Middleware provides authentication middleware
type Middleware struct {
	interceptor *http_mw.Interceptor[*oauth.IntrospectionContext]
}

// NewMiddleware creates a new auth middleware
func NewMiddleware() (*Middleware, error) {
	// Zitadel domain (just the hostname, not full URL)
	// The SDK will construct the URL based on TLS settings
	domain := os.Getenv("ZITADEL_DOMAIN")
	if domain == "" {
		domain = "zitadel" // Docker service name
	}

	port := os.Getenv("ZITADEL_PORT")
	if port == "" {
		port = "8080" // Zitadel internal port
	}

	// Check for Key JSON content first (friendly for Cloud Run / Env vars)
	keyJSON := os.Getenv("ZITADEL_KEY_JSON")
	keyPath := os.Getenv("ZITADEL_KEY_PATH")

	if keyJSON != "" {
		// Create a specific temporary file for the key
		tmpFile, err := os.CreateTemp("", "zitadel-key-*.json")
		if err != nil {
			return nil, fmt.Errorf("failed to create temp key file: %w", err)
		}
		// Write JSON content to temp file
		if _, err := tmpFile.WriteString(keyJSON); err != nil {
			tmpFile.Close()
			return nil, fmt.Errorf("failed to write to temp key file: %w", err)
		}
		keyPath = tmpFile.Name()
		tmpFile.Close()

		// Clean up temp file when process ends (best effort)
		// Ideally we would defer os.Remove, but NewMiddleware returns and the file is needed later.
		// For a long-running server, this one small file in /tmp is acceptable.
		slog.Info("Using ZITADEL_KEY_JSON from environment", "temp_path", keyPath)
	} else if keyPath != "" {
		slog.Info("Using ZITADEL_KEY_PATH from environment", "path", keyPath)
	} else {
		return nil, fmt.Errorf("neither ZITADEL_KEY_JSON nor ZITADEL_KEY_PATH is set")
	}

	// 1. Initialize Zitadel Authorizer (Core Logic)
	// We use the generic Authorizer using Introspection Context
	// Use TLS by default (production). Set ZITADEL_INSECURE=true for local dev with Docker.
	insecure := os.Getenv("ZITADEL_INSECURE") == "true"

	var zitadelOpts []zitadel.Option
	if insecure {
		slog.Info("Using insecure (HTTP) connection to Zitadel", "domain", domain, "port", port)
		zitadelOpts = append(zitadelOpts, zitadel.WithInsecure(port))
	} else {
		slog.Info("Using secure (HTTPS) connection to Zitadel", "domain", domain)
		// For secure connections, no port option needed - uses standard HTTPS (443)
	}

	slog.Info("Creating Zitadel authorizer", "domain", domain, "keyPath", keyPath, "insecure", insecure)

	authZ, err := authorization.New[*oauth.IntrospectionContext](
		context.Background(),
		zitadel.New(domain, zitadelOpts...),
		oauth.DefaultAuthorization(keyPath),
	)

	if err != nil {
		return nil, fmt.Errorf("failed to create authorizer: %w", err)
	}

	// 2. Initialize HTTP Middleware Interceptor (HTTP Wrapper)
	interceptor := http_mw.New(authZ)

	slog.Info("Zitadel Auth Middleware initialized (Introspection)", "domain", domain, "insecure", insecure)

	return &Middleware{
		interceptor: interceptor,
	}, nil
}

// Authenticate is HTTP middleware that validates the Authorization header (or session cookie)
func (m *Middleware) Authenticate(next http.Handler) http.Handler {
	// 2. Define the handler that runs AFTER successful authentication
	authenticatedHandler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ctx := r.Context()
		// Extract the Introspection Context injected by the SDK
		authCtx := m.interceptor.Context(ctx)

		userID := ""
		name := ""
		email := ""
		if authCtx != nil {
			userID = authCtx.Subject
			// Extract standard claims
			if n, ok := authCtx.Claims["name"].(string); ok {
				name = n
			}
			if e, ok := authCtx.Claims["email"].(string); ok {
				email = e
			}
		}

		userInfo := &UserInfo{
			UserID: userID,
			Sub:    userID,
			Name:   name,
			Email:  email,
		}

		// Inject into our custom context key for compatibility
		ctx = context.WithValue(ctx, UserContextKey, userInfo)
		next.ServeHTTP(w, r.WithContext(ctx))
	})

	// 1. Return the middleware chain
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// A. BFF Support & WebSocket Support: Inject Token from Cookie or Query Param if Header is missing
		if r.Header.Get("Authorization") == "" {
			// 1. Try Query Param (common for WebSockets)
			queryToken := r.URL.Query().Get("token")
			if queryToken == "" {
				queryToken = r.URL.Query().Get("access_token")
			}

			if queryToken != "" {
				// Don't log full token, just existence
				slog.Info("Injecting token from query param")
				r.Header.Set("Authorization", "Bearer "+queryToken)
			} else {
				// 2. Try Cookie
				cookie, err := r.Cookie("gnoril_session")
				if err == nil && cookie.Value != "" {
					slog.Info("Injecting token from cookie", "cookieLen", len(cookie.Value))
					r.Header.Set("Authorization", "Bearer "+cookie.Value)
				} else {
					slog.Warn("No authorization found in header, query, or cookie")
				}
			}
		} else {
			slog.Info("Authorization header already present")
		}

		// B. Run Zitadel Validator
		// The Check method takes the next handler and returns a new handler that performs auth
		m.interceptor.RequireAuthorization()(authenticatedHandler).ServeHTTP(w, r)
	})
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
