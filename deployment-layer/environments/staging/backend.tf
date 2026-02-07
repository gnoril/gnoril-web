terraform {
  backend "gcs" {
    bucket  = "tf-state-gnoril"
    prefix  = "env/staging"
  }
}
