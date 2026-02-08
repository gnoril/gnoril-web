terraform {
  required_version = ">= 1.5.0"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = ">= 5.0"
    }
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
}

# Networking
module "networking" {
  source = "../../modules/networking"

  project_id   = var.project_id
  region       = var.region
  environment  = var.environment
  subnet_cidr  = "10.0.0.0/20"
  pod_cidr     = "10.4.0.0/14" # Not used for Cloud Run but kept for module compat
  service_cidr = "10.8.0.0/20" # Not used for Cloud Run but kept for module compat
}

# Database
module "database" {
  source = "../../modules/database"

  project_id             = var.project_id
  region                 = var.region
  environment            = var.environment
  network_self_link      = module.networking.network_self_link
  private_vpc_connection = module.networking.private_vpc_connection

  tier = "db-f1-micro"
}

# Service Accounts - Created First
module "service_accounts" {
  source = "../../modules/service_accounts"

  project_id  = var.project_id
  environment = var.environment
}

# Storage
module "storage" {
  source = "../../modules/storage"

  project_id    = var.project_id
  region        = var.region
  environment   = var.environment
  force_destroy = true

  uploader_service_accounts     = [module.service_accounts.ingestion_layer_email]
  index_reader_service_accounts = [module.service_accounts.orchestration_layer_email]
}

# Cloud Tasks for Ingestion
module "cloud_tasks" {
  source = "../../modules/cloud_tasks"

  project_id           = var.project_id
  region               = var.region
  environment          = var.environment
  api_gateway_sa_email = module.service_accounts.api_gateway_email
}

# IAM - Secret Manager Permissions
module "iam" {
  source = "../../modules/iam"

  project_id = var.project_id
  service_account_emails = {
    api_gateway   = module.service_accounts.api_gateway_email
    app_layer     = module.service_accounts.app_layer_email
    landing_layer = module.service_accounts.landing_layer_email
    auth_public   = module.service_accounts.auth_public_email
    auth_admin    = module.service_accounts.auth_admin_email
    data_layer    = module.service_accounts.data_layer_email
    orchestration = module.service_accounts.orchestration_layer_email
    index_layer   = module.service_accounts.index_layer_email
    ingestion     = module.service_accounts.ingestion_layer_email
  }

  secret_ids = [
    module.database.kratos_cookie_secret_id,
    module.database.kratos_smtp_uri_id,
    module.database.kratos_oidc_google_secret_id,
    module.database.kratos_oidc_github_secret_id,
    module.database.kratos_oidc_microsoft_secret_id,
    module.database.db_password_secret_id,
    module.database.openai_api_key_secret_id,
    module.database.gemini_api_key_secret_id,
    module.database.kratos_dsn_secret_id
  ]
}

# ==============================================================================
# Cloud Run Services
# ==============================================================================

# 1. API Gateway (Public)
module "api_gateway" {
  source = "../../modules/cloud_run"

  project_id            = var.project_id
  region                = var.region
  service_account       = module.service_accounts.api_gateway_email
  service_name          = "api-gateway-${var.environment}"
  image                 = "asia-south2-docker.pkg.dev/${var.project_id}/gnoril/api-gateway:staging"
  allow_unauthenticated = true

  vpc_network    = module.networking.network_name
  vpc_subnetwork = module.networking.subnetwork_name
  vpc_egress     = "PRIVATE_RANGES_ONLY"

  # domain_mapping = "staging-api.gnoril.com"  # Use Cloudflare CNAME instead

  # Cloud SQL Client IAM
  cloud_sql_client_sas = [module.service_accounts.api_gateway_email]

  env_vars = {
    "ENV"                      = var.environment
    "DATA_LAYER_ADDR"          = "${module.data_layer.service_name}-${var.region}.a.run.app:443"
    "DATA_LAYER_AUDIENCE"      = "https://${module.data_layer.service_name}-${var.region}.a.run.app"
    "KRATOS_ADMIN_URL"         = "https://${module.auth_admin.service_name}-${var.region}.a.run.app"
    "KRATOS_PUBLIC_URL"        = "https://${module.auth_public.service_name}-${var.region}.a.run.app"
    "ORCHESTRATION_LAYER_ADDR" = "${module.orchestration_layer.service_name}-${var.region}.a.run.app:443"
    "ORCHESTRATION_INSECURE"   = "false"
    "FRONTEND_URL"             = "https://staging-app.gnoril.com"
    "USE_DIRECT_AUTH"          = "true"
    "INGESTION_QUEUE"          = module.cloud_tasks.queue_name
    "INGESTION_INVOKER_SA"     = module.cloud_tasks.invoker_sa_email
    "INGESTION_LAYER_URL"      = "https://${module.ingestion_layer.service_name}-${var.region}.a.run.app"
  }
}

