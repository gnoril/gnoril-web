output "service_url" {
  value = google_cloud_run_service.app_layer.status[0].url
}
