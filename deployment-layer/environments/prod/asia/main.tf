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
  source = "../../../modules/networking"

  project_id   = var.project_id
  region       = var.region
  environment  = var.environment
  subnet_cidr  = "10.16.0.0/20"
  pod_cidr     = "10.20.0.0/14"
  service_cidr = "10.24.0.0/20"
}

# Database
module "database" {
  source = "../../../modules/database"

  project_id             = var.project_id
  region                 = var.region
  environment            = var.environment
  network_self_link      = module.networking.network_self_link
  private_vpc_connection = module.networking.private_vpc_connection

  tier              = "db-f1-micro"
  availability_type = "ZONAL"
}

# Storage
module "storage" {
  source = "../../../modules/storage"

  project_id    = var.project_id
  region        = var.region
  environment   = var.environment
  force_destroy = false

  uploader_service_accounts = [module.ingestion_layer.service_email]
  index_reader_service_accounts = [module.orchestration_layer.service_email]
}

# Cloud Tasks for Ingestion
module "cloud_tasks" {
  source = "../../../modules/cloud_tasks"

  project_id  = var.project_id
  region      = var.region
  environment = var.environment
}

# ==============================================================================
# Cloud Run Services (Production)
# ==============================================================================

# 1. API Gateway
module "api_gateway" {
  source = "../../../modules/cloud_run"

  project_id      = var.project_id
  region          = var.region
  service_name    = "api-gateway-${var.environment}"
  image           = "gcr.io/${var.project_id}/api-gateway:latest"
  allow_unauthenticated = true
  
  vpc_subnetwork  = module.networking.subnetwork_name
  vpc_egress      = "PRIVATE_RANGES_ONLY" 
  
  min_instances = 1 # Keep 1 warm for Prod
  domain_mapping = "api.gnoril.com"

  # Cloud SQL Client IAM
  cloud_sql_client_sas = ["default"]

  env_vars = {
    "ENV"                      = var.environment
    "DATA_LAYER_ADDR"          = "${module.data_layer.service_name}-${var.region}.a.run.app:443"
    "DATA_LAYER_AUDIENCE"      = "https://${module.data_layer.service_name}-${var.region}.a.run.app"
    "KRATOS_ADMIN_URL"         = "https://${module.auth_admin.service_name}-${var.region}.a.run.app"
    "KRATOS_PUBLIC_URL"        = "https://${module.auth_public.service_name}-${var.region}.a.run.app"
    "ORCHESTRATION_LAYER_ADDR" = "${module.orchestration_layer.service_name}-${var.region}.a.run.app:443"
    "ORCHESTRATION_INSECURE"   = "false"
    "FRONTEND_URL"             = "https://app.gnoril.com"
    "USE_DIRECT_AUTH"          = "true"
    "INGESTION_QUEUE"          = module.cloud_tasks.queue_name
    "INGESTION_INVOKER_SA"     = module.cloud_tasks.invoker_sa_email
    "INGESTION_LAYER_URL"      = "https://${module.ingestion_layer.service_name}-${var.region}.a.run.app"
  }
}

# 2. App Layer (PWA) - Frontend, no VPC needed
module "app_layer" {
  source = "../../../modules/cloud_run"

  project_id      = var.project_id
  region          = var.region
  service_name    = "app-layer-${var.environment}"
  image           = "gcr.io/${var.project_id}/app-layer:latest"
  allow_unauthenticated = true
  
  # No VPC for frontend - public internet access only
  min_instances = 0 # Scale to 0 when idle
  domain_mapping = "app.gnoril.com"
}

# 3. Landing Layer (Marketing) - Frontend, no VPC needed
module "landing_layer" {
  source = "../../../modules/cloud_run"

  project_id      = var.project_id
  region          = var.region
  service_name    = "landing-layer-${var.environment}"
  image           = "gcr.io/${var.project_id}/landing-layer:latest"
  allow_unauthenticated = true
  
  # No VPC for frontend - public internet access only
  min_instances = 0 # Scale to 0 when idle
  domain_mapping = "gnoril.com"

  env_vars = {
    "VITE_API_BASE_URL"   = "https://api.gnoril.com"
    "VITE_RAG_API_URL"    = "https://rag-as-function-${var.project_id}.${var.region}.run.app"
    "VITE_RAG_API_TOKEN"  = "rag-api-token-placeholder" # Set via Secret Manager if needed
  }
}


# 4. Auth Public
module "auth_public" {
  source = "../../../modules/cloud_run"

  project_id      = var.project_id
  region          = var.region
  service_name    = "auth-public-${var.environment}"
  image           = "gcr.io/${var.project_id}/kratos:latest"
  allow_unauthenticated = true
  container_port = 4433

  vpc_subnetwork  = module.networking.subnetwork_name
  vpc_egress      = "PRIVATE_RANGES_ONLY"
  
  min_instances = 0 # Scale to 0 when idle
  domain_mapping = "auth.gnoril.com"

