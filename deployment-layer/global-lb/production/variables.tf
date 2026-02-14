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
  default     = "gnoril-api-gateway-staging" # Using staging for now as per user request to consolidate
}

variable "app_layer_service_name" {
  description = "Name of the existing Cloud Run service for App Layer"
  type        = string
  default     = "gnoril-app-layer-staging"
}

variable "auth_layer_service_name" {
  description = "Name of the existing Cloud Run service for Auth Layer (Kratos Public)"
  type        = string
  default     = "gnoril-kratos-public-staging"
}
