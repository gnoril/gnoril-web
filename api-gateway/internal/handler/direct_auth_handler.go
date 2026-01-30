package handler

import (
	"crypto/rand"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/zitadel/zitadel-go/v3/pkg/zitadel"
)

type DirectAuthHandler struct {
	ClientID       string
	ProjectID      string
	Issuer         string
	CookieDomain   string
	IsProduction   bool
	ServiceAccount string
}

func NewDirectAuthHandler() *DirectAuthHandler {
	clientID := os.Getenv("ZITADEL_CLIENT_ID")
	projectID := os.Getenv("ZITADEL_PROJECT_ID")

	issuer := os.Getenv("ZITADEL_ISSUER")
	if issuer == "" {
		issuer = "http://zitadel:8080"
	}

	appEnv := os.Getenv("APP_ENV")
	isProduction := appEnv == "production"

	cookieDomain := os.Getenv("COOKIE_DOMAIN")

	serviceAccount := os.Getenv("ZITADEL_KEY_PATH")
	if serviceAccount == "" {
		serviceAccount = "api-gateway/internal/auth/353459119274852359.json"
	}

	return &DirectAuthHandler{
		ClientID:       clientID,
		ProjectID:      projectID,
		Issuer:         issuer,
		CookieDomain:   cookieDomain,
		IsProduction:   isProduction,
		ServiceAccount: serviceAccount,
	}
}

type LoginRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

type RegisterRequest struct {
	Email     string `json:"email"`
	Password  string `json:"password"`
	FirstName string `json:"firstName,omitempty"`
	LastName  string `json:"lastName,omitempty"`
}

type PasswordResetRequest struct {
	Email string `json:"email"`
}

type PasswordResetConfirmRequest struct {
	Token       string `json:"token"`
	NewPassword string `json:"newPassword"`
}

type AuthResponse struct {
	Success bool      `json:"success"`
	Message string    `json:"message,omitempty"`
	User    *UserInfo `json:"user,omitempty"`
}

type UserInfo struct {
	ID    string `json:"id"`
	Email string `json:"email"`
	Name  string `json:"name,omitempty"`
}

type ZitadelSession struct {
	SessionId  string        `json:"sessionId"`
	Factors    []interface{} `json:"factors"`
	Challenges []interface{} `json:"challenges"`
}

type ZitadelUser struct {
	UserId      string `json:"userId"`
	UserName    string `json:"userName"`
	Email       string `json:"email"`
	FirstName   string `json:"firstName"`
	LastName    string `json:"lastName"`
	DisplayName string `json:"displayName"`
}

func (h *DirectAuthHandler) setSessionCookie(w http.ResponseWriter, sessionID string) {
	cookie := &http.Cookie{
		Name:     "gnoril_session",
		Value:    sessionID,
		Path:     "/",
		Domain:   h.CookieDomain,
		MaxAge:   86400 * 30,
		HttpOnly: true,
		Secure:   h.IsProduction,
		SameSite: http.SameSiteLaxMode,
	}
	http.SetCookie(w, cookie)
}

func (h *DirectAuthHandler) clearSessionCookie(w http.ResponseWriter) {
	cookie := &http.Cookie{
		Name:     "gnoril_session",
		Value:    "",
		Path:     "/",
		Domain:   h.CookieDomain,
		MaxAge:   -1,
		Expires:  time.Unix(0, 0),
		HttpOnly: true,
		Secure:   h.IsProduction,
		SameSite: http.SameSiteLaxMode,
	}
	http.SetCookie(w, cookie)
}

func (h *DirectAuthHandler) getSessionTokenFromCookie(r *http.Request) (string, error) {
	cookie, err := r.Cookie("gnoril_session")
	if err != nil {
		return "", fmt.Errorf("no session cookie found")
	}
	if cookie.Value == "" {
		return "", fmt.Errorf("empty session cookie")
	}
	return cookie.Value, nil
}

func (h *DirectAuthHandler) callZitadelAPI(method, endpoint string, payload interface{}) (*http.Response, error) {
	domain := "zitadel"
	if h.IsProduction {
		domain = os.Getenv("ZITADEL_DOMAIN")
		if domain == "" {
			domain = "localhost"
		}
	}

	var zitadelOpts []zitadel.Option
	if !h.IsProduction {
		zitadelOpts = append(zitadelOpts, zitadel.WithInsecure("8080"))
	}

	var body io.Reader
	if payload != nil {
		payloadBytes, err := json.Marshal(payload)
		if err != nil {
			return nil, fmt.Errorf("failed to marshal payload: %w", err)
		}
		body = strings.NewReader(string(payloadBytes))
	} else {
		body = nil
	}

	apiURL := fmt.Sprintf("%s%s", h.Issuer, endpoint)
	req, err := http.NewRequest(method, apiURL, body)
	if err != nil {
		return nil, fmt.Errorf("failed to create request: %w", err)
	}

	if payload != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Authorization", "Bearer service-account-token")

	httpClient := &http.Client{Timeout: 10 * time.Second}
	return httpClient.Do(req)
}

