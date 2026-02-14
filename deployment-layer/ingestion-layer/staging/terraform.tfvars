project_id                    = "project-884dde1a-255d-4d73-af1"
region                        = "asia-south1"
image_url                     = "us-docker.pkg.dev/cloudrun/container/hello" # Placeholder until built
data_layer_addr               = "gnoril-data-layer-staging-jtfyr3iq7q-el.a.run.app:443" # gRPC address
index_layer_addr              = "gnoril-index-layer-staging-jtfyr3iq7q-el.a.run.app:443" # gRPC address
gcs_bucket_name               = "gnoril-core-storage-staging"
invoker_service_account_email = "gnoril-staging-invoker@project-884dde1a-255d-4d73-af1.iam.gserviceaccount.com"
