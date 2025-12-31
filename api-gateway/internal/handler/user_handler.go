package handler

import (
	"encoding/json"
	"fmt"
	"net/http"

	"github.com/go-chi/chi/v5"

	"gnoril/api-gateway/internal/auth"
	"gnoril/api-gateway/internal/client"
	pb "gnoril/data-layer/pkg/api/v1"
)

// UserHandler manages user-related requests
type UserHandler struct {
	dataLayer *client.DataLayerClient
}

// NewUserHandler creates a new handler
func NewUserHandler(dataLayer *client.DataLayerClient) *UserHandler {
	return &UserHandler{dataLayer: dataLayer}
}

// GetCurrentUser returns the authenticated user's profile, creating it if it doesn't exist
func (h *UserHandler) GetCurrentUser(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userInfo := auth.GetUser(ctx)
	if userInfo == nil {
		http.Error(w, `{"error": "unauthorized"}`, http.StatusUnauthorized)
		return
	}

	// Try to get user from data layer
	dlClient := pb.NewDataLayerServiceClient(h.dataLayer.GetConnection())
	user, err := dlClient.GetUser(ctx, &pb.GetUserRequest{Id: userInfo.UserID})

	if err != nil {
		// If not found, create new user
		userEmail := userInfo.Email
		if userEmail == "" {
			// Fallback if email not in token
			userEmail = userInfo.UserID + "@gnoril.local"
		}

		user, err = dlClient.CreateUser(ctx, &pb.CreateUserRequest{
			Id:        userInfo.UserID,
			Email:     userEmail,
			HomeShard: "default",
		})
		if err != nil {
			// Log the actual error for debugging
			fmt.Printf("Failed to create user in data-layer: %v\n", err)
			http.Error(w, fmt.Sprintf(`{"error": "failed to create user profile: %v"}`, err), http.StatusInternalServerError)
			return
		}
	}

	// Construct composite response
	response := struct {
		*pb.User
		Name string `json:"username"` // Mapping 'Name' from IDP to 'username' JSON field for frontend compatibility
	}{
		User: user,
		Name: userInfo.Name,
	}

	// Fallback if name is empty
	if response.Name == "" {
		response.Name = userInfo.Email
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(response)
}

// UpdateUser updates the authenticated user's profile
func (h *UserHandler) UpdateUser(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userInfo := auth.GetUser(ctx)
	if userInfo == nil {
		http.Error(w, `{"error": "unauthorized"}`, http.StatusUnauthorized)
		return
	}

	var req pb.UpdateUserRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error": "invalid request body"}`, http.StatusBadRequest)
		return
	}

	// Force ID to match authenticated user
	req.Id = userInfo.UserID

	dlClient := pb.NewDataLayerServiceClient(h.dataLayer.GetConnection())
	user, err := dlClient.UpdateUser(ctx, &req)
	if err != nil {
		http.Error(w, `{"error": "failed to update user"}`, http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(user)
}

// RegisterRoutes registers the user routes
func (h *UserHandler) RegisterRoutes(r chi.Router) {
	r.Get("/me", h.GetCurrentUser)
	r.Patch("/me", h.UpdateUser)
}
