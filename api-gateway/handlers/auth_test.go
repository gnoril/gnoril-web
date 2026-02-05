package handlers

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"

	"github.com/go-chi/chi/v5"
	kratosClient "github.com/ory/kratos-client-go"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/mock"
)

// MockKratosClient is a mock implementation of the Kratos client interface
type MockKratosClient struct {
	mock.Mock
}

func (m *MockKratosClient) CreateLoginFlow(ctx context.Context) (*kratosClient.LoginFlow, error) {
	args := m.Called(ctx)
	if args.Get(0) == nil {
		return nil, args.Error(1)
	}
	return args.Get(0).(*kratosClient.LoginFlow), args.Error(1)
}

func (m *MockKratosClient) CreateBrowserLoginFlow(ctx context.Context) (*kratosClient.LoginFlow, error) {
	args := m.Called(ctx)
	if args.Get(0) == nil {
		return nil, args.Error(1)
	}
	return args.Get(0).(*kratosClient.LoginFlow), args.Error(1)
}

func (m *MockKratosClient) CreateBrowserRegistrationFlow(ctx context.Context) (*kratosClient.RegistrationFlow, error) {
	args := m.Called(ctx)
	if args.Get(0) == nil {
		return nil, args.Error(1)
	}
	return args.Get(0).(*kratosClient.RegistrationFlow), args.Error(1)
}

func (m *MockKratosClient) CreateRegistrationFlow(ctx context.Context) (*kratosClient.RegistrationFlow, error) {
	args := m.Called(ctx)
	if args.Get(0) == nil {
		return nil, args.Error(1)
	}
	return args.Get(0).(*kratosClient.RegistrationFlow), args.Error(1)
}

func (m *MockKratosClient) CreateRecoveryFlow(ctx context.Context) (*kratosClient.RecoveryFlow, error) {
	args := m.Called(ctx)
	if args.Get(0) == nil {
		return nil, args.Error(1)
	}
	return args.Get(0).(*kratosClient.RecoveryFlow), args.Error(1)
}

func (m *MockKratosClient) CreateSettingsFlow(ctx context.Context) (*kratosClient.SettingsFlow, error) {
	args := m.Called(ctx)
	if args.Get(0) == nil {
		return nil, args.Error(1)
	}
	return args.Get(0).(*kratosClient.SettingsFlow), args.Error(1)
}

func (m *MockKratosClient) CreateVerificationFlow(ctx context.Context) (*kratosClient.VerificationFlow, error) {
	args := m.Called(ctx)
	if args.Get(0) == nil {
		return nil, args.Error(1)
	}
	return args.Get(0).(*kratosClient.VerificationFlow), args.Error(1)
}

func (m *MockKratosClient) UpdateLoginFlow(ctx context.Context, flow string, updateLoginFlowBody kratosClient.UpdateLoginFlowBody, cookie string) (*kratosClient.SuccessfulNativeLogin, error) {
	args := m.Called(ctx, flow, updateLoginFlowBody, cookie)
	if args.Get(0) == nil {
		return nil, args.Error(1)
	}
	return args.Get(0).(*kratosClient.SuccessfulNativeLogin), args.Error(1)
}

func (m *MockKratosClient) UpdateRegistrationFlow(ctx context.Context, flow string, updateRegistrationFlowBody kratosClient.UpdateRegistrationFlowBody, cookie string) (*kratosClient.SuccessfulNativeRegistration, error) {
	args := m.Called(ctx, flow, updateRegistrationFlowBody, cookie)
	if args.Get(0) == nil {
		return nil, args.Error(1)
	}
	return args.Get(0).(*kratosClient.SuccessfulNativeRegistration), args.Error(1)
}

func (m *MockKratosClient) UpdateRecoveryFlow(ctx context.Context, flow string, updateRecoveryFlowBody kratosClient.UpdateRecoveryFlowBody, cookie string) (*kratosClient.RecoveryFlow, error) {
	args := m.Called(ctx, flow, updateRecoveryFlowBody, cookie)
	if args.Get(0) == nil {
		return nil, args.Error(1)
	}
	return args.Get(0).(*kratosClient.RecoveryFlow), args.Error(1)
}

