variable "project_id" {
  type = string
}

variable "region" {
  type    = string
  default = "asia-east1"
}

variable "image_url" {
  description = "Container Image URL for landing-layer"
  type        = string
}

variable "domain" {
  description = "Custom domain for the landing page"
  type        = string
  default     = "gnoril.com"
}
