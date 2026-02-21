resource "google_cloud_run_service" "data_layer" {
  name     = "gnoril-data-layer-production"
  location = var.region

  template {
    metadata {
      annotations = {
        "run.googleapis.com/cloudsql-instances" = var.cloud_sql_instance_connection_name
        "autoscaling.knative.dev/maxScale"      = "5"
      }
    }

    spec {
      containers {
        image = var.image_url

        ports {
          container_port = 8080
        }

        env {
          name  = "DB_HOST"
          value = "/cloudsql/${var.cloud_sql_instance_connection_name}"
        }
        env {
          name  = "DB_PORT"
          value = "5432"
        }
        env {
          name  = "DB_USER"
          value = var.db_user
        }
        env {
          name  = "DB_PASSWORD"
          value = var.db_password
        }
        env {
          name  = "DB_NAME"
          value = var.db_name
        }
        env {
          name  = "DB_SSLMODE"
          value = "disable"
        }
        env {
          name  = "SEED_DATA"
          value = "true"
        }

      }
    }
  }

  traffic {
    percent         = 100
    latest_revision = true
  }
}

# INTERNAL: Only allow the shared service account to invoke this service
resource "google_cloud_run_service_iam_member" "invoker" {
  service  = google_cloud_run_service.data_layer.name
  location = google_cloud_run_service.data_layer.location
  role     = "roles/run.invoker"
  member   = "serviceAccount:${var.invoker_service_account_email}"
}
