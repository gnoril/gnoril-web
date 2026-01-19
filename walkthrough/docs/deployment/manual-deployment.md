# Manual Deployment Guide

This section provides manual deployment steps for all individual services in the Gnoril Core system.

## Naming Conventions & Environments

We maintain distinct naming conventions for our resources to ensure clarity and avoid conflicts.

### Cloud Run Services
We support multiple environments hosted on Cloud Run.

| Environment | Suffix | Example Service Name | Purpose |
| :--- | :--- | :--- | :--- |
| **Production** | *(None)* | `data-layer` | Live, user-facing traffic. |
| **Staging** | `-staging` | `data-layer-staging` | Integration testing, pre-release validation. |

### Artifact Registry Tags
- `latest`: The current production-ready image.
- `staging`: The current image deployed to the staging environment.
- `sha-<commit-hash>`: Immutable reference to a specific commit.

### Zones & Regions
All services are currently deployed in the **`asia-south2`** region. Cloud Run automatically manages availability across zones.

## 1. Artifact Registry Setup

First, ensure the Artifact Registry repository `gnoril` exists. This repository will store all container images.

```bash
export PROJECT_ID="project-884dde1a-255d-4d73-af1"
export REGION="asia-south2"
export REPO="gnoril"

# Check/Create Repository
gcloud artifacts repositories create ${REPO} \
    --project=${PROJECT_ID} \
    --repository-format=docker \
    --location=${REGION} \
    --description="Gnoril Container Repository" \
    || echo "Repository likely exists"
```

## 2. Cloud SQL Setup

Create a PostgreSQL instance for the Gnoril platform. This instance will host both the Zitadel auth database and the application data.

```bash
export INSTANCE_NAME="dev-postgres"
export DB_ROOT_PASSWORD="admin_db_password" # Change this!

# Create Instance
gcloud sql instances create ${INSTANCE_NAME} \
    --project=${PROJECT_ID} \
    --region=${REGION} \
    --database-version=POSTGRES_15 \
    --tier=db-f1-micro \
    --root-password=${DB_ROOT_PASSWORD} \
    --storage-size=10GB \
    --storage-type=SSD \
    --storage-auto-increase

# (Optional) Allow local access via Auth Proxy if needed
# gcloud sql instances patch ${INSTANCE_NAME} --project=${PROJECT_ID} --authorized-networks=...
```

## 3. Load Balancer Setup

We use a Global External Application Load Balancer (ALB) to route traffic to Cloud Run services (like Zitadel). This is necessary for custom domains and advanced routing.

```bash
# 1. Reserve Static IP
gcloud compute addresses create zitadel-ip --global --project=${PROJECT_ID}

# 2. Verify IP Address (Point your A Record here)
gcloud compute addresses describe zitadel-ip --global --format="value(address)" --project=${PROJECT_ID}
```

## Authentication
*   **[Identity & Auth (Zitadel)](auth-layer.md)**: Deployment of the IAM infrastructure including Postgres and Zitadel.

## Core Services
*   **[Data Layer](data-layer.md)**: Manual deployment of the Data Layer gRPC service.
*   **[Orchestration Layer](orchestration-layer.md)**: RAG orchestration and chat service.
*   **[Index Layer](index-layer.md)**: Deployment of the C++ Vector Indexing service.
*   **[Retrieval Layer](retrieval-layer.md)**: Deployment of the C++ Search/Retrieval service.
*   **[Ingestion Layer](ingestion-layer.md)**: Deployment of the document processing worker.
*   **[App Layer](app-layer.md)**: Deployment of the main React application.

## Infrastructure
*   **[Cloud Tasks](cloud-tasks.md)**: Configuration of the Cloud Task queues for async processing.
