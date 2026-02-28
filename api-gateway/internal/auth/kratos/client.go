package kratos

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"time"

	kratos "github.com/ory/kratos-client-go"
)

// Config holds the Kratos client configuration
type Config struct {
	AdminURL    string
	PublicURL   string
	Insecure    bool
	AdminToken  string
	HTTPTimeout time.Duration
	Retries     int
}

// Client wraps Kratos Admin and Frontend APIs
type Client struct {
	config      *Config
	adminAPI    *kratos.APIClient
	frontendAPI *kratos.APIClient
	httpClient  *http.Client
}

// NewClient creates a new Kratos client
func NewClient(config *Config) (*Client, error) {
	if config == nil {
		config = getDefaultConfig()
	}

	// Create HTTP client with retry configuration
	httpClient := &http.Client{
		Timeout: config.HTTPTimeout,
	}

	// Configure Kratos client
	// Configure Admin client
	adminConfig := kratos.NewConfiguration()
	adminConfig.HTTPClient = httpClient
	if config.AdminURL != "" {
		adminConfig.Servers = kratos.ServerConfigurations{{URL: config.AdminURL}}
	}
	if config.Insecure {
		adminConfig.Servers[0].Description = "Insecure HTTP connection"
	}
	adminClient := kratos.NewAPIClient(adminConfig)

	// Configure Public/Frontend client
	publicConfig := kratos.NewConfiguration()
	publicConfig.HTTPClient = httpClient
	if config.PublicURL != "" {
		publicConfig.Servers = kratos.ServerConfigurations{{URL: config.PublicURL}}
	}
	if config.Insecure {
		publicConfig.Servers[0].Description = "Insecure HTTP connection"
	}
	frontendClient := kratos.NewAPIClient(publicConfig)

	client := &Client{
		config:      config,
		adminAPI:    adminClient,
		frontendAPI: frontendClient,
		httpClient:  httpClient,
	}

	slog.Info("Kratos client initialized",
		"adminURL", config.AdminURL,
		"publicURL", config.PublicURL,
		"insecure", config.Insecure,
		"timeout", config.HTTPTimeout,
		"retries", config.Retries,
	)

	return client, nil
}

// getDefaultConfig returns default configuration from environment variables
func getDefaultConfig() *Config {
	adminURL := os.Getenv("KRATOS_ADMIN_URL")
	if adminURL == "" {
		adminURL = "http://kratos:4434/admin" // Default Docker service name
	}

	publicURL := os.Getenv("KRATOS_PUBLIC_URL")
	if publicURL == "" {
		publicURL = "http://kratos:4433" // Default Docker service name
	}

	insecure := os.Getenv("KRATOS_INSECURE") == "true"
	adminToken := os.Getenv("KRATOS_ADMIN_TOKEN")

	timeout := 30 * time.Second
	if timeoutStr := os.Getenv("KRATOS_HTTP_TIMEOUT"); timeoutStr != "" {
		if parsed, err := time.ParseDuration(timeoutStr); err == nil {
			timeout = parsed
		}
	}

	retries := 3
	if retriesStr := os.Getenv("KRATOS_RETRIES"); retriesStr != "" {
		if parsed, err := fmt.Sscanf(retriesStr, "%d", &retries); err != nil || parsed != 1 {
			retries = 3
		}
	}

	return &Config{
		AdminURL:    adminURL,
		PublicURL:   publicURL,
		Insecure:    insecure,
		AdminToken:  adminToken,
		HTTPTimeout: timeout,
		Retries:     retries,
	}
}

// getAdminContext returns context with admin token if configured
func (c *Client) getAdminContext(ctx context.Context) context.Context {
	if c.config.AdminToken != "" {
		return context.WithValue(ctx, kratos.ContextAPIKeys, map[string]kratos.APIKey{
			"oryAccessToken": {Key: c.config.AdminToken},
		})
	}

	if sessionToken := os.Getenv("KRATOS_ADMIN_SESSION_TOKEN"); sessionToken != "" {
		return context.WithValue(ctx, kratos.ContextAPIKeys, map[string]kratos.APIKey{
			"oryAccessToken": {Key: sessionToken},
		})
	}

	return ctx
}

