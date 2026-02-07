# Work Plan: Add www.gnoril.com Domain Mapping

## TL;DR

Add `www.gnoril.com` domain mapping to the production landing layer Cloud Run service in Terraform.

**Estimated Effort**: Quick (< 30 min)
**Parallel Execution**: NO (sequential)
**Critical Path**: Edit Terraform → Plan → Apply

---

## Context

The production landing layer currently has `gnoril.com` domain mapping configured, but `www.gnoril.com` is missing. This needs to be added for proper DNS resolution.

---

## Work Objectives

### Core Objective
Add `www.gnoril.com` as an additional custom domain for the production landing layer Cloud Run service.

### Concrete Deliverables
- Updated Terraform configuration in `deployment-layer/environments/prod/asia/main.tf`
- Additional `google_cloud_run_domain_mapping` resource for `www.gnoril.com`

### Definition of Done
- [ ] Terraform plan shows no changes to existing resources (only addition)
- [ ] Terraform apply completes successfully
- [ ] Domain `www.gnoril.com` shows in Cloud Run console for landing-layer service

### Must Have
- `www.gnoril.com` domain mapping created
- References the correct landing-layer service

### Must NOT Have
- No changes to existing `gnoril.com` domain mapping
- No modifications to other services

---

## Execution Strategy

### Single Task

Edit `deployment-layer/environments/prod/asia/main.tf` to add:

```hcl
# Additional domain for www.gnoril.com (Cloud Run module only supports single domain)
resource "google_cloud_run_domain_mapping" "landing_layer_www" {
  location = var.region
  name     = "www.gnoril.com"
  project  = var.project_id

  spec {
    route_name = module.landing_layer.service_name
  }
}
```

Add this after the existing `module "landing_layer"` block (around line 137).

### Commands

```bash
# Navigate to environment directory
cd deployment-layer/environments/prod/asia

# Plan the changes
terraform plan

# Apply if plan looks correct
terraform apply
```

---

## Verification Strategy

### Agent-Executed QA Scenarios

**Scenario: Verify domain mapping resource exists in Terraform state**
- Tool: Bash
- Preconditions: Terraform apply completed
- Steps:
  1. Run: `terraform state show google_cloud_run_domain_mapping.landing_layer_www`
  2. Assert: Output contains `name = "www.gnoril.com"`
  3. Assert: Output contains `location = "<region>"`
  4. Assert: Output contains `route_name = "landing-layer-prod"`
- Expected Result: Resource exists with correct configuration
- Evidence: Terraform state output captured

**Scenario: Verify domain is visible in Cloud Run console**
- Tool: Bash (gcloud CLI)
- Preconditions: Terraform apply completed
- Steps:
  1. Run: `gcloud run domain mappings list --region=asia-south2 --filter="www.gnoril.com" --format="table(name,domain,status)"`
  2. Assert: Output contains `www.gnoril.com`
  3. Assert: Status is "READY" or "ACTIVE"
- Expected Result: Domain mapping is active
- Evidence: CLI output captured

---

## DNS Setup (Separate - Run in Cloudflare)

After Terraform apply completes, add CNAME in Cloudflare:

| Type | Name | Target | Proxy |
|------|------|--------|-------|
| CNAME | `www` | ghs.googlehosted.com | ☁️ Proxied |

---

## Success Criteria

- [ ] `google_cloud_run_domain_mapping.landing_layer_www` resource created
- [ ] Domain `www.gnoril.com` shows "READY" status in Cloud Run
- [ ] DNS CNAME record added in Cloudflare
- [ ] `https://www.gnoril.com` resolves to landing layer
