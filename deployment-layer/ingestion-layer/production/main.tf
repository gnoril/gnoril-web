resource "google_cloud_run_service" "ingestion_layer" {
  name     = "gnoril-ingestion-layer-production"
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
          container_port = 8080
        }

        env {
          name  = "DATA_LAYER_ADDR"
          value = var.data_layer_addr
        }
        env {
          name  = "INDEX_LAYER_ADDR"
          value = var.index_layer_addr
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

resource "google_cloud_run_service_iam_member" "ingestion_invoker" {
  service  = google_cloud_run_service.ingestion_layer.name
  location = google_cloud_run_service.ingestion_layer.location
  role     = "roles/run.invoker"
  member   = "serviceAccount:${var.invoker_service_account_email}"
}

output "ingestion_layer_url" {
  value = google_cloud_run_service.ingestion_layer.status[0].url
}
