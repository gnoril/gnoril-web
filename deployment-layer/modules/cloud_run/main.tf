resource "google_cloud_run_v2_service" "default" {
  name     = var.service_name
  location = var.region
  project  = var.project_id
  ingress  = var.ingress

  template {
    containers {
      image = var.image

      resources {
        limits = {
          cpu    = var.cpu
          memory = var.memory
        }
      }

      ports {
        container_port = var.container_port
      }

      dynamic "env" {
        for_each = var.env_vars
        content {
          name  = env.key
          value = env.value
        }
      }

      # Secret environment variables from Secret Manager
      dynamic "env" {
        for_each = var.secret_env_vars
        content {
          name = env.value.name
          value_source {
            secret_key_ref {
              secret  = env.value.secret
              version = env.value.version
            }
          }
        }
      }
    }

    scaling {
      min_instance_count = var.min_instances
      max_instance_count = var.max_instances
    }

    # Direct VPC Egress
    vpc_access {
      network_interfaces {
        network    = "default" # Usually ignored if subnetwork is specified, but v2 api structure varies.
        subnetwork = var.vpc_subnetwork
      }
      egress = var.vpc_egress
    }
  }
}

# IAM Policy for Public Access (or lack thereof)
resource "google_cloud_run_service_iam_member" "public_access" {
  count    = var.allow_unauthenticated ? 1 : 0
  location = google_cloud_run_v2_service.default.location
  project  = google_cloud_run_v2_service.default.project
  service  = google_cloud_run_v2_service.default.name
  role     = "roles/run.invoker"
  member   = "allUsers"
}

# IAM Policy for Specific Invokers (Service-to-Service)
resource "google_cloud_run_service_iam_member" "invokers" {
  for_each = toset(var.invoker_sa_emails)

  location = google_cloud_run_v2_service.default.location
  project  = google_cloud_run_v2_service.default.project
  service  = google_cloud_run_v2_service.default.name
  role     = "roles/run.invoker"
  member   = "serviceAccount:${each.value}"
}

# Domain Mapping
resource "google_cloud_run_domain_mapping" "default" {
  count    = var.domain_mapping != "" ? 1 : 0
  location = var.region
  name     = var.domain_mapping
  project  = var.project_id

  metadata {
    namespace = var.project_id
  }

  spec {
    route_name = google_cloud_run_v2_service.default.name
  }
}

# Cloud SQL Client IAM - for services that need database access
resource "google_project_iam_member" "cloud_sql_client" {
  for_each = toset(var.cloud_sql_client_sas)
  project  = var.project_id
  role     = "roles/cloudsql.client"
  member   = "serviceAccount:${each.value}"
}