# 2. App Layer (PWA) - Staging - Frontend, no VPC needed
module "app_layer" {
  source = "../../modules/cloud_run"

  project_id            = var.project_id
  region                = var.region
  service_account       = module.service_accounts.app_layer_email
  service_name          = "app-layer-${var.environment}"
  image                 = "asia-south2-docker.pkg.dev/${var.project_id}/gnoril/app-layer:staging"
  allow_unauthenticated = true

  # container_port removed - Cloud Run sets PORT env var
  # nginx listens on $PORT via envsubst in Dockerfile

  # No VPC for frontend - public internet access only
  # domain_mapping = "staging-app.gnoril.com"  # Use Cloudflare CNAME instead

  env_vars = {
    # Full URL including protocol (https) and implicitly port 443
    "API_GATEWAY_URL" = "https://${module.api_gateway.service_name}-${var.region}.a.run.app"
  }
}

# 3. Auth Public (Kratos Public)
module "auth_public" {
  source = "../../modules/cloud_run"

  project_id            = var.project_id
  region                = var.region
  service_account       = module.service_accounts.auth_public_email
  service_name          = "auth-public-${var.environment}"
  image                 = "asia-south2-docker.pkg.dev/${var.project_id}/gnoril/kratos:staging"
  allow_unauthenticated = true
  container_port        = 4433

  vpc_network    = module.networking.network_name
  vpc_subnetwork = module.networking.subnetwork_name
  vpc_egress     = "PRIVATE_RANGES_ONLY"

  # domain_mapping = "staging-auth.gnoril.com"  # Use Cloudflare CNAME instead



  # Cloud SQL Client IAM
  cloud_sql_client_sas = [module.service_accounts.auth_public_email]

  secret_env_vars = [
    {
      name    = "KRATOS_DSN"
      secret  = module.database.kratos_dsn_secret_id
      version = "latest"
    },
    {
      name    = "KRATOS_OIDC_GOOGLE_CLIENT_SECRET"
      secret  = module.database.kratos_oidc_google_secret_id
      version = "latest"
    },
    {
      name    = "KRATOS_OIDC_GITHUB_CLIENT_SECRET"
      secret  = module.database.kratos_oidc_github_secret_id
      version = "latest"
    },
    {
      name    = "KRATOS_OIDC_MICROSOFT_CLIENT_SECRET"
      secret  = module.database.kratos_oidc_microsoft_secret_id
      version = "latest"
    },
    {
      name    = "KRATOS_COOKIE_SECRET"
      secret  = module.database.kratos_cookie_secret_id
      version = "latest"
    },
    {
      name    = "KRATOS_COURIER_SMTP_CONNECTION_URI"
      secret  = module.database.kratos_smtp_uri_id
      version = "latest"
    }
  ]

