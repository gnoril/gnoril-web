variable "project_id" {
  type = string
}

variable "region" {
  type    = string
  default = "asia-south1"
}

variable "image_url" {
  description = "Container Image URL for app-layer"
  type        = string
}

variable "api_gateway_url" {
  description = "URL of the api-gateway Cloud Run service (e.g. https://...)"
  type        = string
}

variable "domain" {
  description = "Custom domain for the app-layer"
  type        = string
  default     = "staging-app.gnoril.com"
}

variable "vite_api_base_url" {
  description = "Base URL for the API (e.g. https://staging-api.gnoril.com)"
  type        = string
}
