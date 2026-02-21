resource "google_cloud_run_service" "index_layer" {
  name     = "gnoril-index-layer-production"
  location = var.region

  template {
    metadata {
      annotations = {
        "autoscaling.knative.dev/maxScale" = "3"
      }
    }

    spec {
      service_account_name = var.invoker_service_account_email
      containers {
        image = var.image_url

        ports {
          container_port = 50052
          name           = "h2c"
        }

        env {
          name  = "INDEXING_PORT"
          value = "50052"
        }
        env {
          name  = "SEARCH_PORT"
          value = "50053"
        }
        env {
          name  = "DATA_PATH"
          value = "/app/data"
        }
        env {
          name  = "VECTOR_DIMENSION"
          value = "512"
        }
        env {
          name  = "PYTHONUNBUFFERED"
          value = "1"
        }
        env {
          name  = "GCS_BUCKET_NAME"
          value = var.gcs_bucket_name
        }
      }
    }
  }

  traffic {
    percent         = 100
    latest_revision = true
  }
}

resource "google_cloud_run_service" "search_layer" {
  name     = "gnoril-search-layer-production"
  location = var.region

  template {
    metadata {
      annotations = {
        "autoscaling.knative.dev/maxScale" = "3"
      }
    }

    spec {
      service_account_name = var.invoker_service_account_email
      containers {
        image = var.image_url

        ports {
          container_port = 50053
          name           = "h2c"
        }

        env {
          name  = "INDEXING_PORT"
          value = "50052"
        }
        env {
          name  = "SEARCH_PORT"
          value = "50053"
        }
        env {
          name  = "DATA_PATH"
          value = "/app/data"
        }
        env {
          name  = "VECTOR_DIMENSION"
          value = "512"
        }
        env {
          name  = "PYTHONUNBUFFERED"
          value = "1"
        }
        env {
          name  = "GCS_BUCKET_NAME"
          value = var.gcs_bucket_name
        }
      }
    }
  }

  traffic {
    percent         = 100
    latest_revision = true
  }
}

resource "google_cloud_run_service_iam_member" "index_invoker" {
  service  = google_cloud_run_service.index_layer.name
  location = google_cloud_run_service.index_layer.location
  role     = "roles/run.invoker"
  member   = "serviceAccount:${var.invoker_service_account_email}"
}

resource "google_cloud_run_service_iam_member" "search_invoker" {
  service  = google_cloud_run_service.search_layer.name
  location = google_cloud_run_service.search_layer.location
  role     = "roles/run.invoker"
  member   = "serviceAccount:${var.invoker_service_account_email}"
}

output "index_layer_url" {
  value = google_cloud_run_service.index_layer.status[0].url
}

output "search_layer_url" {
  value = google_cloud_run_service.search_layer.status[0].url
}
