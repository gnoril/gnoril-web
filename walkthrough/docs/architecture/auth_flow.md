```mermaid
sequenceDiagram
    autonumber
    participant User as 👤 User (Browser)
    participant Gateway as 🛡️ API Gateway (BFF)
    participant Zitadel as 🔐 Zitadel (IdP)

    Note over User, Zitadel: 🚀 Part 1: Login Flow (OAuth2 + PKCE)

    User->>Gateway: Click "Log In"<br/>(GET /auth/login)
    Gateway-->>User: Redirect to Zitadel<br/>(302 /oauth/v2/authorize)
    
    User->>Zitadel: Enter Credentials
    Zitadel-->>User: Validate & Redirect back<br/>(302 /auth/callback?code=...)
    
    User->>Gateway: Follow Redirect<br/>(GET /auth/callback?code=...)
    
    Gateway->>Zitadel: Exchange Code for Token<br/>(POST /oauth/v2/token)
    note right of Gateway: Uses PKCE Verifier
    Zitadel-->>Gateway: Return Access Token + ID Token

    Gateway-->>User: Set HttpOnly Cookie (gnoril_session)<br/>Redirect to /dashboard

    Note over User, Zitadel: ✨ Part 2: Authenticated API Request

    User->>Gateway: Fetch Data (GET /users/me)<br/>Cookie: gnoril_session=...
    
    rect rgb(20, 20, 20)
        note right of Gateway: 🛡️ Auth Middleware
        Gateway->>Gateway: Extract Token from Cookie
        Gateway->>Zitadel: Introspect Token<br/>(POST /oauth/v2/introspect)
        note right of Gateway: Uses Service Key JSON
        Zitadel-->>Gateway: Token is Active ✅<br/>Returns User ID & Claims
    end

    Gateway->>Gateway: Inject User into Context
    Gateway-->>User: Return Data (200 OK)
```
