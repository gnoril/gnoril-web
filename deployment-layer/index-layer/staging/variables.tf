variable "project_id" {
  description = "The Google Cloud Project ID"
  type        = string
}

variable "region" {
  description = "The region for the Cloud Run service"
  type        = string
  default     = "asia-south1"
}

variable "image_url" {
  description = "The Container Image URL for index-layer"
  type        = string
}

variable "invoker_service_account_email" {
  description = "Email of the shared service account allowed to invoke this internal service"
  type        = string
}

variable "gcs_bucket_name" {
  description = "Name of the GCS bucket for data storage"
  type        = string
}
