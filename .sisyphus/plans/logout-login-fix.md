# Work Plan: Fix Logout/Login Session Issues

## TL;DR

Fix session management bugs where user cannot log in after logout. Root cause: `logout()` function doesn't clear user state from Zustand store, causing stale user data to persist.

**Deliverables:**
- `kratosAuthStore.ts`: Fixed logout() with user state clearing
- `auth_test.go`: Updated mock to match new interface
- `client_test.go`: Updated test calls to match new interface

**Estimated Effort:** Short
**Critical Path:** Fix kratosAuthStore.ts → Update auth_test.go → Update client_test.go

---

## Context

### Original Problem
User logs in → Dashboard shows → User logs out → User redirected to /login → User enters credentials and submits → Stuck on login page (no redirect to dashboard)

### Root Causes Identified

1. **Missing User State Clearing** (`kratosAuthStore.ts:logout()`):
   - The `logout()` function sets `sessionStorage` flags but does NOT call `set({ user: null, ... })`
   - Old user object remains in Zustand store memory
   - On subsequent login, `user !== null` so auth checks are skipped

2. **Race Condition in checkAuth()**:
   - Logout sets `isInitialized: true` to skip checkAuth during navigation
   - After successful login, LoginPage condition `!isInitialized || (isRecentLogin && !user)` evaluates to false
   - Result: checkAuth() never re-runs to validate new session

3. **Kratos Continuity Cookie** (already fixed in api-gateway):
   - `ory_kratos_continuity` cookie was not being cleared on logout
   - Fixed by adding cookie clearing in `handlers/auth.go:Logout()`

---

## Work Objectives

### Core Objective
Ensure users can successfully log in after logging out by properly clearing auth state and re-validating sessions.

### Concrete Deliverables
- [ ] File: `app-layer/src/stores/kratosAuthStore.ts`
  - Add user state clearing in `logout()` function
  - Ensure `checkAuth()` always runs when user is null
- [ ] File: `api-gateway/handlers/auth_test.go`
  - Update `MockKratosClient.Logout` signature to match `KratosClientInterface`
- [ ] File: `api-gateway/internal/auth/kratos/client_test.go`
  - Update `client.Logout()` call to include sessionToken parameter

### Definition of Done
- [ ] User logs out → redirected to /login
- [ ] User logs in with credentials → redirected to dashboard
- [ ] User data displays correctly on dashboard
- [ ] Console shows no auth errors
- [ ] All tests pass

### Must Have
- Functional logout → login flow
- No stale user data after logout
- Proper session validation after login

### Must NOT Have
- User stuck on login page after credentials submitted
- Stale user data from previous session
- Console errors related to auth

---

## Verification Strategy

### Test Commands
```bash
# Run backend tests
cd api-gateway && go test ./... -v

# Build frontend
cd app-layer && npm run build
```

### Manual Testing Steps
1. Open browser DevTools → Application → Cookies
2. Clear all `ory_*` cookies
3. Navigate to http://localhost:8091/login
4. Enter credentials and login
5. Verify: Dashboard loads, user data displays
6. Click logout button
7. Verify: Redirected to /login, no user data
8. Enter credentials and login again
9. Verify: Dashboard loads, user data displays

### Acceptance Criteria
- [ ] Login form submits successfully (network returns 200)
- [ ] Browser receives `ory_kratos_session` cookie
- [ ] `/users/me` endpoint returns 200 with user data
- [ ] Dashboard page renders with user information
- [ ] Console shows no auth errors (401 responses)

---

## Execution Strategy

### Sequential Tasks (no parallelization needed - all small fixes)

### Task 1: Fix logout() in kratosAuthStore.ts
**File:** `app-layer/src/stores/kratosAuthStore.ts`

**What to do:**
1. Add `set({ user: null, isLoading: false, isInitialized: false, authCheckPromise: null })` to `logout()` function

