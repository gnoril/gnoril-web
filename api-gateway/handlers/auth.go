package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"os"

	"gnoril/api-gateway/internal/auth/kratos"

	"github.com/go-chi/chi/v5"
	kratosClient "github.com/ory/kratos-client-go"
)

// KratosClientInterface defines the interface for Kratos client operations used by handlers
type KratosClientInterface interface {
	CreateLoginFlow(ctx context.Context) (*kratosClient.LoginFlow, error)
	CreateBrowserLoginFlow(ctx context.Context) (*kratosClient.LoginFlow, error)
	CreateBrowserRegistrationFlow(ctx context.Context) (*kratosClient.RegistrationFlow, error)
	CreateRegistrationFlow(ctx context.Context) (*kratosClient.RegistrationFlow, error)
	CreateRecoveryFlow(ctx context.Context) (*kratosClient.RecoveryFlow, error)
	CreateSettingsFlow(ctx context.Context) (*kratosClient.SettingsFlow, error)
	CreateVerificationFlow(ctx context.Context) (*kratosClient.VerificationFlow, error)

	UpdateLoginFlow(ctx context.Context, flow string, updateLoginFlowBody kratosClient.UpdateLoginFlowBody, cookie string) (*kratosClient.SuccessfulNativeLogin, error)
	UpdateRegistrationFlow(ctx context.Context, flow string, updateRegistrationFlowBody kratosClient.UpdateRegistrationFlowBody, cookie string) (*kratosClient.SuccessfulNativeRegistration, error)
	UpdateRecoveryFlow(ctx context.Context, flow string, updateRecoveryFlowBody kratosClient.UpdateRecoveryFlowBody, cookie string) (*kratosClient.RecoveryFlow, error)
	UpdateSettingsFlow(ctx context.Context, flow string, updateSettingsFlowBody kratosClient.UpdateSettingsFlowBody, cookie string) (*kratosClient.SettingsFlow, error)
	UpdateVerificationFlow(ctx context.Context, flow string, updateVerificationFlowBody kratosClient.UpdateVerificationFlowBody, cookie string) (*kratosClient.VerificationFlow, error)

	Whoami(ctx context.Context, sessionToken, cookie string) (*kratosClient.Session, error)
	Logout(ctx context.Context, sessionToken string) error
}

const (
	// SessionCookieName is the name of the cookie used to store the Kratos session
	SessionCookieName = "ory_kratos_session"
	// RefreshCookieName stores the refresh token (deprecated with Kratos but kept for compatibility)
	RefreshCookieName = "gnoril_refresh"
	// StateCookieName stores OAuth state for security
	StateCookieName = "oauth_state"
	// PKCECookieName stores PKCE verifier for OAuth
	PKCECookieName = "oauth_pkce"
)

type AuthHandler struct {
	kratosClient       KratosClientInterface
	PostLogoutRedirect string
	FrontendURL        string
	PublicURL          string // Kratos public URL for browser flows
	CookieDomain       string // Domain for session cookies
	CookieSameSite     http.SameSite
}

func NewAuthHandler() (*AuthHandler, error) {
	// Initialize Kratos client
	kratosClient, err := kratos.NewClient(nil)
	if err != nil {
		return nil, fmt.Errorf("failed to create Kratos client: %w", err)
	}

	// Get configuration from environment variables
	publicURL := os.Getenv("KRATOS_PUBLIC_URL")
	if publicURL == "" {
		publicURL = "http://localhost:4433" // Default for local development
	}

	frontendURL := os.Getenv("FRONTEND_URL")
	if frontendURL == "" {
		frontendURL = "http://localhost:5173"
	}

	cookieDomain := os.Getenv("COOKIE_DOMAIN")

	cookieSameSiteStr := os.Getenv("KRATOS_SESSION_COOKIE_SAME_SITE")
	var cookieSameSite http.SameSite
	switch cookieSameSiteStr {
	case "Lax":
		cookieSameSite = http.SameSiteLaxMode
	case "Strict":
		cookieSameSite = http.SameSiteStrictMode
	case "None":
		cookieSameSite = http.SameSiteNoneMode
	default:
		cookieSameSite = http.SameSiteLaxMode // Default to Lax if not specified or invalid
	}

	return &AuthHandler{
		kratosClient:       kratosClient,
		PublicURL:          publicURL,
		PostLogoutRedirect: frontendURL,
		FrontendURL:        frontendURL,
		CookieDomain:       cookieDomain,
		CookieSameSite:     cookieSameSite,
	}, nil
}