// retryWithBackoff executes a function with retry logic and exponential backoff
func (c *Client) retryWithBackoff(ctx context.Context, fn func() error) error {
	var lastErr error

	for attempt := 0; attempt <= c.config.Retries; attempt++ {
		if attempt > 0 {
			// Exponential backoff: 1s, 2s, 4s, 8s...
			backoff := time.Duration(1<<uint(attempt-1)) * time.Second
			if backoff > 30*time.Second {
				backoff = 30 * time.Second
			}

			slog.Debug("Retrying Kratos operation",
				"attempt", attempt,
				"maxRetries", c.config.Retries,
				"backoff", backoff,
				"lastError", lastErr,
			)

			select {
			case <-ctx.Done():
				return ctx.Err()
			case <-time.After(backoff):
			}
		}

		err := fn()
		if err != nil {
			lastErr = err

			// Don't retry on certain error types
			if isNonRetryableError(err) {
				return err
			}

			continue
		}

		return nil
	}

	return fmt.Errorf("operation failed after %d attempts: %w", c.config.Retries+1, lastErr)
}

// isNonRetryableError determines if an error should not be retried
func isNonRetryableError(err error) bool {
	if err == nil {
		return false
	}

	errStr := err.Error()

	// Don't retry on authentication errors
	if contains(errStr, []string{"unauthorized", "forbidden", "401", "403"}) {
		return true
	}

	// Don't retry on not found errors
	if contains(errStr, []string{"not found", "404"}) {
		return true
	}

	// Don't retry on validation errors
	if contains(errStr, []string{"validation", "invalid", "400"}) {
		return true
	}

	return false
}

// contains checks if the error string contains any of the substrings
func contains(s string, substrings []string) bool {
	for _, substr := range substrings {
		if len(s) >= len(substr) {
			for i := 0; i <= len(s)-len(substr); i++ {
				if s[i:i+len(substr)] == substr {
					return true
				}
			}
		}
	}
	return false
}

// Admin API Methods

// CreateIdentity creates a new identity
func (c *Client) CreateIdentity(ctx context.Context, createIdentityBody *kratos.CreateIdentityBody) (*kratos.Identity, error) {
	var result *kratos.Identity

	err := c.retryWithBackoff(ctx, func() error {
		if createIdentityBody == nil {
			return fmt.Errorf("createIdentityBody cannot be nil")
		}

		adminCtx := c.getAdminContext(ctx)
		resp, _, err := c.adminAPI.IdentityAPI.CreateIdentity(adminCtx).CreateIdentityBody(*createIdentityBody).Execute()
		if err != nil {
			return fmt.Errorf("failed to create identity: %w", err)
		}
		result = resp
		return nil
	})

	if err != nil {
		return nil, err
	}

	return result, nil
}

// GetIdentity retrieves an identity by ID
func (c *Client) GetIdentity(ctx context.Context, id string) (*kratos.Identity, error) {
	var result *kratos.Identity

	if id == "" {
		return nil, fmt.Errorf("id cannot be empty")
	}

	err := c.retryWithBackoff(ctx, func() error {
		adminCtx := c.getAdminContext(ctx)
		resp, _, err := c.adminAPI.IdentityAPI.GetIdentity(adminCtx, id).Execute()
		if err != nil {
			return fmt.Errorf("failed to get identity %s: %w", id, err)
		}
		result = resp
		return nil
	})

	if err != nil {
		return nil, err
	}

	return result, nil
}