**Current code (lines ~204-230):**
```go
logout: async () => {
    const { logoutUrl } = get();

    // Mark that we're logging out - prevents race conditions with checkAuth
    sessionStorage.setItem('gnoril_logout_intent', 'true');

    // Clear any stored session data (browser will handle HttpOnly cookies automatically)
    sessionStorage.removeItem('gnoril_switch_user_intent');

    try {
        // Call logout endpoint
        await fetch(logoutUrl, {
            method: 'POST',
            credentials: 'include',
        });
    } catch (error) {
        console.error('Logout endpoint call failed:', error);
    }

    // Use replace to do a hard navigation that stops all React rendering
    window.location.replace('/login');
},
```

**Expected code:**
```javascript
logout: async () => {
    const { logoutUrl } = get();

    // Mark that we're logging out - prevents race conditions with checkAuth
    sessionStorage.setItem('gnoril_logout_intent', 'true');

    // Clear user state IMMEDIATELY - critical for preventing stale user data
    set({ user: null, isLoading: false, isInitialized: false, authCheckPromise: null });

    // Clear any stored session data (browser will handle HttpOnly cookies automatically)
    sessionStorage.removeItem('gnoril_switch_user_intent');

    try {
        // Call logout endpoint
        await fetch(logoutUrl, {
            method: 'POST',
            credentials: 'include',
        });
    } catch (error) {
        console.error('Logout endpoint call failed:', error);
    }

    // Use replace to do a hard navigation that stops all React rendering
    window.location.replace('/login');
},
```

**References:**
- Pattern: Similar to `switchUser()` function in same file which correctly clears user state

**Test Verification:**
```bash
# Build frontend
cd app-layer && npm run build

# Verify no TypeScript errors
npm run lint
```

---

### Task 2: Fix auth_test.go MockKratosClient interface
**File:** `api-gateway/handlers/auth_test.go`

**What to do:**
Update `MockKratosClient.Logout` method signature to match `KratosClientInterface.Logout(ctx context.Context, sessionToken string) error`

**Current code (line ~134):**
```go
type MockKratosClient struct {
    // ... other methods
    Logout func(ctx context.Context) error
}

// Usage in test:
mockClient := &MockKratosClient{
    Logout: func(ctx context.Context) error {
        return nil
    },
}
```

**Expected code:**
```go
type MockKratosClient struct {
    // ... other methods
    Logout func(ctx context.Context, sessionToken string) error
}

// Usage in test:
mockClient := &MockKratosClient{
    Logout: func(ctx context.Context, sessionToken string) error {
        return nil
    },
}
```

**References:**
- `api-gateway/handlers/auth.go:33` - `KratosClientInterface.Logout(ctx context.Context, sessionToken string) error`

**Test Verification:**
```bash
cd api-gateway && go test ./handlers/... -v -run TestLogout
```

---

### Task 3: Fix client_test.go Logout call
**File:** `api-gateway/internal/auth/kratos/client_test.go`

**What to do:**
Update `client.Logout()` call to include sessionToken parameter

**Current code (line ~335):**
```go
err := client.Logout(ctx)
```

**Expected code:**
```go
err := client.Logout(ctx, "test-session-token")
```

**References:**
- `api-gateway/internal/auth/kratos/client.go:632-640` - Logout function signature: `func (c *Client) Logout(ctx context.Context, sessionToken string) error`

**Test Verification:**
```bash
cd api-gateway && go test ./internal/auth/kratos/... -v
```

---

## Commit Strategy

| After Task | Message | Files | Verification |
|------------|---------|-------|--------------|
| 1 | `fix(auth): clear user state on logout to prevent stale session data` | `kratosAuthStore.ts` | `npm run build` |
| 2 | `fix(auth): update MockKratosClient.Logout interface` | `auth_test.go` | `go test ./handlers/...` |
| 3 | `fix(auth): pass sessionToken to client.Logout` | `client_test.go` | `go test ./internal/auth/kratos/...` |

---

## Success Criteria

### Verification Commands
```bash
# Backend tests
cd api-gateway && go test ./... -v

# Frontend build
cd app-layer && npm run build
```

### Final Checklist
- [ ] All "Must Have" items implemented
- [ ] No stale user data after logout
- [ ] User can log in immediately after logging out
- [ ] All tests pass
- [ ] Frontend builds without errors
