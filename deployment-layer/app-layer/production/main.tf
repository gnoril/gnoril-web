resource "google_cloud_run_service" "app_layer" {
  name     = "gnoril-app-layer-production"
  location = var.region

  template {
    metadata {
      annotations = {
        "autoscaling.knative.dev/maxScale" = "3"
      }
    }

    spec {
      containers {
        image = var.image_url

        ports {
          container_port = 8080
        }

        env {
          name  = "VITE_API_BASE_URL"
          value = var.vite_api_base_url
        }
        env {
          name  = "API_GATEWAY_URL"
          value = var.api_gateway_url
        }
      }
    }
  }

  traffic {
    percent         = 100
    latest_revision = true
  }
}

resource "google_cloud_run_service_iam_member" "app_public" {
  service  = google_cloud_run_service.app_layer.name
  location = google_cloud_run_service.app_layer.location
  role     = "roles/run.invoker"
  member   = "allUsers"
}

output "app_layer_url" {
  value = google_cloud_run_service.app_layer.status[0].url
}