  env_vars = {
    "KRATOS_URLS_SELF_ISSUER"                       = "https://staging-auth.gnoril.com"
    "KRATOS_URLS_ADMIN"                             = "https://staging-auth-admin.gnoril.com"
    "KRATOS_URLS_LOGIN_UI"                          = "https://staging-app.gnoril.com/login"
    "KRATOS_URLS_REGISTRATION_UI"                   = "https://staging-app.gnoril.com/registration"
    "KRATOS_URLS_ERROR_UI"                          = "https://staging-app.gnoril.com/error"
    "KRATOS_URLS_SETTINGS_UI"                       = "https://staging-app.gnoril.com/settings"
    "KRATOS_URLS_VERIFICATION_UI"                   = "https://staging-app.gnoril.com/verification"
    "KRATOS_URLS_RECOVERY_UI"                       = "https://staging-app.gnoril.com/recovery"
    "KRATOS_DEFAULT_BROWSER_RETURN_URL"             = "https://staging-app.gnoril.com"
    "KRATOS_URLS_ADMIN_BASE_URL"                    = "https://staging-auth-admin.gnoril.com"
    "KRATOS_COURIER_FROM_ADDRESS"                   = "no-reply@staging.gnoril.com"
    "KRATOS_COURIER_FROM_NAME"                      = "Gnoril Identity (Staging)"
    "KRATOS_CORS_ALLOWED_ORIGINS"                   = "https://staging-app.gnoril.com,https://staging-api.gnoril.com"
    "KRATOS_SELFSERVICE_METHODS_LINK_ENABLED"       = "true"
    "KRATOS_SELFSERVICE_FLOWS_VERIFICATION_ENABLED" = "true"
    "KRATOS_OIDC_GOOGLE_CLIENT_ID"                  = "543540158764-cdk7jpifre6hkctet92o35731kk902g9.apps.googleusercontent.com"
    "KRATOS_OIDC_GITHUB_CLIENT_ID"                  = "Ov23liYyibdTDfHt23Bj"
    "KRATOS_OIDC_MICROSOFT_CLIENT_ID"               = "03ab2c40-de4c-468b-87c8-4bd8f570a9f0"
    "KRATOS_OIDC_MICROSOFT_TENANT_ID"               = "common"
    "KRATOS_SERVE_PUBLIC_PORT"                      = "4433"
    "KRATOS_SERVE_ADMIN_PORT"                       = "4434"
    "KRATOS_SERVE_PUBLIC_HOST"                      = "0.0.0.0" # Bind to all interfaces for Cloud Run
    "KRATOS_SERVE_ADMIN_HOST"                       = "0.0.0.0" # Bind to all interfaces for Cloud Run
  }
}

# 4. Auth Admin (Kratos Admin) - Private
module "auth_admin" {
  source = "../../modules/cloud_run"

  project_id            = var.project_id
  region                = var.region
  service_account       = module.service_accounts.auth_admin_email
  service_name          = "auth-admin-${var.environment}"
  image                 = "asia-south2-docker.pkg.dev/${var.project_id}/gnoril/kratos:staging"
  allow_unauthenticated = false
  container_port        = 4434

  # Only API Gateway can call this
  invoker_sa_emails = [module.service_accounts.api_gateway_email]

  vpc_network    = module.networking.network_name
  vpc_subnetwork = module.networking.subnetwork_name
  vpc_egress     = "PRIVATE_RANGES_ONLY"

  # Cloud SQL Client IAM
  cloud_sql_client_sas = [module.service_accounts.auth_admin_email]

  secret_env_vars = [
    {
      name    = "KRATOS_DSN"
      secret  = module.database.kratos_dsn_secret_id
      version = "latest"
    },
    {
      name    = "KRATOS_OIDC_GOOGLE_CLIENT_SECRET"
      secret  = module.database.kratos_oidc_google_secret_id
      version = "latest"
    },
    {
      name    = "KRATOS_OIDC_GITHUB_CLIENT_SECRET"
      secret  = module.database.kratos_oidc_github_secret_id
      version = "latest"
    },
    {
      name    = "KRATOS_OIDC_MICROSOFT_CLIENT_SECRET"
      secret  = module.database.kratos_oidc_microsoft_secret_id
      version = "latest"
    },
    {
      name    = "KRATOS_COOKIE_SECRET"
      secret  = module.database.kratos_cookie_secret_id
      version = "latest"
    },
    {
      name    = "KRATOS_COURIER_SMTP_CONNECTION_URI"
      secret  = module.database.kratos_smtp_uri_id
      version = "latest"
    }
  ]

