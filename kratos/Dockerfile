# Multi-stage production Dockerfile for Ory Kratos
FROM oryd/kratos:v1.2.0 AS base

# Build stage for customizations
FROM base AS builder

# Copy custom configuration files
COPY config/ /etc/config/kratos/

# Production stage
FROM base AS production

# Set non-root user for security (need root for setup)
USER root

# Install curl, gettext, and ca-certificates
RUN apk add --no-cache curl gettext ca-certificates

# Copy configuration files
COPY --from=builder /etc/config/kratos/ /etc/config/kratos/

# Copy and trust self-signed certificate for Mailpit SMTP
COPY cert.pem /usr/local/share/ca-certificates/mailpit.crt
RUN update-ca-certificates 2>/dev/null || true

# Create entrypoint script for migrations
# We use envsubst to expand environment variables in the config file
RUN echo '#!/bin/sh' > /entrypoint.sh && \
    echo 'set -e' >> /entrypoint.sh && \
    echo 'echo "Expanding environment variables in config..."' >> /entrypoint.sh && \
    echo 'bs=\$' >> /entrypoint.sh && \
    echo "envsubst < /etc/config/kratos/kratos.yaml > /tmp/kratos.yaml" >> /entrypoint.sh && \
    echo 'echo "Running database migrations..."' >> /entrypoint.sh && \
    echo 'kratos migrate sql -e --yes -c /tmp/kratos.yaml' >> /entrypoint.sh && \
    echo 'echo "Starting Kratos server..."' >> /entrypoint.sh && \
    echo 'exec kratos serve -c /tmp/kratos.yaml --watch-courier' >> /entrypoint.sh && \
    chmod +x /entrypoint.sh

# Switch back to non-root user
USER ory

# Expose ports (Cloud Run will handle external mapping)
EXPOSE 4433 4434

# Health check endpoints for Cloud Run (admin endpoint for health checks)
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD curl -f http://localhost:4434/health/ready || exit 1

# Set entrypoint
ENTRYPOINT ["/entrypoint.sh"]

# Labels for Cloud Run
LABEL google.cloudrun.managed=true
