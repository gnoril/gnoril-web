# Ingestion Layer Testing Strategy

This document outlines the testing strategy for the **Ingestion Layer Service** (Python), ensuring reliability across development stages.

The Ingestion Layer is an orchestration worker that interacts heavily with external services (Data Layer, GCS, AI Models). Therefore, our testing strategy prioritizes **Integration Testing**.

## 1. Level 1: Local Unit Tests (Python)

**Goal**: Verify pure logic and internal data transformations without spinning up containers.

-   **Scope**:
    -   `token_counter`: Verify token math logic.
    -   `sentence_extractor`: Verify parsing of PDF/EPUB structures.
    -   `processor` (partial): Verify error handling logic using Mocks.
-   **Tools**: `pytest`, `unittest.mock`.

### How to Run
```bash
cd ingestion-layer
pip install -r requirements.txt
pytest
```

> *Note: Unit tests are currently planned for implementation.*

## 2. Level 2: Local Integration Tests (Docker)

**Goal**: Verify the service contract and interaction with the **Data Layer** and **File System**. This is the **primary** development test.

-   **Environment**: Docker Compose (`data-layer`, `postgres`, `ingestion-layer`).
-   **Method**: A "Test Driver" script creates a job in the Data Layer, triggers the Ingestion Layer, and polls for completion.

### Test Workflow
1.  **Start Stack**: `docker compose up -d data-layer ingestion-layer postgres`
2.  **Seed Data**: Create a User and a `ProcessingJob` in the Data Layer via gRPC.
3.  **Trigger**: Send `POST /process` to the Ingestion Layer with the `job_id`.
4.  **Verify**: Poll Data Layer until `job.status` is `completed` or `failed`.

### Manual Instructions
You can perform this test manually using `curl` and `grpcurl`:

1.  **Create User**:
    ```bash
    grpcurl -plaintext -d '{"id": "test-val", "email": "test@val.com"}' localhost:50051 datalayerv1.DataLayerService/CreateUser
    ```

2.  **Create Job**:
    ```bash
    grpcurl -plaintext -d '{"user_id": "test-val", "file_url": "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf", "file_type": "pdf", "title": "Test Book", "author": "tester"}' localhost:50051 datalayerv1.DataLayerService/CreateProcessingJob
    ```
    *(Copy the returned `id` -> `JOB_ID`)*

3.  **Trigger Ingestion Layer**:
    ```bash
    curl -X POST http://localhost:8086/process \
      -H "Content-Type: application/json" \
      -d '{"job_id": "JOB_ID"}'
    ```

4.  **Check Status**:
    ```bash
    grpcurl -plaintext -d '{"id": "JOB_ID"}' localhost:50051 datalayerv1.DataLayerService/GetProcessingJob
    ```

## 3. Level 3: Staging Verification (Cloud Run)

**Goal**: Verify deployment configuration, IAM permissions, and secret injection in the cloud.

-   **Environment**: Cloud Run (Staging).
-   **Method**: End-to-End Smoke Test.

### Manual Verification Steps
Since the Ingestion Layer is an internal service, you likely trigger it via the **API Gateway** or a proxy.

1.  **Upload File**: Use the Frontend or API Gateway to upload a file (which creates the Job and triggers the Ingestion Layer automatically).
2.  **Monitor Logs**:
    ```bash
    gcloud logging read "resource.type=cloud_run_revision AND resource.labels.service_name=ingestion-layer-staging" --limit 20
    ```
3.  **Verify Result**: Check if the book appears in the search interface or query the Data Layer Staging API.