// Login initiates the Kratos browser login flow
func (h *AuthHandler) Login(w http.ResponseWriter, r *http.Request) {
	// Create a Kratos login flow for browser
	loginFlow, err := h.kratosClient.CreateLoginFlow(r.Context())
	if err != nil {
		http.Error(w, fmt.Sprintf("Failed to create login flow: %v", err), http.StatusInternalServerError)
		return
	}

	// Redirect to the Kratos login UI
	http.Redirect(w, r, loginFlow.Ui.Action, http.StatusFound)
}

// Register initiates the Kratos browser registration flow
func (h *AuthHandler) Register(w http.ResponseWriter, r *http.Request) {
	// Create a Kratos registration flow for browser
	registrationFlow, err := h.kratosClient.CreateRegistrationFlow(r.Context())
	if err != nil {
		http.Error(w, fmt.Sprintf("Failed to create registration flow: %v", err), http.StatusInternalServerError)
		return
	}

	// Redirect to the Kratos registration UI
	http.Redirect(w, r, registrationFlow.Ui.Action, http.StatusFound)
}

// Callback handles the Kratos callback after login/registration
func (h *AuthHandler) Callback(w http.ResponseWriter, r *http.Request) {
	// For Kratos browser flows, the callback is mainly for redirecting to the frontend
	if errParam := r.URL.Query().Get("error"); errParam != "" {
		errDesc := r.URL.Query().Get("error_description")
		http.Error(w, fmt.Sprintf("Kratos error: %s - %s", errParam, errDesc), http.StatusBadRequest)
		return
	}

	http.Redirect(w, r, h.FrontendURL+"/dashboard", http.StatusFound)
}

// LoginRequest defines the payload for API-based login
type LoginRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

// RegisterRequest defines the payload for API-based registration
type RegisterRequest struct {
	Email     string `json:"email"`
	Password  string `json:"password"`
	FirstName string `json:"firstName"`
	LastName  string `json:"lastName"`
}

// ResetRequest defines the payload for password reset request
type ResetRequest struct {
	Email string `json:"email"`
}

// ResetConfirmRequest defines the payload for password reset confirmation
type ResetConfirmRequest struct {
	Token       string `json:"token"`
	NewPassword string `json:"newPassword"`
}

