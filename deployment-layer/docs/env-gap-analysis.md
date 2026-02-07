# Environment Variable Gap Analysis

## ✅ STATUS: MOSTLY FIXED

All major environment variables have been added to Terraform. See below for remaining items.

---

## Summary

| Service | Status | Notes |
|---------|--------|-------|
| api-gateway | ✅ Fixed | Added KRATOS_PUBLIC_URL, ORCHESTRATION_*, FRONTEND_URL |
| orchestration-layer | ✅ Fixed | Added RETRIEVAL_*, DATA_LAYER_*, FASTEMBED_CACHE_PATH, GEMINI_API_KEY |
| ingestion-layer | ✅ Fixed | Added DATA_LAYER_ADDR, INDEX_LAYER_ADDR, PORT |
| landing-layer | ✅ Fixed | Added all VITE_* variables |
| auth-public | ✅ Fixed | Added all Kratos config + OIDC secrets |
| auth-admin | ✅ Fixed | Added all Kratos admin config + OIDC secrets |
| data-layer | ✅ Fixed | Added DB_PORT, DB_USER, DB_NAME, SEED_DATA |
| index-layer | ✅ Fixed | Added PORTs, DATA_PATH, VECTOR_DIMENSION |

---

## Remaining Action Items

### 1. Set OIDC Client Secrets in Secret Manager

Before deployment, you MUST set these secrets:

```bash
# Google OIDC
gcloud secrets versions add gnoril-kratos-oidc-google-staging --data-file=/path/to/google-client-secret.txt
gcloud secrets versions add gnoril-kratos-oidc-google-prod --data-file=/path/to/google-client-secret.txt

# GitHub OIDC
gcloud secrets versions add gnoril-kratos-oidc-github-staging --data-file=/path/to/github-client-secret.txt
gcloud secrets versions add gnoril-kratos-oidc-github-prod --data-file=/path/to/github-client-secret.txt
```

### 2. API Keys

Ensure these secrets are populated:

```bash
# Gemini API Key
gcloud secrets versions add gnoril-gemini-api-key-staging --data-file=/path/to/gemini-key.txt
gcloud secrets versions add gnoril-gemini-api-key-prod --data-file=/path/to/gemini-key.txt

# OpenAI API Key
gcloud secrets versions add gnoril-openai-api-key-staging --data-file=/path/to/openai-key.txt
gcloud secrets versions add gnoril-openai-api-key-prod --data-file=/path/to/openai-key.txt
```

### 3. Database Password

The database module's random_password is automatically populated.

---

## Deployment Checklist

- [ ] Set OIDC client secrets (Google, GitHub)
- [ ] Set Gemini API key
- [ ] Set OpenAI API key
- [ ] Run terraform plan for staging
- [ ] Review plan output
- [ ] Apply staging
- [ ] Verify services healthy
- [ ] Run terraform plan for production
- [ ] Review plan output
- [ ] Apply production
- [ ] Verify services healthy
