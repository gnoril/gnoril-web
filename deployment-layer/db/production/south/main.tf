resource "google_sql_database_instance" "default" {
  name             = "gnoril-db-prod-south"
  database_version = "POSTGRES_15"
  region           = var.region

  settings {
    tier              = "db-f1-micro"
    availability_type = "ZONAL"

    ip_configuration {
      ipv4_enabled = true
    }
  }

  deletion_protection = true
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

resource "google_sql_database" "kratos_database" {
  name     = "kratos"
  instance = google_sql_database_instance.default.name
}

resource "google_sql_user" "kratos_user" {
  name     = var.kratos_db_user
  instance = google_sql_database_instance.default.name
  password = var.kratos_db_password
}

output "instance_connection_name" {
  value = google_sql_database_instance.default.connection_name
}

output "public_ip_address" {
  value = google_sql_database_instance.default.ip_address.0.ip_address
}
