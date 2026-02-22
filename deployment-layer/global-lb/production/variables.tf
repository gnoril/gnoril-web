variable "project_id" {
  type = string
}

variable "region" {
  type    = string
  default = "asia-south1"
}

variable "domain" {
  description = "Base domain for the SSL certificate (e.g., gnoril.com)"
  type        = string
  default     = "gnoril.com"
}

variable "landing_layer_service_name" {
  description = "Name of the existing Cloud Run service for landing layer"
  type        = string
  default     = "gnoril-landing-layer-prod"
}

variable "api_gateway_service_name" {
  description = "Name of the existing Cloud Run service for API Gateway"
  type        = string
  default     = "gnoril-api-gateway-production"
}

variable "api_gateway_staging_service_name" {
  description = "Name of the staging Cloud Run service for API Gateway"
  type        = string
  default     = "gnoril-api-gateway-staging"
}

variable "app_layer_service_name" {
  description = "Name of the existing Cloud Run service for App Layer"
  type        = string
  default     = "gnoril-app-layer-production"
}

variable "app_layer_staging_service_name" {
  description = "Name of the staging Cloud Run service for App Layer"
  type        = string
  default     = "gnoril-app-layer-staging"
}

variable "landing_layer_staging_service_name" {
  description = "Name of the staging Cloud Run service for Landing Layer"
  type        = string
  default     = "gnoril-landing-layer-staging"
}

variable "auth_layer_service_name" {
  description = "Name of the existing Cloud Run service for Auth Layer (Kratos Public)"
  type        = string
  default     = "gnoril-kratos-public-production"
}

variable "auth_layer_staging_service_name" {
  description = "Name of the staging Cloud Run service for Auth Layer"
  type        = string
  default     = "gnoril-kratos-public-staging"
}
