output "kratos_public_url" {
  value = google_cloud_run_service.kratos_public.status[0].url
}

output "kratos_admin_url" {
  value = google_cloud_run_service.kratos_admin.status[0].url
}
