package kratos

import (
	"context"
	"os"
	"testing"
	"time"

	kratos "github.com/ory/kratos-client-go"
	"github.com/stretchr/testify/assert"
)

type testError struct {
	msg string
}

func (e *testError) Error() string {
	return e.msg
}

func TestNewClient(t *testing.T) {
	tests := []struct {
		name   string
		config *Config
	}{
		{
			name:   "default config",
			config: nil,
		},
		{
			name: "custom config",
			config: &Config{
				AdminURL:    "http://localhost:4434",
				PublicURL:   "http://localhost:4433",
				Insecure:    true,
				AdminToken:  "test-token",
				HTTPTimeout: 10 * time.Second,
				Retries:     2,
			},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			client, err := NewClient(tt.config)
			assert.NoError(t, err)
			assert.NotNil(t, client)

			if tt.config != nil {
				assert.Equal(t, tt.config.AdminURL, client.config.AdminURL)
				assert.Equal(t, tt.config.PublicURL, client.config.PublicURL)
				assert.Equal(t, tt.config.Insecure, client.config.Insecure)
				assert.Equal(t, tt.config.AdminToken, client.config.AdminToken)
				assert.Equal(t, tt.config.HTTPTimeout, client.config.HTTPTimeout)
				assert.Equal(t, tt.config.Retries, client.config.Retries)
			}
		})
	}
}

func TestGetDefaultConfig(t *testing.T) {
	config := getDefaultConfig()
	assert.NotNil(t, config)
	assert.Equal(t, "http://kratos:4434/admin", config.AdminURL)
	assert.Equal(t, "http://kratos:4433", config.PublicURL)
	assert.Equal(t, 30*time.Second, config.HTTPTimeout)
	assert.Equal(t, 3, config.Retries)
}

func TestIsNonRetryableError(t *testing.T) {
	tests := []struct {
		name     string
		err      error
		expected bool
	}{
		{"nil error", nil, false},
		{"unauthorized error", &testError{"401 unauthorized"}, true},
		{"forbidden error", &testError{"403 forbidden"}, true},
		{"not found error", &testError{"404 not found"}, true},
		{"validation error", &testError{"400 validation failed"}, true},
		{"server error", &testError{"500 internal server error"}, false},
		{"timeout error", &testError{"context deadline exceeded"}, false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			result := isNonRetryableError(tt.err)
			assert.Equal(t, tt.expected, result)
		})
	}
}

func TestContains(t *testing.T) {
	tests := []struct {
		name       string
		s          string
		substrings []string
		expected   bool
	}{
		{"contains unauthorized", "401 unauthorized", []string{"unauthorized", "forbidden"}, true},
		{"contains forbidden", "403 forbidden", []string{"unauthorized", "forbidden"}, true},
		{"contains neither", "200 ok", []string{"unauthorized", "forbidden"}, false},
		{"empty string", "", []string{"unauthorized", "forbidden"}, false},
		{"empty substrings", "401 unauthorized", []string{}, false},
		{"partial match", "401 unauthorized access", []string{"unauthorized"}, true},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			result := contains(tt.s, tt.substrings)
			assert.Equal(t, tt.expected, result)
		})
	}
}

func TestGetAdminContext(t *testing.T) {
	originalToken := os.Getenv("KRATOS_ADMIN_SESSION_TOKEN")
	os.Unsetenv("KRATOS_ADMIN_SESSION_TOKEN")
	defer func() {
		if originalToken != "" {
			os.Setenv("KRATOS_ADMIN_SESSION_TOKEN", originalToken)
		}
	}()

	client := &Client{
		config: &Config{
			AdminToken: "test-token",
		},
	}

	ctx := context.Background()
	adminCtx := client.getAdminContext(ctx)

	apiKeys := adminCtx.Value(kratos.ContextAPIKeys)
	assert.NotNil(t, apiKeys)

	keys := apiKeys.(map[string]kratos.APIKey)
	assert.Equal(t, "test-token", keys["oryAccessToken"].Key)

	client.config.AdminToken = ""
	adminCtx = client.getAdminContext(ctx)
	apiKeys = adminCtx.Value(kratos.ContextAPIKeys)
	assert.Nil(t, apiKeys)
}

func TestRetryWithBackoff(t *testing.T) {
	client := &Client{
		config: &Config{
			Retries: 2,
		},
	}

	t.Run("successful operation", func(t *testing.T) {
		ctx := context.Background()
		calls := 0

		err := client.retryWithBackoff(ctx, func() error {
			calls++
			return nil
		})

		assert.NoError(t, err)
		assert.Equal(t, 1, calls)
	})

	t.Run("retryable error", func(t *testing.T) {
		ctx := context.Background()
		calls := 0

		err := client.retryWithBackoff(ctx, func() error {
			calls++
			if calls < 3 {
				return &testError{"server error"}
			}
			return nil
		})

		assert.NoError(t, err)
		assert.Equal(t, 3, calls)
	})

	t.Run("non-retryable error", func(t *testing.T) {
		ctx := context.Background()
		calls := 0

		err := client.retryWithBackoff(ctx, func() error {
			calls++
			return &testError{"401 unauthorized"}
		})

		assert.Error(t, err)
		assert.Equal(t, 1, calls)
	})

	t.Run("context cancelled", func(t *testing.T) {
		ctx, cancel := context.WithCancel(context.Background())
		cancel()

		err := client.retryWithBackoff(ctx, func() error {
			return &testError{"server error"}
		})

		assert.Error(t, err)
		assert.Contains(t, err.Error(), "context canceled")
	})
}

