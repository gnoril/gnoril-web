# Draft: Fix Logout/Login Session Issues

## Problem Statement
After logging out and attempting to log in again, the user cannot log in - the session persists and the user is stuck on the login page.

## Root Causes Identified

### 1. Missing User State Clearing in Logout
In `app-layer/src/stores/kratosAuthStore.ts`, the `logout()` function does NOT clear the user state:
```javascript
// Current code - MISSING:
set({ user: null, isLoading: false, isInitialized: false, authCheckPromise: null });
```

This means after logout, the old `user` object remains in the Zustand store.

### 2. CheckAuth Race Condition
After logout sets `isInitialized: true` to skip checkAuth, login succeeds but checkAuth doesn't re-run because:
- `user` is still non-null (from bug #1)
- `isInitialized` is true
- LoginPage condition `!isInitialized || (isRecentLogin && !user)` evaluates to false

### 3. Kratos Continuity Cookie
The `ory_kratos_continuity` cookie was not being cleared on logout (FIXED in api-gateway handlers/auth.go)

### 4. Cookie Domain Issues
Kratos sets cookies with `domain: localhost` but the API gateway runs on port 8085, which may cause cookie sharing issues.

## Files Affected
- `app-layer/src/stores/kratosAuthStore.ts` - logout() function needs user state clearing
- `app-layer/src/components/auth/LoginForm.tsx` - checkAuth() called after successful login
- `app-layer/src/pages/LoginPage.tsx` - auth check logic
- `api-gateway/handlers/auth.go` - Logout handler clears continuity cookie (already fixed)
- `api-gateway/internal/auth/kratos/client.go` - Logout method (already simplified)

## Test Scenario
1. User logs in successfully → Dashboard shows
2. User clicks logout → Redirected to /login
3. User enters credentials and submits login form
4. Expected: Dashboard loads with user data
5. Actual: Stuck on login page (no redirect)

## Proposed Fixes
1. Add user state clearing in logout() function
2. Ensure checkAuth() always runs when user is null
3. Add proper cookie clearing for all auth-related cookies
4. Force auth re-validation after successful login