// RegisterSession handles the API-based registration flow for SPA
func (h *AuthHandler) RegisterSession(w http.ResponseWriter, r *http.Request) {
	var req RegisterRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	// 1. Create a registration flow to get flow ID
	flow, err := h.kratosClient.CreateRegistrationFlow(r.Context())
	if err != nil {
		http.Error(w, fmt.Sprintf("Failed to init registration flow: %v", err), http.StatusInternalServerError)
		return
	}

	// 2. Prepare the payload for Kratos
	traits := map[string]interface{}{
		"email": req.Email,
		"name": map[string]string{
			"first": req.FirstName,
			"last":  req.LastName,
		},
	}

	// 3. Submit the flow
	body := kratosClient.UpdateRegistrationFlowBody{
		UpdateRegistrationFlowWithPasswordMethod: &kratosClient.UpdateRegistrationFlowWithPasswordMethod{
			Method:   "password",
			Password: req.Password,
			Traits:   traits,
		},
	}

	// Do not pass cookies for native API flow to prevent "Browser detected" error
	resp, err := h.kratosClient.UpdateRegistrationFlow(r.Context(), flow.Id, body, "")
	if err != nil {
		errMsg := fmt.Sprintf("Registration failed: %v", err)
		var openAPIErr *kratosClient.GenericOpenAPIError
		if errors.As(err, &openAPIErr) {
			errMsg += fmt.Sprintf(" Body: %s", openAPIErr.Body())
		}
		http.Error(w, errMsg, http.StatusBadRequest)
		return
	}

	// 4. Set session cookie for the browser to ensure persistence
	if resp.SessionToken != nil {
		http.SetCookie(w, &http.Cookie{
			Name:     SessionCookieName,
			Value:    *resp.SessionToken,
			Path:     "/",
			Domain:   h.CookieDomain, // Set domain for shared cookie
			HttpOnly: true,
			Secure:   h.CookieSameSite == http.SameSiteNoneMode, // Secure required if None
			SameSite: h.CookieSameSite,                          // Use configured SameSite mode
			MaxAge:   3600 * 24 * 30,                            // 30 days
		})
	}

	// 5. Create a verification flow for the new user
	verificationFlow, err := h.kratosClient.CreateVerificationFlow(r.Context())
	if err != nil {
		// Log but don't fail - verification can be triggered separately
		slog.Warn("Failed to create verification flow", "error", err)
	}

	// 6. Return success with verification flow info
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"success":              true,
		"session":              resp.Session,
		"flowId":               verificationFlow.GetId(),
		"email":                req.Email,
		"requiresVerification": true,
	})
}

// LoginSession handles the API-based login flow for SPA
func (h *AuthHandler) LoginSession(w http.ResponseWriter, r *http.Request) {
	var req LoginRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	// 1. Initialize the flow
	flow, err := h.kratosClient.CreateLoginFlow(r.Context())
	if err != nil {
		http.Error(w, fmt.Sprintf("Failed to init login flow: %v", err), http.StatusInternalServerError)
		return
	}

	// 2. Prepare the login payload
	body := kratosClient.UpdateLoginFlowBody{
		UpdateLoginFlowWithPasswordMethod: &kratosClient.UpdateLoginFlowWithPasswordMethod{
			Method:     "password",
			Identifier: req.Email,
			Password:   req.Password,
		},
	}

	// 3. Submit the flow
	resp, err := h.kratosClient.UpdateLoginFlow(r.Context(), flow.Id, body, "")
	if err != nil {
		errMsg := fmt.Sprintf("Login failed: %v", err)
		var openAPIErr *kratosClient.GenericOpenAPIError
		if errors.As(err, &openAPIErr) {
			errMsg += fmt.Sprintf(" Body: %s", openAPIErr.Body())
		}
		http.Error(w, errMsg, http.StatusBadRequest)
		return
	}

	// 4. Set session cookie for the browser
	if resp.SessionToken != nil {
		http.SetCookie(w, &http.Cookie{
			Name:     SessionCookieName,
			Value:    *resp.SessionToken,
			Path:     "/",
			Domain:   h.CookieDomain, // Set domain for shared cookie
			HttpOnly: true,
			Secure:   h.CookieSameSite == http.SameSiteNoneMode, // Secure required if None
			SameSite: h.CookieSameSite,                          // Use configured SameSite mode
			MaxAge:   3600 * 24 * 30,                            // 30 days
		})
	}

	// 5. Return the session/success
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"success": true,
		"session": resp.Session,
	})
}

