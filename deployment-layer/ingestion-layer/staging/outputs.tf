output "service_url" {
  value = google_cloud_run_service.ingestion_layer.status[0].url
}
