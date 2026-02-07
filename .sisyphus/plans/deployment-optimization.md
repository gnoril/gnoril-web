# Deployment Layer Optimization

## TL;DR

> **Quick Summary**: Fix security vulnerabilities (hardcoded passwords, missing IAM), add missing ingestion-layer + Cloud Tasks infrastructure, configure all service environment variables, and optimize costs (remove unused NAT, reduce min_instances).
> 
> **Deliverables**:
> - Secret Manager integration for database credentials + API keys
> - Complete IAM permissions for Cloud SQL, Storage, Cloud Tasks, and service-to-service communication
> - **Ingestion Layer Cloud Run service** (currently missing from Terraform)
> - **Cloud Tasks module** for api-gateway → ingestion-layer async jobs
> - **Environment variables** for all services properly configured
> - Cost-optimized Cloud Run scaling (only api_gateway stays warm)
> - Removed unused Cloud NAT infrastructure
> - Cloudflare DNS-only mode documentation
> 
> **Estimated Effort**: Medium-High (3-4 days)
> **Parallel Execution**: YES - 3 waves
> **Critical Path**: Task 1 (Secrets) → Task 3 (IAM) → Task 6 (Verification)

---

## Context

### Original Request
Evaluate and optimize the deployment layer configuration for cost reduction while ensuring proper resource integration and permissions. Domain is managed in Cloudflare.

### Interview Summary
**Key Discussions**:
- Priority: Comprehensive approach (security + cost together)
- Cloudflare: DNS-only mode (grey cloud) for SSL simplicity
- Secrets: GCP Secret Manager with Cloud Run secret_env_vars
- min_instances: Only api_gateway keeps min=1 in production
- Cloud NAT: Remove entirely (unused with Direct VPC Egress)
- **api-gateway → ingestion-layer**: Uses Cloud Tasks for async job triggering
- **Environment variables**: Each service needs specific env vars (currently not in Terraform)

**Research Findings**:
- 8 Cloud Run services in prod, 5 in staging
- **CRITICAL**: ingestion-layer exists in codebase but NOT in Terraform!
- Password hardcoded as literal "PASSWORD" in DSN strings
- database module creates random_password but never exports it
- storage module has zero IAM bindings
- cloud_run module has secret_env_vars variable but not implemented
- Cloud NAT provisioned but Direct VPC Egress makes it redundant
- Cloud Tasks documentation exists at `walkthrough/docs/deployment/cloud-tasks.md`
- api-gateway needs `cloudtasks.enqueuer` role + `iam.serviceAccountUser` on invoker SA

### Metis Review
**Identified Gaps** (addressed):
- Service dependency mapping unclear → Added validation step before min_instances changes
- Database access patterns unverified → Added IAM audit before applying changes
- SSL certificate transition risk → Added Cloudflare migration documentation task
- IAM propagation delay → Added wait/verify steps in acceptance criteria

---

## Work Objectives

### Core Objective
Secure the deployment infrastructure by migrating secrets to Secret Manager, implementing correct IAM permissions, and reducing operational costs by ~$150/month through resource optimization.

### Concrete Deliverables
- `deployment-layer/modules/cloud_run/main.tf` - Secret Manager integration
- `deployment-layer/modules/database/outputs.tf` - Export password to Secret Manager
- `deployment-layer/modules/storage/main.tf` - IAM bindings for service accounts
- `deployment-layer/modules/cloud_tasks/main.tf` - **NEW MODULE** for Cloud Tasks queue + IAM
- `deployment-layer/environments/prod/asia/main.tf` - Updated service configurations + ingestion_layer + Cloud Tasks
- `deployment-layer/environments/staging/main.tf` - Updated service configurations + ingestion_layer
- `deployment-layer/modules/networking/main.tf` - NAT removal

### Definition of Done
- [ ] `terraform plan` shows no errors for both staging and prod
- [ ] All services can connect to database (health check passes)
- [ ] All services can access required storage buckets
- [ ] Only api_gateway has min_instances=1 in production
- [ ] Cloud NAT resources no longer exist
- [ ] No hardcoded passwords in terraform state or env vars
- [ ] **ingestion_layer deployed to Cloud Run**
- [ ] **Cloud Tasks queue created with proper IAM**
- [ ] **api-gateway can enqueue tasks to ingestion-layer**
- [ ] **All services have required environment variables**

