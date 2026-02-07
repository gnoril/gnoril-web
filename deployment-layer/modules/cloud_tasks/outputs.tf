output "queue_name" {
  value = google_cloud_tasks_queue.ingestion_queue.name
}

output "queue_location" {
  value = google_cloud_tasks_queue.ingestion_queue.location
}

output "invoker_sa_email" {
  value = google_service_account.cloud_task_invoker.email
}

output "invoker_sa_name" {
  value = google_service_account.cloud_task_invoker.name
}
