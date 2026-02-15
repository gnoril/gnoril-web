resource "random_password" "cookie_secret" {
  length           = 32
  special          = true
  override_special = "-_.!~"
}

# Kratos Public API
resource "google_cloud_run_service" "kratos_public" {
  name     = "gnoril-kratos-public-staging"
  location = var.region

  template {
    metadata {
      annotations = {
        "run.googleapis.com/cloudsql-instances" = var.cloud_sql_instance_connection_name
        "autoscaling.knative.dev/maxScale"      = "3"
      }
    }

    spec {
      containers {
        image = var.image_url

        ports {
          container_port = 4433
        }

        env {
          name  = "DSN"
          value = "postgres://${var.kratos_db_user}:${var.kratos_db_password}@/kratos?host=/cloudsql/${var.cloud_sql_instance_connection_name}&sslmode=disable"
        }
        env {
          name  = "KRATOS_URLS_SELF_ISSUER"
          value = var.kratos_public_url
        }
        env {
          name  = "KRATOS_URLS_ADMIN"
          value = google_cloud_run_service.kratos_admin.status[0].url
        }
        env {
          name  = "KRATOS_URLS_LOGIN_UI"
          value = "${var.app_url}/login"
        }
        env {
          name  = "KRATOS_URLS_REGISTRATION_UI"
          value = "${var.app_url}/registration"
        }
        env {
          name  = "KRATOS_URLS_ERROR_UI"
          value = "${var.app_url}/error"
        }
        env {
          name  = "KRATOS_URLS_SETTINGS_UI"
          value = "${var.app_url}/settings"
        }
        env {
          name  = "KRATOS_URLS_VERIFICATION_UI"
          value = "${var.app_url}/verification"
        }
        env {
          name  = "KRATOS_URLS_RECOVERY_UI"
          value = "${var.app_url}/recovery"
        }
        env {
          name  = "KRATOS_DEFAULT_BROWSER_RETURN_URL"
          value = "${var.app_url}/"
        }
        env {
          name  = "KRATOS_URLS_ADMIN_BASE_URL"
          value = google_cloud_run_service.kratos_admin.status[0].url
        }
        env {
          name  = "KRATOS_COURIER_SMTP_CONNECTION_URI"
          value = var.smtp_connection_uri
        }
        env {
          name  = "KRATOS_COURIER_FROM_ADDRESS"
          value = "no-reply@gnoril.com"
        }
        env {
          name  = "KRATOS_COURIER_FROM_NAME"
          value = "Gnoril Identity"
        }
        env {
          name  = "KRATOS_SECRETS_COOKIE"
          value = random_password.cookie_secret.result
        }
        env {
          name  = "KRATOS_SESSION_COOKIE_DOMAIN"
          value = var.session_domain
        }
        env {
          name  = "KRATOS_SESSION_COOKIE_SAME_SITE"
          value = "Lax"
        }
        env {
          name  = "KRATOS_SESSION_COOKIE_SECURE"
          value = "true"
        }
        env {
          name  = "KRATOS_CORS_ALLOWED_ORIGINS"
          value = var.cors_allowed_origins
        }
        env {
          name  = "KRATOS_SELFSERVICE_METHODS_LINK_ENABLED"
          value = "true"
        }
        env {
          name  = "KRATOS_SELFSERVICE_FLOWS_VERIFICATION_ENABLED"
          value = "true"
        }
        env {
          name  = "KRATOS_SELFSERVICE_FLOWS_LOGIN_ENABLED"
          value = "true"
        }
        env {
          name  = "KRATOS_SELFSERVICE_FLOWS_REGISTRATION_ENABLED"
          value = "true"
        }
        env {
          name  = "KRATOS_SELFSERVICE_METHODS_OIDC_ENABLED"
          value = "true"
        }
        env {
          name  = "KRATOS_SELFSERVICE_METHODS_PASSWORD_ENABLED"
          value = "false"
        }
        # OIDC Providers
        env {
          name  = "KRATOS_OIDC_GOOGLE_CLIENT_ID"
          value = var.oidc_google_client_id
        }
        env {
          name  = "KRATOS_OIDC_GOOGLE_CLIENT_SECRET"
          value = var.oidc_google_client_secret
        }
        env {
          name  = "KRATOS_OIDC_GITHUB_CLIENT_ID"
          value = var.oidc_github_client_id
        }
        env {
          name  = "KRATOS_OIDC_GITHUB_CLIENT_SECRET"
          value = var.oidc_github_client_secret
        }
        env {
          name  = "KRATOS_OIDC_MICROSOFT_CLIENT_ID"
          value = var.oidc_microsoft_client_id
        }
        env {
          name  = "KRATOS_OIDC_MICROSOFT_CLIENT_SECRET"
          value = var.oidc_microsoft_client_secret
        }
        env {
          name  = "KRATOS_OIDC_MICROSOFT_TENANT_ID"
          value = var.oidc_microsoft_tenant_id
        }
      }
    }
  }

  traffic {
    percent         = 100
    latest_revision = true
  }
}