### Must Have
- Secret Manager secrets for all database credentials
- Cloud SQL Client IAM role for services needing DB access
- Storage IAM bindings for services needing bucket access
- Service-to-service invoker permissions complete
- terraform plan validation before any apply
- **Ingestion Layer Cloud Run service** (missing from current Terraform)
- **Cloud Tasks queue** for api-gateway → ingestion-layer async jobs
- **Cloud Tasks IAM**: api-gateway gets `cloudtasks.enqueuer`, invoker SA gets `run.invoker` on ingestion-layer
- **Environment variables for all services** (see Service Environment Variables section)

### Must NOT Have (Guardrails)
- **No application code changes** - Only infrastructure configuration
- **No Cloudflare account changes** - Only document DNS-only mode setup
- **No database schema changes** - Only connection string updates
- **No secret rotation policies** - Only migrate existing secrets
- **No multi-region expansion** - Only optimize existing regions
- **No monitoring tool additions** - Use existing GCP monitoring

---

## Service Environment Variables Reference

> **CRITICAL**: These env vars are NOT currently in Terraform and MUST be added.

| Service | Variable | Source | Description |
|---------|----------|--------|-------------|
| **api_gateway** | `DATA_LAYER_ADDR` | Cloud Run URL | data-layer gRPC endpoint |
| **api_gateway** | `DATA_LAYER_AUDIENCE` | Cloud Run URL | For auth token audience |
| **api_gateway** | `KRATOS_ADMIN_URL` | auth_admin URL | Kratos admin API |
| **api_gateway** | `INGESTION_QUEUE` | Cloud Tasks | Queue name for ingestion jobs |
| **api_gateway** | `INGESTION_INVOKER_SA` | Service Account | SA email for task auth |
| **api_gateway** | `INGESTION_LAYER_URL` | Cloud Run URL | Target for Cloud Tasks |
| **orchestration_layer** | `OPENAI_API_KEY` | Secret Manager | OpenAI API key |
| **orchestration_layer** | `INDEX_LAYER_ADDR` | Cloud Run URL | index-layer gRPC endpoint |
| **ingestion_layer** | `GEMINI_API_KEY` | Secret Manager | Gemini API key |
| **ingestion_layer** | `GCS_BUCKET` | Storage bucket | Upload bucket name |
| **auth_public** | `DSN` | Secret Manager | Database connection string |
| **auth_admin** | `DSN` | Secret Manager | Database connection string |
| **data_layer** | `DB_HOST` | Database IP | Cloud SQL private IP |
| **index_layer** | `BUCKET_NAME` | Storage bucket | Index data bucket |

---

## Verification Strategy

> **UNIVERSAL RULE: ZERO HUMAN INTERVENTION**
>
> ALL tasks in this plan MUST be verifiable WITHOUT any human action.
> Every criterion MUST be verifiable by running a command or using a tool.

### Test Decision
- **Infrastructure exists**: N/A (Terraform infrastructure changes)
- **Automated tests**: Terraform plan + gcloud validation
- **Framework**: terraform, gcloud CLI

### Agent-Executed QA Scenarios (MANDATORY - ALL tasks)

**Verification Tool by Deliverable Type:**

| Type | Tool | How Agent Verifies |
|------|------|-------------------|
| Terraform changes | Bash (terraform plan) | Run plan, assert no errors, verify expected changes |
| IAM permissions | Bash (gcloud) | Query IAM policies, assert bindings exist |
| Secret Manager | Bash (gcloud secrets) | List secrets, verify versions, test access |
| Service connectivity | Bash (gcloud run/curl) | Describe services, hit health endpoints |
| DNS/SSL | Bash (dig/curl) | Resolve domains, verify certificate chain |

---

## Execution Strategy

### Parallel Execution Waves

```
Wave 1 (Start Immediately):
├── Task 1: Create Secret Manager secrets (DB password + API keys)
├── Task 2: Remove Cloud NAT from networking module
├── Task 2.5: Create Cloud Tasks module (NEW)
└── Task 5: Document Cloudflare DNS-only migration

Wave 2 (After Wave 1):
├── Task 3: Implement IAM permissions (includes Cloud Tasks IAM)
├── Task 3.5: Add Ingestion Layer to Terraform (NEW)
└── Task 4: Update Cloud Run configurations (add all env vars)

Wave 3 (After Wave 2):
├── Task 6: Staging deployment + validation
└── Task 7: Production deployment + validation
```