// UpdateIdentity updates an existing identity
func (c *Client) UpdateIdentity(ctx context.Context, id string, updateIdentityBody *kratos.UpdateIdentityBody) (*kratos.Identity, error) {
	var result *kratos.Identity

	if id == "" {
		return nil, fmt.Errorf("id cannot be empty")
	}
	if updateIdentityBody == nil {
		return nil, fmt.Errorf("updateIdentityBody cannot be nil")
	}

	err := c.retryWithBackoff(ctx, func() error {
		adminCtx := c.getAdminContext(ctx)
		resp, _, err := c.adminAPI.IdentityAPI.UpdateIdentity(adminCtx, id).UpdateIdentityBody(*updateIdentityBody).Execute()
		if err != nil {
			return fmt.Errorf("failed to update identity %s: %w", id, err)
		}
		result = resp
		return nil
	})

	if err != nil {
		return nil, err
	}

	return result, nil
}

// DeleteIdentity deletes an identity by ID
func (c *Client) DeleteIdentity(ctx context.Context, id string) error {
	if id == "" {
		return fmt.Errorf("id cannot be empty")
	}

	return c.retryWithBackoff(ctx, func() error {
		adminCtx := c.getAdminContext(ctx)
		_, err := c.adminAPI.IdentityAPI.DeleteIdentity(adminCtx, id).Execute()
		if err != nil {
			return fmt.Errorf("failed to delete identity %s: %w", id, err)
		}
		return nil
	})
}

// ListIdentities retrieves a list of identities with optional filtering
func (c *Client) ListIdentities(ctx context.Context, pageSize, page int64) ([]kratos.Identity, error) {
	var result []kratos.Identity

	err := c.retryWithBackoff(ctx, func() error {
		adminCtx := c.getAdminContext(ctx)
		resp, _, err := c.adminAPI.IdentityAPI.ListIdentities(adminCtx).
			PageSize(pageSize).
			Page(page).
			Execute()
		if err != nil {
			return fmt.Errorf("failed to list identities: %w", err)
		}
		result = resp
		return nil
	})

	if err != nil {
		return nil, err
	}

	return result, nil
}

// Frontend API Methods

// CreateLoginFlow creates a new login flow
func (c *Client) CreateLoginFlow(ctx context.Context) (*kratos.LoginFlow, error) {
	var result *kratos.LoginFlow

	err := c.retryWithBackoff(ctx, func() error {
		resp, _, err := c.frontendAPI.FrontendAPI.CreateNativeLoginFlow(ctx).Execute()
		if err != nil {
			return fmt.Errorf("failed to create login flow: %w", err)
		}
		result = resp
		return nil
	})

	if err != nil {
		return nil, err
	}

	return result, nil
}

// UpdateLoginFlow submits a login flow
func (c *Client) UpdateLoginFlow(ctx context.Context, flow string, updateLoginFlowBody kratos.UpdateLoginFlowBody, cookie string) (*kratos.SuccessfulNativeLogin, error) {
	var result *kratos.SuccessfulNativeLogin

	err := c.retryWithBackoff(ctx, func() error {
		req := c.frontendAPI.FrontendAPI.UpdateLoginFlow(ctx).Flow(flow).UpdateLoginFlowBody(updateLoginFlowBody)

		if cookie != "" {
			req = req.Cookie(cookie)
		}

		resp, _, err := req.Execute()
		if err != nil {
			return fmt.Errorf("failed to update login flow: %w", err)
		}
		result = resp
		return nil
	})

	if err != nil {
		return nil, err
	}

	return result, nil
}

// CreateRegistrationFlow creates a new registration flow (native/API)
func (c *Client) CreateRegistrationFlow(ctx context.Context) (*kratos.RegistrationFlow, error) {
	var result *kratos.RegistrationFlow

	err := c.retryWithBackoff(ctx, func() error {
		resp, _, err := c.frontendAPI.FrontendAPI.CreateNativeRegistrationFlow(ctx).Execute()
		if err != nil {
			return fmt.Errorf("failed to create registration flow: %w", err)
		}
		result = resp
		return nil
	})

	if err != nil {
		return nil, err
	}

	return result, nil
}

