# Deployment Overview

This section covers the deployment of the Gnoril Core Services to Google Cloud Platform (GCP).

## Deployment Strategies

We support two primary deployment strategies:

1.  **[Manual Deployment](manual-deployment.md)**: Step-by-step guide to deploying each service individually using the `gcloud` CLI. Useful for initial setup and understanding the infrastructure.
2.  **[CI/CD Pipeline](gcp-zitadel.md)**: Automated deployment using GitHub Actions and Workload Identity Federation. Recommended for ongoing development.

## Architecture

The deployment architecture consists of:
*   **Cloud Run**: For hosting stateless containerized services (Data Layer, API Gateway, Ingestion Layer, App Layer).
*   **Cloud SQL**: Managed PostgreSQL database for persistent storage.
*   **Cloud Tasks**: For asynchronous job processing (e.g., book indexing).
*   **Zitadel**: For identity management and authentication.
