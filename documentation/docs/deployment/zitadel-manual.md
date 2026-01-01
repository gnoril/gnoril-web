# Zitadel Deployment Guide

This documentation covers the step-by-step deployment of Zitadel on Google Cloud Platform (GCP).

**Project Configuration:**
- **Project ID:** `project-884dde1a-255d-4d73-af1`
- **Region:** `asia-south2`
- **Cloud SQL Instance:** `dev-postgres`

## 1. Artifact Registry

First, ensure the Artifact Registry repository exists.

```bash
# Check/Create Repository
gcloud artifacts repositories create dev-auth \
    --project=project-884dde1a-255d-4d73-af1 \
    --repository-format=docker \
    --location=asia-south2 \
    --description="Zitadel Container Repository" \
    || echo "Repository likely exists"
```

## 2. Pring & Push Container

Build the Zitadel image and push it to the registry.

```bash
# Configure Docker Authentication
gcloud auth configure-docker asia-south2-docker.pkg.dev

# Build (from the zitadel directory)
docker build -t asia-south2-docker.pkg.dev/project-884dde1a-255d-4d73-af1/dev-auth/zitadel:latest .

# Push
docker push asia-south2-docker.pkg.dev/project-884dde1a-255d-4d73-af1/dev-auth/zitadel:latest
```

## 3. Database Setup

Ensure the Cloud SQL PostgreSQL database and user exist.

1.  **Create Database:** `zitadel`
2.  **Create User:** `zitadel`

```bash
# Create Database
gcloud sql databases create zitadel --instance=dev-postgres --project=project-884dde1a-255d-4d73-af1

# Create User
gcloud sql users create zitadel \
    --instance=dev-postgres \
    --project=project-884dde1a-255d-4d73-af1 \
    --password=model_db_password
```

## 4. Cloud Run: Dummy Deployment

Deploy a dummy container first to establish the service and allow Load Balancer configuration.

```bash
gcloud run deploy zitadel \
    --image=us-docker.pkg.dev/cloudrun/container/hello \
    --project=project-884dde1a-255d-4d73-af1 \
    --region=asia-south2 \
    --allow-unauthenticated \
    --port=8080
```

## 5. Load Balancer & Routing

Set up the Load Balancer to route traffic to the Cloud Run service.

1.  **Reserve IP Address:**
    ```bash
    gcloud compute addresses create zitadel-ip --global --project=project-884dde1a-255d-4d73-af1
    ```

2.  **Create Serverless NEG:**
    ```bash
    gcloud compute network-endpoint-groups create zitadel-neg \
        --region=asia-south2 \
        --network-endpoint-type=serverless \
        --cloud-run-service=zitadel \
        --project=project-884dde1a-255d-4d73-af1
    ```

3.  **Create Backend Service:**
    ```bash
    gcloud compute backend-services create zitadel-backend --global --protocol=HTTP --project=project-884dde1a-255d-4d73-af1
    
    gcloud compute backend-services add-backend zitadel-backend \
        --global \
        --network-endpoint-group=zitadel-neg \
        --network-endpoint-group-region=asia-south2 \
        --project=project-884dde1a-255d-4d73-af1
    ```

4.  **Create URL Map & Proxy:**
    ```bash
    gcloud compute url-maps create zitadel-lb --default-service=zitadel-backend --project=project-884dde1a-255d-4d73-af1
    gcloud compute target-http-proxies create zitadel-proxy --url-map=zitadel-lb --project=project-884dde1a-255d-4d73-af1
    gcloud compute forwarding-rules create zitadel-http-rule \
        --global \
        --target-http-proxy=zitadel-proxy \
        --ports=80 \
        --address=zitadel-ip \
        --project=project-884dde1a-255d-4d73-af1
    ```

5.  **Verify Domain:**
    Run `gcloud compute addresses describe zitadel-ip --global` to get the IP. Point your domain (A Record) to this IP.

## 6. Final Deployment (Zitadel with Env Vars)

Update the Cloud Run service with the actual Zitadel image and the required environment variables.

**Connection String:** `project-884dde1a-255d-4d73-af1:asia-south2:dev-postgres`

```bash
gcloud run deploy zitadel \
    --project=project-884dde1a-255d-4d73-af1 \
    --region=asia-south2 \
    --image=asia-south2-docker.pkg.dev/project-884dde1a-255d-4d73-af1/dev-auth/zitadel:latest \
    --add-cloudsql-instances=project-884dde1a-255d-4d73-af1:asia-south2:dev-postgres \
    --set-env-vars "^@^ZITADEL_DATABASE_POSTGRES_HOST=/cloudsql/project-884dde1a-255d-4d73-af1:asia-south2:dev-postgres,\
ZITADEL_DATABASE_POSTGRES_PORT=5432,\
ZITADEL_DATABASE_POSTGRES_DATABASE=zitadel,\
ZITADEL_DATABASE_POSTGRES_USER_USERNAME=zitadel,\
ZITADEL_DATABASE_POSTGRES_USER_PASSWORD=model_db_password,\
ZITADEL_DATABASE_POSTGRES_ADMIN_USERNAME=postgres,\
ZITADEL_DATABASE_POSTGRES_ADMIN_PASSWORD=admin_db_password,\
ZITADEL_DATABASE_POSTGRES_USER_SSL_MODE=disable,\
ZITADEL_DATABASE_POSTGRES_ADMIN_SSL_MODE=disable,\
ZITADEL_MASTERKEY=a-very-secret-master-key-32chars,\
ZITADEL_EXTERNALSECURE=true,\
ZITADEL_EXTERNALDOMAIN=your-cloud-run-service-url.run.app,\
ZITADEL_EXTERNALPORT=443,\
ZITADEL_FIRSTINSTANCE_ORG_NAME=Gnoril,\
ZITADEL_FIRSTINSTANCE_ORG_HUMAN_USERNAME=admin,\
ZITADEL_FIRSTINSTANCE_ORG_HUMAN_PASSWORD=Admin123!,\
ZITADEL_DEFAULTINSTANCE_FEATURES_LOGINV2_REQUIRED=false,\
ZITADEL_DATABASE_POSTGRES_MAXOPENCONNS=5,\
ZITADEL_DATABASE_POSTGRES_MAXIDLECONNS=0"
```

**Important:**
- Replace `your-cloud-run-service-url.run.app` with your actual Load Balancer domain or the Cloud Run URL.
- Ensure the Cloud Run Service Account has the "Cloud SQL Client" IAM role.