// CreateBrowserRegistrationFlow creates a browser-based registration flow (returns HTML)
func (c *Client) CreateBrowserRegistrationFlow(ctx context.Context) (*kratos.RegistrationFlow, error) {
	var result *kratos.RegistrationFlow

	err := c.retryWithBackoff(ctx, func() error {
		resp, _, err := c.frontendAPI.FrontendAPI.CreateBrowserRegistrationFlow(ctx).Execute()
		if err != nil {
			return fmt.Errorf("failed to create browser registration flow: %w", err)
		}
		result = resp
		return nil
	})

	if err != nil {
		return nil, err
	}

	return result, nil
}

// CreateBrowserLoginFlow creates a browser-based login flow (returns HTML)
func (c *Client) CreateBrowserLoginFlow(ctx context.Context) (*kratos.LoginFlow, error) {
	var result *kratos.LoginFlow

	err := c.retryWithBackoff(ctx, func() error {
		resp, _, err := c.frontendAPI.FrontendAPI.CreateBrowserLoginFlow(ctx).Execute()
		if err != nil {
			return fmt.Errorf("failed to create browser login flow: %w", err)
		}
		result = resp
		return nil
	})

	if err != nil {
		return nil, err
	}

	return result, nil
}

// UpdateRegistrationFlow submits a registration flow
func (c *Client) UpdateRegistrationFlow(ctx context.Context, flow string, updateRegistrationFlowBody kratos.UpdateRegistrationFlowBody, cookie string) (*kratos.SuccessfulNativeRegistration, error) {
	var result *kratos.SuccessfulNativeRegistration

	err := c.retryWithBackoff(ctx, func() error {
		req := c.frontendAPI.FrontendAPI.UpdateRegistrationFlow(ctx).Flow(flow).UpdateRegistrationFlowBody(updateRegistrationFlowBody)

		if cookie != "" {
			req = req.Cookie(cookie)
		}

		resp, _, err := req.Execute()
		if err != nil {
			return fmt.Errorf("failed to update registration flow: %w", err)
		}
		result = resp
		return nil
	})

	if err != nil {
		return nil, err
	}

	return result, nil
}

// CreateRecoveryFlow creates a new recovery flow
func (c *Client) CreateRecoveryFlow(ctx context.Context) (*kratos.RecoveryFlow, error) {
	var result *kratos.RecoveryFlow

	err := c.retryWithBackoff(ctx, func() error {
		resp, _, err := c.frontendAPI.FrontendAPI.CreateNativeRecoveryFlow(ctx).Execute()
		if err != nil {
			return fmt.Errorf("failed to create recovery flow: %w", err)
		}
		result = resp
		return nil
	})

	if err != nil {
		return nil, err
	}

	return result, nil
}

// UpdateRecoveryFlow submits a recovery flow
func (c *Client) UpdateRecoveryFlow(ctx context.Context, flow string, updateRecoveryFlowBody kratos.UpdateRecoveryFlowBody, cookie string) (*kratos.RecoveryFlow, error) {
	var result *kratos.RecoveryFlow

	err := c.retryWithBackoff(ctx, func() error {
		req := c.frontendAPI.FrontendAPI.UpdateRecoveryFlow(ctx).Flow(flow).UpdateRecoveryFlowBody(updateRecoveryFlowBody)

		if cookie != "" {
			req = req.Cookie(cookie)
		}

		resp, _, err := req.Execute()
		if err != nil {
			return fmt.Errorf("failed to update recovery flow: %w", err)
		}
		result = resp
		return nil
	})

	if err != nil {
		return nil, err
	}

	return result, nil
}

// CreateSettingsFlow creates a new settings flow
func (c *Client) CreateSettingsFlow(ctx context.Context) (*kratos.SettingsFlow, error) {
	var result *kratos.SettingsFlow

	err := c.retryWithBackoff(ctx, func() error {
		resp, _, err := c.frontendAPI.FrontendAPI.CreateBrowserSettingsFlow(ctx).Execute()
		if err != nil {
			return fmt.Errorf("failed to create settings flow: %w", err)
		}
		result = resp
		return nil
	})

	if err != nil {
		return nil, err
	}

	return result, nil
}