  # Cloud SQL Client IAM
  cloud_sql_client_sas = ["default"]

  secret_env_vars = [
    {
      name    = "DSN"
      secret  = module.database.db_password_secret_id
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
    "KRATOS_URLS_SELF_ISSUER"           = "https://auth.gnoril.com"
    "KRATOS_URLS_ADMIN"                 = "https://auth-admin.gnoril.com"
    "KRATOS_URLS_LOGIN_UI"             = "https://app.gnoril.com/login"
    "KRATOS_URLS_REGISTRATION_UI"       = "https://app.gnoril.com/registration"
    "KRATOS_URLS_ERROR_UI"              = "https://app.gnoril.com/error"
    "KRATOS_URLS_SETTINGS_UI"           = "https://app.gnoril.com/settings"
    "KRATOS_URLS_VERIFICATION_UI"       = "https://app.gnoril.com/verification"
    "KRATOS_URLS_RECOVERY_UI"           = "https://app.gnoril.com/recovery"
    "KRATOS_DEFAULT_BROWSER_RETURN_URL"  = "https://app.gnoril.com"
    "KRATOS_URLS_ADMIN_BASE_URL"        = "https://auth-admin.gnoril.com"
    "KRATOS_COURIER_FROM_ADDRESS"       = "no-reply@gnoril.com"
    "KRATOS_COURIER_FROM_NAME"          = "Gnoril Identity"
    "KRATOS_CORS_ALLOWED_ORIGINS"       = "https://app.gnoril.com,https://api.gnoril.com"
    "KRATOS_SELFSERVICE_METHODS_LINK_ENABLED"    = "true"
    "KRATOS_SELFSERVICE_FLOWS_VERIFICATION_ENABLED" = "true"
    "KRATOS_OIDC_GOOGLE_CLIENT_ID"     = "543540158764-cdk7jpifre6hkctet92o35731kk902g9.apps.googleusercontent.com"
    "KRATOS_OIDC_GITHUB_CLIENT_ID"     = "Ov23liYyibdTDfHt23Bj"
    "KRATOS_OIDC_MICROSOFT_CLIENT_ID"  = "03ab2c40-de4c-468b-87c8-4bd8f570a9f0"
    "KRATOS_OIDC_MICROSOFT_TENANT_ID"  = "common"
  }
}

# 5. Auth Admin (Private)
module "auth_admin" {
  source = "../../../modules/cloud_run"

  project_id      = var.project_id
  region          = var.region
  service_name    = "auth-admin-${var.environment}"
  image           = "gcr.io/${var.project_id}/kratos:latest"
  allow_unauthenticated = false
  container_port = 4434
  
  invoker_sa_emails = [module.api_gateway.service_email] 

  vpc_subnetwork  = module.networking.subnetwork_name
  vpc_egress      = "PRIVATE_RANGES_ONLY"

  # Cloud SQL Client IAM
  cloud_sql_client_sas = ["default"]

  secret_env_vars = [
    {
      name    = "DSN"
      secret  = module.database.db_password_secret_id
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
    "KRATOS_URLS_SELF_ISSUER"           = "https://auth-admin.gnoril.com"
    "KRATOS_URLS_ADMIN"                 = "https://auth-admin.gnoril.com"
    "KRATOS_URLS_ADMIN_BASE_URL"        = "https://auth-admin.gnoril.com"
    "KRATOS_DEFAULT_BROWSER_RETURN_URL" = "https://auth-admin.gnoril.com"
    "KRATOS_CORS_ALLOWED_ORIGINS"       = "https://api.gnoril.com"
    "KRATOS_SELFSERVICE_FLOWS_REGISTRATION_ENABLED" = "false"
    "KRATOS_SELFSERVICE_FLOWS_LOGIN_ENABLED"      = "false"
    "KRATOS_SELFSERVICE_FLOWS_SETTINGS_ENABLED"    = "false"
    "KRATOS_SELFSERVICE_FLOWS_RECOVERY_ENABLED"   = "false"
    "KRATOS_SELFSERVICE_FLOWS_VERIFICATION_ENABLED" = "false"
    "KRATOS_SELFSERVICE_METHODS_OIDC_ENABLED"      = "true"
    "KRATOS_SELFSERVICE_METHODS_PASSWORD_ENABLED"  = "false"
    "KRATOS_SELFSERVICE_METHODS_LINK_ENABLED"      = "false"
    "KRATOS_OIDC_GOOGLE_CLIENT_ID"     = "543540158764-cdk7jpifre6hkctet92o35731kk902g9.apps.googleusercontent.com"
    "KRATOS_OIDC_GITHUB_CLIENT_ID"     = "Ov23liYyibdTDfHt23Bj"
    "KRATOS_OIDC_MICROSOFT_CLIENT_ID"  = "03ab2c40-de4c-468b-87c8-4bd8f570a9f0"
    "KRATOS_OIDC_MICROSOFT_TENANT_ID"  = "common"
  }
}

# 6. Data Layer (Private)
module "data_layer" {
  source = "../../../modules/cloud_run"

