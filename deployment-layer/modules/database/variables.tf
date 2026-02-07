variable "project_id" {
  type = string
}

variable "region" {
  type = string
}

variable "environment" {
  type = string
}

variable "network_self_link" {
  description = "VPC Self Link for Private IP"
  type        = string
}

variable "tier" {
  description = "Machine type for the database"
  type        = string
  default     = "db-f1-micro"
}

variable "database_version" {
  type    = string
  default = "POSTGRES_15"
}

variable "deletion_protection" {
  type    = bool
  default = true
}

variable "private_vpc_connection" {
  description = "Private VPC connection dependency"
}

variable "availability_type" {
  description = "Availability type: ZONAL or REGIONAL (HA)"
  type        = string
  default     = "ZONAL"
}

variable "oidc_google_client_secret" {
  description = "Google OIDC client secret for Kratos"
  type        = string
  default     = "UPDATE_ME_VIA_GCLOUD"
  sensitive   = true
}

variable "oidc_github_client_secret" {
  description = "GitHub OIDC client secret for Kratos"
  type        = string
  default     = "UPDATE_ME_VIA_GCLOUD"
  sensitive   = true
}

variable "kratos_cookie_secret" {
  description = "Cookie secret for Kratos sessions"
  type        = string
  default     = "super-secret-secret-that-is-32-bytes-long"
  sensitive   = true
}

variable "kratos_smtp_uri" {
  description = "SMTP URI for Kratos email sending"
  type        = string
  default     = "UPDATE_ME_VIA_GCLOUD"
  sensitive   = true
}

variable "oidc_microsoft_client_secret" {
  description = "Microsoft OIDC client secret for Kratos"
  type        = string
  default     = "UPDATE_ME_VIA_GCLOUD"
  sensitive   = true
}