// CreateVerificationFlow creates a new verification flow
func (c *Client) CreateVerificationFlow(ctx context.Context) (*kratos.VerificationFlow, error) {
	var result *kratos.VerificationFlow

	err := c.retryWithBackoff(ctx, func() error {
		resp, _, err := c.frontendAPI.FrontendAPI.CreateBrowserVerificationFlow(ctx).Execute()
		if err != nil {
			return fmt.Errorf("failed to create verification flow: %w", err)
		}
		result = resp
		return nil
	})

	if err != nil {
		return nil, err
	}

	return result, nil
}

// UpdateVerificationFlow submits a verification flow with code
func (c *Client) UpdateVerificationFlow(ctx context.Context, flow string, updateVerificationFlowBody kratos.UpdateVerificationFlowBody, cookie string) (*kratos.VerificationFlow, error) {
	var result *kratos.VerificationFlow

	err := c.retryWithBackoff(ctx, func() error {
		req := c.frontendAPI.FrontendAPI.UpdateVerificationFlow(ctx).Flow(flow).UpdateVerificationFlowBody(updateVerificationFlowBody)

		if cookie != "" {
			req = req.Cookie(cookie)
		}

		resp, _, err := req.Execute()
		if err != nil {
			return fmt.Errorf("failed to update verification flow: %w", err)
		}
		result = resp
		return nil
	})

	if err != nil {
		return nil, err
	}

	return result, nil
}

// SubmitVerificationCode submits a verification code
func (c *Client) SubmitVerificationCode(ctx context.Context, flowId string, code string, email string, cookie string) (*kratos.VerificationFlow, error) {
	// Create verification flow body with code method
	codePtr := code
	emailPtr := email
	body := kratos.UpdateVerificationFlowBody{
		UpdateVerificationFlowWithCodeMethod: &kratos.UpdateVerificationFlowWithCodeMethod{
			Method: "code",
			Code:   &codePtr,
			Email:  &emailPtr,
		},
	}

	return c.UpdateVerificationFlow(ctx, flowId, body, cookie)
}

// UpdateSettingsFlow submits a settings flow
func (c *Client) UpdateSettingsFlow(ctx context.Context, flow string, updateSettingsFlowBody kratos.UpdateSettingsFlowBody, cookie string) (*kratos.SettingsFlow, error) {
	var result *kratos.SettingsFlow

	err := c.retryWithBackoff(ctx, func() error {
		req := c.frontendAPI.FrontendAPI.UpdateSettingsFlow(ctx).Flow(flow).UpdateSettingsFlowBody(updateSettingsFlowBody)

		if cookie != "" {
			req = req.Cookie(cookie)
		}

		resp, _, err := req.Execute()
		if err != nil {
			return fmt.Errorf("failed to update settings flow: %w", err)
		}
		result = resp
		return nil
	})

	if err != nil {
		return nil, err
	}

	return result, nil
}

func (c *Client) Logout(ctx context.Context, sessionToken string) error {
	if sessionToken == "" {
		return fmt.Errorf("session token is required for logout")
	}

	slog.Debug("Performing Kratos logout", "hasToken", sessionToken != "")

	body := kratos.PerformNativeLogoutBody{
		SessionToken: sessionToken,
	}

	_, err := c.frontendAPI.FrontendAPI.PerformNativeLogout(ctx).PerformNativeLogoutBody(body).Execute()
	if err != nil {
		return fmt.Errorf("failed to logout from Kratos: %w", err)
	}

	return nil
}

// Whoami returns information about the current session
func (c *Client) Whoami(ctx context.Context, sessionToken, cookie string) (*kratos.Session, error) {
	var result *kratos.Session

	err := c.retryWithBackoff(ctx, func() error {
		req := c.frontendAPI.FrontendAPI.ToSession(ctx)
		if sessionToken != "" {
			req = req.XSessionToken(sessionToken)
		}
		if cookie != "" {
			req = req.Cookie(cookie)
		}

		resp, _, err := req.Execute()
		if err != nil {
			return fmt.Errorf("failed to get session info: %w", err)
		}
		result = resp
		return nil
	})

	if err != nil {
		return nil, err
	}

	return result, nil
}
