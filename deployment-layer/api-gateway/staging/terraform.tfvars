project_id               = "project-884dde1a-255d-4d73-af1"
region                   = "asia-south1"
image_url                = "asia-south2-docker.pkg.dev/project-884dde1a-255d-4d73-af1/gnoril/api-gateway:staging"

frontend_url             = "https://staging-app.gnoril.com"
kratos_public_url        = "https://staging-auth.gnoril.com"
data_layer_addr          = "https://gnoril-data-layer-staging-jtfyr3iq7q-el.a.run.app" 
kratos_admin_url         = "https://gnoril-kratos-admin-staging-jtfyr3iq7q-el.a.run.app"
ingestion_layer_url      = "https://gnoril-ingestion-layer-staging-jtfyr3iq7q-el.a.run.app"
orchestration_layer_addr = "https://gnoril-orchestration-layer-staging-run.app"

# From db/staging terraform output
invoker_service_account_email = "gnoril-staging-invoker@project-884dde1a-255d-4d73-af1.iam.gserviceaccount.com"

cookie_domain = ".gnoril.com"

domain = "api.gnoril.com"
