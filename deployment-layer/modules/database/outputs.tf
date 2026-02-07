output "instance_name" {
  value = google_sql_database_instance.master.name
}

output "instance_ip_address" {
  value = google_sql_database_instance.master.private_ip_address
}

output "connection_name" {
  value = google_sql_database_instance.master.connection_name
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

output "db_password_secret_id" {
  value = google_secret_manager_secret.db_password.secret_id
}

output "gemini_api_key_secret_id" {
  value = google_secret_manager_secret.gemini_api_key.secret_id
}

output "openai_api_key_secret_id" {
  value = google_secret_manager_secret.openai_api_key.secret_id
}

output "kratos_oidc_google_secret_id" {
  value = google_secret_manager_secret.kratos_oidc_google.secret_id
}

output "kratos_oidc_github_secret_id" {
  value = google_secret_manager_secret.kratos_oidc_github.secret_id
}

output "kratos_cookie_secret_id" {
  value = google_secret_manager_secret.kratos_cookie_secret.secret_id
}

output "kratos_smtp_uri_id" {
  value = google_secret_manager_secret.kratos_smtp_uri.secret_id
}

output "kratos_oidc_microsoft_secret_id" {
  value = google_secret_manager_secret.kratos_oidc_microsoft.secret_id
}
