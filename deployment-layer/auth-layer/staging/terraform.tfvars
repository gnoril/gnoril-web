project_id = "project-884dde1a-255d-4d73-af1"
region     = "asia-south1"

# Using demo container to initialize service for LB
image_url = "us-docker.pkg.dev/cloudrun/container/hello"

cloud_sql_instance_connection_name = "project-884dde1a-255d-4d73-af1:asia-south1:gnoril-db-staging"
kratos_db_user                     = "kratos"
kratos_db_password                 = "KratosSecureDB!23"

# Known custom domains (important for LB later, but placeholders for demo)
kratos_public_url    = "https://staging-auth.gnoril.com"
kratos_admin_url     = "https://gnoril-kratos-admin-staging-jtfyr3iq7q-el.a.run.app" 
app_url              = "https://staging-app.gnoril.com"
cors_allowed_origins = "https://staging-app.gnoril.com,https://gnoril.com"

smtp_connection_uri  = "smtp://test:test@smtp.example.com:25"
kratos_cookie_secret = "12345678901234567890123456789012" # 32 bytes

# Placeholders for OIDC (not used by demo container)
oidc_google_client_id          = "placeholder"
oidc_google_client_secret      = "placeholder"
oidc_github_client_id          = "placeholder"
oidc_github_client_secret      = "placeholder"
oidc_microsoft_client_id       = "placeholder"
oidc_microsoft_client_secret   = "placeholder"
oidc_microsoft_tenant_id       = "common"

# From db/staging terraform output
invoker_service_account_email = "gnoril-staging-invoker@project-884dde1a-255d-4d73-af1.iam.gserviceaccount.com"

domain = "staging-auth.gnoril.com"
