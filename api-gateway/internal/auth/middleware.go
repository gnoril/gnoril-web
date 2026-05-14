package auth

import (
	"context"
	"log/slog"
	"net/http"
	"os"
)

// UserContextKey is the key for storing user info in context
type contextKey string

const UserContextKey contextKey = "user"

const (
	defaultUserID    = "11111111-1111-1111-1111-111111111111"
	defaultUserEmail = "test@example.com"
	defaultUserName  = "Local User"
)

// UserInfo contains the active local user's information
type UserInfo struct {
	UserID string
	Email  string
	Name   string
	Sub    string
}

// LocalMiddleware injects a default local user into the request context (no authentication required)
type LocalMiddleware struct {
	defaultUser *UserInfo
}

// NewLocalMiddleware creates a middleware that injects the configured default user into every request
func NewLocalMiddleware() *LocalMiddleware {
	userID := os.Getenv("DEFAULT_USER_ID")
	if userID == "" {
		userID = defaultUserID
	}
	email := os.Getenv("DEFAULT_USER_EMAIL")
	if email == "" {
		email = defaultUserEmail
	}
	name := os.Getenv("DEFAULT_USER_NAME")
	if name == "" {
		name = defaultUserName
	}

	slog.Info("Local no-auth middleware initialized", "user_id", userID)

	return &LocalMiddleware{
		defaultUser: &UserInfo{
			UserID: userID,
			Email:  email,
			Name:   name,
			Sub:    userID,
		},
	}
}

// Authenticate injects the default local user into the request context
func (m *LocalMiddleware) Authenticate(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ctx := context.WithValue(r.Context(), UserContextKey, m.defaultUser)
		next.ServeHTTP(w, r.WithContext(ctx))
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
