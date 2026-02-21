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

variable "data_layer_addr" {
  description = "The URL of the data-layer service"
  type        = string
}

variable "kratos_admin_url" {
  description = "The URL of the Kratos admin service"
  type        = string
}

variable "kratos_public_url" {
  description = "The URL of the Kratos public service"
  type        = string
}

variable "ingestion_layer_url" {
  description = "The URL of the ingestion-layer service"
  type        = string
  default     = ""
}

variable "orchestration_layer_addr" {
  description = "The URL of the orchestration-layer service"
  type        = string
  default     = ""
}

variable "frontend_url" {
  description = "The URL of the frontend application"
  type        = string
}

variable "invoker_service_account_email" {
  description = "Email of the service account"
  type        = string
}

variable "cookie_domain" {
  description = "Cookie domain for authentication"
  type        = string
}
