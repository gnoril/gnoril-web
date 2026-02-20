# Get project data for dynamic references
data "google_project" "project" {
  project_id = var.project_id
}

resource "google_cloud_run_service" "api_gateway" {
  name     = "gnoril-api-gateway-staging"
  location = var.region

  template {
    metadata {
      annotations = {
        "autoscaling.knative.dev/maxScale" = "5"
      }
    }

    spec {
      service_account_name = var.invoker_service_account_email
      containers {
        image = var.image_url

        ports {
          container_port = 8085
        }


        env {
          name  = "DATA_LAYER_ADDR"
          value = var.data_layer_addr
        }
        env {
          name  = "DATA_LAYER_INSECURE"
          value = "false"
        }
        env {
          name  = "KRATOS_ADMIN_URL"
          value = var.kratos_admin_url
        }
        env {
          name  = "KRATOS_PUBLIC_URL"
          value = var.kratos_public_url
        }
        env {
          name  = "KRATOS_INSECURE"
          value = "false"
        }
        env {
          name  = "INGESTION_LAYER_URL"
          value = var.ingestion_layer_url
        }
        env {
          name  = "ORCHESTRATION_LAYER_ADDR"
          value = var.orchestration_layer_addr
        }
        env {
          name  = "ORCHESTRATION_LAYER_INSECURE"
          value = "true"
        }
        env {
          name  = "FRONTEND_URL"
          value = var.frontend_url
        }
        env {
          name  = "COOKIE_DOMAIN"
          value = var.cookie_domain
        }
        env {
          name  = "KRATOS_SESSION_COOKIE_SAME_SITE"
          value = "Lax"
        }
        # Cloud Tasks configuration
        env {
          name  = "GCS_BUCKET_NAME"
          value = google_storage_bucket.book_storage.name
        }
        env {
          name  = "APP_ENV"
          value = "production"
        }
        env {
          name  = "GCP_PROJECT_ID"
          value = var.project_id
        }
        env {
          name  = "GCP_REGION"
          value = var.region
        }
        env {
          name  = "CLOUD_TASKS_QUEUE_NAME"
          value = google_cloud_tasks_queue.book_processing.name
        }
        env {
          name  = "CLOUD_TASKS_SERVICE_ACCOUNT"
          value = var.invoker_service_account_email
        }
      }
    }
  }

  traffic {
    percent         = 100
    latest_revision = true
  }
}

resource "google_cloud_run_service_iam_member" "api_gateway_public" {
  service  = google_cloud_run_service.api_gateway.name
  location = google_cloud_run_service.api_gateway.location
  role     = "roles/run.invoker"
  member   = "allUsers"
}



# Cloud Tasks queue for book processing (api-gateway → ingestion-layer)
resource "google_cloud_tasks_queue" "book_processing" {
  name     = "book-processing"
  location = var.region
  project  = var.project_id

  rate_limits {
    max_dispatches_per_second = 5
    max_concurrent_dispatches = 3
  }

  retry_config {
    max_attempts       = 5
    max_retry_duration = "3600s"
    min_backoff        = "10s"
    max_backoff        = "300s"
  }
}

# GCS Bucket for Book Storage
resource "google_storage_bucket" "book_storage" {
  name          = "gnoril-core-storage-staging"
  location      = var.region
  force_destroy = false

  uniform_bucket_level_access = true

  cors {
    origin          = ["*"]
    method          = ["GET", "HEAD", "PUT", "POST", "DELETE"]
    response_header = ["*"]
    max_age_seconds = 3600
  }
}

# Grant Cloud Tasks Admin to the invoker service account (needed for api-gateway to create tasks)
resource "google_project_iam_member" "invoker_cloudtasks_admin" {
  project = var.project_id
  role    = "roles/cloudtasks.admin"
  member  = "serviceAccount:${var.invoker_service_account_email}"
}

# Grant Service Account User to the invoker service account (needed to impersonate service accounts for Cloud Tasks)
resource "google_project_iam_member" "invoker_sa_user" {
  project = var.project_id
  role    = "roles/iam.serviceAccountUser"
  member  = "serviceAccount:${var.invoker_service_account_email}"
}

# Grant Cloud Tasks Enqueuer to the invoker service account (needed for api-gateway to create tasks)
resource "google_project_iam_member" "invoker_cloudtasks_enqueuer" {
  project = var.project_id
  role    = "roles/cloudtasks.enqueuer"
  member  = "serviceAccount:${var.invoker_service_account_email}"
}

# Grant TokenCreator to Cloud Tasks service agent (needed to mint OIDC tokens for Cloud Run auth)
resource "google_project_iam_member" "cloudtasks_token_creator" {
  project = var.project_id
  role    = "roles/iam.serviceAccountTokenCreator"
  member  = "serviceAccount:service-${data.google_project.project.number}@gcp-sa-cloudtasks.iam.gserviceaccount.com"
}

# Grant Admin access to the invoker service account (used by api-gateway and ingestion-layer)
resource "google_storage_bucket_iam_member" "book_storage_admin" {
  bucket = google_storage_bucket.book_storage.name
  role   = "roles/storage.objectAdmin"
  member = "serviceAccount:${var.invoker_service_account_email}"
}