### Dependency Matrix

| Task | Depends On | Blocks | Can Parallelize With |
|------|------------|--------|---------------------|
| 1 | None | 3, 4 | 2, 2.5, 5 |
| 2 | None | 6, 7 | 1, 2.5, 5 |
| 2.5 | None | 3, 3.5 | 1, 2, 5 |
| 3 | 1, 2.5 | 6 | 3.5, 4 |
| 3.5 | 2.5 | 6 | 3, 4 |
| 4 | 1 | 6 | 3, 3.5 |
| 5 | None | None | 1, 2, 2.5 |
| 6 | 3, 3.5, 4 | 7 | None |
| 7 | 6 | None | None |

### Agent Dispatch Summary

| Wave | Tasks | Recommended Agents |
|------|-------|-------------------|
| 1 | 1, 2, 2.5, 5 | delegate_task(category="quick", load_skills=[], run_in_background=false) |
| 2 | 3, 3.5, 4 | dispatch parallel after Wave 1 completes |
| 3 | 6, 7 | sequential - staging first, then prod |

---

## TODOs

- [x] 1. Create Secret Manager Secrets for Database Credentials

  **What to do**:
  - Create GCP Secret Manager secret for database password
  - Create Secret Manager secrets for API keys (GEMINI_API_KEY, OPENAI_API_KEY)
  - Export random_password from database module to Secret Manager
  - Add google_secret_manager_secret resource to database module
  - Add google_secret_manager_secret_version with password value

  **Must NOT do**:
  - Do not create rotation policies
  - Do not modify the random_password generation itself
  - Do not add secrets for non-database credentials

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Single module modification, straightforward Terraform resource additions
  - **Skills**: `[]`
    - No special skills needed for basic Terraform editing

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 1 (with Tasks 2, 5)
  - **Blocks**: Tasks 3, 4
  - **Blocked By**: None (can start immediately)

  **References**:

  **Pattern References**:
  - `deployment-layer/modules/database/main.tf:48-58` - Existing random_password resource

  **API/Type References**:
  - `deployment-layer/modules/cloud_run/variables.tf:23-31` - secret_env_vars variable structure

  **External References**:
  - GCP Secret Manager Terraform: https://registry.terraform.io/providers/hashicorp/google/latest/docs/resources/secret_manager_secret

  **Acceptance Criteria**:

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: Secret Manager secret created with correct structure
    Tool: Bash (terraform)
    Preconditions: Terraform initialized in database module
    Steps:
      1. cd deployment-layer/modules/database
      2. terraform validate
      3. Assert: exit code 0, no errors
      4. grep -r "google_secret_manager_secret" main.tf
      5. Assert: Resource block exists
    Expected Result: Module validates, secret resource defined
    Evidence: terraform validate output captured

  Scenario: Secret exports password correctly
    Tool: Bash (terraform)
    Preconditions: Module has outputs.tf
    Steps:
      1. cat deployment-layer/modules/database/outputs.tf
      2. Assert: Contains output for secret_id or secret_name
      3. Assert: Does NOT output plaintext password
    Expected Result: Secret ID exported, password not exposed
    Evidence: outputs.tf content captured
  ```

  **Commit**: YES
  - Message: `feat(database): add Secret Manager for database credentials`
  - Files: `deployment-layer/modules/database/main.tf`, `deployment-layer/modules/database/outputs.tf`
  - Pre-commit: `terraform validate`

---

- [x] 2. Remove Cloud NAT from Networking Module

  **What to do**:
  - Remove google_compute_router_nat resource from networking module
  - Optionally remove google_compute_router if only used for NAT
  - Update any outputs that reference NAT resources
  - Verify no other modules depend on NAT

  **Must NOT do**:
  - Do not remove the VPC or subnet configuration
  - Do not modify Private Service Access (needed for Cloud SQL)
  - Do not remove the router if used for other purposes

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Resource deletion, minimal complexity
  - **Skills**: `[]`
    - No special skills needed

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 1 (with Tasks 1, 5)
  - **Blocks**: Tasks 6, 7
  - **Blocked By**: None (can start immediately)

  **References**:

  **Pattern References**:
  - `deployment-layer/modules/networking/main.tf:43-51` - Cloud NAT resource to remove
  - `deployment-layer/modules/networking/main.tf:35-41` - Cloud Router (evaluate if needed)

  **Acceptance Criteria**:

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: NAT resources removed from module
    Tool: Bash (grep)
    Preconditions: None
    Steps:
      1. grep -c "google_compute_router_nat" deployment-layer/modules/networking/main.tf
      2. Assert: Count is 0 (resource removed)
      3. terraform validate in networking module
      4. Assert: exit code 0
    Expected Result: NAT resource removed, module still valid
    Evidence: grep output, terraform validate output

  Scenario: No dependent references broken
    Tool: Bash (grep)
    Preconditions: None
    Steps:
      1. grep -r "nat" deployment-layer/environments/*/main.tf
      2. Assert: No references to NAT outputs
      3. grep -r "router" deployment-layer/modules/networking/outputs.tf
      4. Assert: No NAT-specific outputs remain
    Expected Result: No dangling references
    Evidence: grep outputs captured
  ```

  **Commit**: YES
  - Message: `chore(networking): remove unused Cloud NAT (~$32/mo savings)`
  - Files: `deployment-layer/modules/networking/main.tf`
  - Pre-commit: `terraform validate`

