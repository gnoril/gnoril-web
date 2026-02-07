variable "project_id" {
  type = string
}

variable "region" {
  type = string
}

variable "service_name" {
  type = string
}

variable "image" {
  type = string
}

variable "env_vars" {
  description = "Map of environment variables"
  type        = map(string)
  default     = {}
}

variable "secret_env_vars" {
  description = "List of maps for secret env vars. Format: [{ name = '...', secret = '...', version = '...' }]"
  type = list(object({
    name    = string
    secret  = string
    version = string
  }))
  default = []
}

variable "min_instances" {
  type    = number
  default = 0
}

variable "max_instances" {
  type    = number
  default = 10
}

variable "cpu" {
  type    = string
  default = "1000m"
}

variable "memory" {
  type    = string
  default = "512Mi"
}

variable "container_port" {
  type    = number
  default = 8080
}

variable "vpc_subnetwork" {
  description = "Name of the subnetwork for Direct VPC Egress"
  type        = string
  default     = null
}

variable "vpc_egress" {
  description = "VPC Egress setting: ALL_TRAFFIC or PRIVATE_RANGES_ONLY"
  type        = string
  default     = "PRIVATE_RANGES_ONLY"
}

variable "ingress" {
  description = "Ingress traffic: INGRESS_TRAFFIC_ALL, INGRESS_TRAFFIC_INTERNAL_ONLY, or INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER"
  type        = string
  default     = "INGRESS_TRAFFIC_ALL"
}

variable "allow_unauthenticated" {
  description = "Allow unauthenticated invocations"
  type        = bool
  default     = false
}

variable "invoker_sa_emails" {
  description = "List of service account emails allowed to invoke this service (if private)"
  type        = list(string)
  default     = []
}

variable "cloud_sql_client_sas" {
  description = "List of service account emails that need Cloud SQL Client role"
  type        = list(string)
  default     = []
}

variable "domain_mapping" {
  description = "Custom domain to map (e.g., api.gnoril.com)"
  type        = string
  default     = ""
}
