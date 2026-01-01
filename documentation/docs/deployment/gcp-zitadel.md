# Deploying Zitadel on Google Cloud Platform

This guide details how to deploy the custom Zitadel image to Google Cloud Run using GitHub Actions and **Workload Identity Federation (WIF)** for secure, keyless authentication.

## Prerequisites

1.  **Google Cloud Project**: A GCP project with billing enabled.
2.  **Artifact Registry**: A Docker repository (e.g., `dev-auth`) created in your region.
3.  **Cloud Run**: API enabled.

## Authentication: Workload Identity Federation

Instead of long-lived JSON Service Account keys, we use Workload Identity Federation to allow GitHub Actions to impersonate a Google Service Account using OIDC tokens.

Reference: [google-github-actions/auth - Direct WIF](https://github.com/google-github-actions/auth#direct-wif)

### Setup Steps

Run the following commands in your local terminal (ensure `gcloud` is authenticated):

#### 1. Define Variables

```bash
export PROJECT_ID="your-project-id"
export SERVICE_ACCOUNT_ID="github-actions-deployer"
export POOL_NAME="github"
export PROVIDER_NAME="gnoril-core-services"
export REPO="gnoril/gnoril-core-services" # Your GitHub username/repo
```

#### 2. Create Service Account

Create the service account that GitHub Actions will impersonate:

```bash
gcloud iam service-accounts create "${SERVICE_ACCOUNT_ID}" \
  --project "${PROJECT_ID}"
```

Grant necessary permissions (Artifact Registry Writer & Cloud Run Admin):

```bash
gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
  --member "serviceAccount:${SERVICE_ACCOUNT_ID}@${PROJECT_ID}.iam.gserviceaccount.com" \
  --role "roles/artifactregistry.writer"

gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
  --member "serviceAccount:${SERVICE_ACCOUNT_ID}@${PROJECT_ID}.iam.gserviceaccount.com" \
  --role "roles/run.admin"

gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
  --member "serviceAccount:${SERVICE_ACCOUNT_ID}@${PROJECT_ID}.iam.gserviceaccount.com" \
  --role "roles/iam.serviceAccountUser"
```

#### 3. Create Workload Identity Pool

```bash
gcloud iam workload-identity-pools create "${POOL_NAME}" \
  --project="${PROJECT_ID}" \
  --location="global" \
  --display-name="GitHub Actions Pool"
```

#### 4. Create Workload Identity Provider

This strictly connects your specific GitHub repository to the pool.

```bash
gcloud iam workload-identity-pools providers create-oidc "${PROVIDER_NAME}" \
  --project="${PROJECT_ID}" \
  --location="global" \
  --workload-identity-pool="${POOL_NAME}" \
  --display-name="My GitHub Repo Provider" \
  --attribute-mapping="google.subject=assertion.sub,attribute.actor=assertion.actor,attribute.repository=assertion.repository" \
  --attribute-condition="assertion.repository=='${REPO}'" \
  --issuer-uri="https://token.actions.githubusercontent.com"
```

#### 5. Allow Authentication

Allow the GitHub repository subject to impersonate the Service Account:

```bash
gcloud iam service-accounts add-iam-policy-binding "${SERVICE_ACCOUNT_ID}@${PROJECT_ID}.iam.gserviceaccount.com" \
  --project="${PROJECT_ID}" \
  --role="roles/iam.workloadIdentityUser" \
  --member="principalSet://iam.googleapis.com/projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/${POOL_NAME}/attribute.repository/${REPO}"
```
*(Note: Get `${PROJECT_NUMBER}` via `gcloud projects describe ${PROJECT_ID} --format='value(projectNumber)'`)*

## GitHub Workflow Configuration

Once setup is complete, update your `.github/workflows/deploy-zitadel.yaml` with the generated values.

### Required Secrets

*   `GCP_PROJECT_ID`: Your Google Cloud Project ID.
*   *(Note: `GCP_SA_KEY` is NO LONGER REQUIRED with WIF)*

### Workflow Environment Variables

Update the `env` section in the workflow file with the full resource paths:

```yaml
env:
  PROJECT_ID: ${{ secrets.GCP_PROJECT_ID }}
  REGION: asia-south2 # Your region
  REPO_NAME: dev-auth # Artifact Registry Repo Name
  SERVICE_NAME: zitadel
  
  # The Email of the Service Account created in Step 2
  SERVICE_ACCOUNT_EMAIL: github-actions-deployer@your-project-id.iam.gserviceaccount.com
  
  # The Full Provider Resource Name from Step 4
  # Format: projects/{project-number}/locations/global/workloadIdentityPools/{pool}/providers/{provider}
  WORKLOAD_IDENTITY_PROVIDER: projects/123456789/locations/global/workloadIdentityPools/github/providers/gnoril-core-services
```

To get the full `WORKLOAD_IDENTITY_PROVIDER` string:

```bash
gcloud iam workload-identity-pools providers describe "${PROVIDER_NAME}" \
  --project="${PROJECT_ID}" \
  --location="global" \
  --workload-identity-pool="${POOL_NAME}" \
  --format="value(name)"
```

## Troubleshooting

*   **HTTP 401/403**: Ensure the `attribute-condition` in the provider matches explicitly `assertion.repository=='YOUR_USER/YOUR_REPO'`.
*   **"No Id Token"**: Ensure the GitHub workflow has `permissions: id-token: write`.
