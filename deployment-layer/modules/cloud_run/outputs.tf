output "service_name" {
  value = google_cloud_run_v2_service.default.name
}

output "service_url" {
  value = google_cloud_run_v2_service.default.uri
}

output "service_id" {
  value = google_cloud_run_v2_service.default.id
}

output "service_email" {
  value = google_cloud_run_v2_service.default.service_account != "" ? google_cloud_run_v2_service.default.service_account : "default" 
  # Note: A real implementation likely creates a custom SA per service. 
  # For now, default typically uses the Compute Engine Default SA, which is not ideal for least privilege.
  # We should probably create a service account in the module.
}
