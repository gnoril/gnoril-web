# App Layer Deployment

The **App Layer** is the main user-facing React application (Vite-powered SPA). It is served via Nginx on Cloud Run.

## Prerequisites

1.  **Artifact Registry**: Repository `dev-auth` exists (as defined in CI/CD).
2.  **API Gateway**: The [API Gateway](api-gateway.md) must be deployed and its URL known.

## 1. Build and Push Image

```bash
export PROJECT_ID="project-884dde1a-255d-4d73-af1"
export REGION="asia-south2"
export REPO="dev-auth"
export IMAGE="app-layer"

docker build -t ${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}/${IMAGE}:latest ./app-layer
docker push ${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}/${IMAGE}:latest
```

## 2. Deploy to Cloud Run

The App Layer is a static frontend served by Nginx. It communicates with the API Gateway via the `/api` proxy or direct URL.

```bash
gcloud run deploy app-layer \
  --project=${PROJECT_ID} \
  --region=${REGION} \
  --image=${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}/${IMAGE}:latest \
  --allow-unauthenticated
```

## 3. Environment Variables (Build Time)

Vite uses environment variables prefixed with `VITE_`. These are typically baked into the image during the build process if defined in `.env` or passed via `--build-arg`.

- `VITE_API_BASE_URL`: Path to the API Gateway.
- `VITE_ZITADEL_CLIENT_ID`: Zitadel application client ID.
- `VITE_ZITADEL_ISSUER`: Zitadel issuer URL.
