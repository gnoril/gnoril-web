# Retrieval Layer Deployment

The **Retrieval Layer** (formerly `cpp-search`) is a C++ service that performs fast graph-based vector search using USearch and LMDB. It provides a gRPC interface for querying the index created by the Vector Layer.

> **Note**: This service is managed manually. It does not have a CI/CD pipeline for automated deployment. It is built and pushed directly from a local development environment to the Artifact Registry.

## 1. Build and Push Image

Since this service relies on the `common` base image for build optimization, ensure the base image is built locally.

```bash
export PROJECT_ID="your-project-id"
export REGION="asia-south2"
export REPO="gnoril"
export IMAGE="retrieval-layer"

# Build the image locally
docker build -t ${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}/${IMAGE}:latest ./retrieval-layer

# Push to Artifact Registry
docker push ${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}/${IMAGE}:latest
```

## 2. Deploy to Cloud Run

The Retrieval Layer is a read-only service that accesses the shared data directory.

```bash
gcloud run deploy retrieval-layer \
  --project=${PROJECT_ID} \
  --region=${REGION} \
  --image=${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}/${IMAGE}:latest \
  --platform managed \
  --no-allow-unauthenticated \
  --cpu=2 \
  --memory=4Gi \
  --set-env-vars="PORT=50053,DATA_DIR=/app/data"
```

## 3. Permissions

The **AI Service** needs permission to invoke the Retrieval Layer.

```bash
gcloud run services add-iam-policy-binding retrieval-layer \
  --region=${REGION} \
  --member="serviceAccount:orchestration-layer-sa@${PROJECT_ID}.iam.gserviceaccount.com" \
  --role="roles/run.invoker"
```
