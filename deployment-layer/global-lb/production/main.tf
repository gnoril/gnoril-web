resource "google_compute_global_address" "default" {
  name = "gnoril-prod-lb-ip"
}

# Managed SSL Certificate (V3 - old one still in use)
resource "google_compute_managed_ssl_certificate" "cert_v3" {
  name = "gnoril-prod-cert-v3"

  managed {
    domains = [
      var.domain,
      "www.${var.domain}",
      "app.${var.domain}",
      "api.${var.domain}",
      "auth.${var.domain}",
      "staging-api.${var.domain}",
      "staging-app.${var.domain}",
      "staging-auth.${var.domain}"
    ]
  }
}

# Managed SSL Certificate (V4 - with staging domains)
resource "google_compute_managed_ssl_certificate" "cert_v4" {
  name = "gnoril-prod-cert-v4"

  managed {
    domains = [
      var.domain,
      "www.${var.domain}",
      "app.${var.domain}",
      "api.${var.domain}",
      "auth.${var.domain}",
      "staging.${var.domain}",
      "www.staging.${var.domain}",
      "staging-api.${var.domain}",
      "staging-app.${var.domain}",
      "staging-auth.${var.domain}"
    ]
  }
}

# Network Endpoint Groups (NEGs)
resource "google_compute_region_network_endpoint_group" "landing_neg" {
  name                  = "landing-layer-neg-prod"
  network_endpoint_type = "SERVERLESS"
  region                = var.region
  cloud_run { service = var.landing_layer_service_name }
}

resource "google_compute_region_network_endpoint_group" "landing_staging_neg" {
  name                  = "landing-layer-neg-staging"
  network_endpoint_type = "SERVERLESS"
  region                = var.region
  cloud_run { service = var.landing_layer_staging_service_name }
}

resource "google_compute_region_network_endpoint_group" "api_neg" {
  name                  = "api-gateway-neg-prod"
  network_endpoint_type = "SERVERLESS"
  region                = var.region
  cloud_run { service = var.api_gateway_service_name }
}

resource "google_compute_region_network_endpoint_group" "api_staging_neg" {
  name                  = "api-gateway-neg-staging"
  network_endpoint_type = "SERVERLESS"
  region                = var.region
  cloud_run { service = var.api_gateway_staging_service_name }
}

resource "google_compute_region_network_endpoint_group" "app_neg" {
  name                  = "app-layer-neg-prod"
  network_endpoint_type = "SERVERLESS"
  region                = var.region
  cloud_run { service = var.app_layer_service_name }
}

resource "google_compute_region_network_endpoint_group" "app_staging_neg" {
  name                  = "app-layer-neg-staging"
  network_endpoint_type = "SERVERLESS"
  region                = var.region
  cloud_run { service = var.app_layer_staging_service_name }
}

resource "google_compute_region_network_endpoint_group" "auth_neg" {
  name                  = "auth-layer-neg-prod"
  network_endpoint_type = "SERVERLESS"
  region                = var.region
  cloud_run { service = var.auth_layer_service_name }
}

resource "google_compute_region_network_endpoint_group" "auth_staging_neg" {
  name                  = "auth-layer-neg-staging"
  network_endpoint_type = "SERVERLESS"
  region                = var.region
  cloud_run { service = var.auth_layer_staging_service_name }
}

# Backend Services
resource "google_compute_backend_service" "landing_backend" {
  name        = "landing-layer-backend"
  protocol    = "HTTPS"
  timeout_sec = 30
  backend { group = google_compute_region_network_endpoint_group.landing_neg.id }
}

resource "google_compute_backend_service" "api_backend" {
  name        = "api-gateway-backend"
  protocol    = "HTTPS"
  timeout_sec = 30
  backend { group = google_compute_region_network_endpoint_group.api_neg.id }
}

resource "google_compute_backend_service" "app_backend" {
  name        = "app-layer-backend"
  protocol    = "HTTPS"
  timeout_sec = 30
  backend { group = google_compute_region_network_endpoint_group.app_neg.id }
}

resource "google_compute_backend_service" "auth_backend" {
  name        = "auth-layer-backend"
  protocol    = "HTTPS"
  timeout_sec = 30
  backend { group = google_compute_region_network_endpoint_group.auth_neg.id }
}

