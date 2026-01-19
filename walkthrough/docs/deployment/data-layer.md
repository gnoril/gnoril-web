# Data Layer Deployment

This guide covers the manual deployment steps for the **Data Layer** service, which is a Go-based gRPC service responsible for database interactions.

## Prerequisites

1.  **Artifact Registry**: Repository `gnoril` exists.
2.  **Cloud SQL**: Instance `dev-postgres` exists.
3.  **Database Config**:
    *   User: `postgres`
    *   Password: `admin_db_password` (or your configured password)
    *   Database: `gnoril` (Created automatically or manually)

## 1. Build and Push Image

Navigate to the project root and build the Docker image.

```bash
export PROJECT_ID="project-884dde1a-255d-4d73-af1"
export REGION="asia-south2"
export REPO="gnoril"
export IMAGE="data-layer"

# Build
docker build \
  -t ${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}/${IMAGE}:latest \
  ./data-layer

# Push
docker push ${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}/${IMAGE}:latest
```

## 2. Deploy to Cloud Run

Deploy the service to Cloud Run. Using `--use-http2` is critical because this is a gRPC service.

```bash
# Define Database Connection
# Format: PROJECT_ID:REGION:INSTANCE_NAME
export CLOUD_SQL_INSTANCE="${PROJECT_ID}:${REGION}:dev-postgres"

gcloud run deploy data-layer \
  --project=${PROJECT_ID} \
  --region=${REGION} \
  --image=${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}/${IMAGE}:latest \
  --use-http2 \
  --no-allow-unauthenticated \
  --add-cloudsql-instances=${CLOUD_SQL_INSTANCE} \
  --set-env-vars="DB_HOST=/cloudsql/${CLOUD_SQL_INSTANCE},\
DB_PORT=5432,\
DB_USER=postgres,\
DB_PASSWORD=Dragon_1218,\
DB_NAME=postgres,\
DB_SSLMODE=require,\
SEED_DATA=false"
```

### Important Flags
*   `--use-http2`: Enables HTTP/2, which is required for gRPC.
*   `--add-cloudsql-instances`: Mounts the Cloud SQL Auth Proxy socket.
*   `DB_HOST`: Set to the Unix socket path `/cloudsql/<INSTANCE_CONNECTION_NAME>`.

## 3. Verify Deployment (Automated)

We have a comprehensive automated test suite. To verify the deployment remotely from your local machine:

```bash
# 1. Get Service URL
export SERVICE_URL=$(gcloud run services describe data-layer --region=${REGION} --format='value(status.url)' | sed 's/https:\/\///')

# 2. Get Auth Token
export TOKEN=$(gcloud auth print-identity-token)

# 3. Run Tests
# Target port 443 with TLS enabled
DATA_LAYER_ADDR="${SERVICE_URL}:443" \
DATA_LAYER_TOKEN="${TOKEN}" \
ENABLE_TLS=true \
go test ./data-layer/tests/e2e -v
```

If the tests pass, your Data Layer is fully operational, connected to the database, and serving gRPC requests correctly.
