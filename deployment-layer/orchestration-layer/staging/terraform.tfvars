project_id                    = "project-884dde1a-255d-4d73-af1"
region                        = "asia-south1"
image_url                     = "us-docker.pkg.dev/cloudrun/container/hello" # Placeholder
invoker_service_account_email = "gnoril-staging-invoker@project-884dde1a-255d-4d73-af1.iam.gserviceaccount.com"

# Points to the Search Service (Retrieval Layer)
retrieval_layer_addr          = "gnoril-search-layer-staging-jtfyr3iq7q-el.a.run.app:443"

# Points to the Index Service (technically unused by orchestration-layer but required by variables)
index_layer_addr              = "gnoril-index-layer-staging-jtfyr3iq7q-el.a.run.app:443"

# Points to the Data Layer
data_layer_addr               = "gnoril-data-layer-staging-jtfyr3iq7q-el.a.run.app:443"