  env_vars = {
    "KRATOS_URLS_SELF_ISSUER"                       = "https://staging-auth-admin.gnoril.com"
    "KRATOS_URLS_ADMIN"                             = "https://staging-auth-admin.gnoril.com"
    "KRATOS_URLS_ADMIN_BASE_URL"                    = "https://staging-auth-admin.gnoril.com"
    "KRATOS_DEFAULT_BROWSER_RETURN_URL"             = "https://staging-auth-admin.gnoril.com"
    "KRATOS_CORS_ALLOWED_ORIGINS"                   = "https://staging-api.gnoril.com"
    "KRATOS_SELFSERVICE_FLOWS_REGISTRATION_ENABLED" = "false"
    "KRATOS_SELFSERVICE_FLOWS_LOGIN_ENABLED"        = "false"
    "KRATOS_SELFSERVICE_FLOWS_SETTINGS_ENABLED"     = "false"
    "KRATOS_SELFSERVICE_FLOWS_RECOVERY_ENABLED"     = "false"
    "KRATOS_SELFSERVICE_FLOWS_VERIFICATION_ENABLED" = "false"
    "KRATOS_SELFSERVICE_METHODS_OIDC_ENABLED"       = "true"
    "KRATOS_SELFSERVICE_METHODS_PASSWORD_ENABLED"   = "false"
    "KRATOS_SELFSERVICE_METHODS_LINK_ENABLED"       = "false"
    "KRATOS_OIDC_GOOGLE_CLIENT_ID"                  = "543540158764-cdk7jpifre6hkctet92o35731kk902g9.apps.googleusercontent.com"
    "KRATOS_OIDC_GITHUB_CLIENT_ID"                  = "Ov23liYyibdTDfHt23Bj"
    "KRATOS_OIDC_MICROSOFT_CLIENT_ID"               = "03ab2c40-de4c-468b-87c8-4bd8f570a9f0"
    "KRATOS_OIDC_MICROSOFT_TENANT_ID"               = "common"
    "KRATOS_SERVE_PUBLIC_PORT"                      = "4433"
    "KRATOS_SERVE_ADMIN_PORT"                       = "4434"
    "KRATOS_SERVE_PUBLIC_HOST"                      = "0.0.0.0" # Bind to all interfaces for Cloud Run
    "KRATOS_SERVE_ADMIN_HOST"                       = "0.0.0.0" # Bind to all interfaces for Cloud Run
  }
}

# 5. Data Layer (Private)
module "data_layer" {
  source = "../../modules/cloud_run"

  project_id            = var.project_id
  region                = var.region
  service_account       = module.service_accounts.data_layer_email
  service_name          = "data-layer-${var.environment}"
  image                 = "asia-south2-docker.pkg.dev/${var.project_id}/gnoril/data-layer:staging"
  allow_unauthenticated = false

  vpc_network    = module.networking.network_name
  vpc_subnetwork = module.networking.subnetwork_name
  vpc_egress     = "PRIVATE_RANGES_ONLY"

  # Invoked by api_gateway and orchestration_layer
  invoker_sa_emails = [
    module.service_accounts.api_gateway_email,
    module.service_accounts.orchestration_layer_email
  ]

  # Cloud SQL Client IAM
  cloud_sql_client_sas = [module.service_accounts.data_layer_email]

  env_vars = {
    "DB_HOST"   = module.database.instance_ip_address
    "DB_PORT"   = "5432"
    "DB_USER"   = module.database.db_user
    "DB_NAME"   = module.database.db_name
    "SEED_DATA" = "false"
  }
}

# 6. Orchestration Layer - Private
module "orchestration_layer" {
  source = "../../modules/cloud_run"

  project_id            = var.project_id
  region                = var.region
  service_account       = module.service_accounts.orchestration_layer_email
  service_name          = "orchestration-layer-${var.environment}"
  image                 = "asia-south2-docker.pkg.dev/${var.project_id}/gnoril/orchestration-layer:staging"
  allow_unauthenticated = false

  vpc_network    = module.networking.network_name
  vpc_subnetwork = module.networking.subnetwork_name
  vpc_egress     = "PRIVATE_RANGES_ONLY"

  # Cloud SQL Client IAM
  cloud_sql_client_sas = [module.service_accounts.orchestration_layer_email]

  env_vars = {
    "DB_HOST"              = module.database.instance_ip_address
    "INDEX_LAYER_ADDR"     = "${module.index_layer.service_name}-${var.region}.a.run.app:443"
    "INDEX_LAYER_INSECURE" = "false"
    "RETRIEVAL_LAYER_ADDR" = "${module.index_layer.service_name}-${var.region}.a.run.app:443"
    "RETRIEVAL_INSECURE"   = "false"
    "DATA_LAYER_ADDR"      = "${module.data_layer.service_name}-${var.region}.a.run.app:443"
    "DATA_LAYER_INSECURE"  = "false"
    "FASTEMBED_CACHE_PATH" = "/app/fastembed_cache"
  }

