# Testing Strategy & Debugging

We follow an automated testing strategy ensuring code quality from local development to staging.

## 1. Architecture: The "Twin Database" Approach

To ensure robust testing without risking production data, we use **dedicated staging resources**.

*   **Production**: `data-layer` service -> `gnoril` database.
*   **Staging**: `data-layer-staging` service -> `gnoril_staging` database.

Both databases live on the same Cloud SQL instance (`dev-postgres`), but are completely isolated.

## 2. Infrastructure Setup

### Create Staging Database
You must manually create the staging database once.

```bash
gcloud sql databases create gnoril_staging \
    --instance=dev-postgres \
    --project=project-884dde1a-255d-4d73-af1
```

### Deploy Staging Service
Deploy the Data Layer specifically for staging. Note the `DB_NAME` and `SERVICE_NAME`.

```bash
gcloud run deploy data-layer-staging \
    --image=... \
    --set-env-vars="DB_NAME=gnoril_staging,..." \
    --no-allow-unauthenticated
```

## 3. How to View Failures

### A. In GitHub Actions (CI/CD)
When a Pull Request runs the `Integration Test` workflow:

1.  **Test Summary**: GitHub displays a summary of passed/failed tests.
2.  **Logs**: Click on the "Run Tests" step to see the detailed client-side output.
    *   *Example Error*: `FAIL: TestCreateUser (0.05s): expected status 200, got 500`.

### B. Debugging Server-Side Errors
If a test fails with a generic error (e.g., `500 Internal Server Error`), you must investigate the server logs to understand **why**.

1.  Go to **Google Cloud Console > Logging**.
2.  Filter by the staging service:
    ```text
    resource.type="cloud_run_revision"
    resource.labels.service_name="data-layer-staging"
    severity>=ERROR
    ```
3.  **Correlate**: Match the timestamp of the GitHub Action failure with the log entry. You will see the full Go stack trace (e.g., `pq: duplicate key value violates unique constraint`).

## 4. Local Debugging
For rapid debugging, reproduce the failure locally:

1.  **Run Local DB**: `docker compose up postgres`
2.  **Run Service**: `go run cmd/server/main.go`
3.  **Run Specific Test**:
    ```bash
    # Run only the failing test
    go test ./tests/e2e -run TestCreateUser -v
    ```
4.  **View Logs**: formatting logic directly in your terminal window.
