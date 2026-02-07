resource "google_storage_bucket" "uploads" {
  name          = "gnoril-uploads-${var.environment}-${var.region}-${var.project_id}"
  location      = var.region
  project       = var.project_id
  force_destroy = var.force_destroy

  uniform_bucket_level_access = true

  cors {
    origin          = ["*"]
    method          = ["GET", "HEAD", "PUT", "POST", "DELETE"]
    response_header = ["*"]
    max_age_seconds = 3600
  }
}

resource "google_storage_bucket" "index_data" {
  name          = "gnoril-index-${var.environment}-${var.region}-${var.project_id}"
  location      = var.region
  project       = var.project_id
  force_destroy = var.force_destroy

  uniform_bucket_level_access = true
}

resource "google_storage_bucket_iam_member" "uploads_uploader" {
  for_each = toset(var.uploader_service_accounts)
  bucket   = google_storage_bucket.uploads.name
  role     = "roles/storage.objectAdmin"
  member   = "serviceAccount:${each.value}"
}

resource "google_storage_bucket_iam_member" "index_reader" {
  for_each = toset(var.index_reader_service_accounts)
  bucket   = google_storage_bucket.index_data.name
  role     = "roles/storage.objectViewer"
  member   = "serviceAccount:${each.value}"
}
