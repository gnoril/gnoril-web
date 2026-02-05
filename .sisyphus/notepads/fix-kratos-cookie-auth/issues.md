# Issues Found During Authentication Testing

## 2026-02-05 - Critical Logout→Login Cycle Bug

### Issue: Users Cannot Login After Logout
**Severity**: 🔴 CRITICAL - Blocks normal application usage

#### Description
After a user logs out, they cannot log back in due to a persistent logout state flag that prevents authentication validation.

#### Technical Details
- **Flag**: `gnoril_logout_intent` in sessionStorage remains "true" after logout
- **Symptom**: `isLoggingOut: true` causes auth check to skip login validation
- **User Experience**: Stuck on login page, login appears to work but redirects back to login

#### Evidence
```javascript
// SessionStorage state after logout
sessionStorage: {
  "gnoril_logout_intent": "true",  // Should be cleared
  "gnoril_just_logged_in": "1770249897640"
}

// Console logs showing the problem
[LOG] [Auth] Recent login: true isLoggingOut: true
[LOG] [Auth] Skipping - logout in progress
```

#### Root Cause
The logout process sets a cross-tab communication flag (`gnoril_logout_intent`) to coordinate logout across multiple browser tabs, but this flag is never cleared when the logout process completes or when a new login attempt begins.

#### Impact Assessment
- **User Impact**: 100% of users who log out cannot log back in
- **Business Impact**: Application becomes unusable after logout
- **Technical Impact**: Breaks fundamental authentication flow

#### Immediate Fix Required
1. **Clear logout intent** when new login attempt begins
2. **Clear logout intent** when logout process completes successfully
3. **Reset isLoggingOut flag** appropriately in authentication state management

#### Code Locations to Investigate
- Authentication store/logout handlers
- Cross-tab communication logic
- Login form initialization
- SessionStorage management utilities

#### Test Case to Verify Fix
1. Login successfully
2. Logout successfully  
3. Attempt to login again immediately
4. **Expected**: Login works and user reaches dashboard
5. **Current (Broken)**: Login fails and user stays on login page

---

## 2026-02-05 - Email Verification Testing Limitations

### Issue: Cannot Test Email Verification in Current Test Setup
**Severity**: 🟡 MEDIUM - Limits testing completeness

#### Description
Email verification flow cannot be tested end-to-end due to SMTP configuration issues in test environment.

#### Technical Details
- **SMTP Error**: `MandatoryStartTLS required, but SMTP server does not support STARTTLS`
- **Mailpit**: No email capture available for manual verification
- **Workaround**: Temporarily disabled verification in Kratos config

#### Impact
- Cannot verify complete user registration flow
- Cannot test email verification UI/UX
- Limited ability to test unverified user behavior

#### Solutions Considered
1. **Configure proper SMTP** for test environment
2. **Use Mailpit effectively** for email capture
3. **Mock verification** in test environment (current approach)
4. **Manual verification via admin API** (attempted but complex)

#### Recommendation
Set up proper email testing infrastructure for comprehensive authentication testing.