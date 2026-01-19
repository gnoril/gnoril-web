# Orchestration Layer Deployment

This guide covers the manual deployment steps for the **Orchestration Layer** service, which is a Python-based gRPC service responsible for RAG orchestration, chat history retrieval, and AI model interactions.

## Prerequisites

1.  **Artifact Registry**: Repository `gnoril` exists.
2.  **Dependencies**:
    *   **Data Layer**: Must be deployed and accessible.
    *   **Vector Layer**: Must be deployed and accessible.
    *   **Retrieval Layer**: Must be deployed and accessible.
3.  **Environment Secrets**:
    *   `GEMINI_API_KEY`: A valid Google AI Studio API Key.

## 1. Build and Push Image

Navigate to the project root and build the Docker image.

```bash
export PROJECT_ID="project-884dde1a-255d-4d73-af1"
export REGION="asia-south2"
export REPO="gnoril"
export IMAGE="orchestration-layer"

# Build
docker build \
  -t ${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}/${IMAGE}:latest \
  ./orchestration-layer

# Push
docker push ${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}/${IMAGE}:latest
```

## 2. Deploy to Cloud Run

Deploy the service to Cloud Run. This service requires significant memory for the `fastembed` model cache.

```bash
export DATA_LAYER_ADDR="data-layer-url:443"
export INDEX_LAYER_ADDR="index-layer-url:443"
export RETRIEVAL_LAYER_ADDR="retrieval-layer-url:443"
export GEMINI_API_KEY="your-api-key"

gcloud run deploy orchestration-layer \
  --project=${PROJECT_ID} \
  --region=${REGION} \
  --image=${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}/${IMAGE}:latest \
  --use-http2 \
  --memory=2Gi \
  --no-allow-unauthenticated \
  --set-env-vars="DATA_LAYER_ADDR=${DATA_LAYER_ADDR},\
INDEX_LAYER_ADDR=${INDEX_LAYER_ADDR},\
RETRIEVAL_LAYER_ADDR=${RETRIEVAL_LAYER_ADDR},\
GEMINI_API_KEY=${GEMINI_API_KEY},\
PORT=8080"
```

### Important Flags
*   `--use-http2`: Enables HTTP/2, which is required for gRPC.
*   `--memory=2Gi`: Recommended for hosting embedding models locally (via FastEmbed).

## 3. Automation (CI/CD)

The Orchestration Layer has an automated CI/CD pipeline triggered on pushes to the `staging` branch.

*   **Workflow**: `.github/workflows/deploy-orchestration-layer.yaml`
*   **Trigger**: Push to `staging` branch.
*   **Action**: Builds the image, pushes to Artifact Registry with `:staging` tag, and deploys to the `orchestration-layer-staging` Cloud Run service.
