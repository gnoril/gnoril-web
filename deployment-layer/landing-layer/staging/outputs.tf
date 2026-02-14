output "service_url" {
  value = google_cloud_run_service.landing_layer.status[0].url
}
