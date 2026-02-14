resource "google_sql_database_instance" "default" {
  name             = "gnoril-db-staging"
  database_version = "POSTGRES_15"
  region           = var.region

  settings {
    tier              = "db-f1-micro"
    availability_type = "ZONAL"
    
    ip_configuration {
      ipv4_enabled    = true 
      # For now, allowing public IP with authorized networks (to be restricted later or switched to private IP)
      # In a real staging/prod env, we'd use private_network.
    }
  }

  deletion_protection  = false # For staging/dev ease of destruction
}

resource "google_sql_database" "database" {
  name     = "gnoril"
  instance = google_sql_database_instance.default.name
}

resource "google_sql_user" "users" {
  name     = var.db_user
  instance = google_sql_database_instance.default.name
  password = var.db_password
}

# Kratos Database (on same instance for staging cost savings)
resource "google_sql_database" "kratos_database" {
  name     = "kratos"
  instance = google_sql_database_instance.default.name
}

resource "google_sql_user" "kratos_user" {
  name     = var.kratos_db_user
  instance = google_sql_database_instance.default.name
  password = var.kratos_db_password
}

# Shared service account for inter-service communication
# Public-facing services (api-gateway, etc.) run as this SA
# Internal services grant roles/run.invoker to this SA
resource "google_service_account" "cloud_run_invoker" {
  account_id   = "gnoril-staging-invoker"
  display_name = "Gnoril Staging Cloud Run Invoker"
  project      = var.project_id
}
