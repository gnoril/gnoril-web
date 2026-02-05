# Work Plan: Fix Kratos Cookie Auth (Docker)

## TL;DR

> **Quick Summary**: Fix Kratos session cookie configuration so the browser sends the cookie to the frontend and API, allowing `/api/users/me` to return 200 and unlock `/dashboard`.
>
> **Root Cause**: Kratos PUBLIC container issues cookies with attributes incompatible with `http://localhost` SPA flows.
>
> **Scope**: Infrastructure / configuration only (NO frontend code changes).
>
> **Estimated Effort**: 10–15 minutes

---

## Root Cause Analysis

### Observed Behavior
- Kratos session is **active** (confirmed via session JSON)
- Browser login succeeds
- Frontend calls `/api/users/me` → **401 Unauthorized**
- `ProtectedRoute` redirects to `/login`

### Why This Happens
Modern browsers will **silently drop cookies** unless all of the following are true:

- `domain` matches the page (`localhost`)
- `same_site = None` for SPA redirects
- `secure = false` for HTTP (localhost)

Kratos PUBLIC container currently violates one or more of these rules.

---

## Work Objectives

### Core Objective
Ensure Kratos session cookies are sent from browser → API so auth state is visible to frontend.

### Concrete Deliverables
- [x] Update Kratos PUBLIC cookie configuration (session cookie settings fixed)
- [x] Restart Kratos containers (both healthy)
- [ ] Verify cookie attributes in browser (USER PENDING)
- [ ] Verify `/api/users/me` returns 200 (USER PENDING)
- [ ] Confirm `/dashboard` renders after login (USER PENDING)

---

## Required Changes

### Kratos Configuration (PUBLIC container)

```yaml
session:
  cookie:
    domain: localhost
    same_site: None
    secure: false
```

⚠️ **IMPORTANT**
- This must be applied to the **PUBLIC** Kratos container
- Admin container cookie config does not affect browser sessions

---

## Docker Verification

### docker-compose.yml checklist
- PUBLIC Kratos container mounts the correct config file
- Port `4433` exposed for public API
- Containers restarted after config change

---

## Verification Strategy

### Step 1 — Browser Cookie Check
Chrome DevTools → Application → Cookies → `http://localhost`

Expected:
```
Name: ory_kratos_session
Domain: localhost
Path: /
SameSite: None
Secure: false
HttpOnly: true
```

### Step 2 — Network Check
- Reload app
- `/api/users/me` returns **200**
- Response contains user JSON

### Step 3 — UI Check
- Login (social or email/password)
- Redirects to `/dashboard`
- No redirect back to `/login`

---

## Definition of Done

- [ ] Cookie visible under `localhost`
- [ ] `/api/users/me` returns 200
- [ ] `checkAuth()` sets user
- [ ] `ProtectedRoute` renders children
- [ ] `/dashboard` loads immediately

---

## Guardrails

- ❌ Do NOT modify frontend auth logic
- ❌ Do NOT bypass `ProtectedRoute`
- ❌ Do NOT fake auth state
- ✅ Fix must be infra-only and browser-compliant
