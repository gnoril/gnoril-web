resource "google_cloud_run_service" "landing_layer" {
  name     = "gnoril-landing-layer-staging"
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
          container_port = 80
        }

        env {
          name  = "VITE_API_BASE_URL"
          value = "/api"
        }
      }
    }
  }

  traffic {
    percent         = 100
    latest_revision = true
  }
}

resource "google_cloud_run_service_iam_member" "landing_public" {
  service  = google_cloud_run_service.landing_layer.name
  location = google_cloud_run_service.landing_layer.location
  role     = "roles/run.invoker"
  member   = "allUsers"
}
