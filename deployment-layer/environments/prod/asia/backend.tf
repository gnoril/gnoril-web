terraform {
  backend "gcs" {
    bucket  = "tf-state-gnoril"
    prefix  = "env/prod/asia"
  }
}
