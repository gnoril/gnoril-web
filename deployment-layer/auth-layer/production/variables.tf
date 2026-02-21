variable "project_id" {
  description = "The Google Cloud Project ID"
  type        = string
}

variable "region" {
  description = "The region for Cloud Run"
  type        = string
  default     = "asia-south1"
}

variable "image_url" {
  description = "The Container Image URL"
  type        = string
}

variable "cloud_sql_instance_connection_name" {
  description = "The Cloud SQL Instance Connection Name"
  type        = string
}

variable "kratos_db_user" {
  description = "Kratos database user"
  type        = string
}

variable "kratos_db_password" {
  description = "Kratos database password"
  type        = string
  sensitive   = true
}

variable "kratos_public_url" {
  description = "Public URL for Kratos"
  type        = string
}

variable "kratos_admin_url" {
  description = "Admin URL for Kratos"
  type        = string
}

variable "app_url" {
  description = "Application URL"
  type        = string
}

variable "cors_allowed_origins" {
  description = "CORS allowed origins"
  type        = string
}

variable "session_domain" {
  description = "Session cookie domain"
  type        = string
}

variable "smtp_connection_uri" {
  description = "SMTP connection URI"
  type        = string
  sensitive   = true
}

variable "kratos_cookie_secret" {
  description = "Kratos cookie secret"
  type        = string
  sensitive   = true
}

variable "oidc_google_client_id" {
  description = "Google OIDC client ID"
  type        = string
  default     = ""
}

variable "oidc_google_client_secret" {
  description = "Google OIDC client secret"
  type        = string
  default     = ""
}

variable "oidc_github_client_id" {
  description = "GitHub OIDC client ID"
  type        = string
  default     = ""
}

variable "oidc_github_client_secret" {
  description = "GitHub OIDC client secret"
  type        = string
  default     = ""
}

variable "oidc_microsoft_client_id" {
  description = "Microsoft OIDC client ID"
  type        = string
  default     = ""
}

variable "oidc_microsoft_client_secret" {
  description = "Microsoft OIDC client secret"
  type        = string
  default     = ""
}

variable "oidc_microsoft_tenant_id" {
  description = "Microsoft OIDC tenant ID"
  type        = string
  default     = ""
}

variable "invoker_service_account_email" {
  description = "Service account email for internal calls"
  type        = string
}