func (m *MockKratosClient) UpdateSettingsFlow(ctx context.Context, flow string, updateSettingsFlowBody kratosClient.UpdateSettingsFlowBody, cookie string) (*kratosClient.SettingsFlow, error) {
	args := m.Called(ctx, flow, updateSettingsFlowBody, cookie)
	if args.Get(0) == nil {
		return nil, args.Error(1)
	}
	return args.Get(0).(*kratosClient.SettingsFlow), args.Error(1)
}

func (m *MockKratosClient) UpdateVerificationFlow(ctx context.Context, flow string, updateVerificationFlowBody kratosClient.UpdateVerificationFlowBody, cookie string) (*kratosClient.VerificationFlow, error) {
	args := m.Called(ctx, flow, updateVerificationFlowBody, cookie)
	if args.Get(0) == nil {
		return nil, args.Error(1)
	}
	return args.Get(0).(*kratosClient.VerificationFlow), args.Error(1)
}

func (m *MockKratosClient) Whoami(ctx context.Context, sessionToken, cookie string) (*kratosClient.Session, error) {
	args := m.Called(ctx, sessionToken, cookie)
	if args.Get(0) == nil {
		return nil, args.Error(1)
	}
	return args.Get(0).(*kratosClient.Session), args.Error(1)
}

func (m *MockKratosClient) Logout(ctx context.Context, sessionToken string) error {
	args := m.Called(ctx, sessionToken)
	return args.Error(0)
}

// Test setup helper
func setupTestAuthHandler(mockClient *MockKratosClient) *AuthHandler {
	return &AuthHandler{
		kratosClient:       mockClient,
		PublicURL:          "http://localhost:4433",
		PostLogoutRedirect: "http://localhost:5173",
		FrontendURL:        "http://localhost:5173",
	}
}

func TestNewAuthHandler(t *testing.T) {
	// Set test environment variables
	os.Setenv("KRATOS_PUBLIC_URL", "http://test:4433")
	os.Setenv("FRONTEND_URL", "http://test:5173")
	defer func() {
		os.Unsetenv("KRATOS_PUBLIC_URL")
		os.Unsetenv("FRONTEND_URL")
	}()

	// Test successful creation
	handler, err := NewAuthHandler()
	assert.NoError(t, err)
	assert.NotNil(t, handler)
	assert.Equal(t, "http://test:4433", handler.PublicURL)
	assert.Equal(t, "http://test:5173", handler.PostLogoutRedirect)
	assert.Equal(t, "http://test:5173", handler.FrontendURL)
}

func TestNewAuthHandler_DefaultValues(t *testing.T) {
	// Clear environment variables
	os.Unsetenv("KRATOS_PUBLIC_URL")
	os.Unsetenv("FRONTEND_URL")

	handler, err := NewAuthHandler()
	assert.NoError(t, err)
	assert.NotNil(t, handler)
	assert.Equal(t, "http://localhost:4433", handler.PublicURL)   // default value
	assert.Equal(t, "http://localhost:5173", handler.FrontendURL) // default value
}

func TestLogin_Success(t *testing.T) {
	mockClient := new(MockKratosClient)
	handler := setupTestAuthHandler(mockClient)

	// Mock successful login flow creation
	loginFlow := &kratosClient.LoginFlow{
		Ui: kratosClient.UiContainer{
			Action: "http://localhost:4433/self-service/login/browser?flow=test-flow-id",
		},
	}
	mockClient.On("CreateLoginFlow", mock.Anything).Return(loginFlow, nil)

	req := httptest.NewRequest("GET", "/login", nil)
	rr := httptest.NewRecorder()

	handler.Login(rr, req)

	assert.Equal(t, http.StatusFound, rr.Code)
	assert.Equal(t, "http://localhost:4433/self-service/login/browser?flow=test-flow-id", rr.Header().Get("Location"))
	mockClient.AssertExpectations(t)
}