  secret_env_vars = [
    {
      name    = "OPENAI_API_KEY"
      secret  = module.database.openai_api_key_secret_id
      version = "latest"
    },
    {
      name    = "GEMINI_API_KEY"
      secret  = module.database.gemini_api_key_secret_id
      version = "latest"
    }
  ]
}

# 6. Index Layer - Private (Internal)
module "index_layer" {
  source = "../../modules/cloud_run"

  project_id            = var.project_id
  region                = var.region
  service_account       = module.service_accounts.index_layer_email
  service_name          = "index-layer-${var.environment}"
  image                 = "asia-south2-docker.pkg.dev/${var.project_id}/gnoril/index-layer:staging"
  allow_unauthenticated = false

  # Scale to 0 allowed
  min_instances = 0

  # Higher resources for AI/vector operations
  cpu    = "2000m"
  memory = "1024Mi"

  vpc_network    = module.networking.network_name
  vpc_subnetwork = module.networking.subnetwork_name
  vpc_egress     = "PRIVATE_RANGES_ONLY"

  # Storage bucket access for index data
  # Bucket IAM is set at module.storage level

  env_vars = {
    "BUCKET_NAME"      = module.storage.index_data_name
    "INDEXING_PORT"    = "50052"
    "SEARCH_PORT"      = "50053"
    "DATA_PATH"        = "/app/data"
    "VECTOR_DIMENSION" = "512"
  }
}

# 7. Ingestion Layer - Private (Internal) - NEW
module "ingestion_layer" {
  source = "../../modules/cloud_run"

  project_id            = var.project_id
  region                = var.region
  service_account       = module.service_accounts.ingestion_layer_email
  service_name          = "ingestion-layer-${var.environment}"
  image                 = "asia-south2-docker.pkg.dev/${var.project_id}/gnoril/ingestion-layer:staging"
  allow_unauthenticated = false

  # Higher resources for AI processing
  cpu    = "2000m"
  memory = "1024Mi"

  vpc_network    = module.networking.network_name
  vpc_subnetwork = module.networking.subnetwork_name
  vpc_egress     = "PRIVATE_RANGES_ONLY"

  # Invoked by Cloud Task Invoker SA and internally by data/index layer calls
  invoker_sa_emails = [
    module.cloud_tasks.invoker_sa_email,
    module.service_accounts.data_layer_email,
    module.service_accounts.index_layer_email
  ]

  # Cloud SQL Client IAM
  cloud_sql_client_sas = [module.service_accounts.ingestion_layer_email]

  env_vars = {
    "DATA_LAYER_ADDR"  = "${module.data_layer.service_name}-${var.region}.a.run.app:443"
    "INDEX_LAYER_ADDR" = "${module.index_layer.service_name}-${var.region}.a.run.app:443"
    "GCS_BUCKET"       = module.storage.uploads_name
  }

  secret_env_vars = [
    {
      name    = "GEMINI_API_KEY"
      secret  = module.database.gemini_api_key_secret_id
      version = "latest"
    }
  ]
}

# 8. Landing Layer - Frontend (Marketing)
module "landing_layer" {
  source = "../../modules/cloud_run"

  project_id            = var.project_id
  region                = var.region
  service_account       = module.service_accounts.landing_layer_email
  service_name          = "landing-layer-${var.environment}"
  image                 = "asia-south2-docker.pkg.dev/${var.project_id}/gnoril/landing-layer:staging"
  allow_unauthenticated = true

  # container_port removed - Cloud Run sets PORT env var
  # nginx listens on $PORT via envsubst in Dockerfile

  min_instances = 0

  env_vars = {
    "VITE_API_BASE_URL"  = "https://staging-api.gnoril.com"
    "VITE_RAG_API_URL"   = "https://rag-as-function-${var.project_id}.${var.region}.run.app"
    "VITE_RAG_API_TOKEN" = "rag-api-token-placeholder"
  }
}