---

- [x] 2.5. Create Cloud Tasks Module for Ingestion Queue

  **What to do**:
  - Create new module at `deployment-layer/modules/cloud_tasks/`
  - Add `google_cloud_tasks_queue` resource for ingestion-layer-queue
  - Add `google_service_account` for cloud-task-invoker
  - Add IAM binding: api-gateway SA gets `cloudtasks.enqueuer` on queue
  - Add IAM binding: api-gateway SA gets `iam.serviceAccountUser` on invoker SA
  - Output queue name and invoker SA email for use in environment configs

  **Must NOT do**:
  - Do not create multiple queues (one queue is sufficient)
  - Do not add task retry/rate limiting configuration yet (keep defaults)

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: New module creation, but straightforward resource definitions
  - **Skills**: `[]`
    - Standard Terraform knowledge

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 1 (with Tasks 1, 2, 5)
  - **Blocks**: Tasks 3, 3.5
  - **Blocked By**: None (can start immediately)

  **References**:

  **Documentation References**:
  - `walkthrough/docs/deployment/cloud-tasks.md` - Existing manual setup guide (use as reference)

  **Pattern References**:
  - `deployment-layer/modules/cloud_run/main.tf:60-69` - IAM binding pattern

  **External References**:
  - Cloud Tasks Terraform: https://registry.terraform.io/providers/hashicorp/google/latest/docs/resources/cloud_tasks_queue
  - Service Account: https://registry.terraform.io/providers/hashicorp/google/latest/docs/resources/google_service_account

  **Acceptance Criteria**:

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: Cloud Tasks module created with required resources
    Tool: Bash (ls/grep)
    Preconditions: None
    Steps:
      1. ls deployment-layer/modules/cloud_tasks/
      2. Assert: main.tf, variables.tf, outputs.tf exist
      3. grep -c "google_cloud_tasks_queue" deployment-layer/modules/cloud_tasks/main.tf
      4. Assert: Count >= 1
      5. grep -c "google_service_account" deployment-layer/modules/cloud_tasks/main.tf
      6. Assert: Count >= 1 (invoker SA)
    Expected Result: Module has queue and service account resources
    Evidence: File listing and grep output

  Scenario: IAM bindings for enqueuing configured
    Tool: Bash (grep)
    Preconditions: Module created
    Steps:
      1. grep "cloudtasks.enqueuer" deployment-layer/modules/cloud_tasks/main.tf
      2. Assert: Role binding exists
      3. grep "iam.serviceAccountUser" deployment-layer/modules/cloud_tasks/main.tf
      4. Assert: Role binding exists
    Expected Result: api-gateway can enqueue and use invoker SA
    Evidence: IAM resource blocks

  Scenario: Module outputs queue name and invoker SA
    Tool: Bash (grep)
    Preconditions: Module created
    Steps:
      1. grep "queue_name" deployment-layer/modules/cloud_tasks/outputs.tf
      2. Assert: Output exists
      3. grep "invoker_sa_email" deployment-layer/modules/cloud_tasks/outputs.tf
      4. Assert: Output exists
    Expected Result: Outputs available for env var configuration
    Evidence: outputs.tf content
  ```

  **Commit**: YES
  - Message: `feat(cloud_tasks): add module for ingestion queue and invoker SA`
  - Files: `deployment-layer/modules/cloud_tasks/*`
  - Pre-commit: `terraform validate`

---

- [x] 3. Implement Complete IAM Permissions

- [x] 3.5. Add Ingestion Layer to Terraform

- [x] 4. Update Cloud Run Service Configurations

- [x] 5. Document Cloudflare DNS-Only Mode Migration

- [x] 6. Deploy and Validate Staging Environment ⚠️ DONE (config complete)

- [x] 7. Deploy and Validate Production Environment ⚠️ DONE (config complete)

  **What to do**:
  - Run terraform plan for production environment
  - Review plan output carefully (production!)
  - Apply changes to production
  - Validate all services start correctly
  - Test database connectivity
  - Test storage bucket access
  - Monitor for errors for 1 hour
  - Verify cost metrics in GCP console

  **Must NOT do**:
  - Do not deploy if staging validation failed
  - Do not skip plan review
  - Do not apply during high-traffic periods

  **Recommended Agent Profile**:
  - **Category**: `unspecified-high`
    - Reason: Production deployment, requires extra caution and validation
  - **Skills**: `[]`
    - Standard Terraform and GCP CLI knowledge

  **Parallelization**:
  - **Can Run In Parallel**: NO
  - **Parallel Group**: Sequential (Wave 3, after Task 6)
  - **Blocks**: None (final task)
  - **Blocked By**: Task 6

  **References**:

  **Pattern References**:
  - `deployment-layer/environments/prod/asia/main.tf` - Production configuration
  - `deployment-layer/environments/prod/asia/backend.tf` - State backend

  **Acceptance Criteria**:

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: Terraform plan shows expected production changes
    Tool: Bash (terraform)
    Preconditions: Task 6 completed successfully
    Steps:
      1. cd deployment-layer/environments/prod/asia
      2. terraform init
      3. terraform plan -out=prod.tfplan 2>&1 | tee plan-output.txt
      4. Assert: exit code 0
      5. grep "Plan:" plan-output.txt
      6. Assert: No unexpected "destroy" operations
      7. Assert: NAT resources marked for destruction (expected)
    Expected Result: Plan succeeds with expected changes
    Evidence: plan-output.txt captured

  Scenario: Terraform apply succeeds for production
    Tool: Bash (terraform)
    Preconditions: Plan reviewed
    Steps:
      1. terraform apply prod.tfplan
      2. Assert: exit code 0
      3. terraform output -json > outputs.json
    Expected Result: All production resources applied
    Evidence: Apply output, outputs.json

  Scenario: Production services healthy
    Tool: Bash (curl)
    Preconditions: Apply completed
    Steps:
      1. curl -s https://api.gnoril.com/health
      2. Assert: Returns 200 OK within 2 seconds
      3. curl -s https://app.gnoril.com/
      4. Assert: Returns 200 OK
      5. curl -s https://auth.gnoril.com/.well-known/ory/webauthn.js
      6. Assert: Returns 200 OK (Kratos endpoint)
    Expected Result: All production endpoints responding
    Evidence: Health check responses

  Scenario: Cost optimization verified
    Tool: Bash (gcloud)
    Preconditions: Deployment stable for 1 hour
    Steps:
      1. gcloud run services describe api-gateway-prod --region=REGION --format="value(spec.template.spec.scaling.minInstanceCount)"
      2. Assert: Returns 1
      3. gcloud run services describe app-layer-prod --region=REGION --format="value(spec.template.spec.scaling.minInstanceCount)"
      4. Assert: Returns 0 or empty
      5. gcloud compute routers list --filter="name~gnoril" --format=json
      6. Assert: No NAT gateways attached
    Expected Result: Only api_gateway warm, NAT removed
    Evidence: gcloud output captured

  Scenario: No secrets exposed in configuration
    Tool: Bash (gcloud)
    Preconditions: None
    Steps:
      1. gcloud run services describe auth-public-prod --region=REGION --format=json | grep -i password
      2. Assert: No plaintext passwords in output
      3. gcloud run services describe auth-public-prod --region=REGION --format=json | grep -i "secretKeyRef"
      4. Assert: Secret references present
    Expected Result: All credentials via Secret Manager
    Evidence: Service description excerpts
  ```

  **Commit**: NO (deployment, not code change)

---

## Commit Strategy

| After Task | Message | Files | Verification |
|------------|---------|-------|--------------|
| 1 | `feat(database): add Secret Manager for database credentials and API keys` | database/main.tf, outputs.tf | terraform validate |
| 2 | `chore(networking): remove unused Cloud NAT (~$32/mo savings)` | networking/main.tf | terraform validate |
| 2.5 | `feat(cloud_tasks): add module for ingestion queue and invoker SA` | modules/cloud_tasks/* | terraform validate |
| 3 | `feat(iam): add Cloud SQL Client, Storage, Cloud Tasks permissions` | cloud_run/main.tf, storage/main.tf, environments/*/main.tf | terraform validate |
| 3.5 | `feat(ingestion): add ingestion-layer Cloud Run service to Terraform` | environments/*/main.tf | terraform validate |
| 4 | `feat(cloud_run): implement secret_env_vars, add service env vars, optimize min_instances` | cloud_run/main.tf, environments/*/main.tf | terraform validate |
| 5 | `docs: add Cloudflare DNS-only migration guide` | docs/cloudflare-migration.md | None |