func TestAdminAPIMethods(t *testing.T) {
	client, err := NewClient(&Config{
		AdminURL:    "http://localhost:4434",
		PublicURL:   "http://localhost:4433",
		Insecure:    true,
		AdminToken:  "test-token",
		Retries:     1,
		HTTPTimeout: 5 * time.Second,
	})
	if err != nil {
		t.Fatalf("Failed to create client: %v", err)
	}

	ctx := context.Background()

	t.Run("CreateIdentity", func(t *testing.T) {
		_, err := client.CreateIdentity(ctx, nil)
		assert.Error(t, err)
		assert.Contains(t, err.Error(), "cannot be nil")
	})

	t.Run("GetIdentity", func(t *testing.T) {
		_, err := client.GetIdentity(ctx, "")
		assert.Error(t, err)
		assert.Contains(t, err.Error(), "id cannot be empty")
	})

	t.Run("UpdateIdentity", func(t *testing.T) {
		updateBody := kratos.NewUpdateIdentityBody("default", "active", map[string]interface{}{"email": "updated@example.com"})

		_, err := client.UpdateIdentity(ctx, "", updateBody)
		assert.Error(t, err)
		assert.Contains(t, err.Error(), "id cannot be empty")
	})

	t.Run("DeleteIdentity", func(t *testing.T) {
		err := client.DeleteIdentity(ctx, "")
		assert.Error(t, err)
		assert.Contains(t, err.Error(), "id cannot be empty")
	})

	t.Run("ListIdentities", func(t *testing.T) {
		identities, err := client.ListIdentities(ctx, 10, 1)
		assert.NoError(t, err)
		assert.NotNil(t, identities)
	})
}

func TestFrontendAPIMethods(t *testing.T) {
	client, err := NewClient(&Config{
		AdminURL:    "http://localhost:4434",
		PublicURL:   "http://localhost:4433",
		Insecure:    true,
		Retries:     1,
		HTTPTimeout: 5 * time.Second,
	})
	if err != nil {
		t.Fatalf("Failed to create client: %v", err)
	}

	ctx := context.Background()

	t.Run("CreateLoginFlow", func(t *testing.T) {
		flow, err := client.CreateLoginFlow(ctx)
		assert.NoError(t, err)
		assert.NotNil(t, flow)
	})

	t.Run("UpdateLoginFlow", func(t *testing.T) {
		updateBody := kratos.UpdateLoginFlowBody{
			UpdateLoginFlowWithPasswordMethod: kratos.NewUpdateLoginFlowWithPasswordMethod("csrf-token", "password", ""),
		}

		_, err := client.UpdateLoginFlow(ctx, "flow-id", updateBody, "cookie")
		assert.Error(t, err)
		assert.Contains(t, err.Error(), "failed to update login flow")
	})

	t.Run("CreateRegistrationFlow", func(t *testing.T) {
		flow, err := client.CreateRegistrationFlow(ctx)
		assert.NoError(t, err)
		assert.NotNil(t, flow)
	})

	t.Run("UpdateRegistrationFlow", func(t *testing.T) {
		updateBody := kratos.UpdateRegistrationFlowBody{
			UpdateRegistrationFlowWithPasswordMethod: kratos.NewUpdateRegistrationFlowWithPasswordMethod("csrf-token", "password", map[string]interface{}{}),
		}

		_, err := client.UpdateRegistrationFlow(ctx, "flow-id", updateBody, "cookie")
		assert.Error(t, err)
		assert.Contains(t, err.Error(), "failed to update registration flow")
	})

	t.Run("CreateRecoveryFlow", func(t *testing.T) {
		_, err := client.CreateRecoveryFlow(ctx)
		assert.Error(t, err)
		assert.Contains(t, err.Error(), "failed to create recovery flow")
	})

	t.Run("UpdateRecoveryFlow", func(t *testing.T) {
		updateBody := kratos.UpdateRecoveryFlowBody{
			UpdateRecoveryFlowWithCodeMethod: kratos.NewUpdateRecoveryFlowWithCodeMethod("csrf-token"),
		}

		_, err := client.UpdateRecoveryFlow(ctx, "flow-id", updateBody, "cookie")
		assert.Error(t, err)
		assert.Contains(t, err.Error(), "failed to update recovery flow")
	})

	t.Run("CreateSettingsFlow", func(t *testing.T) {
		_, err := client.CreateSettingsFlow(ctx)
		assert.Error(t, err)
		assert.Contains(t, err.Error(), "failed to create settings flow")
	})

	t.Run("UpdateSettingsFlow", func(t *testing.T) {
		updateBody := kratos.UpdateSettingsFlowBody{
			UpdateSettingsFlowWithPasswordMethod: kratos.NewUpdateSettingsFlowWithPasswordMethod("csrf-token", "password"),
		}

		_, err := client.UpdateSettingsFlow(ctx, "flow-id", updateBody, "cookie")
		assert.Error(t, err)
		assert.Contains(t, err.Error(), "failed to update settings flow")
	})

	t.Run("Logout", func(t *testing.T) {
		err := client.Logout(ctx, "")
		assert.Error(t, err)
		assert.Contains(t, err.Error(), "session token is required for logout")
	})

	t.Run("Whoami", func(t *testing.T) {
		_, err := client.Whoami(ctx, "session-token", "cookie")
		assert.Error(t, err)
		assert.Contains(t, err.Error(), "failed to get session info")
	})
}

func BenchmarkIsNonRetryableError(b *testing.B) {
	err := &testError{"401 unauthorized"}
	for i := 0; i < b.N; i++ {
		isNonRetryableError(err)
	}
}

func BenchmarkContains(b *testing.B) {
	s := "401 unauthorized access denied"
	substrings := []string{"unauthorized", "forbidden", "not found"}
	for i := 0; i < b.N; i++ {
		contains(s, substrings)
	}
}

func TestIntegrationMarker(t *testing.T) {
	t.Skip("Integration tests require a running Kratos instance")
}
