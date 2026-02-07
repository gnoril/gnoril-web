variable "project_id" {
  description = "The GCP project ID"
  type        = string
}

variable "region" {
  description = "The GCP region"
  type        = string
}

variable "environment" {
  description = "Environment name (e.g. staging, prod)"
  type        = string
}

variable "network_name" {
  description = "Custom name for the VPC network"
  type        = string
  default     = ""
}

variable "subnet_cidr" {
  description = "CIDR range for the primary subnet"
  type        = string
}

variable "pod_cidr" {
  description = "CIDR range for GKE Pods"
  type        = string
}

variable "service_cidr" {
  description = "CIDR range for GKE Services"
  type        = string
}
