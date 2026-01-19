# Indexer Deployment

The **Indexer** is a worker service responsible for processing books. It runs securely on Cloud Run and interacts with GCS, Data Layer, and other internal services.

## Prerequisites

1.  **Artifact Registry**: Repository `gnoril` exists.
2.  **Dependencies**: Data Layer & CPP Indexer deployed.
3.  **GCS Bucket**: A bucket for storing book uploads (e.g., `gs://gnoril-uploads`).

## 1. Build and Push Image

```bash
export PROJECT_ID="project-884dde1a-255d-4d73-af1"
export REGION="asia-south2"
export REPO="gnoril"
export IMAGE="indexer"

docker build -t ${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}/${IMAGE}:latest ./indexer
docker push ${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}/${IMAGE}:latest
```

## 2. Identity & Permissions

Create a dedicated Service Account for the Indexer to strictly control its access.

```bash
export INDEXER_SA="indexer-sa"

# Create Service Account
gcloud iam service-accounts create ${INDEXER_SA} \
  --project=${PROJECT_ID} \
  --display-name="Indexer Service Account"
```

### Grant Access Permissions
The Indexer needs to **call** other services and **read/write** storage.

```bash
# 1. GCS Access (Read/Write Books)
gcloud storage buckets add-iam-policy-binding gs://${PROJECT_ID}-uploads \
  --member="serviceAccount:${INDEXER_SA}@${PROJECT_ID}.iam.gserviceaccount.com" \
  --role="roles/storage.objectAdmin"

# 2. Invoke Data Layer
gcloud run services add-iam-policy-binding data-layer \
  --region=${REGION} \
  --member="serviceAccount:${INDEXER_SA}@${PROJECT_ID}.iam.gserviceaccount.com" \
  --role="roles/run.invoker"

# 3. Invoke CPP Indexer
gcloud run services add-iam-policy-binding cpp-indexer \
  --region=${REGION} \
  --member="serviceAccount:${INDEXER_SA}@${PROJECT_ID}.iam.gserviceaccount.com" \
  --role="roles/run.invoker"
```

## 3. Deploy to Cloud Run

Deploy with the dedicated Service Account and strict authentication.

```bash
export DATA_LAYER_URL="https://data-layer-url.run.app:443"
export CPP_INDEXER_URL="https://cpp-indexer-url.run.app:443"
export GEMINI_KEY="your-gemini-key"

gcloud run deploy indexer \
  --project=${PROJECT_ID} \
  --region=${REGION} \
  --image=${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}/${IMAGE}:latest \
  --service-account=${INDEXER_SA}@${PROJECT_ID}.iam.gserviceaccount.com \
  --cpu=2 \
  --memory=4Gi \
  --timeout=3600 \
  --max-instances=10 \
  --no-allow-unauthenticated \
  --set-env-vars="DATA_LAYER_ADDR=${DATA_LAYER_URL},\
CPP_INDEXER_ADDR=${CPP_INDEXER_URL},\
GEMINI_API_KEY=${GEMINI_KEY},\
PYTHONUNBUFFERED=1"
```

## 4. Cloud Task Configuration

The **API Gateway** creates Cloud Tasks to trigger this Indexer. You must authorize the **Cloud Task's Service Account** to invoke the Indexer.

1.  Identify the Service Account attached to your Cloud Task Queue (or the OIDC token sender).
2.  Grant `run.invoker` permission on the `indexer` service.

```bash
# Example: If your Cloud Task queue uses 'cloud-task-worker-sa'
export TASK_SA="cloud-task-worker-sa"

gcloud run services add-iam-policy-binding indexer \
  --region=${REGION} \
  --member="serviceAccount:${TASK_SA}@${PROJECT_ID}.iam.gserviceaccount.com" \
  --role="roles/run.invoker"
```

*Note: Ensure your Cloud Task Queue is configured to send this OIDC token.*
