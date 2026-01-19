# Index Layer Deployment

The **Index Layer** (formerly `vector-layer`) is a C++ service that manages the Graph Vector Index using USearch and LMDB. It provides a gRPC interface for indexing book content.

> **Note**: This service is managed manually. It does not have a CI/CD pipeline for automated deployment. It is built and pushed directly from a local development environment to the Artifact Registry.

## 1. Build and Push Image

Since this service relies on the `cpp-base` image for local build optimization, ensure you have the base image locally or available in the registry.

```bash
export PROJECT_ID="your-project-id"
export REGION="asia-south2"
export REPO="gnoril"
export IMAGE="index-layer"

# Build the image locally
docker build -t ${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}/${IMAGE}:latest ./index-layer

# Push to Artifact Registry
docker push ${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}/${IMAGE}:latest
```

## 2. Deploy to Cloud Run

The Index Layer is a stateful-ish service (it uses a persistent disk for the index). However, in the current architecture, it receives data and writes to a shared volume or GCS in production.

```bash
gcloud run deploy index-layer \
  --project=${PROJECT_ID} \
  --region=${REGION} \
  --image=${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}/${IMAGE}:latest \
  --platform managed \
  --no-allow-unauthenticated \
  --cpu=2 \
  --memory=4Gi \
  --set-env-vars="GRPC_PORT=50052,DATA_PATH=/app/data,VECTOR_DIMENSION=512"
```

## 3. Permissions

The **Ingestion Layer** service needs permission to invoke the Index Layer.

```bash
gcloud run services add-iam-policy-binding index-layer \
  --region=${REGION} \
  --member="serviceAccount:ingestion-layer-sa@${PROJECT_ID}.iam.gserviceaccount.com" \
  --role="roles/run.invoker"
```
