locals {
  instance_name = "gnoril-db-${var.environment}-${var.region}"
}

resource "random_id" "db_name_suffix" {
  byte_length = 4
}

# Cloud SQL Instance
resource "google_sql_database_instance" "master" {
  name                = "${local.instance_name}-${random_id.db_name_suffix.hex}"
  database_version    = var.database_version
  region              = var.region
  project             = var.project_id
  deletion_protection = var.deletion_protection

  settings {
    tier              = var.tier
    availability_type = var.availability_type
    activation_policy = "ALWAYS"

    ip_configuration {
      ipv4_enabled    = false # Private IP only
      private_network = var.network_self_link
    }

    backup_configuration {
      enabled    = true
      start_time = "04:00"
    }

    insights_config {
      query_insights_enabled = true
    }
  }

  depends_on = [var.private_vpc_connection]
}

# Database
resource "google_sql_database" "database" {
  name     = "gnoril_db"
  instance = google_sql_database_instance.master.name
  project  = var.project_id
}

# User
resource "random_password" "password" {
  length  = 16
  special = false # Simpler for connection strings
}

resource "google_sql_user" "users" {
  name     = "gnoril_user"
  instance = google_sql_database_instance.master.name
  password = random_password.password.result
  project  = var.project_id
}

# Secret Manager Secrets
resource "google_secret_manager_secret" "db_password" {
  project   = var.project_id
  secret_id = "gnoril-db-password-${var.environment}"

  replication {
    auto {}
  }

  labels = {
    environment = var.environment
    managed_by  = "terraform"
  }
}

resource "google_secret_manager_secret" "gemini_api_key" {
  project   = var.project_id
  secret_id = "gnoril-gemini-api-key-${var.environment}"

  replication {
    auto {}
  }

  labels = {
    environment = var.environment
    managed_by  = "terraform"
  }
}

resource "google_secret_manager_secret" "openai_api_key" {
  project   = var.project_id
  secret_id = "gnoril-openai-api-key-${var.environment}"

  replication {
    auto {}
  }

  labels = {
    environment = var.environment
    managed_by  = "terraform"
  }
}

# Secret Versions - populate with actual values
resource "google_secret_manager_secret_version" "db_password_version" {
  secret      = google_secret_manager_secret.db_password.id
  secret_data = random_password.password.result
}

# For API keys, we use a placeholder that should be updated via gcloud or console
# These are critical secrets that should be set outside of Terraform
variable "gemini_api_key_value" {
  description = "Gemini API key value (set outside of Terraform for security)"
  type        = string
  default     = "UPDATE_ME_VIA_GCLOUD_SECRET_MANAGER"
  sensitive   = true
}

variable "openai_api_key_value" {
  description = "OpenAI API key value (set outside of Terraform for security)"
  type        = string
  default     = "UPDATE_ME_VIA_GCLOUD_SECRET_MANAGER"
  sensitive   = true
}

resource "google_secret_manager_secret_version" "gemini_api_key_version" {
  secret      = google_secret_manager_secret.gemini_api_key.id
  secret_data = var.gemini_api_key_value
}

resource "google_secret_manager_secret_version" "openai_api_key_version" {
  secret      = google_secret_manager_secret.openai_api_key.id
  secret_data = var.openai_api_key_value
}

# OIDC Credentials for Kratos (Google, GitHub, Microsoft)
resource "google_secret_manager_secret" "kratos_oidc_google" {
  project   = var.project_id
  secret_id = "gnoril-kratos-oidc-google-${var.environment}"

  replication {
    auto {}
  }

  labels = {
    environment = var.environment
    managed_by  = "terraform"
  }
}

resource "google_secret_manager_secret" "kratos_oidc_github" {
  project   = var.project_id
  secret_id = "gnoril-kratos-oidc-github-${var.environment}"

  replication {
    auto {}
  }

  labels = {
    environment = var.environment
    managed_by  = "terraform"
  }
}

resource "google_secret_manager_secret_version" "kratos_oidc_google_version" {
  secret      = google_secret_manager_secret.kratos_oidc_google.id
  secret_data = var.oidc_google_client_secret
}

resource "google_secret_manager_secret_version" "kratos_oidc_github_version" {
  secret      = google_secret_manager_secret.kratos_oidc_github.id
  secret_data = var.oidc_github_client_secret
}

# Kratos Cookie Secret
resource "google_secret_manager_secret" "kratos_cookie_secret" {
  project   = var.project_id
  secret_id = "gnoril-kratos-cookie-secret-${var.environment}"

  replication {
    auto {}
  }

  labels = {
    environment = var.environment
    managed_by  = "terraform"
  }
}

resource "google_secret_manager_secret_version" "kratos_cookie_secret_version" {
  secret      = google_secret_manager_secret.kratos_cookie_secret.id
  secret_data = var.kratos_cookie_secret
}

# Kratos SMTP URI
resource "google_secret_manager_secret" "kratos_smtp_uri" {
  project   = var.project_id
  secret_id = "gnoril-kratos-smtp-uri-${var.environment}"

  replication {
    auto {}
  }

  labels = {
    environment = var.environment
    managed_by  = "terraform"
  }
}

resource "google_secret_manager_secret_version" "kratos_smtp_uri_version" {
  secret      = google_secret_manager_secret.kratos_smtp_uri.id
  secret_data = var.kratos_smtp_uri
}

# Microsoft OIDC
resource "google_secret_manager_secret" "kratos_oidc_microsoft" {
  project   = var.project_id
  secret_id = "gnoril-kratos-oidc-microsoft-${var.environment}"

  replication {
    auto {}
  }

  labels = {
    environment = var.environment
    managed_by  = "terraform"
  }
}

resource "google_secret_manager_secret_version" "kratos_oidc_microsoft_version" {
  secret      = google_secret_manager_secret.kratos_oidc_microsoft.id
  secret_data = var.oidc_microsoft_client_secret
}
