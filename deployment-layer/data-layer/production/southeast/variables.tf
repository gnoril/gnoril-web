variable "project_id" {
  description = "The Google Cloud Project ID"
  type        = string
}

variable "region" {
  description = "The region for the Cloud Run service"
  type        = string
  default     = "asia-southeast1"
}

variable "image_url" {
  description = "The Container Image URL (e.g., gcr.io/project/image:tag)"
  type        = string
}

variable "cloud_sql_instance_connection_name" {
  description = "The Cloud SQL Instance Connection Name (project:region:instance)"
  type        = string
}

variable "db_user" {
  description = "Database User"
  type        = string
}

variable "db_password" {
  description = "Database Password"
  type        = string
  sensitive   = true
}

variable "db_name" {
  description = "Database Name"
  type        = string
  default     = "gnoril"
}

variable "invoker_service_account_email" {
  description = "Email of the shared service account allowed to invoke this internal service"
  type        = string
}