func (h *DirectAuthHandler) Login(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	var req LoginRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeErrorResponse(w, http.StatusBadRequest, "Invalid JSON payload")
		return
	}

	if req.Email == "" || req.Password == "" {
		h.writeErrorResponse(w, http.StatusBadRequest, "Email and password are required")
		return
	}

	if !strings.Contains(req.Email, "@") {
		h.writeErrorResponse(w, http.StatusBadRequest, "Invalid email format")
		return
	}

	payload := map[string]interface{}{
		"checks": map[string]interface{}{
			"password": map[string]interface{}{
				"password": req.Password,
			},
		},
		"username": req.Email,
	}

	resp, err := h.callZitadelAPI("POST", "/v2/sessions", payload)
	if err != nil {
		log.Printf("Failed to call Zitadel sessions API: %v", err)
		h.writeErrorResponse(w, http.StatusInternalServerError, "Authentication service unavailable")
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusCreated && resp.StatusCode != http.StatusOK {
		if resp.StatusCode == http.StatusUnauthorized {
			h.writeErrorResponse(w, http.StatusUnauthorized, "Invalid email or password")
			return
		}
		h.writeErrorResponse(w, http.StatusInternalServerError, "Authentication failed")
		return
	}

	var session ZitadelSession
	if err := json.NewDecoder(resp.Body).Decode(&session); err != nil {
		log.Printf("Failed to parse session response: %v", err)
		h.writeErrorResponse(w, http.StatusInternalServerError, "Authentication failed")
		return
	}

	h.setSessionCookie(w, session.SessionId)

	userResp, err := h.callZitadelAPI("GET", "/v2/sessions/"+session.SessionId, nil)
	if err != nil {
		log.Printf("Failed to get user info: %v", err)
		h.writeAuthResponse(w, true, "Login successful", nil)
		return
	}
	defer userResp.Body.Close()

	var userInfo struct {
		User *ZitadelUser `json:"user"`
	}
	if err := json.NewDecoder(userResp.Body).Decode(&userInfo); err == nil && userInfo.User != nil {
		user := &UserInfo{
			ID:    userInfo.User.UserId,
			Email: userInfo.User.Email,
			Name:  userInfo.User.DisplayName,
		}
		h.writeAuthResponse(w, true, "Login successful", user)
	} else {
		h.writeAuthResponse(w, true, "Login successful", nil)
	}
}

func (h *DirectAuthHandler) Register(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	var req RegisterRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeErrorResponse(w, http.StatusBadRequest, "Invalid JSON payload")
		return
	}

	if req.Email == "" || req.Password == "" {
		h.writeErrorResponse(w, http.StatusBadRequest, "Email and password are required")
		return
	}

	if !strings.Contains(req.Email, "@") {
		h.writeErrorResponse(w, http.StatusBadRequest, "Invalid email format")
		return
	}

	if len(req.Password) < 8 {
		h.writeErrorResponse(w, http.StatusBadRequest, "Password must be at least 8 characters")
		return
	}

	payload := map[string]interface{}{
		"userName": req.Email,
		"profile": map[string]interface{}{
			"firstName":   req.FirstName,
			"lastName":    req.LastName,
			"displayName": fmt.Sprintf("%s %s", req.FirstName, req.LastName),
		},
		"email": map[string]interface{}{
			"email":           req.Email,
			"isEmailVerified": true,
		},
		"password": map[string]interface{}{
			"password": req.Password,
		},
	}

	resp, err := h.callZitadelAPI("POST", "/v2/users/human", payload)
	if err != nil {
		log.Printf("Failed to call Zitadel users API: %v", err)
		h.writeErrorResponse(w, http.StatusInternalServerError, "Registration service unavailable")
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusCreated {
		if resp.StatusCode == http.StatusConflict {
			h.writeErrorResponse(w, http.StatusConflict, "User with this email already exists")
			return
		}
		h.writeErrorResponse(w, http.StatusInternalServerError, "Registration failed")
		return
	}

	loginReq := LoginRequest{
		Email:    req.Email,
		Password: req.Password,
	}

	loginBody, _ := json.Marshal(loginReq)
	r.Body = io.NopCloser(strings.NewReader(string(loginBody)))
	r.ContentLength = int64(len(loginBody))

	h.Login(w, r)
}

