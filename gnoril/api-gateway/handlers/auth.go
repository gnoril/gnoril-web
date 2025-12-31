lets package handlers

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/go-chi/chi/v5"
)

const (
	// SessionCookieName is the name of the cookie used to store the access token
	SessionCookieName = "gnoril_session"
	// RefreshCookieName stores the refresh token
	RefreshCookieName = "gnoril_refresh"
	// PKCECookieName stores the code verifier during the flow
	PKCECookieName = "gnoril_pkce"
	// StateCookieName stores the state to prevent CSRF
	StateCookieName = "gnoril_state"
)

// UserInfo represents the user information from Zitadel's userinfo endpoint
type UserInfo struct {
	Sub               string `json:"sub"`
	Name              string `json:"name"`
	PreferredUsername string `json:"preferred_username"`
	GivenName         string `json:"given_name"`
	FamilyName        string `json:"family_name"`
	Email             string `json:"email"`
	EmailVerified     bool   `json:"email_verified"`
	Picture           string `json:"picture,omitempty"`
}

// TokenResponse represents the token response from Zitadel
type TokenResponse struct {
	AccessToken  string `json:"access_token"`
	TokenType    string `json:"token_type"`
	ExpiresIn    int    `json:"expires_in"`
	RefreshToken string `json:"refresh_token"`
	IDToken      string `json:"id_token"`
}

type AuthHandler struct {
	ClientID           string
	Issuer             string // Internal issuer for token exchange (e.g., http://zitadel:8080)
	ExternalIssuer     string // External issuer for browser redirect (e.g., http://localhost:8084)
	RedirectURI        string // This service's callback (e.g., http://localhost:8085/auth/callback)
	PostLogoutRedirect string
	FrontendURL        string
	httpClient         *http.Client

	// Simple in-memory token cache (in production, use Redis or similar)
	tokenCache     map[string]*cachedToken
	tokenCacheLock sync.RWMutex
}

type cachedToken struct {
	accessToken string
	expiresAt   time.Time
}

func NewAuthHandler() *AuthHandler {
	// Defaults for local development
	clientID := os.Getenv("ZITADEL_CLIENT_ID")

	issuer := os.Getenv("ZITADEL_ISSUER")
	if issuer == "" {
		issuer = "http://zitadel:8080"
	}

	externalIssuer := os.Getenv("ZITADEL_EXTERNAL_ISSUER")
	if externalIssuer == "" {
		externalIssuer = "http://localhost:8084"
	}

	port := os.Getenv("PORT")
	if port == "" {
		port = "8085"
	}

	redirectURI := os.Getenv("ZITADEL_REDIRECT_URI")
	if redirectURI == "" {
		redirectURI = fmt.Sprintf("http://localhost:%s/auth/callback", port)
	}

	frontendURL := os.Getenv("FRONTEND_URL")
	if frontendURL == "" {
		frontendURL = "http://localhost:5173"
	}

	return &AuthHandler{
		ClientID:           clientID,
		Issuer:             issuer,
		ExternalIssuer:     externalIssuer,
		RedirectURI:        redirectURI,
		PostLogoutRedirect: frontendURL,
		FrontendURL:        frontendURL,
		httpClient:         &http.Client{Timeout: 10 * time.Second},
		tokenCache:         make(map[string]*cachedToken),
	}
}