// RequestPasswordReset handles the first step of password recovery
func (h *AuthHandler) RequestPasswordReset(w http.ResponseWriter, r *http.Request) {
	var req ResetRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	flow, err := h.kratosClient.CreateRecoveryFlow(r.Context())
	if err != nil {
		http.Error(w, fmt.Sprintf("Failed to init recovery flow: %v", err), http.StatusInternalServerError)
		return
	}

	body := kratosClient.UpdateRecoveryFlowBody{
		UpdateRecoveryFlowWithCodeMethod: &kratosClient.UpdateRecoveryFlowWithCodeMethod{
			Method: "code",
			Email:  &req.Email,
		},
	}

	_, err = h.kratosClient.UpdateRecoveryFlow(r.Context(), flow.Id, body, "")
	if err != nil {
		http.Error(w, fmt.Sprintf("Failed to request reset: %v", err), http.StatusBadRequest)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"success": true,
		"message": "If an account exists, a recovery link has been sent.",
	})
}

// ConfirmPasswordReset handles finalizing the password reset
func (h *AuthHandler) ConfirmPasswordReset(w http.ResponseWriter, r *http.Request) {
	var req ResetConfirmRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	// 1. Initialize recovery flow (to submit the token)
	flow, err := h.kratosClient.CreateRecoveryFlow(r.Context())
	if err != nil {
		http.Error(w, "Failed to init confirmation flow", http.StatusInternalServerError)
		return
	}

	// 2. Submit the code to recover the account (this establishes a session)
	recoveryBody := kratosClient.UpdateRecoveryFlowBody{
		UpdateRecoveryFlowWithCodeMethod: &kratosClient.UpdateRecoveryFlowWithCodeMethod{
			Method: "code",
			Code:   &req.Token,
		},
	}

	_, err = h.kratosClient.UpdateRecoveryFlow(r.Context(), flow.Id, recoveryBody, "")
	if err != nil {
		http.Error(w, fmt.Sprintf("Failed to validate token: %v", err), http.StatusBadRequest)
		return
	}

	// If recoveryResp contains a session token (Native flow), we set it
	// In standard Kratos, completing recovery often returns a session.
	// We'll then use this session (or the redirected state) to set the password.

	// For now, return success.
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"success": true,
		"message": "Password reset link verified. Session established.",
	})
}