func TestLogin_Error(t *testing.T) {
	mockClient := new(MockKratosClient)
	handler := setupTestAuthHandler(mockClient)

	// Mock error in login flow creation
	mockClient.On("CreateLoginFlow", mock.Anything).Return(nil, assert.AnError)

	req := httptest.NewRequest("GET", "/login", nil)
	rr := httptest.NewRecorder()

	handler.Login(rr, req)

	assert.Equal(t, http.StatusInternalServerError, rr.Code)
	assert.Contains(t, rr.Body.String(), "Failed to create login flow")
	mockClient.AssertExpectations(t)
}

func TestRegister_Success(t *testing.T) {
	mockClient := new(MockKratosClient)
	handler := setupTestAuthHandler(mockClient)

	// Mock successful registration flow creation
	regFlow := &kratosClient.RegistrationFlow{
		Ui: kratosClient.UiContainer{
			Action: "http://localhost:4433/self-service/registration/browser?flow=test-reg-id",
		},
	}
	mockClient.On("CreateRegistrationFlow", mock.Anything).Return(regFlow, nil)

	req := httptest.NewRequest("GET", "/register", nil)
	rr := httptest.NewRecorder()

	handler.Register(rr, req)

	assert.Equal(t, http.StatusFound, rr.Code)
	assert.Equal(t, "http://localhost:4433/self-service/registration/browser?flow=test-reg-id", rr.Header().Get("Location"))
	mockClient.AssertExpectations(t)
}

func TestRegister_Error(t *testing.T) {
	mockClient := new(MockKratosClient)
	handler := setupTestAuthHandler(mockClient)

	// Mock error in registration flow creation
	mockClient.On("CreateRegistrationFlow", mock.Anything).Return(nil, assert.AnError)

	req := httptest.NewRequest("GET", "/register", nil)
	rr := httptest.NewRecorder()

	handler.Register(rr, req)

	assert.Equal(t, http.StatusInternalServerError, rr.Code)
	assert.Contains(t, rr.Body.String(), "Failed to create registration flow")
	mockClient.AssertExpectations(t)
}

func TestCallback_Success(t *testing.T) {
	mockClient := new(MockKratosClient)
	handler := setupTestAuthHandler(mockClient)

	req := httptest.NewRequest("GET", "/callback", nil)
	rr := httptest.NewRecorder()

	handler.Callback(rr, req)

	assert.Equal(t, http.StatusFound, rr.Code)
	assert.Equal(t, "http://localhost:5173/dashboard", rr.Header().Get("Location"))
}

func TestCallback_Error(t *testing.T) {
	mockClient := new(MockKratosClient)
	handler := setupTestAuthHandler(mockClient)

	// Test with error in query params
	req := httptest.NewRequest("GET", "/callback?error=access_denied&error_description=User%20denied%20access", nil)
	rr := httptest.NewRecorder()

	handler.Callback(rr, req)

	assert.Equal(t, http.StatusBadRequest, rr.Code)
	assert.Contains(t, rr.Body.String(), "Kratos error: access_denied - User denied access")
}

func TestMe_Success(t *testing.T) {
	mockClient := new(MockKratosClient)
	handler := setupTestAuthHandler(mockClient)

	// Mock successful session validation
	session := &kratosClient.Session{
		Id: "test-session-id",
		Identity: &kratosClient.Identity{
			Id: "test-user-id",
			Traits: map[string]interface{}{
				"email": "test@example.com",
				"name":  "Test User",
			},
		},
	}
	mockClient.On("Whoami", mock.Anything, "", "test-session-token").Return(session, nil)

	// Create request with session cookie
	req := httptest.NewRequest("GET", "/me", nil)
	req.AddCookie(&http.Cookie{Name: SessionCookieName, Value: "test-session-token"})
	rr := httptest.NewRecorder()

	handler.Me(rr, req)

	assert.Equal(t, http.StatusOK, rr.Code)
	assert.Equal(t, "application/json", rr.Header().Get("Content-Type"))

	var response map[string]interface{}
	err := json.Unmarshal(rr.Body.Bytes(), &response)
	assert.NoError(t, err)
	assert.Equal(t, "test-user-id", response["id"])
	assert.Equal(t, "test@example.com", response["email"])
	assert.Equal(t, "Test User", response["name"])
	assert.Equal(t, "test@example.com", response["username"]) // email used as username

	mockClient.AssertExpectations(t)
}