// Login initiates the OIDC Authorization Code flow with PKCE
func (h *AuthHandler) Login(w http.ResponseWriter, r *http.Request) {
	// 1. Generate State and Code Verifier
	state, err := generateRandomString(32)
	if err != nil {
		http.Error(w, "Failed to generate state", http.StatusInternalServerError)
		return
	}

	verifier, err := generateRandomString(32)
	if err != nil {
		http.Error(w, "Failed to generate verifier", http.StatusInternalServerError)
		return
	}

	// 2. Calculate Code Challenge (SHA256 hash of verifier, Base64URL encoded)
	sha2 := sha256.New()
	sha2.Write([]byte(verifier))
	challenge := base64.RawURLEncoding.EncodeToString(sha2.Sum(nil))

	// 3. Set Cookies for State and Verifier
	http.SetCookie(w, &http.Cookie{
		Name:     StateCookieName,
		Value:    state,
		Path:     "/",
		Expires:  time.Now().Add(10 * time.Minute),
		HttpOnly: true,
		SameSite: http.SameSiteLaxMode,
	})

	http.SetCookie(w, &http.Cookie{
		Name:     PKCECookieName,
		Value:    verifier,
		Path:     "/",
		Expires:  time.Now().Add(10 * time.Minute),
		HttpOnly: true,
		SameSite: http.SameSiteLaxMode,
	})

	// 4. Construct Authorization URL (using ExternalIssuer for browser)
	authURL := fmt.Sprintf("%s/oauth/v2/authorize", h.ExternalIssuer)
	u, err := url.Parse(authURL)
	if err != nil {
		http.Error(w, "Invalid auth URL", http.StatusInternalServerError)
		return
	}

	q := u.Query()
	q.Set("client_id", h.ClientID)
	q.Set("response_type", "code")
	q.Set("scope", "openid email profile offline_access")
	q.Set("redirect_uri", h.RedirectURI)
	q.Set("state", state)
	q.Set("code_challenge", challenge)
	q.Set("code_challenge_method", "S256")
	u.RawQuery = q.Encode()

	// 5. Redirect User
	http.Redirect(w, r, u.String(), http.StatusFound)
}

// Callback handles the OIDC redirect, validates code, and exchanges for tokens
func (h *AuthHandler) Callback(w http.ResponseWriter, r *http.Request) {
	// 1. Validate State
	stateCookie, err := r.Cookie(StateCookieName)
	if err != nil {
		http.Error(w, "Missing state cookie", http.StatusBadRequest)
		return
	}

	queryState := r.URL.Query().Get("state")
	if queryState != stateCookie.Value {
		http.Error(w, "State mismatch", http.StatusBadRequest)
		return
	}

	// Check for error from IdP
	if errParam := r.URL.Query().Get("error"); errParam != "" {
		errDesc := r.URL.Query().Get("error_description")
		http.Error(w, fmt.Sprintf("OAuth error: %s - %s", errParam, errDesc), http.StatusBadRequest)
		return
	}

	code := r.URL.Query().Get("code")
	if code == "" {
		http.Error(w, "Missing code", http.StatusBadRequest)
		return
	}

	// 2. Get Code Verifier
	verifierCookie, err := r.Cookie(PKCECookieName)
	if err != nil {
		http.Error(w, "Missing PKCE verifier", http.StatusBadRequest)
		return
	}
	codeVerifier := verifierCookie.Value

	// 3. Exchange Code for Tokens (using Internal Issuer for server-to-server)
	tokenRes, err := h.exchangeCodeForTokens(code, codeVerifier)
	if err != nil {
		http.Error(w, fmt.Sprintf("Token exchange failed: %v", err), http.StatusBadGateway)
		return
	}

	// 4. Set Session Cookies
	// Access token cookie
	http.SetCookie(w, &http.Cookie{
		Name:     SessionCookieName,
		Value:    tokenRes.AccessToken,
		Path:     "/",
		Expires:  time.Now().Add(time.Duration(tokenRes.ExpiresIn) * time.Second),
		HttpOnly: true,
		Secure:   false, // Set to true in production with HTTPS
		SameSite: http.SameSiteLaxMode,
	})

	// Refresh token cookie (longer lived)
	if tokenRes.RefreshToken != "" {
		http.SetCookie(w, &http.Cookie{
			Name:     RefreshCookieName,
			Value:    tokenRes.RefreshToken,
			Path:     "/",
			Expires:  time.Now().Add(30 * 24 * time.Hour), // 30 days
			HttpOnly: true,
			Secure:   false, // Set to true in production with HTTPS
			SameSite: http.SameSiteLaxMode,
		})
	}

	// Clean up temporary cookies
	http.SetCookie(w, &http.Cookie{Name: StateCookieName, MaxAge: -1, Path: "/"})
	http.SetCookie(w, &http.Cookie{Name: PKCECookieName, MaxAge: -1, Path: "/"})

	// 5. Redirect to Frontend Dashboard
	http.Redirect(w, r, h.FrontendURL+"/dashboard", http.StatusFound)
}

