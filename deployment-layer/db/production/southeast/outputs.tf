output "instance_connection_name" {
  value       = google_sql_database_instance.default.connection_name
  description = "The connection name of the master instance to be used in connection strings"
}

output "public_ip_address" {
  value       = google_sql_database_instance.default.public_ip_address
  description = "The public IP address of the master instance"
}

output "db_user" {
  value = google_sql_user.users.name
}

output "db_password" {
  value     = google_sql_user.users.password
  sensitive = true
}

output "db_name" {
  value = google_sql_database.database.name
}

output "kratos_db_user" {
  value = google_sql_user.kratos_user.name
}

output "kratos_db_password" {
  value     = google_sql_user.kratos_user.password
  sensitive = true
}

output "invoker_service_account_email" {
  value       = google_service_account.cloud_run_invoker.email
  description = "Email of the shared service account for inter-service communication"
}