# Kratos Admin API
resource "google_cloud_run_service" "kratos_admin" {
  name     = "gnoril-kratos-admin-staging"
  location = var.region

  template {
    metadata {
      annotations = {
        "run.googleapis.com/cloudsql-instances" = var.cloud_sql_instance_connection_name
        "autoscaling.knative.dev/maxScale"      = "2"
      }
    }

    spec {
      containers {
        image = var.image_url

        ports {
          container_port = 4434
        }

        env {
          name  = "DSN"
          value = "postgres://${var.kratos_db_user}:${var.kratos_db_password}@/kratos?host=/cloudsql/${var.cloud_sql_instance_connection_name}&sslmode=disable"
        }
        env {
          name  = "KRATOS_SECRETS_COOKIE"
          value = random_password.cookie_secret.result
        }
        env {
          name = "KRATOS_URLS_SELF_ISSUER"
          # Self-issuer for admin is itself (for internal tasks) or public?
          # Usually Admin refers to itself for admin tasks.
          value = var.kratos_admin_url
        }
        env {
          name  = "KRATOS_URLS_ADMIN"
          value = var.kratos_admin_url
        }
        env {
          name  = "KRATOS_DEFAULT_BROWSER_RETURN_URL"
          value = var.kratos_admin_url
        }
        env {
          name  = "KRATOS_URLS_ADMIN_BASE_URL"
          value = var.kratos_admin_url
        }
        env {
          name  = "KRATOS_URLS_LOGIN_UI"
          value = "${var.app_url}/login"
        }
        env {
          name  = "KRATOS_URLS_REGISTRATION_UI"
          value = "${var.app_url}/registration"
        }
        env {
          name  = "KRATOS_URLS_ERROR_UI"
          value = "${var.app_url}/error"
        }
        env {
          name  = "KRATOS_URLS_SETTINGS_UI"
          value = "${var.app_url}/settings"
        }
        env {
          name  = "KRATOS_URLS_VERIFICATION_UI"
          value = "${var.app_url}/verification"
        }
        env {
          name  = "KRATOS_URLS_RECOVERY_UI"
          value = "${var.app_url}/recovery"
        }
        env {
          name  = "KRATOS_COURIER_SMTP_CONNECTION_URI"
          value = var.smtp_connection_uri
        }
        env {
          name  = "KRATOS_COURIER_FROM_ADDRESS"
          value = "no-reply@gnoril.com"
        }
        env {
          name  = "KRATOS_COURIER_FROM_NAME"
          value = "Gnoril Identity"
        }
        # Disable self-service flows for admin
        env {
          name  = "KRATOS_SELFSERVICE_FLOWS_REGISTRATION_ENABLED"
          value = "false"
        }
        env {
          name  = "KRATOS_SELFSERVICE_FLOWS_LOGIN_ENABLED"
          value = "false"
        }
        env {
          name  = "KRATOS_SELFSERVICE_FLOWS_SETTINGS_ENABLED"
          value = "false"
        }
        env {
          name  = "KRATOS_SELFSERVICE_FLOWS_RECOVERY_ENABLED"
          value = "false"
        }
        env {
          name  = "KRATOS_SELFSERVICE_FLOWS_VERIFICATION_ENABLED"
          value = "false"
        }
        env {
          name  = "KRATOS_SELFSERVICE_METHODS_OIDC_ENABLED"
          value = "true"
        }
        env {
          name  = "KRATOS_SELFSERVICE_METHODS_PASSWORD_ENABLED"
          value = "false"
        }
        env {
          name  = "KRATOS_SELFSERVICE_METHODS_LINK_ENABLED"
          value = "false"
        }
        # OIDC (needed for callback validation)
        env {
          name  = "KRATOS_OIDC_GOOGLE_CLIENT_ID"
          value = var.oidc_google_client_id
        }
        env {
          name  = "KRATOS_OIDC_GOOGLE_CLIENT_SECRET"
          value = var.oidc_google_client_secret
        }
        env {
          name  = "KRATOS_OIDC_GITHUB_CLIENT_ID"
          value = var.oidc_github_client_id
        }
        env {
          name  = "KRATOS_OIDC_GITHUB_CLIENT_SECRET"
          value = var.oidc_github_client_secret
        }
        env {
          name  = "KRATOS_OIDC_MICROSOFT_CLIENT_ID"
          value = var.oidc_microsoft_client_id
        }
        env {
          name  = "KRATOS_OIDC_MICROSOFT_CLIENT_SECRET"
          value = var.oidc_microsoft_client_secret
        }
        env {
          name  = "KRATOS_OIDC_MICROSOFT_TENANT_ID"
          value = var.oidc_microsoft_tenant_id
        }
        env {
          name  = "KRATOS_CORS_ALLOWED_ORIGINS"
          value = var.cors_allowed_origins
        }
      }
    }
  }

  traffic {
    percent         = 100
    latest_revision = true
  }
}

# Public API should be publicly accessible
resource "google_cloud_run_service_iam_member" "kratos_public_access" {
  service  = google_cloud_run_service.kratos_public.name
  location = google_cloud_run_service.kratos_public.location
  role     = "roles/run.invoker"
  member   = "allUsers"
}

# Admin API should NOT be publicly accessible (internal only)
# Only allow the shared service account (used by api-gateway)
resource "google_cloud_run_service_iam_member" "kratos_admin_invoker" {
  service  = google_cloud_run_service.kratos_admin.name
  location = google_cloud_run_service.kratos_admin.location
  role     = "roles/run.invoker"
  member   = "serviceAccount:${var.invoker_service_account_email}"
}




