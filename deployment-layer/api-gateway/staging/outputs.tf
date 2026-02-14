output "service_url" {
  value = google_cloud_run_service.api_gateway.status[0].url
}

output "gcs_bucket_name" {
  value = google_storage_bucket.book_storage.name
}
