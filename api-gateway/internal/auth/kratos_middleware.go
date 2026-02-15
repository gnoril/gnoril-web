package auth

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"

	"gnoril/api-gateway/internal/auth/kratos"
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

// KratosMiddleware provides authentication middleware using Kratos sessions
type KratosMiddleware struct {
	client *kratos.Client
}

// NewKratosMiddleware creates a new Kratos auth middleware
func NewKratosMiddleware() (*KratosMiddleware, error) {
	// Initialize Kratos client with default config
	client, err := kratos.NewClient(nil)
	if err != nil {
		return nil, fmt.Errorf("failed to create Kratos client: %w", err)
	}

	slog.Info("Kratos Auth Middleware initialized")

	return &KratosMiddleware{
		client: client,
	}, nil
}

// Authenticate is HTTP middleware that validates Kratos sessions
func (m *KratosMiddleware) Authenticate(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Extract the Kratos session cookie
		sessionCookie, err := r.Cookie("ory_kratos_session")
		if err != nil {
			slog.Warn("No ory_kratos_session cookie found", "error", err)
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusUnauthorized)
			fmt.Fprintf(w, `{"success": false, "message": "No active session"}`)
			return
		}

		if sessionCookie.Value == "" {
			slog.Warn("Empty ory_kratos_session cookie")
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusUnauthorized)
			fmt.Fprintf(w, `{"success": false, "message": "Invalid session"}`)
			return
		}

		// Validate session with Kratos

		// Validate session with Kratos
		// Try to validate as a token first (for API-based flows that set raw token in cookie)
		// and then as a cookie string (for browser flows that set encrypted cookie)
		var session *kratos.Session
		var err error

		// Try as API token first
		session, err = m.client.Whoami(r.Context(), sessionCookie.Value, "")

		// If that fails or returns nil session, try as a Cookie header
		if err != nil || session == nil || session.Id == "" {
			// Construct the Cookie header value expected by Kratos
			cookieString := fmt.Sprintf("ory_kratos_session=%s", sessionCookie.Value)
			session, err = m.client.Whoami(r.Context(), "", cookieString)
		}

		if err != nil {
			slog.Error("Failed to validate session with Kratos", "error", err)
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusUnauthorized)
			fmt.Fprintf(w, `{"success": false, "message": "Session validation failed"}`)
			return
		}

		if session == nil || session.Id == "" {
			slog.Warn("Invalid session response from Kratos")
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusUnauthorized)
			fmt.Fprintf(w, `{"success": false, "message": "Invalid session"}`)
			return
		}

		// Extract user information from Kratos session
		userID := ""
		email := ""
		name := ""

		if session.Identity != nil {
			userID = session.Identity.Id
			if session.Identity.Traits != nil {
				// Extract email from traits (common field)
				if traits, ok := session.Identity.Traits.(map[string]interface{}); ok {
					if emailVal, exists := traits["email"]; exists {
						if emailStr, ok := emailVal.(string); ok {
							email = emailStr
						}
					}
					if nameVal, exists := traits["name"]; exists {
						if nameStr, ok := nameVal.(string); ok {
							name = nameStr
						}
					}
				}
			}
		}

		userInfo := &UserInfo{
			UserID: userID,
			Sub:    userID, // Use same field for compatibility
			Name:   name,
			Email:  email,
		}

		// Inject into our custom context key for compatibility
		ctx := context.WithValue(r.Context(), UserContextKey, userInfo)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

// GetSessionFromCookie extracts the ory_kratos_session cookie from request
func (m *KratosMiddleware) GetSessionFromCookie(r *http.Request) (string, error) {
	cookie, err := r.Cookie("ory_kratos_session")
	if err != nil {
		return "", fmt.Errorf("no ory_kratos_session cookie found")
	}
	if cookie.Value == "" {
		return "", fmt.Errorf("empty ory_kratos_session cookie")
	}
	return cookie.Value, nil
}

// ValidateSession validates a session token directly (for testing/manual validation)
func (m *KratosMiddleware) ValidateSession(ctx context.Context, sessionCookie string) (*UserInfo, error) {
	session, err := m.client.Whoami(ctx, "", sessionCookie)
	if err != nil {
		return nil, fmt.Errorf("failed to validate session: %w", err)
	}

	if session == nil || session.Id == "" {
		return nil, fmt.Errorf("invalid session response")
	}

	userID := ""
	email := ""
	name := ""

	if session.Identity != nil {
		userID = session.Identity.Id
		if session.Identity.Traits != nil {
			if traits, ok := session.Identity.Traits.(map[string]interface{}); ok {
				if emailVal, exists := traits["email"]; exists {
					if emailStr, ok := emailVal.(string); ok {
						email = emailStr
					}
				}
				if nameVal, exists := traits["name"]; exists {
					if nameStr, ok := nameVal.(string); ok {
						name = nameStr
					}
				}
			}
		}
	}

	return &UserInfo{
		UserID: userID,
		Email:  email,
		Name:   name,
		Sub:    userID,
	}, nil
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