// Me returns the current user's profile from Zitadel's userinfo endpoint
func (h *AuthHandler) Me(w http.ResponseWriter, r *http.Request) {
	// Get access token from cookie
	accessToken, err := h.getValidAccessToken(r, w)
	if err != nil {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	// Fetch user info from Zitadel
	userInfo, err := h.fetchUserInfo(accessToken)
	if err != nil {
		// Token might be invalid/expired and refresh failed
		http.Error(w, "Failed to fetch user info", http.StatusUnauthorized)
		return
	}

	// Return user info as JSON
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"id":       userInfo.Sub,
		"username": userInfo.PreferredUsername,
		"email":    userInfo.Email,
		"name":     userInfo.Name,
		"picture":  userInfo.Picture,
	})
}

// Logout clears the session cookies and optionally logs out from Zitadel
func (h *AuthHandler) Logout(w http.ResponseWriter, r *http.Request) {
	// Clear all auth cookies
	for _, cookieName := range []string{SessionCookieName, RefreshCookieName} {
		http.SetCookie(w, &http.Cookie{
			Name:     cookieName,
			Value:    "",
			Path:     "/",
			MaxAge:   -1,
			HttpOnly: true,
			SameSite: http.SameSiteLaxMode,
		})
	}

	// Optionally redirect to Zitadel's end session endpoint for full logout
	// For now, just redirect to the frontend
	http.Redirect(w, r, h.PostLogoutRedirect, http.StatusFound)
}

// Refresh handles manual token refresh requests
func (h *AuthHandler) Refresh(w http.ResponseWriter, r *http.Request) {
	refreshCookie, err := r.Cookie(RefreshCookieName)
	if err != nil {
		http.Error(w, "No refresh token", http.StatusUnauthorized)
		return
	}

	tokenRes, err := h.refreshAccessToken(refreshCookie.Value)
	if err != nil {
		http.Error(w, "Token refresh failed", http.StatusUnauthorized)
		return
	}

	// Update cookies with new tokens
	http.SetCookie(w, &http.Cookie{
		Name:     SessionCookieName,
		Value:    tokenRes.AccessToken,
		Path:     "/",
		Expires:  time.Now().Add(time.Duration(tokenRes.ExpiresIn) * time.Second),
		HttpOnly: true,
		Secure:   false,
		SameSite: http.SameSiteLaxMode,
	})

	if tokenRes.RefreshToken != "" {
		http.SetCookie(w, &http.Cookie{
			Name:     RefreshCookieName,
			Value:    tokenRes.RefreshToken,
			Path:     "/",
			Expires:  time.Now().Add(30 * 24 * time.Hour),
			HttpOnly: true,
			Secure:   false,
			SameSite: http.SameSiteLaxMode,
		})
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"status": "refreshed"})
}

// RegisterRoutes registers auth routes on the given router
func (h *AuthHandler) RegisterRoutes(r chi.Router) {
	r.Get("/login", h.Login)
	r.Get("/callback", h.Callback)
	r.Get("/logout", h.Logout)
	r.Post("/refresh", h.Refresh)
}

// RegisterUserRoutes registers user-related routes
func (h *AuthHandler) RegisterUserRoutes(r chi.Router) {
	r.Get("/me", h.Me)
}

// ============================================================================
// Internal helper methods
// ============================================================================