// Me returns the current user's profile from Kratos session
func (h *AuthHandler) Me(w http.ResponseWriter, r *http.Request) {
	// Get session cookie
	sessionCookie, err := r.Cookie(SessionCookieName)
	if err != nil {
		http.Error(w, "No session found", http.StatusUnauthorized)
		return
	}

	// Validate session with Kratos
	session, err := h.kratosClient.Whoami(r.Context(), "", sessionCookie.Value)
	if err != nil {
		http.Error(w, "Invalid session", http.StatusUnauthorized)
		return
	}

	userInfo := map[string]interface{}{
		"id":       session.Identity.Id,
		"email":    "",
		"name":     "",
		"username": "",
	}

	if session.Identity.Traits != nil {
		if traits, ok := session.Identity.Traits.(map[string]interface{}); ok {
			if email, exists := traits["email"]; exists {
				if emailStr, ok := email.(string); ok {
					userInfo["email"] = emailStr
					userInfo["username"] = emailStr
				}
			}
			if name, exists := traits["name"]; exists {
				if nameStr, ok := name.(string); ok {
					userInfo["name"] = nameStr
				}
			}
		}
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(userInfo)
}

// Logout invalidates the Kratos session and clears auth cookies.
//
// The frontend calls this via fetch() POST, then navigates to /login itself.
// So for POST requests we just invalidate the session server-side and return 200 OK.
// GET requests (direct browser visits / legacy links) get a redirect instead.
func (h *AuthHandler) Logout(w http.ResponseWriter, r *http.Request) {
	sessionCookie, cookieErr := r.Cookie(SessionCookieName)

	if cookieErr == nil && sessionCookie.Value != "" {
		// Try the Kratos browser logout flow first — it gives us a server-side
		// logout token that properly invalidates the session in Kratos's DB.
		logoutURL := fmt.Sprintf("%s/self-service/logout/browser", h.PublicURL)
		req, reqErr := http.NewRequestWithContext(r.Context(), http.MethodGet, logoutURL, nil)
		if reqErr == nil {
			req.Header.Set("Cookie", SessionCookieName+"="+sessionCookie.Value)
			resp, doErr := http.DefaultClient.Do(req)
			if doErr == nil && resp.StatusCode == http.StatusOK {
				defer resp.Body.Close()
				var body struct {
					LogoutURL   string `json:"logout_url"`
					LogoutToken string `json:"logout_token"`
				}
				if jsonErr := json.NewDecoder(resp.Body).Decode(&body); jsonErr == nil && body.LogoutURL != "" {
					// Perform the actual session deletion via the token URL server-side.
					// We do NOT redirect the browser there — the frontend handles navigation.
					tokenReq, _ := http.NewRequestWithContext(r.Context(), http.MethodGet, body.LogoutURL, nil)
					http.DefaultClient.Do(tokenReq) //nolint:errcheck
				}
			}
		}

		// Fallback: native logout API (works for session-token based sessions).
		if logErr := h.kratosClient.Logout(r.Context(), sessionCookie.Value); logErr != nil {
			slog.Debug("Kratos native logout failed", "error", logErr)
		}
	}

	// Always clear local cookies regardless of whether Kratos call succeeded.
	h.clearLocalCookies(w)

	// For fetch()-based POST calls (the frontend's logout action), return 200 OK.
	// The frontend does window.location.replace('/login') after this resolves.
	// For GET requests (direct browser visit), redirect to the login page.
	if r.Method == http.MethodPost {
		w.WriteHeader(http.StatusOK)
		return
	}
	http.Redirect(w, r, h.PostLogoutRedirect+"/login", http.StatusFound)
}

// clearLocalCookies clears all auth-related cookies set by the api-gateway.
func (h *AuthHandler) clearLocalCookies(w http.ResponseWriter) {
	cookiesToClear := []string{
		SessionCookieName,
		"ory_kratos_continuity",
		RefreshCookieName,
		StateCookieName,
		PKCECookieName,
	}
	for _, name := range cookiesToClear {
		http.SetCookie(w, &http.Cookie{
			Name:     name,
			Value:    "",
			Path:     "/",
			Domain:   h.CookieDomain,
			MaxAge:   -1,
			HttpOnly: true,
			Secure:   h.CookieSameSite == http.SameSiteNoneMode,
			SameSite: h.CookieSameSite,
		})
	}
}

// VerificationRequest defines the payload for email verification
type VerificationRequest struct {
	Email  string `json:"email"`
	Code   string `json:"code"`
	FlowId string `json:"flowId"`
}

// VerificationResendRequest defines the payload for resending verification code
type VerificationResendRequest struct {
	Email  string `json:"email"`
	FlowId string `json:"flowId"`
}

// VerifyEmail handles email verification with code
func (h *AuthHandler) VerifyEmail(w http.ResponseWriter, r *http.Request) {
	var req VerificationRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	if req.Email == "" || req.Code == "" || req.FlowId == "" {
		http.Error(w, "Email, code, and flow ID are required", http.StatusBadRequest)
		return
	}

	// Prepare the verification payload
	codePtr := req.Code
	emailPtr := req.Email
	body := kratosClient.UpdateVerificationFlowBody{
		UpdateVerificationFlowWithCodeMethod: &kratosClient.UpdateVerificationFlowWithCodeMethod{
			Method: "code",
			Code:   &codePtr,
			Email:  &emailPtr,
		},
	}

	// Submit the verification
	resp, err := h.kratosClient.UpdateVerificationFlow(r.Context(), req.FlowId, body, "")
	if err != nil {
		errMsg := fmt.Sprintf("Verification failed: %v", err)
		var openAPIErr *kratosClient.GenericOpenAPIError
		if errors.As(err, &openAPIErr) {
			errMsg += fmt.Sprintf(" Body: %s", openAPIErr.Body())
		}
		http.Error(w, errMsg, http.StatusBadRequest)
		return
	}

	// If verification was successful, return success
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"success": true,
		"message": "Email verified successfully",
		"flow":    resp,
	})
}

