output "index_service_url" {
  value       = google_cloud_run_service.index_layer.status[0].url
  description = "The URL of the indexing Cloud Run service"
}

output "search_service_url" {
  value       = google_cloud_run_service.search_layer.status[0].url
  description = "The URL of the search Cloud Run service"
}