// exchangeCodeForTokens exchanges the authorization code for tokens
func (h *AuthHandler) exchangeCodeForTokens(code, codeVerifier string) (*TokenResponse, error) {
	tokenURL := fmt.Sprintf("%s/oauth/v2/token", h.Issuer)

	data := url.Values{}
	data.Set("grant_type", "authorization_code")
	data.Set("code", code)
	data.Set("redirect_uri", h.RedirectURI)
	data.Set("client_id", h.ClientID)
	data.Set("code_verifier", codeVerifier)

	req, err := http.NewRequest("POST", tokenURL, strings.NewReader(data.Encode()))
	if err != nil {
		return nil, fmt.Errorf("failed to create request: %w", err)
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	resp, err := h.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("token request failed: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(resp.Body)
		return nil, fmt.Errorf("token exchange error: status %d, body: %s", resp.StatusCode, string(body))
	}

	var tokenRes TokenResponse
	if err := json.NewDecoder(resp.Body).Decode(&tokenRes); err != nil {
		return nil, fmt.Errorf("failed to parse token response: %w", err)
	}

	return &tokenRes, nil
}

// refreshAccessToken exchanges a refresh token for a new access token
func (h *AuthHandler) refreshAccessToken(refreshToken string) (*TokenResponse, error) {
	tokenURL := fmt.Sprintf("%s/oauth/v2/token", h.Issuer)

	data := url.Values{}
	data.Set("grant_type", "refresh_token")
	data.Set("refresh_token", refreshToken)
	data.Set("client_id", h.ClientID)

	req, err := http.NewRequest("POST", tokenURL, strings.NewReader(data.Encode()))
	if err != nil {
		return nil, fmt.Errorf("failed to create request: %w", err)
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	resp, err := h.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("refresh request failed: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(resp.Body)
		return nil, fmt.Errorf("refresh error: status %d, body: %s", resp.StatusCode, string(body))
	}

	var tokenRes TokenResponse
	if err := json.NewDecoder(resp.Body).Decode(&tokenRes); err != nil {
		return nil, fmt.Errorf("failed to parse token response: %w", err)
	}

	return &tokenRes, nil
}

// fetchUserInfo fetches user info from Zitadel's userinfo endpoint
func (h *AuthHandler) fetchUserInfo(accessToken string) (*UserInfo, error) {
	userInfoURL := fmt.Sprintf("%s/oidc/v1/userinfo", h.Issuer)

	req, err := http.NewRequest("GET", userInfoURL, nil)
	if err != nil {
		return nil, fmt.Errorf("failed to create request: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+accessToken)

	resp, err := h.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("userinfo request failed: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(resp.Body)
		return nil, fmt.Errorf("userinfo error: status %d, body: %s", resp.StatusCode, string(body))
	}

	var userInfo UserInfo
	if err := json.NewDecoder(resp.Body).Decode(&userInfo); err != nil {
		return nil, fmt.Errorf("failed to parse userinfo response: %w", err)
	}

	return &userInfo, nil
}

// getValidAccessToken gets a valid access token, refreshing if necessary
func (h *AuthHandler) getValidAccessToken(r *http.Request, w http.ResponseWriter) (string, error) {
	sessionCookie, err := r.Cookie(SessionCookieName)
	if err == nil && sessionCookie.Value != "" {
		// Try to use current access token
		return sessionCookie.Value, nil
	}

	// No valid session cookie, try to refresh
	refreshCookie, err := r.Cookie(RefreshCookieName)
	if err != nil {
		return "", fmt.Errorf("no session or refresh token")
	}

	// Attempt refresh
	tokenRes, err := h.refreshAccessToken(refreshCookie.Value)
	if err != nil {
		return "", fmt.Errorf("token refresh failed: %w", err)
	}

	// Update cookies with new tokens
	http.SetCookie(w, &http.Cookie{
		Name:     SessionCookieName,
		Value:    tokenRes.AccessToken,
		Path:     "/",
		Expires:  time.Now().Add(time.Duration(tokenRes.ExpiresIn) * time.Second),
		HttpOnly: true,
		Secure:   false,
		SameSite: http.SameSiteLaxMode,
	})

	if tokenRes.RefreshToken != "" {
		http.SetCookie(w, &http.Cookie{
			Name:     RefreshCookieName,
			Value:    tokenRes.RefreshToken,
			Path:     "/",
			Expires:  time.Now().Add(30 * 24 * time.Hour),
			HttpOnly: true,
			Secure:   false,
			SameSite: http.SameSiteLaxMode,
		})
	}

	return tokenRes.AccessToken, nil
}

// generateRandomString generates a cryptographically secure random string
func generateRandomString(n int) (string, error) {
	b := make([]byte, n)
	_, err := rand.Read(b)
	if err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}
