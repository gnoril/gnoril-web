variable "project_id" {
  type = string
}

variable "region" {
  type = string
}

variable "environment" {
  type = string
}

variable "force_destroy" {
  type    = bool
  default = false
}

variable "uploader_service_accounts" {
  description = "Service accounts that can upload to uploads bucket"
  type        = list(string)
  default     = []
}

variable "index_reader_service_accounts" {
  description = "Service accounts that can read from index bucket"
  type        = list(string)
  default     = []
}