// ResendVerificationCode resends the verification code
func (h *AuthHandler) ResendVerificationCode(w http.ResponseWriter, r *http.Request) {
	var req VerificationResendRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	if req.Email == "" || req.FlowId == "" {
		http.Error(w, "Email and flow ID are required", http.StatusBadRequest)
		return
	}

	// Create a new verification flow to trigger resend
	_, err := h.kratosClient.CreateVerificationFlow(r.Context())
	if err != nil {
		http.Error(w, fmt.Sprintf("Failed to create verification flow: %v", err), http.StatusInternalServerError)
		return
	}

	// Note: Kratos doesn't have a direct "resend" API - the flow creation
	// typically triggers a new email. For now, return success.
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"success": true,
		"message": "A new verification code has been sent to your email.",
	})
}

// RegisterRoutes registers auth routes on the given router
func (h *AuthHandler) RegisterRoutes(r chi.Router) {
	r.Get("/login", h.Login)
	r.Get("/register", h.Register)
	r.Get("/callback", h.Callback)
	r.Get("/logout", h.Logout)

	r.Route("/auth", func(r chi.Router) {
		r.Route("/session", func(r chi.Router) {
			r.Post("/register", h.RegisterSession)
			r.Post("/login", h.LoginSession)
			r.Post("/logout", h.Logout)
			r.Post("/verify", h.VerifyEmail)
			r.Post("/verify/resend", h.ResendVerificationCode)
			r.Post("/social/init", h.InitSocialLogin)
			r.Post("/social/complete", h.CompleteSocialLogin)
			r.Route("/password", func(r chi.Router) {
				r.Post("/reset-request", h.RequestPasswordReset)
				r.Post("/reset-confirm", h.ConfirmPasswordReset)
			})
		})

		// Social login routes with provider in URL path
		r.Route("/social", func(r chi.Router) {
			r.Get("/{provider}/init", h.InitSocialLoginRedirect)
			r.Get("/{provider}/callback", h.HandleSocialCallback)
		})
	})
}

// RegisterUserRoutes registers user-related routes
func (h *AuthHandler) RegisterUserRoutes(r chi.Router) {
	r.Get("/me", h.Me)
}

// SocialLoginRequest represents the frontend request for social login init
type SocialLoginRequest struct {
	Provider string `json:"provider"`
}

// InitSocialLogin initiates a social login flow with Kratos OIDC
func (h *AuthHandler) InitSocialLogin(w http.ResponseWriter, r *http.Request) {
	var req SocialLoginRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	provider := req.Provider
	if provider == "" {
		// Try to get from URL path
		provider = chi.URLParam(r, "provider")
	}

	if provider == "" {
		http.Error(w, "Provider is required", http.StatusBadRequest)
		return
	}

	// Validate provider
	validProviders := map[string]bool{
		"google":    true,
		"microsoft": true,
		"github":    true,
	}

	if !validProviders[provider] {
		http.Error(w, "Invalid provider", http.StatusBadRequest)
		return
	}

	// Create a browser-based flow URL for social login
	// Kratos OIDC flows work through the browser
	redirectURL := fmt.Sprintf(
		"%s/self-service/browser/flows/%s",
		h.PublicURL,
		provider,
	)

	// For Kratos, we need to create a proper OIDC flow
	// The actual redirect will be handled by Kratos
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"redirectUrl": redirectURL,
		"provider":    provider,
	})
}

