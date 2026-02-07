variable "project_id" {
  type = string
}

variable "region" {
  type = string
}

variable "environment" {
  type = string
}

# Cloud Tasks Queue for Ingestion Layer
resource "google_cloud_tasks_queue" "ingestion_queue" {
  name     = "ingestion-layer-${var.environment}"
  location = var.region

  # Rate limiting - keep defaults for now
  # retry_config {
  #   max_attempts = 5
  #   max_backoff  = "600s"
  # }
}

# Service Account for Cloud Task Invoker
resource "google_service_account" "cloud_task_invoker" {
  project      = var.project_id
  account_id   = "cloud-task-invoker-${var.environment}"
  display_name = "Cloud Task Invoker for ${var.environment}"
}

# IAM: Allow api-gateway SA to enqueue tasks
resource "google_cloud_tasks_queue_iam_member" "enqueuer" {
  queue    = google_cloud_tasks_queue.ingestion_queue.name
  location = var.region
  role     = "roles/cloudtasks.enqueuer"
  member   = "serviceAccount:api-gateway-sa@${var.project_id}.iam.gserviceaccount.com"
}

# IAM: Allow api-gateway SA to use (act as) the invoker SA
resource "google_service_account_iam_member" "invoker_user" {
  service_account_id = google_service_account.cloud_task_invoker.name
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:api-gateway-sa@${var.project_id}.iam.gserviceaccount.com"
}
