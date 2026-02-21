resource "google_cloud_run_service" "orchestration_layer" {
  name     = "gnoril-orchestration-layer-production"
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
          container_port = 50053
          name           = "h2c"
        }


        env {
          name  = "INDEX_LAYER_ADDR"
          value = var.index_layer_addr
        }
        env {
          name  = "RETRIEVAL_LAYER_ADDR"
          value = var.retrieval_layer_addr
        }
        env {
          name  = "RETRIEVAL_LAYER_INSECURE"
          value = "false"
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
          name  = "FASTEMBED_CACHE_PATH"
          value = "/app/fastembed_cache"
        }
        env {
          name  = "PYTHONUNBUFFERED"
          value = "1"
        }
      }
    }
  }

  traffic {
    percent         = 100
    latest_revision = true
  }
}

resource "google_cloud_run_service_iam_member" "orchestration_invoker" {
  service  = google_cloud_run_service.orchestration_layer.name
  location = google_cloud_run_service.orchestration_layer.location
  role     = "roles/run.invoker"
  member   = "serviceAccount:${var.invoker_service_account_email}"
}

output "orchestration_layer_url" {
  value = google_cloud_run_service.orchestration_layer.status[0].url
}