func TestMe_NoSession(t *testing.T) {
	mockClient := new(MockKratosClient)
	handler := setupTestAuthHandler(mockClient)

	req := httptest.NewRequest("GET", "/me", nil)
	rr := httptest.NewRecorder()

	handler.Me(rr, req)

	assert.Equal(t, http.StatusUnauthorized, rr.Code)
	assert.Contains(t, rr.Body.String(), "No session found")
}

func TestMe_InvalidSession(t *testing.T) {
	mockClient := new(MockKratosClient)
	handler := setupTestAuthHandler(mockClient)

	// Mock session validation error
	mockClient.On("Whoami", mock.Anything, "", "invalid-token").Return(nil, assert.AnError)

	req := httptest.NewRequest("GET", "/me", nil)
	req.AddCookie(&http.Cookie{Name: SessionCookieName, Value: "invalid-token"})
	rr := httptest.NewRecorder()

	handler.Me(rr, req)

	assert.Equal(t, http.StatusUnauthorized, rr.Code)
	assert.Contains(t, rr.Body.String(), "Invalid session")

	mockClient.AssertExpectations(t)
}

func TestLogout_WithSession(t *testing.T) {
	mockClient := new(MockKratosClient)
	handler := setupTestAuthHandler(mockClient)

	// Mock successful logout
	mockClient.On("Logout", mock.Anything, "test-session-token").Return(nil)

	req := httptest.NewRequest("GET", "/logout", nil)
	req.AddCookie(&http.Cookie{Name: SessionCookieName, Value: "test-session-token"})
	rr := httptest.NewRecorder()

	handler.Logout(rr, req)

	assert.Equal(t, http.StatusFound, rr.Code)
	assert.Equal(t, "http://localhost:5173", rr.Header().Get("Location"))

	// Check that cookies are cleared
	cookies := rr.Result().Cookies()
	sessionCookieCleared := false
	refreshCookieCleared := false

	for _, cookie := range cookies {
		if cookie.Name == SessionCookieName && cookie.MaxAge < 0 {
			sessionCookieCleared = true
		}
		if cookie.Name == RefreshCookieName && cookie.MaxAge < 0 {
			refreshCookieCleared = true
		}
	}

	assert.True(t, sessionCookieCleared, "Session cookie should be cleared")
	assert.True(t, refreshCookieCleared, "Refresh cookie should be cleared")

	mockClient.AssertExpectations(t)
}

func TestLogout_WithoutSession(t *testing.T) {
	mockClient := new(MockKratosClient)
	handler := setupTestAuthHandler(mockClient)

	req := httptest.NewRequest("GET", "/logout", nil)
	rr := httptest.NewRecorder()

	handler.Logout(rr, req)

	assert.Equal(t, http.StatusFound, rr.Code)
	assert.Equal(t, "http://localhost:5173", rr.Header().Get("Location"))

	// Mock client should not be called when no session exists
	mockClient.AssertNotCalled(t, "Logout")
}

func TestLogout_Error(t *testing.T) {
	mockClient := new(MockKratosClient)
	handler := setupTestAuthHandler(mockClient)

	// Mock logout error (should not prevent redirect)
	mockClient.On("Logout", mock.Anything, "test-session-token").Return(assert.AnError)

	req := httptest.NewRequest("GET", "/logout", nil)
	req.AddCookie(&http.Cookie{Name: SessionCookieName, Value: "test-session-token"})
	rr := httptest.NewRecorder()

	handler.Logout(rr, req)

	// Should still redirect even if logout fails
	assert.Equal(t, http.StatusFound, rr.Code)
	assert.Equal(t, "http://localhost:5173", rr.Header().Get("Location"))

	mockClient.AssertExpectations(t)
}

