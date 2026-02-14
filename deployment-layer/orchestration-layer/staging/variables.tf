variable "project_id" {
  type = string
}

variable "region" {
  type    = string
  default = "asia-south1"
}

variable "image_url" {
  description = "Container Image URL for orchestration-layer"
  type        = string
}

variable "index_layer_addr" {
  description = "Address of the index-layer service"
  type        = string
}

variable "retrieval_layer_addr" {
  description = "Address of the search/retrieval-layer service"
  type        = string
}

variable "data_layer_addr" {
  description = "Address of the data-layer service"
  type        = string
}

variable "invoker_service_account_email" {
  description = "Email of the shared service account allowed to invoke this internal service"
  type        = string
}
