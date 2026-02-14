variable "project_id" {
  description = "The Google Cloud Project ID"
  type        = string
}

variable "region" {
  type    = string
  default = "asia-south1"
}

variable "image_url" {
  description = "Container Image URL for ingestion-layer"
  type        = string
}

variable "data_layer_addr" {
  description = "Address of the data-layer Cloud Run service (host:port)"
  type        = string
}

variable "index_layer_addr" {
  description = "Address of the index-layer Cloud Run service (host:port)"
  type        = string
}

variable "gcs_bucket_name" {
  description = "Name of the GCS bucket for book storage"
  type        = string
}
variable "invoker_service_account_email" {
  description = "Email of the shared service account allowed to invoke this internal service"
  type        = string
}