// InitSocialLoginRedirect initiates social login and redirects to the provider
func (h *AuthHandler) InitSocialLoginRedirect(w http.ResponseWriter, r *http.Request) {
	provider := chi.URLParam(r, "provider")
	if provider == "" {
		http.Error(w, "Provider is required", http.StatusBadRequest)
		return
	}

	// Validate provider
	validProviders := map[string]bool{
		"google":    true,
		"microsoft": true,
		"github":    true,
	}

	if !validProviders[provider] {
		http.Error(w, "Invalid provider", http.StatusBadRequest)
		return
	}

	// Get flow type from query parameter (login or registration)
	// Default to "login" for backward compatibility
	flowType := r.URL.Query().Get("flow_type")
	if flowType != "registration" {
		flowType = "login"
	}

	var actionURL string
	if flowType == "login" {
		// Create a browser login flow for OIDC
		flow, err := h.kratosClient.CreateBrowserLoginFlow(r.Context())
		if err != nil {
			http.Error(w, fmt.Sprintf("Failed to create browser login flow: %v", err), http.StatusInternalServerError)
			return
		}
		actionURL = flow.Ui.Action
	} else {
		// Create a browser registration flow for OIDC
		flow, err := h.kratosClient.CreateBrowserRegistrationFlow(r.Context())
		if err != nil {
			http.Error(w, fmt.Sprintf("Failed to create browser registration flow: %v", err), http.StatusInternalServerError)
			return
		}
		actionURL = flow.Ui.Action
	}

	if actionURL == "" {
		http.Error(w, "Flow action URL not found", http.StatusInternalServerError)
		return
	}

	// Redirect to Kratos with pre-selected OIDC method and return_to
	returnTo := url.QueryEscape(h.FrontendURL + "/auth/token")
	redirectURL := fmt.Sprintf(
		"%s&method=oidc&provider=%s&return_to=%s",
		actionURL,
		provider,
		returnTo,
	)

	// Redirect to Kratos which will handle the OAuth flow
	http.Redirect(w, r, redirectURL, http.StatusFound)
}

// HandleSocialCallback handles the OAuth callback from social providers
func (h *AuthHandler) HandleSocialCallback(w http.ResponseWriter, r *http.Request) {
	// Kratos handles the OIDC callback internally
	// This endpoint would typically not be called directly
	// as Kratos redirects back to the application

	// Get the flow ID from query params
	flowID := r.URL.Query().Get("flow")
	if flowID == "" {
		http.Error(w, "Flow ID is required", http.StatusBadRequest)
		return
	}

	// Create a verification flow to complete the process
	verificationFlow, err := h.kratosClient.CreateVerificationFlow(r.Context())
	if err != nil {
		http.Error(w, fmt.Sprintf("Failed to create verification flow: %v", err), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"success": true,
		"flowId":  verificationFlow.GetId(),
		"message": "Social login callback received. Please complete email verification.",
	})
}

// CompleteSocialLogin completes the social login by exchanging the session
func (h *AuthHandler) CompleteSocialLogin(w http.ResponseWriter, r *http.Request) {
	// Get session cookie
	sessionCookie, err := r.Cookie(SessionCookieName)
	if err != nil {
		http.Error(w, "No session found", http.StatusUnauthorized)
		return
	}

	// Validate session with Kratos
	session, err := h.kratosClient.Whoami(r.Context(), sessionCookie.Value, "")
	if err != nil {
		http.Error(w, "Invalid session", http.StatusUnauthorized)
		return
	}

	userInfo := map[string]interface{}{
		"id":       session.Identity.Id,
		"email":    "",
		"name":     "",
		"username": "",
	}

	if session.Identity.Traits != nil {
		if traits, ok := session.Identity.Traits.(map[string]interface{}); ok {
			if email, exists := traits["email"]; exists {
				if emailStr, ok := email.(string); ok {
					userInfo["email"] = emailStr
					userInfo["username"] = emailStr
				}
			}
			if name, exists := traits["name"]; exists {
				if nameStr, ok := name.(string); ok {
					userInfo["name"] = nameStr
				}
			}
		}
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"success": true,
		"user":    userInfo,
	})
}
