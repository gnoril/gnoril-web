variable "project_id" {
  description = "GCP Project ID"
  type        = string
}

variable "region" {
  description = "GCP Region"
  type        = string
  default     = "asia-south1" # Mumbai - domain mappings not supported, use Cloudflare instead
}

variable "environment" {
  description = "Environment Name"
  type        = string
  default     = "staging"
}
