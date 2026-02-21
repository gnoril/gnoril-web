variable "project_id" {
  description = "The Google Cloud Project ID"
  type        = string
}

variable "region" {
  description = "The region for the database instance"
  type        = string
  default     = "asia-south1"
}

variable "db_user" {
  description = "The name of the database user"
  type        = string
  default     = "gnoril_user"
}

variable "db_password" {
  description = "The password for the database user"
  type        = string
  sensitive   = true
}

variable "kratos_db_user" {
  description = "The name of the Kratos database user"
  type        = string
  default     = "kratos"
}

variable "kratos_db_password" {
  description = "The password for the Kratos database user"
  type        = string
  sensitive   = true
}
