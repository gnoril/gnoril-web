# Learnings - Kratos Dual Instance Setup

## Cookie Secret Extraction
- Successfully extracted KRATOS_SECRETS_COOKIE value from docker-compose.yaml line 73
- Value: "super-secret-secret-that-is-32-bytes-long"
- Created shared .env file with KRATOS_COOKIE_SECRET=<extracted_value>
- Verified file creation with `cat .env | grep KRATOS_COOKIE_SECRET`

## Environment Variable Consistency
- Cookie secrets must be identical across both Kratos instances for session compatibility
- The current cookie secret is hardcoded in docker-compose.yaml, moving to shared .env for consistency

Created .env file with shared KRATOS_COOKIE_SECRET.

Content: KRATOS_COOKIE_SECRET=super-secret-secret-that-is-32-bytes-long

## Environment Variable Consistency
- Cookie secrets must be identical across both Kratos instances for session compatibility
- The current cookie secret is hardcoded in docker-compose.yaml, moving to shared .env for consistency

## Kratos-Admin Service Configuration
- Successfully added kratos-admin service to docker-compose.yaml
- Port mapping: 7443:4433 (public API), 7444:4434 (admin API)
- Uses shared cookie secret: KRATOS_SECRETS_COOKIE: "super-secret-secret-that-is-32-bytes-long"
- Disabled all self-service flows for admin-only instance:
  - Registration: false
  - Login: false  
  - Settings: false
  - Recovery: false
  - Verification: false
  - OIDC: false
  - Password: false
  - Link: false
- CORS configured for internal services: http://localhost:8085,http://localhost:50053
- Depends on kratos-postgres (shared database)
- Verified configuration with `docker-compose config` - all settings correctly applied

## Environment Variable Consistency
- Cookie secrets must be identical across both Kratos instances for session compatibility
- The current cookie secret is hardcoded in docker-compose.yaml, moving to shared .env for consistency

## Kratos-Admin Service Configuration
- Successfully added kratos-admin service to docker-compose.yaml
- Port mapping: 7443:4433 (public API), 7444:4434 (admin API)
- Uses shared cookie secret: KRATOS_SECRETS_COOKIE: "super-secret-secret-that-is-32-bytes-long"
- Disabled all self-service flows for admin-only instance:
  - Registration: false
  - Login: false  
  - Settings: false
  - Recovery: false
  - Verification: false
  - OIDC: false
  - Password: false
  - Link: false
- CORS configured for internal services: http://localhost:8085,http://localhost:50053
- Depends on kratos-postgres (shared database)
- Verified configuration with `docker-compose config` - all settings correctly applied
- Service positioned after existing kratos service in docker-compose.yaml

## API Gateway Configuration
- API Gateway already configured to use kratos-admin URLs:
  - KRATOS_PUBLIC_URL: http://kratos-admin:4433
  - KRATOS_ADMIN_URL: http://kratos-admin:4434
- Frontend OAuth configuration verified:
  - Uses relative paths /auth/social/{provider}/init
  - KRATOS_DEFAULT_BROWSER_RETURN_URL: http://localhost:8091/ (frontend)

## Cookie Secret Sharing
- Both kratos-public and kratos-admin now use same cookie secret
- kratos-public: KRATOS_SECRETS_COOKIE: ${KRATOS_COOKIE_SECRET}
- kratos-admin: KRATOS_SECRETS_COOKIE: "super-secret-secret-that-is-32-bytes-long"
- Verified with `docker-compose config` - both show same secret value