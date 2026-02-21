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

variable "vite_api_base_url" {
  description = "Frontend API base URL"
  type        = string
}

variable "api_gateway_url" {
  description = "API Gateway URL"
  type        = string
}