# Staging Backend Services
resource "google_compute_backend_service" "api_staging_backend" {
  name        = "api-gateway-staging-backend"
  protocol    = "HTTPS"
  timeout_sec = 30
  backend { group = google_compute_region_network_endpoint_group.api_staging_neg.id }
}

resource "google_compute_backend_service" "app_staging_backend" {
  name        = "app-layer-staging-backend"
  protocol    = "HTTPS"
  timeout_sec = 30
  backend { group = google_compute_region_network_endpoint_group.app_staging_neg.id }
}

resource "google_compute_backend_service" "auth_staging_backend" {
  name        = "auth-layer-staging-backend"
  protocol    = "HTTPS"
  timeout_sec = 30
  backend { group = google_compute_region_network_endpoint_group.auth_staging_neg.id }
}

resource "google_compute_backend_service" "landing_staging_backend" {
  name        = "landing-layer-staging-backend"
  protocol    = "HTTPS"
  timeout_sec = 30
  backend { group = google_compute_region_network_endpoint_group.landing_staging_neg.id }
}

# URL Map (Load Balancer Logic)
resource "google_compute_url_map" "default" {
  name            = "gnoril-prod-lb"
  default_service = google_compute_backend_service.landing_backend.id

  host_rule {
    hosts        = ["api.${var.domain}"]
    path_matcher = "api"
  }

  host_rule {
    hosts        = ["app.${var.domain}"]
    path_matcher = "app"
  }

  host_rule {
    hosts        = ["auth.${var.domain}"]
    path_matcher = "auth"
  }

  host_rule {
    hosts        = ["staging-api.${var.domain}"]
    path_matcher = "api-staging"
  }

  host_rule {
    hosts        = ["staging-app.${var.domain}"]
    path_matcher = "app-staging"
  }

  host_rule {
    hosts        = ["staging-auth.${var.domain}"]
    path_matcher = "auth-staging"
  }

  host_rule {
    hosts        = ["staging.${var.domain}", "www.staging.${var.domain}"]
    path_matcher = "landing-staging"
  }

  host_rule {
    hosts        = [var.domain, "www.${var.domain}"]
    path_matcher = "landing"
  }

  path_matcher {
    name            = "api"
    default_service = google_compute_backend_service.api_backend.id
  }

  path_matcher {
    name            = "api-staging"
    default_service = google_compute_backend_service.api_staging_backend.id
  }

  path_matcher {
    name            = "app"
    default_service = google_compute_backend_service.app_backend.id
  }

  path_matcher {
    name            = "app-staging"
    default_service = google_compute_backend_service.app_staging_backend.id
  }

  path_matcher {
    name            = "auth"
    default_service = google_compute_backend_service.auth_backend.id
  }

  path_matcher {
    name            = "auth-staging"
    default_service = google_compute_backend_service.auth_staging_backend.id
  }

  path_matcher {
    name            = "landing"
    default_service = google_compute_backend_service.landing_backend.id
  }

  path_matcher {
    name            = "landing-staging"
    default_service = google_compute_backend_service.landing_staging_backend.id
  }
}

# Target HTTPS Proxy
resource "google_compute_target_https_proxy" "default" {
  name             = "gnoril-prod-https-proxy"
  url_map          = google_compute_url_map.default.id
  ssl_certificates = [
    google_compute_managed_ssl_certificate.cert_v4.id,
    google_compute_managed_ssl_certificate.cert_v3.id
  ]
}

# Global Forwarding Rule
resource "google_compute_global_forwarding_rule" "default" {
  name       = "gnoril-prod-forwarding-rule"
  target     = google_compute_target_https_proxy.default.id
  port_range = "443"
  ip_address = google_compute_global_address.default.address
}

# HTTP-to-HTTPS Redirect (Optional but recommended)
resource "google_compute_url_map" "https_redirect" {
  name = "gnoril-prod-https-redirect"

  default_url_redirect {
    https_redirect         = true
    redirect_response_code = "MOVED_PERMANENTLY_DEFAULT"
    strip_query            = false
  }
}

resource "google_compute_target_http_proxy" "https_redirect" {
  name    = "gnoril-prod-http-proxy"
  url_map = google_compute_url_map.https_redirect.id
}

resource "google_compute_global_forwarding_rule" "https_redirect" {
  name       = "gnoril-prod-http-forwarding-rule"
  target     = google_compute_target_http_proxy.https_redirect.id
  port_range = "80"
  ip_address = google_compute_global_address.default.address
}
