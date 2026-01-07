package handler

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
)

const (
	// SessionCookieName is the name of the cookie used to store the access token
	SessionCookieName = "gnoril_session"
	// PKCECookieName stores the code verifier during the flow
	PKCECookieName = "gnoril_pkce"
	// StateCookieName stores the state to prevent CSRF
	StateCookieName = "gnoril_state"
)

type AuthHandler struct {
	ClientID           string
	ProjectID          string // Zitadel project ID for audience scope
	Issuer             string // Internal issuer for token exchange (e.g., http://zitadel:8080)
	ExternalIssuer     string // External issuer for browser redirect (e.g., http://localhost:8084)
	RedirectURI        string // This service's callback (e.g., http://localhost:8085/auth/callback)
	PostLogoutRedirect string
	FrontendURL        string
	CookieDomain       string // Domain for cookies (e.g., ".gnoril.com" for cross-subdomain)
	IsProduction       bool
}

func NewAuthHandler() *AuthHandler {
	// Defaults for local development
	clientID := os.Getenv("ZITADEL_CLIENT_ID")

	externalIssuer := os.Getenv("ZITADEL_EXTERNAL_ISSUER")
	if externalIssuer == "" {
		// Fallback to localhost:8084 if not set
		externalIssuer = "http://localhost:8084"
	}

	// Internal issuer for server-to-server token exchange
	// In production, this should be the same as external issuer
	// In Docker, it uses the internal service name
	issuer := os.Getenv("ZITADEL_ISSUER")
	if issuer == "" {
		// Default to external issuer (works for production)
		// For Docker, set ZITADEL_ISSUER=http://zitadel:8080 explicitly
		issuer = externalIssuer
	}

	port := os.Getenv("PORT")
	if port == "" {
		port = "8085" // Default port
	}

	redirectURI := os.Getenv("ZITADEL_REDIRECT_URI")
	if redirectURI == "" {
		redirectURI = fmt.Sprintf("http://localhost:%s/auth/callback", port)
	}

	projectID := os.Getenv("ZITADEL_PROJECT_ID")

	frontendURL := os.Getenv("FRONTEND_URL")
	if frontendURL == "" {
		frontendURL = "http://localhost:5173"
	}

	appEnv := os.Getenv("APP_ENV")
	isProduction := appEnv == "production"

	// Cookie domain for cross-subdomain sharing (e.g., ".gnoril.com")
	cookieDomain := os.Getenv("COOKIE_DOMAIN")
	// If not set, cookies will only work on the exact domain that sets them

	return &AuthHandler{
		ClientID:       clientID,
		ProjectID:      projectID,
		Issuer:         issuer,
		ExternalIssuer: externalIssuer,
		RedirectURI:    redirectURI,
		// PostLogoutRedirect to frontend - the frontend App.tsx checks sessionStorage for
		// 'gnoril_logout_intent' and redirects to /auth/login?prompt=login if set
		PostLogoutRedirect: frontendURL,
		FrontendURL:        frontendURL,
		CookieDomain:       cookieDomain,
		IsProduction:       isProduction,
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

	// 2. Calculate Code Challenge (Create SHA256 hash of verifier, then Base64URL encode)
	sha2 := sha256.New()
	sha2.Write([]byte(verifier))
	challenge := base64.RawURLEncoding.EncodeToString(sha2.Sum(nil))

	// 3. Set Cookies for State and Verifier (Short lived, Secure, HttpOnly)
	http.SetCookie(w, &http.Cookie{
		Name:     StateCookieName,
		Value:    state,
		Path:     "/",
		Domain:   h.CookieDomain,
		MaxAge:   600, // 10 minutes
		HttpOnly: true,
		Secure:   h.IsProduction,
		SameSite: http.SameSiteLaxMode,
	})

	http.SetCookie(w, &http.Cookie{
		Name:     PKCECookieName,
		Value:    verifier,
		Path:     "/",
		Domain:   h.CookieDomain,
		MaxAge:   600, // 10 minutes
		HttpOnly: true,
		Secure:   h.IsProduction,
		SameSite: http.SameSiteLaxMode,
	})

	// 4. Construct Authorization URL
	// We use the ExternalIssuer because the Browser needs to reach it
	authURL := fmt.Sprintf("%s/oauth/v2/authorize", h.ExternalIssuer)
	u, err := url.Parse(authURL)
	if err != nil {
		http.Error(w, "Invalid auth URL", http.StatusInternalServerError)
		return
	}

	q := u.Query()
	q.Set("client_id", h.ClientID)
	q.Set("response_type", "code")
	// Include project audience scope for token introspection to work
	scope := "openid email profile offline_access"
	if h.ProjectID != "" {
		scope += " urn:zitadel:iam:org:project:id:" + h.ProjectID + ":aud"
	}
	q.Set("scope", scope)
	q.Set("redirect_uri", h.RedirectURI)
	q.Set("state", state)
	q.Set("code_challenge", challenge)
	q.Set("code_challenge_method", "S256")

	// Support prompt parameter for "Sign in as different user" flow
	if prompt := r.URL.Query().Get("prompt"); prompt != "" {
		q.Set("prompt", prompt)
	}

	u.RawQuery = q.Encode()

	// 5. Redirect User
	http.Redirect(w, r, u.String(), http.StatusFound)
}

// Callback handles the OIDC redirect, validates code, and exchanges checks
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

	// 3. Exchange Code for Tokens
	// We use the Internal Issuer to communicate server-to-server
	tokenURL := fmt.Sprintf("%s/oauth/v2/token", h.Issuer)

	data := url.Values{}
	data.Set("grant_type", "authorization_code")
	data.Set("code", code)
	data.Set("redirect_uri", h.RedirectURI)
	data.Set("client_id", h.ClientID)
	data.Set("code_verifier", codeVerifier)

	// Note: If using "Private Key JWT", we'd need Client Assertion here.
	// For now, we assume PKCE (Public Client or matching config).
	// If the user setup requires Client Secret (Post), we'd need to add it,
	// but BFF/Web often works with PKCE + No Secret or Basic.

	req, err := http.NewRequest("POST", tokenURL, strings.NewReader(data.Encode()))
	if err != nil {
		http.Error(w, "Failed to create request", http.StatusInternalServerError)
		return
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	client := &http.Client{Timeout: 10 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		http.Error(w, fmt.Sprintf("Token exchange failed: %v", err), http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		// Read body for debug
		// body, _ := io.ReadAll(resp.Body)
		http.Error(w, fmt.Sprintf("Token exchange error: Status %d", resp.StatusCode), http.StatusInternalServerError)
		return
	}

	var tokenRes struct {
		AccessToken  string `json:"access_token"`
		TokenType    string `json:"token_type"`
		ExpiresIn    int    `json:"expires_in"`
		RefreshToken string `json:"refresh_token"`
		IDToken      string `json:"id_token"`
	}

	if err := json.NewDecoder(resp.Body).Decode(&tokenRes); err != nil {
		http.Error(w, "Failed to parse token response", http.StatusInternalServerError)
		return
	}

	log.Printf("Token exchange successful, setting cookies with domain=%s, secure=%v", h.CookieDomain, h.IsProduction)

	// 4. Create Session Cookie (HttpOnly)
	// We store the access token directly. In production, use an encrypted session ID.
	http.SetCookie(w, &http.Cookie{
		Name:     SessionCookieName,
		Value:    tokenRes.AccessToken,
		Path:     "/",            // Valid for entire API
		Domain:   h.CookieDomain, // For cross-subdomain (e.g., ".gnoril.com")
		Expires:  time.Now().Add(time.Duration(tokenRes.ExpiresIn) * time.Second),
		HttpOnly: true,
		Secure:   h.IsProduction, // Set to true if using HTTPS
		SameSite: http.SameSiteLaxMode,
	})

	// Store ID Token for Logout hints
	http.SetCookie(w, &http.Cookie{
		Name:     "gnoril_id_token",
		Value:    tokenRes.IDToken,
		Path:     "/",
		Domain:   h.CookieDomain,
		Expires:  time.Now().Add(time.Duration(tokenRes.ExpiresIn) * time.Second),
		HttpOnly: true,
		Secure:   h.IsProduction,
		SameSite: http.SameSiteLaxMode,
	})

	// Clean up temporary cookies (must match Domain used when setting)
	http.SetCookie(w, &http.Cookie{Name: StateCookieName, MaxAge: -1, Path: "/", Domain: h.CookieDomain})
	http.SetCookie(w, &http.Cookie{Name: PKCECookieName, MaxAge: -1, Path: "/", Domain: h.CookieDomain})

	log.Printf("Callback complete, redirecting to %s/dashboard", h.FrontendURL)

	// 5. Redirect to Frontend Dashboard
	http.Redirect(w, r, h.FrontendURL+"/dashboard", http.StatusFound)
}

// Logout clears the session cookie and redirects to the frontend
func (h *AuthHandler) Logout(w http.ResponseWriter, r *http.Request) {
	// Helper to create a cookie deletion - must match all attributes used when setting
	deleteCookie := func(name string) *http.Cookie {
		return &http.Cookie{
			Name:     name,
			Value:    "",
			Path:     "/",
			Domain:   h.CookieDomain,
			MaxAge:   -1,              // Delete immediately
			Expires:  time.Unix(0, 0), // Belt and suspenders: also set expired date
			HttpOnly: true,
			Secure:   h.IsProduction,
			SameSite: http.SameSiteLaxMode,
		}
	}

	// Get ID Token hint before deleting the cookie
	idToken := ""
	if c, err := r.Cookie("gnoril_id_token"); err == nil {
		idToken = c.Value
	}

	// Clear ALL auth-related cookies
	http.SetCookie(w, deleteCookie(SessionCookieName))
	http.SetCookie(w, deleteCookie("gnoril_id_token"))
	http.SetCookie(w, deleteCookie(StateCookieName))
	http.SetCookie(w, deleteCookie(PKCECookieName))

	// 2. Redirect to Zitadel to end the OIDC session
	// postLogoutURI := h.PostLogoutRedirect

	// FALLBACK: The standard OIDC end_session endpoint proved unreliable
	// (session persisted even with correct parameters).
	// Switching to the "Nuclear Option": Zitadel's native UI Console logout.
	// This endpoint (/ui/console/logout) reliably kills the browser session.
	// It doesn't support the standard OIDC redirect params in the same way,
	// but it ensures the user is logged out.

	// Construct the URL: https://dev-auth.gnoril.com/ui/console/logout
	// We extract the base domain from ExternalIssuer (e.g. https://dev-auth.gnoril.com)
	parsedIssuer, _ := url.Parse(h.ExternalIssuer)
	endSessionURL := fmt.Sprintf("%s://%s/ui/console/logout", parsedIssuer.Scheme, parsedIssuer.Host)

	// Debug logging
	log.Printf("Logout: Redirecting to UI Console Logout: %s", endSessionURL)

	// Use client-side redirect to ensure cookies are sent to Zitadel (cross-domain)
	// Server-side 302 redirects sometimes fail to send SameSite=Lax cookies for cross-site requests
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	fmt.Fprintf(w, `
		<!DOCTYPE html>
		<html>
		<head>
			<title>Logging out...</title>
			<meta http-equiv="refresh" content="0;url=%s">
		</head>
		<body>
			<p>Logging out, please wait...</p>
			<script>window.location.replace("%s");</script>
		</body>
		</html>
	`, endSessionURL, endSessionURL)
}

func (h *AuthHandler) RegisterRoutes(r chi.Router) {
	r.Get("/login", h.Login)
	r.Get("/callback", h.Callback)
	r.Get("/logout", h.Logout)
}

// Helper
func generateRandomString(n int) (string, error) {
	b := make([]byte, n)
	_, err := rand.Read(b)
	if err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}