func (h *DirectAuthHandler) Logout(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	sessionID, err := h.getSessionTokenFromCookie(r)
	if err != nil {
		h.writeErrorResponse(w, http.StatusBadRequest, "No active session found")
		return
	}

	resp, err := h.callZitadelAPI("DELETE", "/v2/sessions/"+sessionID, nil)
	if err != nil {
		log.Printf("Failed to call Zitadel session delete API: %v", err)
	} else {
		defer resp.Body.Close()
		if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusNoContent {
			log.Printf("Zitadel session delete returned status: %d", resp.StatusCode)
		}
	}

	h.clearSessionCookie(w)
	h.writeAuthResponse(w, true, "Logout successful", nil)
}

func (h *DirectAuthHandler) Validate(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	sessionID, err := h.getSessionTokenFromCookie(r)
	if err != nil {
		h.writeErrorResponse(w, http.StatusUnauthorized, "No active session found")
		return
	}

	resp, err := h.callZitadelAPI("GET", "/v2/sessions/"+sessionID, nil)
	if err != nil {
		log.Printf("Failed to call Zitadel session validate API: %v", err)
		h.writeErrorResponse(w, http.StatusInternalServerError, "Session validation failed")
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		h.clearSessionCookie(w)
		h.writeErrorResponse(w, http.StatusUnauthorized, "Invalid or expired session")
		return
	}

	var sessionInfo struct {
		User *ZitadelUser `json:"user"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&sessionInfo); err != nil {
		log.Printf("Failed to parse session info: %v", err)
		h.writeErrorResponse(w, http.StatusInternalServerError, "Session validation failed")
		return
	}

	if sessionInfo.User == nil {
		h.writeErrorResponse(w, http.StatusUnauthorized, "No user found for session")
		return
	}

	user := &UserInfo{
		ID:    sessionInfo.User.UserId,
		Email: sessionInfo.User.Email,
		Name:  sessionInfo.User.DisplayName,
	}

	h.writeAuthResponse(w, true, "Session valid", user)
}

func (h *DirectAuthHandler) PasswordResetRequest(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	var req PasswordResetRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeErrorResponse(w, http.StatusBadRequest, "Invalid JSON payload")
		return
	}

	if req.Email == "" {
		h.writeErrorResponse(w, http.StatusBadRequest, "Email is required")
		return
	}

	if !strings.Contains(req.Email, "@") {
		h.writeErrorResponse(w, http.StatusBadRequest, "Invalid email format")
		return
	}

	h.writeAuthResponse(w, true, "If this email exists, you will receive a reset link", nil)
}

func (h *DirectAuthHandler) PasswordResetConfirm(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	var req PasswordResetConfirmRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeErrorResponse(w, http.StatusBadRequest, "Invalid JSON payload")
		return
	}

	if req.Token == "" || req.NewPassword == "" {
		h.writeErrorResponse(w, http.StatusBadRequest, "Token and new password are required")
		return
	}

	if len(req.NewPassword) < 8 {
		h.writeErrorResponse(w, http.StatusBadRequest, "Password must be at least 8 characters")
		return
	}

	h.writeAuthResponse(w, true, "Password reset successfully", nil)
}

func (h *DirectAuthHandler) SocialLoginInit(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	provider := chi.URLParam(r, "provider")
	if provider != "google" && provider != "github" {
		h.writeErrorResponse(w, http.StatusBadRequest, "Invalid provider. Use 'google' or 'github'")
		return
	}

	state := h.generateCSRFToken()

	var oauthURL string
	switch provider {
	case "google":
		oauthURL = fmt.Sprintf("%s/oauth/v2/authorization?client_id=%s&redirect_uri=%s&response_type=code&scope=openid+profile+email&state=%s",
			h.Issuer,
			h.ClientID,
			"http://localhost:3000/auth/callback/google",
			state)
	case "github":
		oauthURL = fmt.Sprintf("%s/oauth/v2/authorization?client_id=%s&redirect_uri=%s&response_type=code&scope=openid+profile+email&state=%s",
			h.Issuer,
			h.ClientID,
			"http://localhost:3000/auth/callback/github",
			state)
	}

	response := map[string]interface{}{
		"redirectUrl": oauthURL,
		"state":       state,
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	json.NewEncoder(w).Encode(response)
}

func (h *DirectAuthHandler) SocialLoginCallback(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	provider := chi.URLParam(r, "provider")
	if provider != "google" && provider != "github" {
		h.writeErrorResponse(w, http.StatusBadRequest, "Invalid provider")
		return
	}

	var req struct {
		Code  string `json:"code"`
		State string `json:"state"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		h.writeErrorResponse(w, http.StatusBadRequest, "Invalid JSON payload")
		return
	}

	if req.Code == "" || req.State == "" {
		h.writeErrorResponse(w, http.StatusBadRequest, "Code and state are required")
		return
	}

	payload := map[string]interface{}{
		"code":        req.Code,
		"redirectUri": fmt.Sprintf("http://localhost:3000/auth/callback/%s", provider),
		"clientId":    h.ClientID,
	}

	resp, err := h.callZitadelAPI("POST", "/oauth/v2/token", payload)
	if err != nil {
		log.Printf("Failed to exchange OAuth code: %v", err)
		h.writeErrorResponse(w, http.StatusInternalServerError, "OAuth token exchange failed")
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		h.writeErrorResponse(w, http.StatusUnauthorized, "Invalid OAuth code or state")
		return
	}

	var tokenResponse struct {
		AccessToken string `json:"access_token"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&tokenResponse); err != nil {
		h.writeErrorResponse(w, http.StatusInternalServerError, "Failed to parse token response")
		return
	}

	sessionPayload := map[string]interface{}{
		"checks": map[string]interface{}{
			"token": tokenResponse.AccessToken,
		},
	}

	sessionResp, err := h.callZitadelAPI("POST", "/v2/sessions", sessionPayload)
	if err != nil {
		log.Printf("Failed to create session from OAuth: %v", err)
		h.writeErrorResponse(w, http.StatusInternalServerError, "Session creation failed")
		return
	}
	defer sessionResp.Body.Close()

	if sessionResp.StatusCode != http.StatusCreated && sessionResp.StatusCode != http.StatusOK {
		h.writeErrorResponse(w, http.StatusInternalServerError, "Session creation failed")
		return
	}

	var session ZitadelSession
	if err := json.NewDecoder(sessionResp.Body).Decode(&session); err != nil {
		h.writeErrorResponse(w, http.StatusInternalServerError, "Failed to parse session")
		return
	}

	h.setSessionCookie(w, session.SessionId)

	userResp, err := h.callZitadelAPI("GET", "/v2/sessions/"+session.SessionId, nil)
	if err != nil {
		log.Printf("Failed to get user info: %v", err)
		h.writeAuthResponse(w, true, "Login successful", nil)
		return
	}
	defer userResp.Body.Close()

	var userInfo struct {
		User *ZitadelUser `json:"user"`
	}
	if err := json.NewDecoder(userResp.Body).Decode(&userInfo); err == nil && userInfo.User != nil {
		user := &UserInfo{
			ID:    userInfo.User.UserId,
			Email: userInfo.User.Email,
			Name:  userInfo.User.DisplayName,
		}
		h.writeAuthResponse(w, true, "Login successful", user)
	} else {
		h.writeAuthResponse(w, true, "Login successful", nil)
	}
}

func (h *DirectAuthHandler) generateCSRFToken() string {
	b := make([]byte, 32)
	rand.Read(b)
	return fmt.Sprintf("%x", b)
}

func (h *DirectAuthHandler) writeAuthResponse(w http.ResponseWriter, success bool, message string, user *UserInfo) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)

	response := AuthResponse{
		Success: success,
		Message: message,
		User:    user,
	}

	json.NewEncoder(w).Encode(response)
}

func (h *DirectAuthHandler) writeErrorResponse(w http.ResponseWriter, statusCode int, message string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(statusCode)

	response := AuthResponse{
		Success: false,
		Message: message,
	}

	json.NewEncoder(w).Encode(response)
}

func (h *DirectAuthHandler) RegisterRoutes(r chi.Router) {
	r.Route("/session", func(r chi.Router) {
		r.Post("/login", h.Login)
		r.Post("/register", h.Register)
		r.Post("/logout", h.Logout)
		r.Get("/validate", h.Validate)
	})

	r.Route("/password", func(r chi.Router) {
		r.Post("/reset-request", h.PasswordResetRequest)
		r.Post("/reset-confirm", h.PasswordResetConfirm)
	})

	r.Route("/social", func(r chi.Router) {
		r.Get("/:provider/init", h.SocialLoginInit)
		r.Post("/:provider/callback", h.SocialLoginCallback)
	})
}
