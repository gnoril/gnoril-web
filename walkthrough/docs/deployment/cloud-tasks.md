# Cloud Tasks Configuration

Cloud Tasks are used to asynchronously trigger the **Ingestion Layer** service to process books without blocking the API Gateway.

## 1. Create Invoker Identity
Create a dedicated service account to invoke the Ingestion Layer, or reuse an existing one.

```bash
export TASK_INVOKER_SA="cloud-task-invoker"
gcloud iam service-accounts create ${TASK_INVOKER_SA} \
  --project=project-884dde1a-255d-4d73-af1 \
  --display-name="Cloud Task Invoker Identity"
```

## 2. Create Queue
```bash
export QUEUE_NAME="ingestion-layer-queue"
# Create the queue in the same region as your services
gcloud tasks queues create ${QUEUE_NAME} \
  --location=asia-south2 \
  --project=project-884dde1a-255d-4d73-af1
```

## 3. Grant Permissions

### A. Allow Task Execution (Invoker -> Ingestion Layer)
This permission allows the Cloud Task service (acting as `cloud-task-invoker`) to call the Ingestion Layer service.

```bash
gcloud run services add-iam-policy-binding ingestion-layer \
  --region=asia-south2 \
  --member="serviceAccount:${TASK_INVOKER_SA}@project-884dde1a-255d-4d73-af1.iam.gserviceaccount.com" \
  --role="roles/run.invoker" \
  --project=project-884dde1a-255d-4d73-af1
```

### B. Allow Enqueuing (API Gateway -> Queue)
The API Gateway needs permission to:
1.  Enqueue tasks into the queue (`cloudtasks.enqueuer`).
2.  "Act as" the Invoker SA to attach the authentication token (`iam.serviceAccountUser`).

*Assuming `api-gateway` runs as `api-gateway-sa`:*

```bash
export GATEWAY_SA="api-gateway-sa"

# 1. Allow Gateway to enqueue tasks
gcloud tasks queues add-iam-policy-binding ${QUEUE_NAME} \
  --location=asia-south2 \
  --member="serviceAccount:${GATEWAY_SA}@project-884dde1a-255d-4d73-af1.iam.gserviceaccount.com" \
  --role="roles/cloudtasks.enqueuer" \
  --project=project-884dde1a-255d-4d73-af1

# 2. Allow Gateway to use the Invoker SA
gcloud iam service-accounts add-iam-policy-binding ${TASK_INVOKER_SA}@project-884dde1a-255d-4d73-af1.iam.gserviceaccount.com \
  --member="serviceAccount:${GATEWAY_SA}@project-884dde1a-255d-4d73-af1.iam.gserviceaccount.com" \
  --role="roles/iam.serviceAccountUser" \
  --project=project-884dde1a-255d-4d73-af1
```
