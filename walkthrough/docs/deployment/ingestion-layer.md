# Ingestion Layer Deployment

The **Ingestion Layer** is a worker service responsible for processing books. It runs securely on Cloud Run and interacts with GCS, Data Layer, and other internal services.

## Prerequisites

1.  **Artifact Registry**: Repository `gnoril` exists.
2.  **Dependencies**: Data Layer & [Index Layer](index-layer.md) deployed.
3.  **GCS Bucket**: A bucket for storing book uploads (e.g., `gs://gnoril-uploads`).

## 1. Build and Push Image

```bash
export PROJECT_ID="project-884dde1a-255d-4d73-af1"
export REGION="asia-south2"
export REPO="gnoril"
export IMAGE="ingestion-layer"

docker build -t ${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}/${IMAGE}:latest ./ingestion-layer
docker push ${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}/${IMAGE}:latest
```

## 2. Identity & Permissions

Create a dedicated Service Account for the Ingestion Layer to strictly control its access.

```bash
export INGESTION_LAYER_SA="ingestion-layer-sa"

# Create Service Account
gcloud iam service-accounts create ${INGESTION_LAYER_SA} \
  --project=${PROJECT_ID} \
  --display-name="Ingestion Layer Service Account"
```

### Grant Access Permissions
The Ingestion Layer needs to **call** other services and **read/write** storage.

```bash
# 1. GCS Access (Read/Write Books)
gcloud storage buckets add-iam-policy-binding gs://${PROJECT_ID}-uploads \
  --member="serviceAccount:${INGESTION_LAYER_SA}@${PROJECT_ID}.iam.gserviceaccount.com" \
  --role="roles/storage.objectAdmin"

# 2. Invoke Data Layer
gcloud run services add-iam-policy-binding data-layer \
  --region=${REGION} \
  --member="serviceAccount:${INGESTION_LAYER_SA}@${PROJECT_ID}.iam.gserviceaccount.com" \
  --role="roles/run.invoker"

# 3. Invoke Index Layer
gcloud run services add-iam-policy-binding index-layer \
  --region=${REGION} \
  --member="serviceAccount:${INGESTION_LAYER_SA}@${PROJECT_ID}.iam.gserviceaccount.com" \
  --role="roles/run.invoker"
```

## 3. Deploy to Cloud Run

Deploy with the dedicated Service Account and strict authentication.

```bash
export DATA_LAYER_URL="https://data-layer-url.run.app:443"
export INDEX_LAYER_URL="https://index-layer-url.run.app:443"
export GEMINI_KEY="your-gemini-key"

gcloud run deploy ingestion-layer \
  --project=${PROJECT_ID} \
  --region=${REGION} \
  --image=${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}/${IMAGE}:latest \
  --service-account=${INGESTION_LAYER_SA}@${PROJECT_ID}.iam.gserviceaccount.com \
  --cpu=2 \
  --memory=4Gi \
  --timeout=3600 \
  --max-instances=10 \
  --no-allow-unauthenticated \
  --set-env-vars="DATA_LAYER_ADDR=${DATA_LAYER_URL},\
INDEX_LAYER_ADDR=${INDEX_LAYER_URL},\
GEMINI_API_KEY=${GEMINI_KEY},\
PYTHONUNBUFFERED=1"
```

## 4. Cloud Task Configuration

The **API Gateway** creates Cloud Tasks to trigger this Ingestion Layer. You must authorize the **Cloud Task's Service Account** to invoke the Ingestion Layer.

1.  Identify the Service Account attached to your Cloud Task Queue (or the OIDC token sender).
2.  Grant `run.invoker` permission on the `ingestion-layer` service.

```bash
# Example: If your Cloud Task queue uses 'cloud-task-worker-sa'
export TASK_SA="cloud-task-worker-sa"

gcloud run services add-iam-policy-binding ingestion-layer \
  --region=${REGION} \
  --member="serviceAccount:${TASK_SA}@${PROJECT_ID}.iam.gserviceaccount.com" \
  --role="roles/run.invoker"
```

*Note: Ensure your Cloud Task Queue is configured to send this OIDC token.*
