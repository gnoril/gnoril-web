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
	// IDTokenCookieName stores the OIDC ID Token
	IDTokenCookieName = "gnoril_id_token"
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
		frontendURL = "http://localhost:8090"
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

	log.Printf("Token exchange successful, redirecting to frontend with tokens")

	// 4. Redirect to Frontend with Tokens
	// We pass tokens via URL fragment (more secure than query params as fragments aren't sent to server)
	// But since we are redirecting to a specific route that parses them, query params are also okay if over HTTPS.
	// Let's use Query params for simplicity with standard router parsing, or fragment if we want to be fancy.
	// Query params are easier to parse in React Router without custom hash parsing logic.
	redirectURL := fmt.Sprintf("%s/auth/token?access_token=%s&refresh_token=%s&id_token=%s&expires_in=%d",
		h.FrontendURL,
		url.QueryEscape(tokenRes.AccessToken),
		url.QueryEscape(tokenRes.RefreshToken),
		url.QueryEscape(tokenRes.IDToken),
		tokenRes.ExpiresIn,
	)

	// Clean up temporary cookies validation cookies
	http.SetCookie(w, &http.Cookie{Name: StateCookieName, MaxAge: -1, Path: "/", Domain: h.CookieDomain})
	http.SetCookie(w, &http.Cookie{Name: PKCECookieName, MaxAge: -1, Path: "/", Domain: h.CookieDomain})

	http.Redirect(w, r, redirectURL, http.StatusFound)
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

	// Clear ALL auth-related cookies
	http.SetCookie(w, deleteCookie(SessionCookieName))
	http.SetCookie(w, deleteCookie(IDTokenCookieName))
	http.SetCookie(w, deleteCookie(StateCookieName))
	http.SetCookie(w, deleteCookie(PKCECookieName))

	// 2. Redirect to Zitadel to end the OIDC session
	// postLogoutURI := h.PostLogoutRedirect

	// BACK TO BASICS strategy:
	// 1. Use the standard OIDC endpoint (/oidc/v1/end_session).
	// 2. Send ONLY client_id (safest option per docs).
	// 3. REMOVE post_logout_redirect_uri. If this URI doesn't match the allowlist exactly,
	//    Zitadel might fail the logout silently. Removing it ensures we just land on the
	//    Zitadel logout confirmation page (stopping the loop).
	// 4. Use "no-referrer" to mimic a manual typed URL.

	endSessionURL := fmt.Sprintf("%s/oidc/v1/end_session?client_id=%s",
		h.ExternalIssuer,
		url.QueryEscape(h.ClientID))

	// If id_token_hint is provided (passed from frontend), log it for debug
	idTokenHint := r.URL.Query().Get("id_token_hint")
	log.Printf("Logout: id_token_hint received: '%s...' (len=%d)", safeSubstring(idTokenHint, 20), len(idTokenHint))

	// REMOVED id_token_hint from end_session URL because of Internal vs External Issuer mismatch.
	// (Internal: http://zitadel:8080, External: http://zitadel:8084)
	// Zitadel rejects the token if the issuer doesn't match the request context.
	// Without hint, Zitadel will show "Do you want to log out?" prompt, which works reliably.
	/*
		if idTokenHint != "" {
			endSessionURL += fmt.Sprintf("&id_token_hint=%s", url.QueryEscape(idTokenHint))
		}
	*/

	log.Printf("Logout WARNING: id_token_hint skipped to avoid issuer mismatch error.")

	// Debug logging
	log.Printf("Logout: Full End Session URL: %s", endSessionURL)

	// Prevent caching of this intermediate page
	w.Header().Set("Cache-Control", "no-cache, no-store, must-revalidate")
	w.Header().Set("Pragma", "no-cache")
	w.Header().Set("Expires", "0")
	w.Header().Set("Content-Type", "text/html; charset=utf-8")

	// Use client-side redirect with NO REFERRER to mimic manual navigation
	fmt.Fprintf(w, `
		<!DOCTYPE html>
		<html>
		<head>
			<title>Logging out...</title>
			<meta name="referrer" content="no-referrer">
		</head>
		<body>
			<p>Logging out, please wait...</p>
			<script>
				// Small delay to ensure browser processes headers/cookies
				setTimeout(function() {
					window.location.replace("%s");
				}, 100);
			</script>
		</body>
		</html>
	`, endSessionURL)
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

// safeSubstring returns a substring up to maxLen, or the whole string if shorter
func safeSubstring(s string, maxLen int) string {
	if len(s) <= maxLen {
		return s
	}
	return s[:maxLen]
}
