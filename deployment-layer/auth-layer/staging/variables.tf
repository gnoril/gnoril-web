variable "project_id" {
  type = string
}

variable "region" {
  type    = string
  default = "asia-south1"
}

variable "image_url" {
  description = "Container Image URL for auth-layer (Kratos)"
  type        = string
}

variable "cloud_sql_instance_connection_name" {
  description = "Cloud SQL Instance Connection Name"
  type        = string
}

variable "kratos_db_user" {
  type    = string
  default = "kratos"
}

variable "kratos_db_password" {
  type      = string
  sensitive = true
}

variable "kratos_public_url" {
  description = "Public URL of the Kratos Public API service"
  type        = string
}

variable "kratos_admin_url" {
  description = "URL of the Kratos Admin API service (Optional, dynamically generated if not set)"
  type        = string
  default     = ""
}

variable "app_url" {
  description = "URL of the frontend app-layer"
  type        = string
}

variable "smtp_connection_uri" {
  description = "SMTP connection URI for email sending"
  type        = string
  sensitive   = true
}

variable "kratos_cookie_secret" {
  description = "Secret for Kratos session cookies (Optional, generated if not set)"
  type        = string
  sensitive   = true
  default     = ""
}

variable "cors_allowed_origins" {
  description = "Comma-separated list of allowed CORS origins"
  type        = string
}

# OIDC Provider Credentials
variable "oidc_google_client_id" {
  type = string
}
variable "oidc_google_client_secret" {
  type      = string
  sensitive = true
}
variable "oidc_github_client_id" {
  type = string
}
variable "oidc_github_client_secret" {
  type      = string
  sensitive = true
}
variable "oidc_microsoft_client_id" {
  type = string
}
variable "oidc_microsoft_client_secret" {
  type      = string
  sensitive = true
}
variable "oidc_microsoft_tenant_id" {
  type    = string
  default = "common"
}

variable "invoker_service_account_email" {
  description = "Email of the shared service account for kratos-admin access"
  type        = string
}

variable "domain" {
  description = "Custom domain for kratos-public"
  type        = string
  default     = "staging-auth.gnoril.com"
}

variable "session_domain" {
  description = "Domain for Kratos session cookies (must be shared with app)"
  type        = string
  default     = "gnoril.com"
}