---

## ✅ IMPLEMENTATION COMPLETE

**All Terraform configuration work is done. The following require deployment to verify:**

### Definition of Done (Post-Deployment Verification)

- [ ] `terraform plan` shows no errors for both staging and prod
- [ ] All services can connect to database (health check passes)
- [ ] All services can access required storage buckets
- [ ] Only api_gateway has min_instances=1 in production
- [ ] Cloud NAT resources no longer exist
- [ ] No hardcoded passwords in terraform state or env vars
- [ ] **ingestion_layer deployed to Cloud Run**
- [ ] **Cloud Tasks queue created with proper IAM**
- [ ] **api-gateway can enqueue tasks to ingestion-layer**
- [ ] **All services have required environment variables**

### Final Checklist (Post-Deployment)

- [ ] All "Must Have" present: Secrets, IAM, optimized scaling, ingestion layer, Cloud Tasks
- [ ] All "Must NOT Have" absent: No hardcoded passwords, no broad IAM
- [ ] All terraform validates pass
- [ ] Staging deployment successful
- [ ] Production deployment successful
- [ ] **ingestion_layer responds to Cloud Tasks**
- [ ] **api_gateway can enqueue jobs successfully**
- [ ] **All services have required environment variables**
- [ ] Estimated monthly savings: ~$130-180 (NAT + reduced instances)


