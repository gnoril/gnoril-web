project_id = "project-884dde1a-255d-4d73-af1"
region     = "asia-south1"

# Using real image to prevent reversion
image_url = "asia-south2-docker.pkg.dev/project-884dde1a-255d-4d73-af1/gnoril/kratos:staging"

cloud_sql_instance_connection_name = "project-884dde1a-255d-4d73-af1:asia-south1:gnoril-db-staging"
kratos_db_user                     = "kratos"
kratos_db_password                 = "KratosSecureDB!23"

# Known custom domains (important for LB later, but placeholders for demo)
kratos_public_url    = "https://staging-auth.gnoril.com"
kratos_admin_url     = "https://gnoril-kratos-admin-staging-jtfyr3iq7q-el.a.run.app" 
app_url              = "https://staging-app.gnoril.com"
cors_allowed_origins = "https://staging-app.gnoril.com,https://gnoril.com"

# Session Cookie Domain (critical for app to see cookie)
session_domain = ".gnoril.com"

smtp_connection_uri  = "smtp://resend:re_XiK17jqk_Aadob1fXNq76GDragdDpM2zY@smtp.resend.com:587"
kratos_cookie_secret = "12345678901234567890123456789012" # 32 bytes

# Placeholders for OIDC (not used by demo container)
# OIDC Credentials
oidc_google_client_id          = "543540158764-cdk7jpifre6hkctet92o35731kk902g9.apps.googleusercontent.com"
oidc_google_client_secret      = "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"
oidc_github_client_id          = "Ov23liYyibdTDfHt23Bj"
oidc_github_client_secret      = "3edfa4a123a35bf0f6b48299ba10ef67a3cc3a4a"
oidc_microsoft_client_id       = "03ab2c40-de4c-468b-87c8-4bd8f570a9f0"
oidc_microsoft_client_secret   = "GTX8Q~zLU_cLxF-BdCbHQfLeUIXpRCY7PvIK7a6N"
oidc_microsoft_tenant_id       = "common"

# From db/staging terraform output
invoker_service_account_email = "gnoril-staging-invoker@project-884dde1a-255d-4d73-af1.iam.gserviceaccount.com"

domain = "staging-auth.gnoril.com"
