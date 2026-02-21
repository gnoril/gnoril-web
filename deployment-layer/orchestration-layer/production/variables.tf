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

variable "invoker_service_account_email" {
  description = "Service account email"
  type        = string
}

variable "retrieval_layer_addr" {
  description = "Retrieval (Search) Layer address"
  type        = string
}

variable "index_layer_addr" {
  description = "Index Layer address"
  type        = string
}

variable "data_layer_addr" {
  description = "Data Layer address"
  type        = string
}