func TestRegisterRoutes(t *testing.T) {
	mockClient := new(MockKratosClient)
	handler := setupTestAuthHandler(mockClient)
	router := chi.NewRouter()

	// Mock calls for routes
	loginFlow := &kratosClient.LoginFlow{
		Ui: kratosClient.UiContainer{
			Action: "http://localhost:4433/self-service/login/browser?flow=test-flow-id",
		},
	}
	regFlow := &kratosClient.RegistrationFlow{
		Ui: kratosClient.UiContainer{
			Action: "http://localhost:4433/self-service/registration/browser?flow=test-reg-id",
		},
	}
	mockClient.On("CreateLoginFlow", mock.Anything).Return(loginFlow, nil)
	mockClient.On("CreateRegistrationFlow", mock.Anything).Return(regFlow, nil)

	handler.RegisterRoutes(router)

	// Test that routes are registered
	req1 := httptest.NewRequest("GET", "/login", nil)
	req2 := httptest.NewRequest("GET", "/register", nil)
	req3 := httptest.NewRequest("GET", "/callback", nil)
	req4 := httptest.NewRequest("GET", "/logout", nil)

	rr1 := httptest.NewRecorder()
	rr2 := httptest.NewRecorder()
	rr3 := httptest.NewRecorder()
	rr4 := httptest.NewRecorder()

	router.ServeHTTP(rr1, req1)
	router.ServeHTTP(rr2, req2)
	router.ServeHTTP(rr3, req3)
	router.ServeHTTP(rr4, req4)

	// All should respond (even if with errors) to prove routes exist
	// Specific functionality is tested in individual handler tests
	assert.NotEqual(t, http.StatusNotFound, rr1.Code)
	assert.NotEqual(t, http.StatusNotFound, rr2.Code)
	assert.NotEqual(t, http.StatusNotFound, rr3.Code)
	assert.NotEqual(t, http.StatusNotFound, rr4.Code)
}

func TestRegisterUserRoutes(t *testing.T) {
	mockClient := new(MockKratosClient)
	handler := setupTestAuthHandler(mockClient)
	router := chi.NewRouter()

	// Mock Whoami call for /me route
	session := &kratosClient.Session{
		Id: "test-session-id",
		Identity: &kratosClient.Identity{
			Id: "test-user-id",
			Traits: map[string]interface{}{
				"email": "test@example.com",
				"name":  "Test User",
			},
		},
	}
	mockClient.On("Whoami", mock.Anything, "", "").Return(session, nil)

	handler.RegisterUserRoutes(router)

	// Test that /me route is registered
	req := httptest.NewRequest("GET", "/me", nil)
	rr := httptest.NewRecorder()

	router.ServeHTTP(rr, req)

	// Should not be 404 to prove route exists (will be 401 due to no session)
	assert.NotEqual(t, http.StatusNotFound, rr.Code)
}

// Test backward compatibility - ensure response formats match the original API
func TestBackwardCompatibility_UserInfoResponse(t *testing.T) {
	mockClient := new(MockKratosClient)
	handler := setupTestAuthHandler(mockClient)

	// Mock session with user data
	session := &kratosClient.Session{
		Id: "test-session-id",
		Identity: &kratosClient.Identity{
			Id: "test-user-id",
			Traits: map[string]interface{}{
				"email": "user@example.com",
				"name":  "John Doe",
			},
		},
	}
	mockClient.On("Whoami", mock.Anything, "", "test-token").Return(session, nil)

	req := httptest.NewRequest("GET", "/me", nil)
	req.AddCookie(&http.Cookie{Name: SessionCookieName, Value: "test-token"})
	rr := httptest.NewRecorder()

	handler.Me(rr, req)

	assert.Equal(t, http.StatusOK, rr.Code)

	var response map[string]interface{}
	err := json.Unmarshal(rr.Body.Bytes(), &response)
	assert.NoError(t, err)

	// Verify expected fields exist (maintaining backward compatibility)
	assert.Contains(t, response, "id")
	assert.Contains(t, response, "username")
	assert.Contains(t, response, "email")
	assert.Contains(t, response, "name")
	assert.Contains(t, response, "picture")

	// Verify values
	assert.Equal(t, "test-user-id", response["id"])
	assert.Equal(t, "user@example.com", response["email"])
	assert.Equal(t, "John Doe", response["name"])
	assert.Equal(t, "user@example.com", response["username"]) // email as username
	assert.Equal(t, "", response["picture"])                  // empty for now
}
