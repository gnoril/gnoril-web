output "uploads_bucket_name" {
  value = google_storage_bucket.uploads.name
}

output "index_bucket_name" {
  value = google_storage_bucket.index_data.name
}

# Aliases for convenience
output "uploads_name" {
  value = google_storage_bucket.uploads.name
}

output "index_data_name" {
  value = google_storage_bucket.index_data.name
}