  project_id      = var.project_id
  region          = var.region
  service_name    = "data-layer-${var.environment}"
  image           = "gcr.io/${var.project_id}/data-layer:latest"
  allow_unauthenticated = false

  vpc_subnetwork  = module.networking.subnetwork_name
  vpc_egress      = "PRIVATE_RANGES_ONLY"

  # Invoked by api_gateway and orchestration_layer
  invoker_sa_emails = [
    module.api_gateway.service_email,
    module.orchestration_layer.service_email
  ]

  # Cloud SQL Client IAM
  cloud_sql_client_sas = ["default"]

  env_vars = {
    "DB_HOST"     = module.database.instance_ip_address
    "DB_PORT"     = "5432"
    "DB_USER"     = module.database.db_user
    "DB_NAME"     = module.database.db_name
    "SEED_DATA"   = "false"
  }
}
}

# 7. Orchestration Layer (Private)
module "orchestration_layer" {
  source = "../../../modules/cloud_run"

  project_id      = var.project_id
  region          = var.region
  service_name    = "orchestration-layer-${var.environment}"
  image           = "gcr.io/${var.project_id}/orchestration-layer:latest"
  allow_unauthenticated = false

  vpc_subnetwork  = module.networking.subnetwork_name
  vpc_egress      = "PRIVATE_RANGES_ONLY"
  
  # Invoked by API Gateway
  invoker_sa_emails = [module.api_gateway.service_email]

  # Cloud SQL Client IAM
  cloud_sql_client_sas = ["default"]

  # Storage bucket access for uploads
  # Bucket IAM is set at module.storage level

  env_vars = {
    "DB_HOST"                 = module.database.instance_ip_address
    "INDEX_LAYER_ADDR"        = "${module.index_layer.service_name}-${var.region}.a.run.app:443"
    "INDEX_LAYER_INSECURE"   = "false"
    "RETRIEVAL_LAYER_ADDR"    = "${module.index_layer.service_name}-${var.region}.a.run.app:443"
    "RETRIEVAL_INSECURE"      = "false"
    "DATA_LAYER_ADDR"         = "${module.data_layer.service_name}-${var.region}.a.run.app:443"
    "DATA_LAYER_INSECURE"     = "false"
    "FASTEMBED_CACHE_PATH"    = "/app/fastembed_cache"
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
}

# 8. Index Layer (Private)
module "index_layer" {
  source = "../../../modules/cloud_run"

  project_id      = var.project_id
  region          = var.region
  service_name    = "index-layer-${var.environment}"
  image           = "gcr.io/${var.project_id}/index-layer:latest"
  allow_unauthenticated = false
  
  min_instances = 0 # Scale to 0 when idle

  # Higher resources for AI/vector operations
  cpu    = "2000m"
  memory = "1024Mi"

  vpc_subnetwork  = module.networking.subnetwork_name
  vpc_egress      = "PRIVATE_RANGES_ONLY" 
   
  # Orchestration Layer calls this
  invoker_sa_emails = [module.orchestration_layer.service_email]

  # Storage bucket access for index data
  # Bucket IAM is set at module.storage level

  env_vars = {
    "BUCKET_NAME"       = module.storage.index_data_name
    "INDEXING_PORT"     = "50052"
    "SEARCH_PORT"       = "50053"
    "DATA_PATH"        = "/app/data"
    "VECTOR_DIMENSION"  = "512"
  }
}
}

# 9. Ingestion Layer (Private) - NEW
module "ingestion_layer" {
  source = "../../../modules/cloud_run"

  project_id      = var.project_id
  region          = var.region
  service_name    = "ingestion-layer-${var.environment}"
  image           = "gcr.io/${var.project_id}/ingestion-layer:latest"
  allow_unauthenticated = false

  # Higher resources for AI processing
  cpu    = "2000m"
  memory = "1024Mi"

  vpc_subnetwork  = module.networking.subnetwork_name
  vpc_egress      = "PRIVATE_RANGES_ONLY"

  # Invoked by Cloud Task Invoker SA and internally by data/index layer calls
  invoker_sa_emails = [
    module.cloud_tasks.invoker_sa_email,
    module.data_layer.service_email,
    module.index_layer.service_email
  ]

  # Cloud SQL Client IAM
  cloud_sql_client_sas = ["default"]

  env_vars = {
    "DATA_LAYER_ADDR"  = "${module.data_layer.service_name}-${var.region}.a.run.app:443"
    "INDEX_LAYER_ADDR" = "${module.index_layer.service_name}-${var.region}.a.run.app:443"
    "GCS_BUCKET"       = module.storage.uploads_name
    "PORT"             = "8080"
  }

  secret_env_vars = [
    {
      name    = "GEMINI_API_KEY"
      secret  = module.database.gemini_api_key_secret_id
      version = "latest"
    }
  ]
}
