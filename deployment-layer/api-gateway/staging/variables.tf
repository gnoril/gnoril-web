variable "project_id" {
  type = string
}

variable "region" {
  type    = string
  default = "asia-south1"
}

variable "image_url" {
  description = "Container Image URL for api-gateway"
  type        = string
}

variable "data_layer_addr" {
  description = "Address of the data-layer Cloud Run service"
  type        = string
}

variable "kratos_admin_url" {
  description = "URL of the Kratos Admin API"
  type        = string
}

variable "kratos_public_url" {
  description = "URL of the Kratos Public API"
  type        = string
}

variable "ingestion_layer_url" {
  description = "URL of the ingestion-layer Cloud Run service"
  type        = string
}

variable "orchestration_layer_addr" {
  description = "Address of the orchestration-layer Cloud Run service"
  type        = string
}

variable "frontend_url" {
  description = "URL of the frontend app-layer"
  type        = string
}

variable "invoker_service_account_email" {
  description = "Email of the shared service account to run as (for calling internal services)"
  type        = string
}

variable "domain" {
  description = "Custom domain for the api-gateway"
  type        = string
  default     = "staging-api.gnoril.com"
}

variable "cookie_domain" {
  description = "Domain for session cookies (must be shared with app)"
  type        = string
  default     = "gnoril.com"
}
