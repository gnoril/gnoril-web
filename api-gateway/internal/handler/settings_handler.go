package handler

import (
	"encoding/json"
	"net/http"

	"github.com/go-chi/chi/v5"

	"gnoril/api-gateway/internal/auth"
	"gnoril/api-gateway/internal/client"
	pb "gnoril/data-layer/pkg/api/v1"
)

type SettingsHandler struct {
	dataLayer *client.DataLayerClient
}

func NewSettingsHandler(dataLayer *client.DataLayerClient) *SettingsHandler {
	return &SettingsHandler{dataLayer: dataLayer}
}

func (h *SettingsHandler) GetUserSettings(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userID := auth.GetUserID(ctx)
	if userID == "" {
		http.Error(w, `{"error": "unauthorized"}`, http.StatusUnauthorized)
		return
	}

	dlClient := pb.NewDataLayerServiceClient(h.dataLayer.GetConnection())
	settings, err := dlClient.GetUserSettings(ctx, &pb.GetUserSettingsRequest{UserId: userID})
	if err != nil {
		// If settings don't exist, we might want to return defaults or empty
		http.Error(w, `{"error": "settings not found"}`, http.StatusNotFound)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(settings)
}

func (h *SettingsHandler) UpdateUserSettings(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userID := auth.GetUserID(ctx)
	if userID == "" {
		http.Error(w, `{"error": "unauthorized"}`, http.StatusUnauthorized)
		return
	}

	var req pb.UpdateUserSettingsRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error": "invalid request body"}`, http.StatusBadRequest)
		return
	}
	req.UserId = userID

	dlClient := pb.NewDataLayerServiceClient(h.dataLayer.GetConnection())
	settings, err := dlClient.UpdateUserSettings(ctx, &req)
	if err != nil {
		http.Error(w, `{"error": "failed to update settings"}`, http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(settings)
}

func (h *SettingsHandler) RegisterRoutes(r chi.Router) {
	r.Get("/", h.GetUserSettings)
	r.Put("/", h.UpdateUserSettings)
}