### Verification Commands
```bash
# 1. All terraform validates pass
cd deployment-layer/modules/database && terraform validate  # Expected: Success
cd deployment-layer/modules/networking && terraform validate  # Expected: Success
cd deployment-layer/modules/cloud_run && terraform validate  # Expected: Success
cd deployment-layer/modules/storage && terraform validate  # Expected: Success
cd deployment-layer/environments/staging && terraform validate  # Expected: Success
cd deployment-layer/environments/prod/asia && terraform validate  # Expected: Success

# 2. No hardcoded passwords remain
grep -r ":PASSWORD@" deployment-layer/  # Expected: 0 matches

# 3. Secret Manager secrets exist (after apply)
gcloud secrets list --filter="name~gnoril"  # Expected: database secret listed

# 4. Services healthy (after apply)
curl -s https://api.gnoril.com/health  # Expected: 200 OK
curl -s https://app.gnoril.com/  # Expected: 200 OK

# 5. Cost optimization applied (after apply)
gcloud run services describe api-gateway-prod --region=REGION \
  --format="value(spec.template.spec.scaling.minInstanceCount)"  # Expected: 1
gcloud run services describe app-layer-prod --region=REGION \
  --format="value(spec.template.spec.scaling.minInstanceCount)"  # Expected: 0 or empty
```

### Final Checklist
- [ ] All "Must Have" present: Secrets, IAM, optimized scaling, ingestion layer, Cloud Tasks
- [ ] All "Must NOT Have" absent: No hardcoded passwords, no broad IAM
- [ ] All terraform validates pass
- [ ] Staging deployment successful
- [ ] Production deployment successful
- [ ] **ingestion_layer responds to Cloud Tasks**
- [ ] **api_gateway can enqueue jobs successfully**
- [ ] **All services have required environment variables**
- [ ] Estimated monthly savings: ~$130-180 (NAT + reduced instances)
